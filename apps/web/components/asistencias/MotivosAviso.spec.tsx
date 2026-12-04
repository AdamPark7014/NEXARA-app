import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// MotivoDelDia lee la jornada; aquí no se usa.
vi.mock("@/lib/jornada-candado", () => ({ fetchEstadoJornada: vi.fn() }));

const { erpFetch } = vi.hoisted(() => ({ erpFetch: vi.fn() }));
vi.mock("@/lib/erp-api", () => ({
  erpFetch,
  formatApiError: (e: unknown, f: string) => (e instanceof Error ? e.message : f),
}));

import { DejarMotivo, MotivosEquipo, motivoVigente, textoVigente, type MotivoAviso } from "./MotivosAviso";

// Datos ficticios.
const motivo = (over: Partial<MotivoAviso> = {}): MotivoAviso => ({
  id: 50,
  userId: 7,
  persona: "Ana Prueba",
  fecha: "2026-12-04",
  aviso: "sin_entrada",
  categoria: "turno_nocturno",
  etiqueta: "Hoy me toca turno nocturno u otro horario",
  detalle: "Cubro de 22:00 a 06:00 en la caseta de la obra",
  autorizoId: null,
  hasta: null,
  estado: "pendiente",
  nota: null,
  creadoAt: "2026-12-04T16:20:00Z",
  ...over,
});

const CATALOGO = {
  sin_entrada: [{ clave: "turno_nocturno", etiqueta: "Hoy me toca turno nocturno u otro horario" }],
  sin_actividad: [{ clave: "junta", etiqueta: "En junta o reunión", pausaMaxMin: 120 }],
};

beforeEach(() => {
  erpFetch.mockReset();
});

describe("motivo vigente", () => {
  it("pendiente o aceptado y sin vencer calla; objetado o vencido, no", () => {
    const ahora = new Date("2026-12-04T18:00:00Z");
    expect(motivoVigente([motivo()], "sin_entrada", ahora)?.id).toBe(50);
    expect(motivoVigente([motivo({ estado: "objetado" })], "sin_entrada", ahora)).toBeNull();
    expect(motivoVigente([motivo({ aviso: "sin_actividad", hasta: "2026-12-04T17:00:00Z" })], "sin_actividad", ahora)).toBeNull();
    expect(motivoVigente([motivo()], "sin_actividad", ahora)).toBeNull();
    expect(textoVigente(motivo())).toContain("pendiente de que tu jefe lo revise");
  });
});

describe("DejarMotivo", () => {
  it("elige de la lista, escribe y envía; el error de la API se muestra tal cual", async () => {
    erpFetch.mockImplementation(async (ruta: string, _t: string, init?: RequestInit) => {
      if (ruta.endsWith("/mios")) return [];
      if (ruta.endsWith("/catalogo")) return CATALOGO;
      if (init?.method === "POST") throw new Error("Eso no es un motivo válido.");
      return null;
    });
    render(<DejarMotivo token="tok" aviso="sin_entrada" />);
    fireEvent.click(await screen.findByRole("button", { name: "Hoy no entro: dejar motivo" }));
    fireEvent.click(await screen.findByLabelText("Hoy me toca turno nocturno u otro horario"));
    const enviar = screen.getByRole("button", { name: "Enviar motivo" }) as HTMLButtonElement;
    expect(enviar.disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "ahorita lo agrego, ya voy" } });
    expect(enviar.disabled).toBe(false);
    fireEvent.click(enviar);
    expect(await screen.findByText("Eso no es un motivo válido.")).toBeTruthy();
  });

  it("con un motivo vigente ya no ofrece el botón y dice su estado", async () => {
    erpFetch.mockResolvedValue([motivo()]);
    render(<DejarMotivo token="tok" aviso="sin_entrada" />);
    expect(await screen.findByText(/Motivo registrado: Hoy me toca turno nocturno/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /dejar motivo/ })).toBeNull();
  });
});

describe("MotivosEquipo", () => {
  it("sin pendientes no pinta nada", async () => {
    erpFetch.mockResolvedValue([]);
    const { container } = render(<MotivosEquipo token="tok" />);
    await waitFor(() => expect(erpFetch).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });

  it("aceptar lo quita de la lista; objetar pide nota", async () => {
    erpFetch.mockImplementation(async (ruta: string) => (ruta.endsWith("/por-decidir") ? [motivo(), motivo({ id: 51, persona: "Beto Campo" })] : {}));
    render(<MotivosEquipo token="tok" />);
    expect(await screen.findByText("2 esperan tu decisión")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Aceptar" })[0]);
    await waitFor(() => expect(screen.queryByText("Ana Prueba")).toBeNull());
    expect(erpFetch).toHaveBeenCalledWith("attendance/motivos-aviso/50/decidir", "tok", expect.objectContaining({ method: "POST" }));
    fireEvent.click(screen.getByRole("button", { name: "Objetar" }));
    const objetar = screen.getAllByRole("button", { name: "Objetar" }).at(-1) as HTMLButtonElement;
    expect(objetar.disabled).toBe(true);
  });
});
