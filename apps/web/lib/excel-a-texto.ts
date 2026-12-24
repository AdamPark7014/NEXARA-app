/**
 * De un Excel a la lista que entiende «Cotizar con IA»: lo mismo que copiar las filas y pegarlas, sin abrir Excel.
 *
 * Si la hoja trae encabezados («Cantidad», «Concepto», «Precio»…) las columnas se acomodan en el orden que la API lee
 * (cantidad, unidad, concepto, modelo, precio): así el número de renglón no se confunde con la cantidad. Sin
 * encabezados se mandan las celdas tal como están.
 */

export type Tabla = string[][];

const COLUMNAS = {
  cantidad: /^(cant(idad)?|cantidades|qty|pzas?|piezas)\b/,
  unidad: /^(unidad(es)?|u\.? ?m\.?|um|medida)\b/,
  concepto: /^(concepto|descripcion|producto|articulo|equipo|servicio|material)\b/,
  modelo: /^(modelo|clave|sku|codigo|no\.? de parte|numero de parte)\b/,
  marca: /^marca\b/,
  precio: /^(precio( unitario| lista)?|p\.? ?u\.?|unitario|costo( unitario)?|p\. unit)/,
} as const;
type Columna = keyof typeof COLUMNAS;
const ORDEN: Columna[] = ["cantidad", "unidad", "concepto", "modelo", "marca", "precio"];

const normal = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** Dónde está cada columna según el encabezado. Hace falta al menos el concepto y la cantidad. */
export function columnasDe(fila: readonly string[]): Partial<Record<Columna, number>> | null {
  const donde: Partial<Record<Columna, number>> = {};
  fila.forEach((celda, i) => {
    const texto = normal(celda);
    if (!texto || texto.length > 40) return;
    const cual = ORDEN.find((c) => donde[c] == null && COLUMNAS[c].test(texto));
    if (cual) donde[cual] = i;
  });
  return donde.concepto != null && donde.cantidad != null ? donde : null;
}

/** La lista, un renglón por fila y las columnas con tabulador. Vacía si la hoja no trae nada. */
export function textoDeTabla(tabla: Tabla): string {
  const filas = tabla.map((f) => f.map((c) => c.replace(/\s+/g, " ").trim())).filter((f) => f.some(Boolean));
  const i = filas.findIndex((f) => columnasDe(f) !== null);
  if (i < 0) return filas.map((f) => f.filter(Boolean).join("\t")).join("\n");
  const donde = columnasDe(filas[i]!)!;
  return filas
    .slice(i + 1)
    .filter((f) => f[donde.concepto!])
    .map((f) => ORDEN.map((c) => (donde[c] == null ? "" : (f[donde[c]!] ?? ""))).filter(Boolean).join("\t"))
    .join("\n");
}

/** Celdas de un CSV, con comillas y coma o punto y coma. */
export function tablaDeCsv(texto: string): Tabla {
  const separador = (texto.split("\n")[0]?.match(/;/g)?.length ?? 0) > (texto.split("\n")[0]?.match(/,/g)?.length ?? 0) ? ";" : ",";
  const filas: Tabla = [[]];
  let celda = "";
  let entreComillas = false;
  const cerrar = () => {
    filas.at(-1)!.push(celda);
    celda = "";
  };
  for (let i = 0; i < texto.length; i += 1) {
    const c = texto[i]!;
    if (entreComillas) {
      if (c !== '"') celda += c;
      else if (texto[i + 1] === '"') {
        celda += '"';
        i += 1;
      } else entreComillas = false;
    } else if (c === '"') entreComillas = true;
    else if (c === separador) cerrar();
    else if (c === "\n") {
      cerrar();
      filas.push([]);
    } else if (c !== "\r") celda += c;
  }
  cerrar();
  return filas;
}

async function tablaDeXlsx(archivo: File): Promise<Tabla> {
  const ExcelJS = (await import("exceljs")).default;
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(await archivo.arrayBuffer());
  // La primera hoja con algo escrito: muchos libros traen una portada vacía.
  for (const hoja of libro.worksheets) {
    const tabla: Tabla = [];
    hoja.eachRow((fila) => {
      const celdas: string[] = [];
      fila.eachCell({ includeEmpty: true }, (celda) => {
        // Una celda combinada repite su texto en todas: solo cuenta la primera.
        celdas.push(celda.isMerged && celda.master !== celda ? "" : textoDeCelda(celda.text));
      });
      tabla.push(celdas);
    });
    if (tabla.some((f) => f.filter(Boolean).length >= 2)) return tabla;
  }
  return [];
}

const textoDeCelda = (texto: unknown) => (typeof texto === "string" ? texto : texto == null ? "" : String(texto)).replace("[object Object]", "");

/** Lee `.xlsx` o `.csv`. Un archivo que no es una hoja de cálculo se dice claro. */
export async function textoDeExcel(archivo: File): Promise<string> {
  const nombre = archivo.name.toLowerCase();
  if (nombre.endsWith(".xls")) throw new Error("Ese archivo es del Excel viejo (.xls): guárdalo como .xlsx y vuelve a elegirlo.");
  let tabla: Tabla;
  try {
    tabla = nombre.endsWith(".csv") ? tablaDeCsv(await archivo.text()) : await tablaDeXlsx(archivo);
  } catch {
    throw new Error("No se pudo leer el archivo. Tiene que ser un Excel (.xlsx) o un .csv.");
  }
  const texto = textoDeTabla(tabla);
  if (!texto) throw new Error("La hoja está vacía: no hay partidas que traer.");
  return texto;
}
