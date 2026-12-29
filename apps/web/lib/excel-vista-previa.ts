/**
 * Primeras filas de un Excel (.xlsx) para enseñarlas antes de descargarlo.
 * Usa exceljs, la misma librería con la que la plataforma lee y escribe Excel.
 */
export type CeldaVista = string | number | boolean | null | undefined;

export type VistaPreviaExcel = { encabezados: string[]; filas: CeldaVista[][] };

function valorDeCelda(celda: { value: unknown; text: string }): CeldaVista {
  const v = celda.value;
  if (v === null || v === undefined) return undefined;
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return v;
  // Fechas, fórmulas, texto con formato y ligas: lo que se lee en la celda.
  return celda.text;
}

export async function vistaPreviaDeExcel(
  datos: ArrayBuffer,
  maxFilas: number,
  maxColumnas: number,
): Promise<VistaPreviaExcel> {
  const ExcelJS = (await import("exceljs")).default;
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(datos);
  const hoja = libro.worksheets[0];
  if (!hoja) return { encabezados: [], filas: [] };

  const tabla: CeldaVista[][] = [];
  hoja.eachRow({ includeEmpty: false }, (fila) => {
    if (tabla.length > maxFilas) return;
    const celdas: CeldaVista[] = [];
    const ancho = Math.min(fila.cellCount, maxColumnas);
    for (let c = 1; c <= ancho; c++) celdas.push(valorDeCelda(fila.getCell(c)));
    tabla.push(celdas);
  });
  if (!tabla.length) return { encabezados: [], filas: [] };
  return {
    encabezados: tabla[0].map((x) => String(x)),
    filas: tabla.slice(1, maxFilas + 1),
  };
}
