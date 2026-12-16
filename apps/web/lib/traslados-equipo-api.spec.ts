import { describe, expect, it, vi } from "vitest";

const fetchMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/erp-api", () => ({ erpFetch: fetchMock }));

import { fetchTrasladosDeHoy, filtrarTraslados, lineaDeTiempo, pasaje, quePasaCon, type TrasladoEquipo } from "./traslados-equipo-api";

const fila = (over: Partial<TrasladoEquipo> = {}): TrasladoEquipo => ({
  activityId: 1,
  trayectoId: 1,
  persona: { id: 20, nombre: "Iván Camargo", avatarUrl: null },
  titulo: "Traslado a Clínica Santa Fe",
  destino: "Clínica Santa Fe",
  proyecto: "CCTV Clínica Santa Fe",
  cliente: null,
  tipo: "IDA",
  modo: "TRANSPORTE",
  estado: "en_ruta",
  // 10:10 y 10:42 hora de México.
  salioAt: "2026-12-16T16:10:00.000Z",
  llegoAt: null,
  llegadaEstimadaAt: "2026-12-16T16:42:00.000Z",
  estimadoMin: 32,
  minutos: 19,
  aTiempo: null,
  pasos: [],
  km: 7.4,
  pasaje: 8.5,
  desvioMaxM: null,
  ...over,
});

describe("fetchTrasladosDeHoy", () => {
  it("pide los traslados del equipo a la pizarra", async () => {
    fetchMock.mockResolvedValueOnce({ traslados: [] });
    await fetchTrasladosDeHoy("tok");
    expect(fetchMock).toHaveBeenCalledWith("me/board/traslados", "tok");
  });
});

describe("pasaje", () => {
  it("con centavos, como el boleto", () => {
    expect(pasaje(8.5)).toMatch(/^\$8\.50$/);
    expect(pasaje(34)).toMatch(/^\$34\.00$/);
  });
});

describe("lineaDeTiempo", () => {
  it("en camión: cómo va, a qué hora salió y cuándo llega", () => {
    expect(lineaDeTiempo(fila())).toBe("Camión · salió 10:10 · llega 10:42");
  });

  it("en auto y ya llegó antes de lo calculado", () => {
    expect(
      lineaDeTiempo(
        fila({
          modo: "AUTO",
          estado: "llego",
          llegoAt: "2026-12-16T15:58:00.000Z",
          salioAt: "2026-12-16T15:30:00.000Z",
          llegadaEstimadaAt: "2026-12-16T16:02:00.000Z",
        }),
      ),
    ).toBe("En auto · llegó 9:58 · 4 min antes");
  });

  it("llegó tarde: dice por cuánto", () => {
    expect(lineaDeTiempo(fila({ estado: "llego", llegoAt: "2026-12-16T16:50:00.000Z" }))).toBe("Camión · llegó 10:50 · 8 min tarde");
  });

  it("aún no sale: solo lo que se sabe", () => {
    expect(lineaDeTiempo(fila({ estado: "por_salir", modo: null, salioAt: null, llegadaEstimadaAt: null }))).toBe("Aún no sale");
  });
});

describe("quePasaCon", () => {
  it("fuera de ruta dice qué tan lejos y que ya se le avisó", () => {
    expect(quePasaCon(fila({ estado: "fuera_de_ruta", desvioMaxM: 420 }))).toBe("Se salió hasta 420 m de la ruta. Ya le avisamos en su teléfono.");
    expect(quePasaCon(fila({ estado: "fuera_de_ruta", desvioMaxM: 1500 }))).toBe("Se salió hasta 1.5 km de la ruta. Ya le avisamos en su teléfono.");
  });

  it("el pasaje va al proyecto y entra como viático de la persona", () => {
    expect(quePasaCon(fila())).toBe("$8.50 al proyecto CCTV Clínica Santa Fe. Entra como viático de Iván: lo confirma al llegar.");
  });

  it("de un servicio, al cliente; en auto, nada que cobrar", () => {
    expect(quePasaCon(fila({ proyecto: null, cliente: "TaskUs" }))).toBe("$8.50 al servicio de TaskUs. Entra como viático de Iván: lo confirma al llegar.");
    expect(quePasaCon(fila({ modo: "AUTO", pasaje: null }))).toBeNull();
  });
});

describe("filtrarTraslados", () => {
  const lista = [
    fila({ activityId: 1 }),
    fila({ activityId: 2, estado: "fuera_de_ruta" }),
    fila({ activityId: 3, estado: "llego" }),
    fila({ activityId: 4, estado: "termino" }),
  ];

  it("«Llegaron» junta los que llegaron y los que ya terminaron", () => {
    expect(filtrarTraslados(lista, "llegaron").map((t) => t.activityId)).toEqual([3, 4]);
  });

  it("los demás filtros son su estado; «todos» no quita nada", () => {
    expect(filtrarTraslados(lista, "fuera_de_ruta").map((t) => t.activityId)).toEqual([2]);
    expect(filtrarTraslados(lista, "todos")).toHaveLength(4);
  });
});
