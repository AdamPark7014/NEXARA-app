import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import RevisionVehiculosPage from "./page";

/**
 * Bandeja «Revisión» de vehículos: Liz confirma o descarta lo que vio la IA y mueve incidencias.
 * Quien no revisa vehículos no ve la bandeja ni provoca llamadas.
 */

const usuario = vi.hoisted(() => ({
  actual: { id: 5, nombre: "Liz", email: "liz@nexara.com.mx", token: "jwt", permissions: ["vehicles.review"], isSuperAdmin: false } as {
    id: number;
    nombre: string;
    email: string;
    token: string;
    permissions: string[];
    isSuperAdmin: boolean;
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/erp/vehiculos/revision",
  useSearchParams: () => new URLSearchParams(""),
}));

vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ user: usuario.actual, token: usuario.actual.token }),
}));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const HALLAZGO = {
  id: 41,
  controlId: 9,
  zona: "lateral-derecho",
  etiquetaZona: "Lado derecho",
  descripcion: "Rayón nuevo en la puerta trasera",
  severidad: "media",
  confianza: 0.82,
  fotoSalidaUrl: "/a.jpg",
  fotoDevolucionUrl: "/b.jpg",
  estatus: "PROPUESTO",
  motivoDescarte: null,
  createdAt: "2026-12-04T18:00:00.000Z",
  control: {
    id: 9,
    nombreVehiculo: "Ranger",
    placasVehiculo: "ABC-123",
    fechaFin: "2026-12-04T18:00:00.000Z",
    odometroInicio: 1000,
    odometroFin: 1080,
    kmEsperados: 70,
    vehiculo: { id: 3, nombre: "Ranger 2021", placas: "ABC-123" },
    solicitante: { id: 8, nombre: "Beto Ruiz" },
    encargado: { id: 8, nombre: "Beto Ruiz" },
    actividad: { id: 77, anNumber: "AN-0500", titulo: "Mantenimiento CCTV" },
  },
  incidencia: null,
};

const INCIDENCIA = {
  id: 12,
  tipo: "MULTA",
  descripcion: "Fotomulta en Periférico",
  estatus: "ABIERTA",
  quienPaga: "EMPRESA",
  cobroEstatus: null,
  costoEstimado: 1500,
  costoReal: null,
  fotos: null,
  createdAt: "2026-12-03T18:00:00.000Z",
  vehiculo: { id: 3, nombre: "Ranger 2021", placas: "ABC-123" },
  responsable: { id: 8, nombre: "Beto Ruiz" },
  control: null,
};

afterEach(() => {
  vi.unstubAllGlobals();
  usuario.actual = { ...usuario.actual, permissions: ["vehicles.review"] };
});

function stubFetch() {
  const llamadas: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      llamadas.push({ url: String(url), init });
      if (String(url).includes("vehicles/danos/41")) return json({ ok: true });
      if (String(url).includes("vehicles/danos")) return json({ hallazgos: [HALLAZGO] });
      if (String(url).includes("vehicles/incidencias")) return json({ incidencias: [INCIDENCIA] });
      return json({});
    }),
  );
  return llamadas;
}

describe("Revisión de vehículos", () => {
  it("enseña el daño propuesto con salida y regreso, y la incidencia abierta", async () => {
    stubFetch();
    render(<RevisionVehiculosPage />);
    expect(await screen.findByText(/Rayón nuevo en la puerta trasera/)).toBeTruthy();
    expect(screen.getByAltText("Lado derecho al salir")).toBeTruthy();
    expect(screen.getByAltText("Lado derecho al regresar")).toBeTruthy();
    expect(screen.getAllByText(/Fotomulta en Periférico/).length).toBeGreaterThan(0);
  });

  it("descartar pide motivo y lo manda", async () => {
    const llamadas = stubFetch();
    render(<RevisionVehiculosPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Descartar" }));
    fireEvent.click(screen.getByLabelText("Reflejo, sombra o suciedad"));
    const botones = screen.getAllByRole("button", { name: "Descartar" });
    fireEvent.click(botones[botones.length - 1]);
    await waitFor(() => expect(llamadas.some((l) => l.url.includes("vehicles/danos/41") && l.init?.method === "PATCH")).toBe(true));
    const patch = llamadas.find((l) => l.url.includes("vehicles/danos/41"));
    expect(JSON.parse(String(patch?.init?.body))).toMatchObject({ accion: "descartar", motivo: "REFLEJO_O_SUCIEDAD" });
  });

  it("abre una incidencia para ponerle costo, decir quién paga y mandarla a reparación", async () => {
    const llamadas = stubFetch();
    render(<RevisionVehiculosPage />);
    fireEvent.click((await screen.findAllByText(/Fotomulta en Periférico/))[0]);
    const dialogo = await screen.findByRole("dialog");
    expect(dialogo).toHaveTextContent("lo traía Beto Ruiz");
    fireEvent.change(within(dialogo).getByLabelText("Costo real"), { target: { value: "1,250" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Responsable" }));
    expect(within(dialogo).getByText("Dirección aprueba el cobro antes de hacerlo.")).toBeTruthy();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Mandar a reparación" }));
    await waitFor(() => expect(llamadas.some((l) => l.init?.method === "PATCH")).toBe(true));
    const patch = llamadas.find((l) => l.init?.method === "PATCH");
    expect(patch?.url).toContain("vehicles/incidencias/12");
    expect(JSON.parse(String(patch?.init?.body))).toMatchObject({ costoReal: 1250, quienPaga: "RESPONSABLE", estatus: "EN_REPARACION" });
  });

  it("sin permiso no carga nada", async () => {
    usuario.actual = { ...usuario.actual, permissions: [] };
    const llamadas = stubFetch();
    render(<RevisionVehiculosPage />);
    expect(screen.getByText("Solo quien revisa vehículos")).toBeTruthy();
    expect(llamadas).toHaveLength(0);
  });
});
