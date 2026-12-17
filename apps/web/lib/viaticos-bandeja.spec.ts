import { describe, expect, it } from "vitest";
import { cifrasDeViaticos, filtroRapido, type ViaticoBandeja } from "./viaticos-bandeja";

const hoy = new Date("2026-12-16T18:00:00.000Z"); // 16-dic, mediodía en México

const v = (p: Partial<ViaticoBandeja> & { id: number }): ViaticoBandeja => ({ estatus: "Pendiente", montoSolicitado: 100, fechaSolicitud: "2026-12-16T15:00:00.000Z", ...p });

const lista: ViaticoBandeja[] = [
  v({ id: 1, montoSolicitado: 2400 }),
  v({ id: 2, montoSolicitado: 380 }),
  v({ id: 3, estatus: "Aprobado_Coordinador", montoSolicitado: 640 }),
  v({ id: 4, categoria: "TRANSPORTE", motivo: "Pasaje de ida a Tlaxcala: 2 camiones", montoSolicitado: 17 }),
  v({ id: 5, estatus: "Aprobado", montoSolicitado: 520 }),
  v({ id: 6, estatus: "Pagado", montoSolicitado: 900, montoComprobado: 880, comprobante: "/f/ticket.jpg", fechaSolicitud: "2026-12-02T15:00:00.000Z" }),
  v({ id: 7, estatus: "Pagado", montoSolicitado: 300, ticketEvidenciaUrl: "/f/t2.jpg", fechaSolicitud: "2026-11-28T15:00:00.000Z" }),
  v({ id: 8, estatus: "Rechazado", categoria: "TRANSPORTE", motivo: "Pasaje de regreso de X", montoSolicitado: 8.5 }),
];

describe("cifrasDeViaticos", () => {
  it("cuenta lo que espera tu visto bueno, lo que falta comprobar, lo comprobado del mes y los pasajes de hoy", () => {
    const c = cifrasDeViaticos(lista, { puedeAprobar: true, ahora: hoy });
    expect(c.esperan).toBe(3);
    expect(c.porComprobar).toBe(520);
    expect(c.comprobadoMes).toBe(880);
    expect(c.mes).toBe("diciembre");
    expect(c.pasajesHoy).toBe(17);
    expect(c.trasladosHoy).toBe(1);
  });

  it("quien no aprueba no tiene nada que le toque", () => {
    expect(cifrasDeViaticos(lista, { puedeAprobar: false, ahora: hoy }).esperan).toBe(0);
  });
});

describe("filtroRapido", () => {
  it("separa lo que te toca, lo que falta comprobar y lo comprobado", () => {
    const ids = (f: Parameters<typeof filtroRapido>[1]) => lista.filter((x) => filtroRapido(x, f, { puedeAprobar: true })).map((x) => x.id);
    expect(ids("te_tocan")).toEqual([1, 2, 4]);
    expect(ids("falta_comprobar")).toEqual([5]);
    expect(ids("comprobadas")).toEqual([6, 7]);
    expect(ids("todas")).toHaveLength(8);
  });
});
