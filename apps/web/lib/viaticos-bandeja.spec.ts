import { describe, expect, it } from "vitest";
import { cadenaDeViatico } from "./viatico-cadena";
import { cifrasDeViaticos, comprobacionDe, filtroRapido, ticketsPorRevisar, type ViaticoBandeja } from "./viaticos-bandeja";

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

/** Liz, 22-12-2026: los tickets ya estaban subidos (y hasta aprobados) y la lista seguía en «Falta comprobar». */
describe("la comprobación la dicen los tickets, no la foto suelta", () => {
  const pagado = (id: number, liquidacion: ViaticoBandeja["liquidacion"], mas: Partial<ViaticoBandeja> = {}) =>
    v({ id, estatus: "Pagado", montoSolicitado: 640, liquidacion, ...mas });
  const enRevision = pagado(1, { comprobacion: "EN_REVISION", faltaComprobar: 0, ticketsEnRevision: 1, ticketsSinConfirmar: 2 });
  const completa = pagado(2, { comprobacion: "COMPLETA", faltaComprobar: 0, ticketsEnRevision: 0 });
  const parcial = pagado(3, { comprobacion: "FALTA", faltaComprobar: 140, ticketsEnRevision: 1 });
  const donde = (x: ViaticoBandeja) =>
    (["por_revisar", "falta_comprobar", "comprobadas"] as const).filter((f) => filtroRapido(x, f, { puedeAprobar: true }));

  it("cada uno sale donde toca", () => {
    expect(donde(enRevision)).toEqual(["por_revisar"]);
    expect(donde(completa)).toEqual(["comprobadas"]);
    expect(donde(parcial)).toEqual(["por_revisar", "falta_comprobar"]);
    expect(ticketsPorRevisar(enRevision)).toBe(3);
  });

  it("solo suma lo que de verdad falta subir", () => {
    expect(cifrasDeViaticos([enRevision, completa, parcial], { puedeAprobar: true, ahora: hoy }).porComprobar).toBe(140);
  });

  it("un viático de antes, con su foto y sin tickets, sigue comprobado", () => {
    expect(comprobacionDe(pagado(4, { comprobacion: "FALTA", faltaComprobar: 640 }, { ticketEvidenciaUrl: "/f.jpg" }))).toBe("COMPLETA");
  });

  it("la cadena termina cuando lo aprobado cubre lo entregado", () => {
    const paso = (x: ViaticoBandeja) => cadenaDeViatico(x).at(-1)!.estado;
    expect([paso(completa), paso(enRevision)]).toEqual(["hecho", "actual"]);
  });
});
