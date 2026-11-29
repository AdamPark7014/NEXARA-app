import React from "react";
import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ActivityHistoryPage from "./page";

const detalle = vi.hoisted(() => ({
  valor: { activity: { id: 5, estatus: "En Proceso", fechaFinalizacion: null } as { id: number; estatus: string; fechaFinalizacion: string | null } | null },
}));

vi.mock("@/components/ops/ActivityDetailShell", () => ({
  useActivityDetail: () => ({ activity: detalle.valor.activity, error: null, reload: vi.fn() }),
}));

vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ user: { id: 5, nombre: "Marco Antonio Rosales", token: "jwt" }, token: "jwt" }),
}));

const operacion = vi.hoisted(() => ({
  eventos: [] as Array<{ id: string; at: string; kind: string; title: string; subtitle?: string; icon: string }>,
}));

vi.mock("@/lib/ops-activities-api", () => ({
  listActivityTimeline: vi.fn(async () => ({ events: operacion.eventos })),
}));

function json(cuerpo: unknown, estado = 200): Response {
  return new Response(JSON.stringify(cuerpo), { status: estado, headers: { "Content-Type": "application/json" } });
}

const EXPEDIENTE = {
  tipo: "Activity",
  registroId: 5,
  puedeComentar: true,
  entradas: [
    {
      id: 106,
      at: "2026-11-28T22:12:00.000Z",
      clase: "cambio",
      origen: "web",
      autor: { id: 8, nombre: "Luis García" },
      titulo: "cambió la entrega",
      campos: [{ campo: "fechaMaxima", etiqueta: "Entrega", antes: "sáb 28 nov, 6:00 p.m.", despues: "lun 30 nov, 6:00 p.m." }],
      nota: null,
      motor: null,
    },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
  detalle.valor.activity = { id: 5, estatus: "En Proceso", fechaFinalizacion: null };
  operacion.eventos = [];
});

describe("Pestaña Historial de una actividad", () => {
  it("pone arriba el Historial del expediente de esa actividad y debajo la línea de tiempo de la operación", async () => {
    operacion.eventos = [
      { id: "acs-1", at: "2026-11-28T16:00:00.000Z", kind: "acs", title: "Entró por el control de acceso", subtitle: "Puerta 2", icon: "🚪" },
    ];
    const fetchMock = vi.fn(async () => json(EXPEDIENTE));
    vi.stubGlobal("fetch", fetchMock);
    render(<ActivityHistoryPage />);

    // Historial nuevo: el antes y el después de la entrega.
    expect(await screen.findByText("Entrega")).toBeInTheDocument();
    expect(screen.getByText("lun 30 nov, 6:00 p.m.")).toBeInTheDocument();
    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(url).toContain("/api/expediente/Activity/5?limite=100");

    // Lo que ya enseñaba la pestaña se conserva debajo.
    const operacionDeCampo = screen.getByRole("heading", { level: 2, name: "Línea de tiempo de la operación" });
    expect(operacionDeCampo).toBeInTheDocument();
    expect(await screen.findByText("Entró por el control de acceso")).toBeInTheDocument();
    expect(screen.getByText("Puerta 2")).toBeInTheDocument();

    const encabezados = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(encabezados.indexOf("Historial")).toBeLessThan(encabezados.indexOf("Línea de tiempo de la operación"));
  });

  it("si la línea de la operación no tiene eventos, el Historial sigue ahí", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(EXPEDIENTE)));
    render(<ActivityHistoryPage />);
    expect(await screen.findByText("Luis García", { exact: false })).toBeInTheDocument();
    expect(await screen.findByText("Sin eventos")).toBeInTheDocument();
    expect(within(screen.getByRole("heading", { level: 2, name: "Historial" }).closest("section")!).getByRole("button", { name: "Agregar" })).toBeInTheDocument();
  });

  it("mientras la ficha no trae la actividad, no pinta nada (la ficha ya muestra su carga)", () => {
    detalle.valor.activity = null;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(<ActivityHistoryPage />);
    expect(container).toBeEmptyDOMElement();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
