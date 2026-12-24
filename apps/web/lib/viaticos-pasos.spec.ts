import { describe, expect, it } from "vitest";
import { PASOS, cargoDe, montoEnPaso, pasoInicial, pasosDe, resumenDePasos, teToca, teTocaEn, vistaDeEnlace, type QuienMira, type ViaticoPaso } from "./viaticos-pasos";

const v = (p: Partial<ViaticoPaso>): ViaticoPaso => ({ id: 1, estatus: "Pendiente", montoSolicitado: 1000, usuario: { id: 9 }, ...p });
const liz: QuienMira = { id: 2, puedeAutorizar: false, puedeDepositar: true, revisaTickets: true };
const tecnico: QuienMira = { id: 9, puedeAutorizar: false, puedeDepositar: false, revisaTickets: false };
const falta = { comprobacion: "FALTA" as const, faltaComprobar: 400, ticketsEnRevision: 1, enRevision: 200 };

describe("cada viático está en su paso", () => {
  it("sigue el orden autorizar, depositar, comprobar, revisar, cerrado", () => {
    expect(PASOS.map((p) => p.id)).toEqual(["autorizar", "depositar", "comprobar", "revisar", "cerrado"]);
    expect(pasosDe(v({}))).toEqual(["autorizar"]);
    expect(pasosDe(v({ estatus: "Aprobado_Coordinador" }))).toEqual(["autorizar"]);
    expect(pasosDe(v({ estatus: "Aprobado" }))).toEqual(["depositar"]);
    expect(pasosDe(v({ estatus: "Pagado" }))).toEqual(["comprobar"]);
    expect(pasosDe(v({ estatus: "Pagado", liquidacion: { comprobacion: "EN_REVISION" } }))).toEqual(["revisar"]);
    expect(pasosDe(v({ estatus: "Pagado", liquidacion: { comprobacion: "COMPLETA" } }))).toEqual(["cerrado"]);
    expect(pasosDe(v({ estatus: "Rechazado" }))).toEqual(["cerrado"]);
  });

  it("si faltan tickets y otros esperan revisión, sale en los dos: a cada quien le toca lo suyo", () => {
    const x = v({ estatus: "Pagado", liquidacion: falta });
    expect(pasosDe(x)).toEqual(["comprobar", "revisar"]);
    expect(teTocaEn(x, "comprobar", tecnico)).toBe(true);
    expect(teTocaEn(x, "revisar", tecnico)).toBe(false);
    expect(teTocaEn(x, "comprobar", liz)).toBe(false);
    expect(teTocaEn(x, "revisar", liz)).toBe(true);
    expect(montoEnPaso(x, "comprobar")).toBe(400);
    expect(montoEnPaso(x, "revisar")).toBe(200);
  });

  it("un ticket aprobado de más no esconde los que faltan revisar", () => {
    expect(pasosDe(v({ estatus: "Pagado", liquidacion: { comprobacion: "COMPLETA", ticketsSinConfirmar: 1 } }))).toEqual(["revisar"]);
  });
});

describe("a quién le toca", () => {
  it("firmar lo dice la API por viático, por encima del permiso general", () => {
    expect(teToca(v({ puedeDecidir: { aprobar: true } }), tecnico)).toBe(true);
    expect(teToca(v({ puedeDecidir: { aprobar: false } }), { ...liz, puedeAutorizar: true })).toBe(false);
    expect(teToca(v({}), { ...liz, puedeAutorizar: true })).toBe(true);
  });
  it("nadie revisa sus propios tickets", () => {
    expect(teToca(v({ usuario: { id: 2 }, estatus: "Pagado", liquidacion: { comprobacion: "EN_REVISION" } }), liz)).toBe(false);
  });
  it("la pantalla abre en el primer paso que espera a quien mira", () => {
    const lista = [v({}), v({ id: 2, estatus: "Aprobado", montoAprobado: 800 }), v({ id: 3, estatus: "Aprobado", montoAprobado: 900, porDepositar: 100 })];
    const pasos = resumenDePasos(lista, liz);
    expect(pasos[1]).toMatchObject({ cuantos: 2, monto: 900, teTocan: 2 });
    expect(pasoInicial(pasos)).toBe("depositar");
    expect(pasoInicial(resumenDePasos(lista, tecnico))).toBeNull();
  });
});

describe("a qué se carga", () => {
  it("lo dice la API; con una anterior, el proyecto o la actividad", () => {
    expect(cargoDe(v({ cargo: { destino: "SERVICIO", nombre: "Tekserve" } }))).toEqual({ destino: "SERVICIO", nombre: "Tekserve" });
    expect(cargoDe({ ...v({}), project: { name: "IPADE" } })).toEqual({ destino: "PROYECTO", nombre: "IPADE" });
    expect(cargoDe(v({}))).toEqual({ destino: "OPERATIVO", nombre: "Operativo" });
  });
});

describe("los enlaces que ya se mandaron siguen sirviendo", () => {
  it.each([
    [null, "tickets", null, { vista: "solicitudes", paso: "revisar" }],
    [null, "por-facturar", null, { vista: "facturar" }],
    [null, "reporte", null, { vista: "reportes" }],
    ["analytics", null, null, { vista: "reportes" }],
    ["todos", null, null, { vista: "solicitudes", paso: null }],
    [null, null, "comprobar", { vista: "solicitudes", paso: "comprobar" }],
    [null, null, null, { vista: "solicitudes" }],
  ])("tab=%s vista=%s paso=%s", (tab, vista, paso, espera) => {
    expect(vistaDeEnlace(tab, vista, paso)).toEqual(espera);
  });
});
