import { afterEach, describe, expect, it, vi } from "vitest";

const { erpFetch } = vi.hoisted(() => ({ erpFetch: vi.fn() }));
vi.mock("@/lib/erp-api", async (real) => ({ ...(await real<typeof import("@/lib/erp-api")>()), erpFetch }));

import { abrirIncidencia, cuandoFue, enLista, momento, moverMes, nombreDelMes, nombreDeTipo, porPasarANomina, seDecide } from "./incidencias-rh";

afterEach(() => vi.clearAllMocks());

describe("cómo se lee una incidencia", () => {
  it("el día: hoy, ayer, el de este mes y el de otro", () => {
    const hoy = "2026-12-24";
    expect(["2026-12-24", "2026-12-23", "2026-12-14", "2026-11-14", "2025-12-30"].map((d) => cuandoFue(d, hoy))).toEqual(["Hoy", "Ayer", "Lun 14", "Sáb 14 nov", "Mar 30 dic 2025"]);
    // El instante se lee en la hora de México aunque en UTC ya sea otro día.
    expect(momento("2026-12-24T04:05:00Z", hoy)).toBe("Ayer 22:05");
  });

  it("los meses cruzan de año", () => {
    expect([moverMes("2026-01", -1), moverMes("2026-12", 1)]).toEqual(["2025-12", "2027-01"]);
    expect([nombreDelMes("2026-12", "2026-12-24"), nombreDelMes("2025-12", "2026-12-24")]).toEqual(["Diciembre", "Diciembre 2025"]);
  });

  it("quiénes la ven", () => {
    expect([enLista(["Ana"]), enLista(["Ana", "tú"]), enLista(["Ana", "David", "Israel"])]).toEqual(["Ana", "Ana y tú", "Ana, David e Israel"]);
  });

  it("un tipo que no está en la lista también se lee; lo de nómina no se «decide»", () => {
    expect(nombreDeTipo("LLEGADA_TARDE")).toBe("Llegada tarde");
    expect([seDecide("RETARDO"), seDecide("PRESTAMO")]).toEqual([true, false]);
  });
});

describe("lo que se pide al servidor", () => {
  it("la persona y su jefe abren por su ruta; Recursos Humanos, por la suya", async () => {
    erpFetch.mockResolvedValue({});
    await abrirIncidencia("t", 7, "propias");
    await abrirIncidencia("t", 7, "rh");
    expect(erpFetch.mock.calls.map((c) => c[0])).toEqual(["me/incidencias/7", "hr/incidencias/7"]);
  });

  it("a la nómina pasa solo lo que tiene monto y sigue sin pasar", async () => {
    const f = (id: number, d: object) => ({ id, tipo: "PRESTAMO", concepto: "Préstamo", estado: "REGISTRADA", decision: "SOLO_REGISTRO", monto: "500.00", user: { nombre: "Ana" }, ...d });
    erpFetch.mockResolvedValue([f(1, {}), f(2, { estado: "APLICADA" }), f(3, { monto: null }), f(4, { tipo: "BONO" }), f(5, { decision: null })]);
    expect(await porPasarANomina("t", "2026-12-14")).toEqual([{ id: 1, persona: "Ana", concepto: "Préstamo", tipo: "PRESTAMO", monto: 500 }]);
  });
});
