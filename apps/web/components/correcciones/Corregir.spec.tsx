import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import Corregir from "./Corregir";
import { borradorDe, cuerpoDeCorreccion, diasParaCorregir, faltaEnCorreccion, hayAlgoQueCorregir, type Correcciones, type OpcionCorreccion } from "@/lib/correcciones-api";

vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: { id: 7, token: "jwt" } }) }));

const REABRIR: OpcionCorreccion = {
  clave: "reabrir-salida",
  titulo: "Reabrir mi jornada",
  detalle: "Se quita tu salida y sigues trabajando.",
  boton: "Reabrir",
  destructiva: false,
  modo: "pedir",
  aQuien: "Luis",
  pideMotivo: true,
  campos: [],
};
const HORA: OpcionCorreccion = {
  ...REABRIR,
  clave: "hora-salida",
  titulo: "Mi hora de salida está mal",
  boton: "Cambiar hora",
  campos: [{ clave: "hora", tipo: "hora", etiqueta: "Hora real de salida", obligatorio: true, valor: "18:02" }],
};
const NADA: Correcciones = { titulo: "Mi jornada de hoy", motivoMinimo: 10, opciones: [], solicitudes: [] };

function servidor(estado: Correcciones, alMandar: () => Response = () => Response.json({ estado: "pedida", mensaje: "Se lo pediste a Luis." })) {
  const f = vi.fn(async (_url: string, init?: RequestInit) => (init?.method === "POST" ? alMandar() : Response.json(estado)));
  vi.stubGlobal("fetch", f);
  return f;
}
const mandados = (f: ReturnType<typeof servidor>) => f.mock.calls.filter(([, i]) => i?.method === "POST");

afterEach(() => vi.unstubAllGlobals());

describe("reglas de Corregir", () => {
  it("la hora llega llena y viaja con el motivo recortado", () => {
    const b = borradorDe(HORA);
    expect(b.campos.hora).toBe("18:02");
    expect(cuerpoDeCorreccion(HORA, { ...b, motivo: "  salí más tarde  " })).toEqual({ clave: "hora-salida", motivo: "salí más tarde", hora: "18:02" });
  });
  it("dice qué falta: motivo corto y hora vacía", () => {
    expect(Object.keys(faltaEnCorreccion(HORA, { motivo: "corto", campos: { hora: "" } }, 10)).sort()).toEqual(["hora", "motivo"]);
    expect(faltaEnCorreccion({ ...REABRIR, pideMotivo: false }, { motivo: "", campos: {} }, 10)).toEqual({});
  });
  it("ofrece hoy y seis días atrás, aunque cambie el mes", () => {
    const dias = diasParaCorregir("2027-01-02");
    expect(dias.map((d) => d.valor)).toEqual(["2027-01-02", "2027-01-01", "2026-12-31", "2026-12-30", "2026-12-29", "2026-12-28", "2026-12-27"]);
    expect(dias[0].etiqueta).toBe("Hoy");
  });
  it("una petición ya aplicada no deja el botón puesto", () => {
    const s = { id: 1, clave: "x", titulo: "X", motivo: null, respuesta: null, creada: "" };
    expect(hayAlgoQueCorregir({ ...NADA, solicitudes: [{ ...s, estado: "aplicada" }] })).toBe(false);
    expect(hayAlgoQueCorregir({ ...NADA, solicitudes: [{ ...s, estado: "pendiente" }] })).toBe(true);
  });
});

describe("botón Corregir", () => {
  it("sin nada que corregir no sale", async () => {
    const f = servidor(NADA);
    render(<Corregir modulo="actividad" registro={5} />);
    await waitFor(() => expect(f).toHaveBeenCalled());
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("pide reabrir con motivo, una sola vez aunque se toque dos veces", async () => {
    const f = servidor({ ...NADA, opciones: [REABRIR] });
    const onHecho = vi.fn();
    render(<Corregir modulo="asistencia" registro="2026-12-24" onHecho={onHecho} />);
    await userEvent.click(await screen.findByRole("button", { name: "Corregir" }));
    await userEvent.click(screen.getByRole("button", { name: "Reabrir" }));
    expect(screen.getByText(/al menos 10 letras/)).toBeTruthy();
    expect(mandados(f)).toHaveLength(0);
    await userEvent.type(screen.getByRole("textbox"), "La cerré sin querer");
    await userEvent.dblClick(screen.getByRole("button", { name: "Reabrir" }));
    await waitFor(() => expect(onHecho).toHaveBeenCalledTimes(1));
    expect(mandados(f)).toHaveLength(1);
    expect(JSON.parse(String(mandados(f)[0][1]?.body))).toEqual({ clave: "reabrir-salida", motivo: "La cerré sin querer" });
  });

  it("si el servidor lo niega se lee su mensaje y lo escrito sigue ahí", async () => {
    servidor({ ...NADA, opciones: [REABRIR] }, () => Response.json({ message: "Alguien ya la reabrió." }, { status: 409 }));
    render(<Corregir modulo="asistencia" registro="2026-12-24" />);
    await userEvent.click(await screen.findByRole("button", { name: "Corregir" }));
    await userEvent.type(screen.getByRole("textbox"), "La cerré sin querer");
    await userEvent.click(screen.getByRole("button", { name: "Reabrir" }));
    expect(await screen.findByText(/Alguien ya la reabrió/)).toBeTruthy();
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("La cerré sin querer");
  });

  it("con varias opciones primero se elige y se puede volver", async () => {
    servidor({ ...NADA, opciones: [REABRIR, HORA] });
    render(<Corregir modulo="asistencia" registro="2026-12-24" />);
    await userEvent.click(await screen.findByRole("button", { name: "Corregir" }));
    await userEvent.click(await screen.findByRole("button", { name: /Mi hora de salida/ }));
    expect(screen.getByRole("button", { name: "Cambiar hora" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Atrás" }));
    expect(screen.getByRole("button", { name: /Reabrir mi jornada/ })).toBeTruthy();
  });

  it("con días pregunta por el que se elige", async () => {
    const f = servidor({ ...NADA, opciones: [REABRIR] });
    render(<Corregir modulo="comida" registro="2026-12-24" dias={diasParaCorregir("2026-12-24")} />);
    expect(f).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Corregir" }));
    await userEvent.selectOptions(await screen.findByRole("combobox"), "2026-12-22");
    await waitFor(() => expect(String(f.mock.calls.at(-1)?.[0])).toContain("correcciones/comida/2026-12-22"));
  });
});
