import { describe, expect, it } from "vitest";
import {
  borradorVacio,
  cuerpoDeAlta,
  erroresDelBorrador,
  erroresDelPaso,
  leerImporte,
  type BorradorProyecto,
} from "./proyecto-alta";

function borrador(cambios: Partial<BorradorProyecto> = {}): BorradorProyecto {
  return { ...borradorVacio("2026-09-17", "7"), title: "Instalación de cámaras Plaza Norte", clienteId: "12", projectType: "INSTALACION_CCTV", startDate: "2026-09-17", endDate: "2026-12-15", ...cambios };
}

describe("errores por paso", () => {
  it("datos: pide nombre y cliente", () => {
    const errores = erroresDelPaso("datos", borradorVacio("2026-09-17", "7"));
    expect(errores).toContain("Escribe el nombre del proyecto (al menos 3 letras).");
    expect(errores).toContain("Elige el cliente.");
    expect(erroresDelPaso("datos", borrador())).toEqual([]);
  });

  // Punto 3.9 (Adam, 13-12-2026): cada persona entra al proyecto con lo que va a hacer.
  it("equipo: a quien se suma hay que decirle qué hará; un renglón sin persona no cuenta", () => {
    const falta = "Di qué hará en el proyecto cada persona que sumaste al equipo (falta en 1).";
    expect(
      erroresDelPaso(
        "equipo",
        borrador({
          equipo: [
            { clave: "a", userId: "8", role: "INSTALADOR", notas: "Tira el cableado" },
            { clave: "b", userId: "9", role: "APOYO", notas: "  " },
            { clave: "c", userId: "", role: "APOYO", notas: "" },
          ],
        }),
      ),
    ).toEqual([falta]);
    expect(erroresDelPaso("equipo", borrador({ equipo: [{ clave: "a", userId: "8", role: "INSTALADOR", notas: "Tira el cableado" }] }))).toEqual([]);
    expect(erroresDelPaso("equipo", borrador())).toEqual([]);
  });

  it("datos: los sitios son un entero", () => {
    expect(erroresDelPaso("datos", borrador({ siteCount: "2.5" }))).toHaveLength(1);
    expect(erroresDelPaso("datos", borrador({ siteCount: "4" }))).toEqual([]);
  });

  it("fechas: el inicio y el responsable no son obligatorios; el fin no puede ir antes", () => {
    expect(erroresDelPaso("fechas", borrador({ startDate: "", endDate: "", responsableId: "" }))).toEqual([]);
    expect(erroresDelPaso("fechas", borrador({ startDate: "2026-09-20", endDate: "2026-09-10" }))).toEqual([
      "El fin planeado no puede ser antes del inicio.",
    ]);
  });

  it("fechas: el presupuesto acepta comas y rechaza letras", () => {
    expect(erroresDelPaso("fechas", borrador({ budget: "150,000.50" }))).toEqual([]);
    expect(erroresDelPaso("fechas", borrador({ budget: "mucho" }))).toHaveLength(1);
  });

  it("cronograma: una etapa necesita nombre de 3 letras; las vacías se ignoran", () => {
    const b = borrador({
      etapas: [
        { clave: "a", name: "Ok", plannedDate: "", responsableId: "" },
        { clave: "b", name: "", plannedDate: "", responsableId: "" },
      ],
    });
    expect(erroresDelPaso("cronograma", b)).toHaveLength(1);
  });

  it("cronograma: una etapa sin nombre pero con fecha no se pierde en silencio", () => {
    const b = borrador({ etapas: [{ clave: "a", name: "", plannedDate: "2026-10-01", responsableId: "" }] });
    expect(erroresDelPaso("cronograma", b)).toEqual(["Hay una etapa con fecha o responsable pero sin nombre."]);
  });

  it("el borrador completo junta los errores de todos los pasos", () => {
    expect(erroresDelBorrador(borrador())).toEqual([]);
    expect(erroresDelBorrador(borradorVacio("2026-09-17", ""))).toEqual([
      "Escribe el nombre del proyecto (al menos 3 letras).",
      "Elige el cliente.",
      "Elige el responsable del proyecto.",
      "Pon el inicio planeado.",
      "Pon el fin planeado.",
      "Describe el tipo de proyecto o elige otro tipo.",
    ]);
  });
});

describe("cuerpo del POST", () => {
  it("lee importes con separadores", () => {
    expect(leerImporte("")).toBeNull();
    expect(leerImporte("$ 1,250.5")).toBe(1250.5);
    expect(Number.isNaN(leerImporte("abc"))).toBe(true);
  });

  it("arma el alta completa y descarta renglones vacíos", () => {
    const cuerpo = cuerpoDeAlta(
      borrador({
        startDate: "2026-09-17",
        endDate: "2026-12-15",
        budget: "250,000",
        siteCount: "3",
        cotizacionId: "44",
        importarAlcance: true,
        etapas: [
          { clave: "1", name: " Levantamiento ", plannedDate: "2026-09-30", responsableId: "9" },
          { clave: "2", name: "  ", plannedDate: "", responsableId: "" },
        ],
        alcance: [
          { clave: "1", kind: "ENTREGABLE", titulo: "32 cámaras instaladas", detalle: "" },
          { clave: "2", kind: "EXCLUSION", titulo: "", detalle: "" },
        ],
        requerimientos: [{ clave: "1", titulo: "Anticipo recibido", responsableId: "", dueDate: "" }],
      }),
      501,
    );
    expect(cuerpo).toMatchObject({
      title: "Instalación de cámaras Plaza Norte",
      clientId: 501,
      responsableId: 7,
      startDate: "2026-09-17",
      endDate: "2026-12-15",
      budgetAmount: 250000,
      currency: "MXN",
      siteCount: 3,
      cotizacionId: 44,
      importarAlcanceDeCotizacion: true,
    });
    expect(cuerpo.milestones).toEqual([
      { name: "Levantamiento", plannedDate: "2026-09-30", responsableId: 9, orden: 0 },
    ]);
    expect(cuerpo.scopeItems).toEqual([{ kind: "ENTREGABLE", titulo: "32 cámaras instaladas", orden: 0 }]);
    expect(cuerpo.requirements).toEqual([
      { titulo: "Anticipo recibido", responsableId: null, dueDate: null, orden: 0 },
    ]);
  });

  it("sin cotización no manda la bandera de importar", () => {
    const cuerpo = cuerpoDeAlta(borrador({ cotizacionId: "", importarAlcance: true }), 1);
    expect(cuerpo).not.toHaveProperty("cotizacionId");
    expect(cuerpo).not.toHaveProperty("importarAlcanceDeCotizacion");
  });

  it("el equipo no repite al responsable ni a nadie dos veces", () => {
    const cuerpo = cuerpoDeAlta(
      borrador({
        equipo: [
          { clave: "a", userId: "7", role: "INGENIERO", notas: "" },
          { clave: "b", userId: "8", role: "INSTALADOR", notas: " turno noche " },
          { clave: "c", userId: "8", role: "APOYO", notas: "" },
          { clave: "d", userId: "", role: "APOYO", notas: "" },
        ],
      }),
      1,
    );
    expect(cuerpo.members).toEqual([{ userId: 8, role: "INSTALADOR", notas: "turno noche" }]);
  });
});
