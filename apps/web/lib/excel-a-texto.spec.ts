import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { columnasDe, tablaDeCsv, textoDeExcel, textoDeTabla } from "./excel-a-texto";

describe("de un Excel a la lista de partidas", () => {
  it("con encabezados, el número de renglón no se confunde con la cantidad", () => {
    const tabla = [
      ["Cotización IPADE"],
      ["No.", "Descripción", "Modelo", "Unidad", "Cantidad", "Precio unitario", "Importe"],
      ["1", "Cámara bala 4 MP", "DS-2CD1043", "Pieza", "10", "3950", "39500"],
      ["2", "NVR 16 canales", "", "Pieza", "1", "21800", "21800"],
      ["", "", "", "", "", "Total", "61300"],
    ];
    expect(textoDeTabla(tabla)).toBe("10\tPieza\tCámara bala 4 MP\tDS-2CD1043\t3950\n1\tPieza\tNVR 16 canales\t21800");
  });

  it("sin encabezados manda las celdas como están", () => {
    expect(textoDeTabla([["6", "Pieza", "Laptop", "23600"], ["", ""], ["2", "", "Mouse"]])).toBe("6\tPieza\tLaptop\t23600\n2\tMouse");
  });

  it("para reconocer el encabezado hacen falta concepto y cantidad", () => {
    expect(columnasDe(["Cant.", "Concepto", "P.U."])).toEqual({ cantidad: 0, concepto: 1, precio: 2 });
    expect(columnasDe(["Concepto", "Precio"])).toBeNull();
  });

  it("CSV con comillas y con punto y coma", () => {
    expect(tablaDeCsv('Cantidad,Concepto\r\n2,"Cable UTP, cat 6"')).toEqual([["Cantidad", "Concepto"], ["2", "Cable UTP, cat 6"]]);
    expect(tablaDeCsv("Cantidad;Concepto\n2;Cable")).toEqual([["Cantidad", "Concepto"], ["2", "Cable"]]);
  });

  it("lee un .xlsx de verdad: salta la portada vacía y toma el resultado de las fórmulas", async () => {
    const libro = new ExcelJS.Workbook();
    libro.addWorksheet("Portada");
    const hoja = libro.addWorksheet("Partidas");
    hoja.addRow(["Cantidad", "Concepto", "Precio"]);
    hoja.addRow([10, "Cámara bala", { formula: "3000+950", result: 3950 }]);
    const datos = (await libro.xlsx.writeBuffer()) as ArrayBuffer;
    const archivo = { name: "lista.xlsx", arrayBuffer: async () => datos } as unknown as File;
    expect(await textoDeExcel(archivo)).toBe("10\tCámara bala\t3950");
  });

  it("lo que no es una hoja de cálculo se dice claro", async () => {
    const roto = { name: "foto.xlsx", arrayBuffer: async () => new ArrayBuffer(4) } as unknown as File;
    await expect(textoDeExcel(roto)).rejects.toThrow("Tiene que ser un Excel (.xlsx)");
    await expect(textoDeExcel({ name: "viejo.xls" } as File)).rejects.toThrow("guárdalo como .xlsx");
    await expect(textoDeExcel({ name: "vacio.csv", text: async () => "\n\n" } as unknown as File)).rejects.toThrow("La hoja está vacía");
  });
});
