import { describe, expect, it } from "vitest";
import type { FilaVehiculo } from "@/lib/gastos-panel-api";
import type { AsignacionHistorial, FotoChecklist } from "@/lib/vehiculos-api";
import { avisoDeApartado, atajosDeExtension, buscarVehiculos, casillasDeFotos, contarVehiculos, estadoDeVehiculo, fechasSugeridas, ordenarVehiculos, pedidaPorOtro, periodoDe, regresoSugerido, viajeDeLaFicha } from "./vehiculos-prestamos";

const fila = (o: Partial<FilaVehiculo> = {}): FilaVehiculo => ({
  id: 1, nombre: "Camioneta 1", placas: "TXB-07-15", modelo: "Toyota Hilux", estado: "DISPONIBLE", conQuien: null, destino: null, destinoNombre: null,
  prestamoId: null, desde: null, hasta: null, atrasado: false, revision: null, extension: null, kmActual: null, porKm: null, ...o,
});
const TALLER = { motivo: "Frenos", incidenciaId: 4 };
const foto = (slot: string): FotoChecklist => ({ slot, url: `/${slot}.jpg`, capturedAt: "2026-12-16T13:40:00Z", lat: null, lng: null });
const viaje = (o: Partial<AsignacionHistorial>): AsignacionHistorial => ({
  id: 1, origen: "solicitud", conductor: null, actividad: null, inicio: null, fin: null, odometroInicio: null, odometroFin: null, kmRecorridos: null,
  combustibleInicioPct: null, combustibleFinPct: null, fotosSalida: [], fotosDevolucion: [], estatus: "En uso", ...o,
});
/** Miércoles 16 de diciembre, 10 de la mañana en México. */
const AHORA = new Date("2026-12-16T16:00:00Z");

describe("vehículos: qué se dice de cada unidad", () => {
  it("una en el taller no cuenta como disponible, y si además va prestada manda quién la trae", () => {
    expect(estadoDeVehiculo(fila({ revision: TALLER })).texto).toBe("En revisión");
    expect(estadoDeVehiculo(fila({ revision: TALLER, estado: "PRESTADO" })).texto).toBe("Prestado");
    expect(estadoDeVehiculo(fila({ estado: "PRESTADO", atrasado: true }))).toEqual({ tono: "danger", texto: "Va tarde" });
    const n = contarVehiculos({ vehiculos: [fila(), fila({ id: 2, revision: TALLER }), fila({ id: 3, estado: "APARTADO" }), fila({ id: 4, estado: "INACTIVO" })], solicitudes: [] });
    expect(n).toEqual({ todos: 3, disponibles: 1, prestados: 1, revision: 1, desactivados: 1 });
  });

  it("arriba lo que va tarde y lo que pide más tiempo", () => {
    const orden = ordenarVehiculos([
      fila({ id: 1 }),
      fila({ id: 2, estado: "PRESTADO" }),
      fila({ id: 3, estado: "PRESTADO", extension: { hasta: "2026-12-18T00:00:00Z", motivo: null } }),
      fila({ id: 4, estado: "PRESTADO", atrasado: true }),
    ]);
    expect(orden.map((v) => v.id)).toEqual([4, 3, 2, 1]);
  });

  it("busca sin acentos por nombre, placas o quién la trae", () => {
    const filas = [fila(), fila({ id: 2, nombre: "Sedán", placas: null, conQuien: { id: 9, nombre: "José Peña" } })];
    expect(buscarVehiculos(filas, "sedan").map((v) => v.id)).toEqual([2]);
    expect(buscarVehiculos(filas, "txb").map((v) => v.id)).toEqual([1]);
    expect(buscarVehiculos(filas, "pena").map((v) => v.id)).toEqual([2]);
  });
});

describe("vehículos: fechas", () => {
  it("dice el periodo en corto, en hora de México", () => {
    expect(periodoDe("2026-12-17T13:00:00Z", "2026-12-18T00:00:00Z", AHORA)).toBe("mañana, de 7:00 a.m. a 6:00 p.m.");
    expect(periodoDe("2026-12-16T13:00:00Z", "2026-12-19T00:00:00Z", AHORA)).toBe("de hoy, 7:00 a.m. a vie 18 dic, 6:00 p.m.");
    expect(periodoDe(null, null, AHORA)).toBe("sin fecha");
  });

  it("sugiere un regreso que todavía no pasa", () => {
    expect(regresoSugerido(new Date(2026, 11, 16, 9, 0))).toBe("2026-12-16T18:00");
    expect(regresoSugerido(new Date(2026, 11, 16, 17, 30))).toBe("2026-12-17T18:00");
    const noche = new Date(2026, 11, 16, 20, 10);
    expect(fechasSugeridas(new Date(2026, 11, 16, 22, 50).toISOString(), noche)).toEqual({ sale: "2026-12-16T20:30", regresa: "2026-12-16T23:00" });
    expect(fechasSugeridas(new Date(2026, 11, 16, 20, 30).toISOString(), noche)).toEqual({ sale: "2026-12-17T09:00", regresa: "2026-12-17T18:00" });
    expect(fechasSugeridas(null, new Date(2026, 11, 16, 1, 10))).toEqual({ sale: "2026-12-16T09:00", regresa: "2026-12-16T18:00" });
    expect(fechasSugeridas(new Date(2026, 11, 16, 14, 0).toISOString(), new Date(2026, 11, 16, 9, 0)).regresa).toBe("2026-12-16T18:00");
  });

  it("los atajos parten del regreso acordado, o de ahora si ya se pasó", () => {
    const ahora = new Date(2026, 11, 16, 10, 0);
    expect(atajosDeExtension(new Date(2026, 11, 16, 18, 0).toISOString(), ahora)[0]!.valor).toBe("2026-12-16T21:00");
    expect(atajosDeExtension(new Date(2026, 11, 15, 18, 0).toISOString(), ahora)[1]!.valor).toBe("2026-12-17T10:00");
  });
});

describe("vehículos: fotos del viaje", () => {
  it("al regreso enseña los huecos de lo mismo que se tomó al salir", () => {
    const salida = [foto("tablero"), foto("frontal")];
    expect(casillasDeFotos([], salida).map((c) => [c.etiqueta, Boolean(c.foto)])).toEqual([["Frente", false], ["Tablero", false]]);
    expect(casillasDeFotos([])).toHaveLength(7);
    expect(casillasDeFotos([foto("vuelta-2"), foto("vuelta-1")]).map((c) => c.etiqueta)).toEqual(["Frente", "Frente derecho"]);
  });

  it("si nadie lo trae, enseña el último viaje que terminó", () => {
    const h = [viaje({ id: 7, estatus: "Pendiente" }), viaje({ id: 5, estatus: "Devuelto", fin: "2026-12-10T00:00:00Z" }), viaje({ id: 6, estatus: "Devuelto", fin: "2026-12-12T00:00:00Z" })];
    expect(viajeDeLaFicha(fila(), h)).toMatchObject({ actual: false, viaje: { id: 6 } });
    expect(viajeDeLaFicha(fila({ estado: "PRESTADO", prestamoId: 7 }), h)).toMatchObject({ actual: true, viaje: { id: 7 } });
  });
});

describe("pedidaPorOtro", () => {
  it("dice para cuándo la pidió otra persona; sin fechas o ya pasada, nada", () => {
    const v = { pedidaPorOtro: true, pedidaDesde: "2026-12-17T13:00:00Z", pedidaHasta: "2026-12-18T00:00:00Z" };
    expect(pedidaPorOtro(v, AHORA)).toBe(`Otra persona la pidió: ${periodoDe(v.pedidaDesde, v.pedidaHasta, AHORA)} · sin autorizar`);
    expect(pedidaPorOtro({ ...v, pedidaPor: "Pablo Nieto", pedidaFirmada: true }, AHORA)).toBe(`Pablo Nieto la pidió: ${periodoDe(v.pedidaDesde, v.pedidaHasta, AHORA)} · falta la firma final`);
    expect(pedidaPorOtro({ ...v, pedidaPorOtro: false }, AHORA)).toBeNull();
    expect(pedidaPorOtro({ pedidaPorOtro: true }, AHORA)).toBeNull();
    expect(pedidaPorOtro({ ...v, pedidaDesde: "2026-12-10T13:00:00Z", pedidaHasta: "2026-12-10T20:00:00Z" }, AHORA)).toBeNull();
  });
});

describe("avisoDeApartado", () => {
  const v = { nombre: "Frontier", apartadoDesde: "2099-12-24T22:00:00.000Z", apartadoHasta: "2099-12-25T02:00:00.000Z" };
  it("avisa solo si las fechas se enciman", () => {
    expect(avisoDeApartado(v, "2099-12-24T23:00:00.000Z", "2099-12-25T00:00:00.000Z")).toMatch(/^Frontier está apartado .*, de .* a .* Mueve las fechas o elige otro\.$/);
    expect(avisoDeApartado(v, "2099-12-24T19:00:00.000Z", "2099-12-24T21:00:00.000Z")).toBeNull();
    expect(avisoDeApartado(v, "2099-12-25T14:00:00.000Z", "2099-12-25T20:00:00.000Z")).toBeNull();
    expect(avisoDeApartado({ ...v, apartadoDesde: null }, "2099-12-24T23:00:00.000Z", "")).toBeNull();
  });
});
