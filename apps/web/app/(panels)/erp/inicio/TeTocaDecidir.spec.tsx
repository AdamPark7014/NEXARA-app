import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GrupoDecision } from "@/lib/decisiones";

const erpFetch = vi.fn();
vi.mock("@/lib/erp-api", async (original) => ({ ...(await original<typeof import("@/lib/erp-api")>()), erpFetch: (...a: unknown[]) => erpFetch(...a) }));
const alActualizar: Array<(p: { model?: string }) => void> = [];
vi.mock("@/lib/realtime-socket", () => ({
  createRealtimeSocket: () => ({ on: (_e: string, fn: (p: { model?: string }) => void) => alActualizar.push(fn), disconnect: vi.fn() }),
}));

import TeTocaDecidir, { hecho, ordenarDecisiones } from "./TeTocaDecidir";

const el = (id: number, monto: number | null, aprobable = true, x: object = {}) => ({
  id, titulo: `T${id}`, detalle: "", persona: "Ana", monto, fecha: null, href: `/x/${id}`, aprobable, ...x,
});
const por = (ruta: string) => ({
  aprobar: { metodo: "PATCH" as const, ruta, cuerpo: { action: "approve" } },
  rechazar: { metodo: "PATCH" as const, ruta, cuerpo: { action: "reject" }, campoMotivo: "note" },
});
const VIATICOS: GrupoDecision = {
  clave: "viaticos", titulo: "Viáticos por aprobar", cantidad: 2, importe: 1700, href: "/erp/finance/viatics", accion: "Aprobar",
  decision: por("viatics/{id}/approve"), elementos: [el(1, 1200), el(2, 500)],
};
const BAJAS: GrupoDecision = {
  clave: "bajas", titulo: "Bajas por aprobar", cantidad: 1, importe: null, href: "/erp/approvals", accion: "Aprobar",
  decision: por("users/bajas/{id}/aprobar"), elementos: [el(3, null, true, { confirmar: "Ya no podrá entrar a la app." })],
};
const EVIDENCIAS: GrupoDecision = { clave: "evidencias", titulo: "Evidencias por revisar", cantidad: 1, importe: null, href: "/r", elementos: [el(4, null, false)] };

const conGrupos = (grupos: GrupoDecision[]) =>
  erpFetch.mockImplementation(async (ruta: string) => (ruta === "me/decisiones" ? { grupos } : {}));
const decisionesMandadas = () => erpFetch.mock.calls.filter(([ruta]) => ruta !== "me/decisiones");

beforeEach(() => {
  erpFetch.mockReset();
  alActualizar.length = 0;
});

describe("Te toca decidir en Inicio", () => {
  it("pone primero lo que se decide aquí y, dentro de eso, lo de más dinero", () => {
    const grupos: GrupoDecision[] = [
      { clave: "gastos", titulo: "Gastos", cantidad: 2, importe: null, href: "", elementos: [el(1, 1200), el(2, 18400)] },
      { clave: "cotizaciones", titulo: "Cotizaciones", cantidad: 1, importe: null, href: "", elementos: [el(3, 486200, false)] },
      { clave: "vehiculos", titulo: "Vehículos", cantidad: 1, importe: null, href: "", elementos: [el(4, null)] },
    ];
    expect(ordenarDecisiones(grupos).map((d) => `${d.clave}-${d.id}`)).toEqual(["gastos-2", "gastos-1", "vehiculos-4", "cotizaciones-3"]);
  });

  it("dice lo que se hizo con las palabras del botón", () => {
    const [d] = ordenarDecisiones([VIATICOS]);
    expect(hecho(d, "aprobar")).toBe("Aprobaste «T1».");
    expect(hecho({ ...d, accion: "Aprobar" }, "aprobar")).toBe("Aprobaste «T1».");
    expect(hecho({ ...d, accion: "Aceptar" }, "aprobar")).toBe("Aceptaste «T1».");
    expect(hecho(d, "rechazar")).toBe("Rechazaste «T1».");
  });

  it("un viático se aprueba ahí mismo, con la ruta de su módulo; dos toques seguidos mandan una sola", async () => {
    conGrupos([VIATICOS]);
    const onCantidad = vi.fn();
    render(<TeTocaDecidir token="t" onCantidad={onCantidad} />);
    const boton = await screen.findByRole("button", { name: "Aprobar" });
    await waitFor(() => expect(onCantidad).toHaveBeenLastCalledWith(2));
    fireEvent.click(boton);
    fireEvent.click(boton);
    await screen.findByText("Aprobaste «T1».");
    expect(decisionesMandadas()).toEqual([["viatics/1/approve", "t", { method: "PATCH", body: JSON.stringify({ action: "approve" }) }]]);
  });

  it("«Ver las N» abre las demás sin salir de Inicio, y tocar una la sube para decidirla", async () => {
    conGrupos([VIATICOS, EVIDENCIAS]);
    render(<TeTocaDecidir token="t" />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver las 3" }));
    fireEvent.click(screen.getByRole("button", { name: /T2/ }));
    expect(screen.getByRole("article", { name: "T2" })).toBeTruthy();
    // Lo que se decide viendo sus fotos se abre.
    fireEvent.click(screen.getByRole("button", { name: /T4/ }));
    expect(screen.getByRole("link", { name: "Revisar" }).getAttribute("href")).toBe("/x/4");
    expect(screen.queryByRole("button", { name: "Aprobar" })).toBeNull();
  });

  it("sin permiso para el módulo se decide igual, pero nada enlaza a una página que no abre", async () => {
    conGrupos([VIATICOS]);
    render(<TeTocaDecidir token="t" puedeAbrir={() => false} />);
    expect(await screen.findByRole("button", { name: "Aprobar" })).toBeTruthy();
    expect(document.querySelectorAll("article a")).toHaveLength(0);
  });

  it("una baja pide confirmar antes de aprobarla", async () => {
    conGrupos([BAJAS]);
    render(<TeTocaDecidir token="t" />);
    fireEvent.click(await screen.findByRole("button", { name: "Aprobar" }));
    expect(await screen.findByText("Ya no podrá entrar a la app.")).toBeTruthy();
    expect(decisionesMandadas()).toHaveLength(0);
    fireEvent.click(screen.getAllByRole("button", { name: "Aprobar" }).at(-1)!);
    await waitFor(() => expect(decisionesMandadas()).toHaveLength(1));
  });

  it("si la API dice que no, enseña su motivo y vuelve a leer la lista", async () => {
    erpFetch.mockImplementation(async (ruta: string) => {
      if (ruta === "me/decisiones") return { grupos: [VIATICOS] };
      throw new Error("Primero lo aprueba Project manager.");
    });
    render(<TeTocaDecidir token="t" />);
    fireEvent.click(await screen.findByRole("button", { name: "Aprobar" }));
    expect(await screen.findByText(/Primero lo aprueba Project manager/)).toBeTruthy();
    await waitFor(() => expect(erpFetch.mock.calls.filter(([r]) => r === "me/decisiones").length).toBeGreaterThan(1));
  });

  it("si no se pudo leer, no dice que no hay nada", async () => {
    erpFetch.mockRejectedValue(new Error("caída"));
    const onCantidad = vi.fn();
    render(<TeTocaDecidir token="t" onCantidad={onCantidad} />);
    await waitFor(() => expect(erpFetch).toHaveBeenCalled());
    expect(onCantidad).not.toHaveBeenCalled();
  });
});
