import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { vistaPreviaDeExcel } from "./excel-vista-previa";

async function libro(filas: unknown[][]): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Datos");
  filas.forEach((f) => ws.addRow(f));
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

describe("vistaPreviaDeExcel", () => {
  it("devuelve encabezados y filas con sus valores", async () => {
    const v = await vistaPreviaDeExcel(await libro([["Nombre", "Monto", "Pagado"], ["Ana", 1250.5, true], ["Luis", 0, false]]), 10, 8);
    expect(v.encabezados).toEqual(["Nombre", "Monto", "Pagado"]);
    expect(v.filas).toEqual([["Ana", 1250.5, true], ["Luis", 0, false]]);
  });

  it("corta en el máximo de filas y de columnas", async () => {
    const filas = [["a", "b", "c"], ...Array.from({ length: 30 }, (_, i) => [i, i + 1, i + 2])];
    const v = await vistaPreviaDeExcel(await libro(filas), 10, 2);
    expect(v.encabezados).toEqual(["a", "b"]);
    expect(v.filas).toHaveLength(10);
    expect(v.filas[9]).toEqual([9, 10]);
  });

  it("una celda vacía en medio conserva su lugar", async () => {
    const v = await vistaPreviaDeExcel(await libro([["a", "b", "c"], ["x", null, "z"]]), 10, 8);
    expect(v.filas[0]).toEqual(["x", undefined, "z"]);
  });

  it("un libro sin datos da vista vacía", async () => {
    expect(await vistaPreviaDeExcel(await libro([]), 10, 8)).toEqual({ encabezados: [], filas: [] });
  });
});
