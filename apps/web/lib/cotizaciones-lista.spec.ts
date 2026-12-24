import { describe, expect, it } from "vitest";
import type { CotizacionRow } from "./cotizaciones-api";
import {
  agrupar,
  contarPorEstado,
  diasParaVencer,
  enPeriodo,
  esOrden,
  estaPendiente,
  filtrosPuestos,
  ganadasSinProyecto,
  largoDeMargen,
  montoCompacto,
  montoLimpio,
  montoSinCentavos,
  ordenar,
  pasaFiltros,
  pideAtencion,
  pistaDeMargen,
  responsablesDe,
  seguimientoDe,
  SIN_FILTROS,
  sumarImportes,
  textoDeMargen,
  tonoDeEstado,
  tonoDeMargen,
  vecinosEnLista,
} from "./cotizaciones-lista";

/** Viernes 4 de diciembre de 2026, 12:00 en México (UTC-6). */
const AHORA = new Date("2026-12-04T18:00:00.000Z");

function fila(extra: Partial<CotizacionRow> = {}): CotizacionRow {
  return {
    id: 1,
    folio: "NEX-LJ75100126-0001",
    clienteNombre: "Plaza Norte",
    segmento: "COMERCIAL",
    segmentoEtiqueta: "Comercial",
    estado: "BORRADOR",
    estadoEtiqueta: "Borrador",
    total: 1000,
    currency: "MXN",
    createdAt: "2026-12-02T18:00:00.000Z",
    updatedAt: "2026-12-02T18:00:00.000Z",
    intervinieron: [],
    ...extra,
  };
}

describe("tonoDeEstado", () => {
  it("cada estado real tiene su tono", () => {
    expect(tonoDeEstado("BORRADOR")).toBe("warn");
    expect(tonoDeEstado("ENVIADA")).toBe("info");
    expect(tonoDeEstado("APROBADA")).toBe("ok");
    expect(tonoDeEstado("RECHAZADA")).toBe("bad");
    expect(tonoDeEstado("VENCIDA")).toBe("neutral");
  });
});

describe("seguimientoDe: se calcula de las fechas reales de la fila", () => {
  it("un borrador dice que no ha salido; uno retomado, que no se ha reenviado", () => {
    expect(seguimientoDe(fila(), AHORA)).toMatchObject({ texto: "Sin enviar", aviso: false });
    expect(seguimientoDe(fila({ sentAt: "2026-11-20T18:00:00.000Z" }), AHORA).texto).toBe("Retomada, sin reenviar");
  });

  it("enviada: cuándo salió, en hora de México", () => {
    // 15:12 UTC = 09:12 en México
    expect(seguimientoDe(fila({ estado: "ENVIADA", sentAt: "2026-12-04T15:12:00.000Z" }), AHORA).texto).toBe("Enviada hoy 09:12");
    expect(seguimientoDe(fila({ estado: "ENVIADA", sentAt: "2026-12-03T16:00:00.000Z" }), AHORA).texto).toBe("Enviada ayer 10:00");
    expect(seguimientoDe(fila({ estado: "ENVIADA", sentAt: "2026-11-28T16:00:00.000Z" }), AHORA).texto).toBe("Enviada hace 6 días");
    expect(seguimientoDe(fila({ estado: "ENVIADA" }), AHORA).texto).toBe("Enviada");
  });

  it("enviada por vencer: «Vence en 2 días» en ámbar y con reloj", () => {
    const seg = seguimientoDe(fila({ estado: "ENVIADA", sentAt: "2026-12-01T16:00:00.000Z", validUntil: "2026-12-06T00:00:00.000Z" }), AHORA);
    expect(seg).toMatchObject({ texto: "Vence en 2 días", aviso: true, reloj: true });
  });

  it("la vigencia es un día de calendario: «válida hasta hoy» vence hoy, no ayer", () => {
    const base = { estado: "ENVIADA" as const, sentAt: "2026-12-01T16:00:00.000Z" };
    expect(seguimientoDe(fila({ ...base, validUntil: "2026-12-04T00:00:00.000Z" }), AHORA).texto).toBe("Vence hoy");
    expect(seguimientoDe(fila({ ...base, validUntil: "2026-12-05T00:00:00.000Z" }), AHORA).texto).toBe("Vence mañana");
    expect(seguimientoDe(fila({ ...base, validUntil: "2026-12-03T00:00:00.000Z" }), AHORA).texto).toBe("Su vigencia ya pasó");
    // Lejos: no hay aviso, solo cuándo salió.
    expect(seguimientoDe(fila({ ...base, validUntil: "2026-12-25T00:00:00.000Z" }), AHORA)).toMatchObject({ aviso: false, reloj: false });
  });

  it("ganada: la fecha, o lo que falta (el proyecto)", () => {
    const ganada = { estado: "APROBADA" as const, aceptadaAt: "2026-11-30T18:00:00.000Z" };
    expect(seguimientoDe(fila({ ...ganada, proyectoId: 9 }), AHORA)).toMatchObject({ texto: "Ganada el lunes 30 nov", aviso: false });
    const sinProyecto = seguimientoDe(fila({ ...ganada, proyectoId: null }), AHORA);
    expect(sinProyecto).toMatchObject({ texto: "Falta crear el proyecto", aviso: true });
    expect(sinProyecto.detalle).toBe("Ganada el lunes 30 nov");
    // Pasada la semana ya no lleva el día de la semana.
    expect(seguimientoDe(fila({ estado: "APROBADA", proyectoId: 9, aceptadaAt: "2026-11-20T18:00:00.000Z" }), AHORA).texto).toBe("Ganada el 20 nov");
  });

  it("perdida distingue la que salió de un borrador descartado; vencida dice cuándo venció", () => {
    const base = { estado: "RECHAZADA" as const, updatedAt: "2026-11-25T18:00:00.000Z" };
    expect(seguimientoDe(fila({ ...base, sentAt: "2026-11-20T18:00:00.000Z" }), AHORA).texto).toBe("Perdida el 25 nov");
    expect(seguimientoDe(fila(base), AHORA).texto).toBe("Descartada el 25 nov");
    expect(seguimientoDe(fila({ estado: "VENCIDA", validUntil: "2026-11-20T00:00:00.000Z" }), AHORA).texto).toBe("Venció el 20 nov");
  });
});

describe("pideAtencion: el filo ámbar", () => {
  it("enviada por vencer y ganada sin proyecto; nada más", () => {
    expect(pideAtencion(fila({ estado: "ENVIADA", validUntil: "2026-12-06T00:00:00.000Z" }), AHORA)).toBe(true);
    expect(pideAtencion(fila({ estado: "ENVIADA", validUntil: "2026-12-30T00:00:00.000Z" }), AHORA)).toBe(false);
    expect(pideAtencion(fila({ estado: "ENVIADA" }), AHORA)).toBe(false);
    expect(pideAtencion(fila({ estado: "APROBADA", proyectoId: null }), AHORA)).toBe(true);
    expect(pideAtencion(fila({ estado: "APROBADA", proyectoId: 3 }), AHORA)).toBe(false);
    expect(pideAtencion(fila({ estado: "BORRADOR" }), AHORA)).toBe(false);
  });

  it("diasParaVencer: sin vigencia no hay cuenta", () => {
    expect(diasParaVencer({ validUntil: null }, AHORA)).toBeNull();
    expect(diasParaVencer({ validUntil: "2026-12-09T00:00:00.000Z" }, AHORA)).toBe(5);
  });
});

describe("sumarImportes: solo si todas traen importe y comparten moneda", () => {
  it("suma pesos", () => {
    expect(sumarImportes([fila({ total: 100.1 }), fila({ total: 200.2 })])).toEqual({ total: 300.3, moneda: "MXN" });
  });
  it("sin filas, con una moneda distinta o con un importe que falta, no hay cifra", () => {
    expect(sumarImportes([])).toBeNull();
    expect(sumarImportes([fila({ total: 100 }), fila({ total: 5, currency: "USD" })])).toBeNull();
    expect(sumarImportes([fila({ total: 100 }), fila({ total: undefined as unknown as number })])).toBeNull();
    expect(sumarImportes([fila({ total: 100 }), fila({ total: Number.NaN })])).toBeNull();
  });
  it("una moneda vacía cuenta como pesos", () => {
    expect(sumarImportes([fila({ currency: null, total: 10 }), fila({ currency: "MXN", total: 5 })])).toEqual({ total: 15, moneda: "MXN" });
  });
});

describe("ganadasSinProyecto: el aviso de arriba", () => {
  it("cuenta y suma solo las ganadas que no tienen proyecto", () => {
    const r = ganadasSinProyecto([
      fila({ id: 1, estado: "ENVIADA", total: 100 }),
      fila({ id: 3, estado: "APROBADA", proyectoId: null, total: 30 }),
      fila({ id: 4, estado: "APROBADA", proyectoId: 8, total: 999 }),
    ]);
    expect(r).toEqual({ cuantas: 1, suma: { total: 30, moneda: "MXN" } });
  });
  it("sin ninguna, cuenta cero y sin suma", () => {
    expect(ganadasSinProyecto([fila()])).toEqual({ cuantas: 0, suma: null });
  });
});

describe("importes: cada lugar con el detalle que le toca", () => {
  it("en la tarjeta sin centavos; en el panel, los centavos solo si los hay", () => {
    expect(montoSinCentavos(486200.08)).toBe("$486,200");
    expect(montoLimpio(3950)).toBe("$3,950");
    expect(montoLimpio(89180.7)).toBe("$89,180.70");
  });
  it("en las cifras de arriba, corto", () => {
    expect(montoCompacto(2_400_000)).toBe("$2.4 M");
    expect(montoCompacto(486_200)).toBe("$486 mil");
    expect(montoCompacto(9_500)).toBe("$9,500");
    expect(montoCompacto(1_200_000, "USD")).toBe("USD 1.2 M");
  });
});

describe("margen contra la meta", () => {
  it("verde en la meta, ámbar debajo, rojo debajo del mínimo o a pérdida", () => {
    expect(tonoDeMargen(20, 20, 10)).toBe("ok");
    expect(tonoDeMargen(12.3, 20, 10)).toBe("aviso");
    expect(tonoDeMargen(9.9, 20, 10)).toBe("mal");
    expect(tonoDeMargen(5, 20, null)).toBe("aviso");
    expect(tonoDeMargen(-3, 20, null)).toBe("mal");
  });
  it("la barra no se sale: la meta va a dos tercios y lo demás se topa", () => {
    expect(largoDeMargen(20, 20)).toEqual({ barra: 67, meta: 67 });
    expect(largoDeMargen(80, 20)).toEqual({ barra: 100, meta: 67 });
    expect(largoDeMargen(-5, 20)).toEqual({ barra: 0, meta: 67 });
  });
  it("la pista dice qué lo baja, o qué falta para medirlo; con el margen en la meta no dice nada", () => {
    const flojo = { grupo: "MANO_OBRA", etiqueta: "Mano de obra", porcentaje: 0 };
    expect(textoDeMargen(12.34)).toBe("12.3 %");
    expect(pistaDeMargen({ porcentaje: 12, falta: 500, sinCosto: 0, flojo })).toBe("Lo que más lo baja es «Mano de obra»: va a costo.");
    expect(pistaDeMargen({ porcentaje: 12, falta: 500, sinCosto: 0, flojo: { ...flojo, porcentaje: -4 } })).toBe("Lo que más lo baja es «Mano de obra»: está 4 % debajo de su costo.");
    expect(pistaDeMargen({ porcentaje: 12, falta: 500, sinCosto: 0, flojo: { ...flojo, porcentaje: 6.5 } })).toBe("Lo que más lo baja es «Mano de obra»: deja 6.5 %.");
    expect(pistaDeMargen({ porcentaje: null, falta: null, sinCosto: 2, flojo: null })).toBe("Falta el costo de 2 partidas para saber cuánto deja.");
    expect(pistaDeMargen({ porcentaje: 25, falta: 0, sinCosto: 0, flojo })).toBeNull();
  });
});

describe("pendientes: lo que cuentan las cifras de arriba", () => {
  it("borrador viejo: sin tocar más días que el plazo", () => {
    expect(estaPendiente(fila({ updatedAt: "2026-11-01T18:00:00.000Z" }), "viejos", AHORA)).toBe(true);
    expect(estaPendiente(fila(), "viejos", AHORA)).toBe(false);
    expect(estaPendiente(fila({ estado: "ENVIADA", updatedAt: "2026-11-01T18:00:00.000Z" }), "viejos", AHORA)).toBe(false);
  });
  it("espera seguimiento: enviada hace los días del plazo o más; el plazo lo dice la API", () => {
    const enviada = fila({ estado: "ENVIADA", sentAt: "2026-12-01T17:00:00.000Z" });
    expect(estaPendiente(enviada, "seguimiento", AHORA)).toBe(true);
    expect(estaPendiente(enviada, "seguimiento", AHORA, { viejo: 15, seguimiento: 5 })).toBe(false);
    expect(estaPendiente(fila({ estado: "ENVIADA", sentAt: null }), "seguimiento", AHORA)).toBe(false);
    expect(pasaFiltros(enviada, { ...SIN_FILTROS, pendiente: "seguimiento" }, AHORA)).toBe(true);
    expect(pasaFiltros(fila(), { ...SIN_FILTROS, pendiente: "seguimiento" }, AHORA)).toBe(false);
  });
});

describe("filtros", () => {
  it("el periodo se cuenta en días de México", () => {
    const hoy = fila({ createdAt: "2026-12-04T10:00:00.000Z" });
    const hace10 = fila({ createdAt: "2026-11-24T18:00:00.000Z" });
    const delAnio = fila({ createdAt: "2026-02-01T18:00:00.000Z" });
    expect(enPeriodo(hoy, "7d", AHORA)).toBe(true);
    expect(enPeriodo(hace10, "7d", AHORA)).toBe(false);
    expect(enPeriodo(hace10, "30d", AHORA)).toBe(true);
    expect(enPeriodo(hace10, "mes", AHORA)).toBe(false);
    expect(enPeriodo(hoy, "mes", AHORA)).toBe(true);
    expect(enPeriodo(delAnio, "anio", AHORA)).toBe(true);
    expect(enPeriodo(delAnio, "30d", AHORA)).toBe(false);
    expect(enPeriodo(delAnio, null, AHORA)).toBe(true);
    // Sin fecha no se puede decir que está en el periodo.
    expect(enPeriodo(fila({ createdAt: null, issueDate: null }), "30d", AHORA)).toBe(false);
  });

  it("pasaFiltros combina tipo, periodo, responsable, proyecto y texto", () => {
    const luis = { id: 1, nombre: "Luis Joel Aguilar" };
    const ana = { id: 4, nombre: "Ana Karen Ruiz" };
    const a = fila({ id: 1, elaboro: luis, segmento: "OBRA" });
    const b = fila({ id: 2, elaboro: ana, clienteNombre: "Hotel Centro", projectName: "Renovación" });
    expect(pasaFiltros(a, { ...SIN_FILTROS, segmento: "OBRA" }, AHORA)).toBe(true);
    expect(pasaFiltros(b, { ...SIN_FILTROS, segmento: "OBRA" }, AHORA)).toBe(false);
    expect(pasaFiltros(a, { ...SIN_FILTROS, responsables: [4] }, AHORA)).toBe(false);
    expect(pasaFiltros(b, { ...SIN_FILTROS, responsables: [1, 4] }, AHORA)).toBe(true);
    expect(pasaFiltros(b, { ...SIN_FILTROS, q: "renovac" }, AHORA)).toBe(true);
    expect(pasaFiltros(b, { ...SIN_FILTROS, q: "ana ka" }, AHORA)).toBe(true);
    expect(pasaFiltros(b, { ...SIN_FILTROS, soloSinProyecto: true }, AHORA)).toBe(false);
    expect(pasaFiltros(fila({ estado: "APROBADA", proyectoId: null }), { ...SIN_FILTROS, soloSinProyecto: true }, AHORA)).toBe(true);
  });

  it("cuenta por estado y los filtros puestos", () => {
    const c = contarPorEstado([fila({ estado: "ENVIADA" }), fila({ estado: "ENVIADA" }), fila({ estado: "BORRADOR" })]);
    expect(c).toMatchObject({ ENVIADA: 2, BORRADOR: 1, APROBADA: 0 });
    expect(filtrosPuestos(SIN_FILTROS)).toBe(0);
    expect(filtrosPuestos({ ...SIN_FILTROS, q: "x", periodo: "30d", responsables: [1, 2] })).toBe(2);
  });

  it("los responsables salen de quienes elaboraron, sin repetir", () => {
    const luis = { id: 1, nombre: "Luis Joel Aguilar" };
    const ana = { id: 4, nombre: "Ana Karen Ruiz" };
    expect(responsablesDe([fila({ elaboro: luis }), fila({ elaboro: ana }), fila({ elaboro: luis }), fila({ elaboro: null })])).toEqual([ana, luis]);
  });
});

describe("agrupar y ordenar", () => {
  const filas = [
    fila({ id: 5, createdAt: "2026-12-03T18:00:00.000Z", total: 10, clienteNombre: "Zeta" }),
    fila({ id: 4, createdAt: "2026-12-01T18:00:00.000Z", total: 30, clienteNombre: "Alfa", estado: "ENVIADA" }),
    fila({ id: 3, createdAt: "2026-11-26T18:00:00.000Z", total: 20, clienteNombre: "Alfa", estado: "ENVIADA" }),
    fila({ id: 2, createdAt: "2026-11-10T18:00:00.000Z", total: 40, clienteNombre: "Beta", estado: "APROBADA" }),
  ];

  it("por semana: esta, la pasada y antes, cada una con su subtotal", () => {
    const g = agrupar(filas, "semana", AHORA);
    expect(g.map((x) => x.titulo)).toEqual(["Esta semana", "La semana pasada", "Antes"]);
    expect(g.map((x) => x.filas.length)).toEqual([2, 1, 1]);
    expect(g[0]!.suma).toEqual({ total: 40, moneda: "MXN" });
  });

  it("por cliente (alfabético) y por estado (en el orden del flujo)", () => {
    expect(agrupar(filas, "cliente", AHORA).map((x) => x.titulo)).toEqual(["Alfa", "Beta", "Zeta"]);
    expect(agrupar(filas, "estado", AHORA).map((x) => x.titulo)).toEqual(["Borrador", "Enviada", "Ganada"]);
  });

  it("sin agrupar deja un solo grupo sin título; sin filas, ninguno", () => {
    expect(agrupar(filas, "ninguna", AHORA)).toHaveLength(1);
    expect(agrupar(filas, "ninguna", AHORA)[0]!.titulo).toBe("");
    expect(agrupar([], "semana", AHORA)).toEqual([]);
  });

  it("ordena por monto o por las más recientes", () => {
    expect(ordenar(filas, "monto-desc").map((r) => r.id)).toEqual([2, 4, 3, 5]);
    expect(ordenar(filas, "monto-asc").map((r) => r.id)).toEqual([5, 3, 4, 2]);
    expect(ordenar(filas, "recientes").map((r) => r.id)).toEqual([5, 4, 3, 2]);
  });

  it("por margen: la de menor margen primero y las que no se pueden medir al final", () => {
    const conMargen = [fila({ id: 1, margen: null }), fila({ id: 2, margen: 24 }), fila({ id: 3, margen: -2 }), fila({ id: 4 })];
    expect(ordenar(conMargen, "margen-asc").map((r) => r.id)).toEqual([3, 2, 4, 1]);
    expect(esOrden("margen-asc")).toBe(true);
    expect(esOrden("folio")).toBe(false);
  });
});

describe("vecinosEnLista: «3 de 10»", () => {
  it("dice dónde está y quiénes son el anterior y el siguiente", () => {
    const orden = [10, 20, 30, 40];
    expect(vecinosEnLista(20, orden)).toEqual({ posicion: 2, total: 4, anterior: 10, siguiente: 30 });
    expect(vecinosEnLista(10, orden)).toMatchObject({ anterior: null, siguiente: 20 });
    expect(vecinosEnLista(40, orden)).toMatchObject({ anterior: 30, siguiente: null });
  });
  it("si no estaba en la lista que se vio, no se inventa la posición", () => {
    expect(vecinosEnLista(99, [1, 2])).toBeNull();
    expect(vecinosEnLista(1, [])).toBeNull();
  });
});
