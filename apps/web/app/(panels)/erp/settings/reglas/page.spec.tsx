import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ReglasEmpresaPage from "./page";

const usuario = vi.hoisted(() => ({ actual: { id: 1, token: "jwt", isSuperAdmin: true } as { id: number; token: string; isSuperAdmin: boolean } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/erp/settings/reglas", useSearchParams: () => new URLSearchParams("") }));
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: usuario.actual, token: "jwt" }) }));

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
const RADIO = { clave: "actividades.radio_geocerca_m", etiqueta: "Radio de la zona de la actividad", ayuda: "x", grupo: "Actividades", tipo: "entero", porOmision: 500, min: 100, max: 5000, unidad: "m", valor: 500, esPorOmision: true, activo: true };

afterEach(() => {
  vi.unstubAllGlobals();
  usuario.actual = { id: 1, token: "jwt", isSuperAdmin: true };
});

describe("Reglas de la empresa", () => {
  it("dirección cambia un valor y se guarda con PUT", async () => {
    const llamadas: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      llamadas.push({ url: String(url), init });
      if (init?.method === "PUT") return json({ valor: 800, esPorOmision: false });
      return json([RADIO]);
    }));
    render(<ReglasEmpresaPage />);
    const campo = await screen.findByLabelText("Radio de la zona de la actividad");
    fireEvent.change(campo, { target: { value: "800" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(screen.getByText("Ajustado")).toBeTruthy());
    const put = llamadas.find((l) => l.init?.method === "PUT");
    expect(put?.url).toContain("parametros/actividades.radio_geocerca_m");
    expect(JSON.parse(String(put?.init?.body))).toEqual({ valor: "800" });
  });

  it("una regla que el sistema aún no lee no se edita", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json([{ ...RADIO, clave: "jornada.entrada", etiqueta: "Hora de entrada", tipo: "hora", valor: "10:00", activo: false }])));
    render(<ReglasEmpresaPage />);
    const campo = (await screen.findByLabelText("Hora de entrada")) as HTMLInputElement;
    expect(campo.disabled).toBe(true);
    expect(screen.getByText("Aún fijo en el sistema")).toBeTruthy();
  });

  it("quien no es dirección solo consulta", async () => {
    usuario.actual = { id: 5, token: "jwt", isSuperAdmin: false };
    vi.stubGlobal("fetch", vi.fn(async () => json([RADIO])));
    render(<ReglasEmpresaPage />);
    const campo = (await screen.findByLabelText("Radio de la zona de la actividad")) as HTMLInputElement;
    expect(campo.disabled).toBe(true);
    expect(screen.getByText(/Solo dirección cambia/)).toBeTruthy();
  });

  it("una lista se marca con casillas y se guarda como claves separadas por coma", async () => {
    const ROLES = {
      ...RADIO, clave: "desempeno.roles_campo", etiqueta: "Quién compite en «Campo y soporte»", grupo: "Desempeño", tipo: "lista",
      porOmision: "ing_campo, ing_soporte", valor: "ing_campo, ing_soporte", unidad: undefined, min: undefined, max: undefined,
      opciones: [
        { valor: "ing_campo", etiqueta: "Ingeniero de Campo" },
        { valor: "ing_soporte", etiqueta: "Ingeniero de Soporte" },
        { valor: "enc_soporte", etiqueta: "Encargado de Soporte" },
      ],
    };
    const llamadas: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      llamadas.push({ url: String(url), init });
      if (init?.method === "PUT") return json({ valor: "ing_campo, ing_soporte, enc_soporte", esPorOmision: false });
      return json([ROLES]);
    }));
    render(<ReglasEmpresaPage />);
    const encargado = (await screen.findByLabelText("Encargado de Soporte")) as HTMLInputElement;
    expect((screen.getByLabelText("Ingeniero de Campo") as HTMLInputElement).checked).toBe(true);
    expect(encargado.checked).toBe(false);
    fireEvent.click(encargado);
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(screen.getByText("Ajustado")).toBeTruthy());
    const put = llamadas.find((l) => l.init?.method === "PUT");
    expect(JSON.parse(String(put?.init?.body))).toEqual({ valor: "ing_campo, ing_soporte, enc_soporte" });
  });
});
