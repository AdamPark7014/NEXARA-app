import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Detalle, Fila, Ranking, ResumenForma } from "@/lib/desempeno-ranking";

import DesempenoPage from "./page";

/** Ranking con la semana de cada persona al lado (maqueta del 24-12-2026). Sin `matchMedia` (jsdom) hay panel. */

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }), usePathname: () => "/erp/desempeno", useSearchParams: () => new URLSearchParams("") }));
const sesion = { user: { id: 7, nombre: "Luis Joel Aguilar", token: "jwt" } };
vi.mock("@/components/UserContext", () => ({ useUser: () => sesion }));
vi.mock("@/components/desempeno/AtencionSolicitudes", () => ({ default: () => <div data-testid="atencion" /> }));

const FORMA: ResumenForma = { total: 10, hechas: 9, enForma: 8, enFormaPct: 80, evidenciaPct: 90, estrellas: 4.2, calificadas: 6, noCumplidas: 1 };
const fila = (id: number, nombre: string, lugar: number | null, x: Partial<Fila> = {}): Fila => ({
  persona: { id, nombre, puesto: "Técnico instalador", avatarUrl: null },
  lugar,
  resumen: { indice: lugar ? 120 - lugar * 10 : null, nivel: "EN_TIEMPO", medidas: lugar ? 10 : 1, alto: 1, enTiempo: 6, bajo: 2, noCumplidas: 1, sinMedir: 0, horasPlan: 20, horasReales: 20 },
  forma: FORMA,
  cambio: lugar === 1 ? 4 : null,
  veDetalle: true,
  soyYo: false,
  ...x,
});
const RANKING: Ranking = {
  desde: "2026-12-14",
  hasta: "2026-12-20",
  grupo: "campo",
  grupos: [
    { id: "campo", titulo: "Campo y soporte", quienes: "Instaladores" },
    { id: "mandos", titulo: "Administración y mandos", quienes: "Administrativos" },
  ],
  minimoMedidas: 3,
  comoSeCalcula: ["Cada actividad terminada se compara contra sus horas planeadas."],
  equipo: fila(0, "", 1).resumen,
  equipoForma: FORMA,
  soloMiGente: false,
  filas: [fila(10, "Iván Camargo", 1), fila(11, "Israel Ramos", 2), fila(12, "Ana Nueva", null, { forma: { ...FORMA, total: 1 } })],
  generadoAt: "2026-12-20T00:00:00Z",
};
const act = (id: number, dia: string, motivo: "cierre" | null) => ({
  id,
  folio: `AN-${id}`,
  titulo: `Trabajo ${id}`,
  dia,
  estatus: "Finalizada",
  resultado: motivo ? ("NO_CUMPLIDA" as const) : ("EN_TIEMPO" as const),
  desviacionPct: 0,
  planMin: 60,
  realMin: 60,
  forma: { forma: motivo ? ("no_cumplida" as const) : ("cumplida" as const), motivos: motivo ? [motivo] : [], detalle: null, evidencia: "completa" as const, estrellas: null },
});
const DETALLE = (id: number): Detalle => ({
  desde: "2026-12-14",
  hasta: "2026-12-20",
  persona: { id, nombre: "x", puesto: null, avatarUrl: null },
  resumen: RANKING.equipo,
  forma: FORMA,
  jefe: "David Morales Rey",
  veDetalle: true,
  lectura: "2 de las 2 se juntaron el viernes 18. Antes de calificar, vale preguntar qué pasó.",
  herramientasTarde: [{ id: 1, nombre: "Rotomartillo", dias: 2, devuelta: true }],
  actividades: [act(1, "2026-12-18", "cierre"), act(2, "2026-12-18", "cierre"), act(3, "2026-12-14", null)],
});

const pedidas: string[] = [];
let ranking: () => Response;
const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  pedidas.length = 0;
  push.mockClear();
  ranking = () => json(RANKING);
  window.history.replaceState(null, "", "/erp/desempeno?desde=2026-12-14");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const u = String(url);
      pedidas.push(u);
      if (u.includes("chat/dm")) return json({ id: 55 });
      const m = /desempeno\/persona\/(\d+)/.exec(u);
      return m ? json(DETALLE(Number(m[1]))) : ranking();
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const panel = () => screen.findByRole("complementary", { name: "La persona elegida" });
const lista = () => screen.findByRole("list", { name: "Ranking de Campo y soporte" });

describe("Desempeño", () => {
  it("abre con quien va más abajo: su semana, qué la bajó y las actividades de cada motivo", async () => {
    render(<DesempenoPage />);
    const p = await panel();
    expect(within(p).getByRole("heading", { name: "Israel Ramos" })).toBeInTheDocument();
    expect(await within(p).findByText("Técnico instalador · con David Morales")).toBeInTheDocument();
    expect(within(p).getByText("viernes 18: 2 no cumplidas")).toBeInTheDocument();
    expect(within(p).getByText(/2 de las 2 se juntaron el viernes 18/)).toBeInTheDocument();
    expect(within(p).getByText("Herramienta devuelta tarde")).toBeInTheDocument();
    await userEvent.click(within(p).getByText("Se cerraron solas al terminar la jornada"));
    expect(within(p).getByRole("link", { name: /Trabajo 1/ })).toHaveAttribute("href", "/erp/actividades/1");
    expect(screen.getByText("Desempeño · Semana 51")).toBeInTheDocument();
  });

  it("cada renglón dice lugar, índice, cambio y cómo lo hizo; quien no alcanza el mínimo va sin lugar", async () => {
    render(<DesempenoPage />);
    const filas = within(await lista()).getAllByRole("link");
    expect(filas[0]).toHaveAccessibleName(/Lugar 1, Iván Camargo, índice 110, en tiempo, \+4 contra el periodo anterior, 9 de 10 hechas, 80 % en tiempo y forma/);
    expect(filas[2]).toHaveAccessibleName(/^Sin lugar, Ana Nueva/);
    expect(filas[2]).toHaveTextContent("Le faltan 2 medidas para tener lugar");
  });

  it("elegir a alguien enseña su semana y lo deja en la dirección", async () => {
    render(<DesempenoPage />);
    await userEvent.click(within(await lista()).getByText("Iván Camargo"));
    expect(within(await panel()).getByRole("heading", { name: "Iván Camargo" })).toBeInTheDocument();
    await waitFor(() => expect(window.location.search).toContain("persona=10"));
    await userEvent.click(within(await panel()).getByRole("button", { name: "Hablar con Iván" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/erp/chat?channel=55"));
  });

  it("si me miden, abre en mí y no me ofrece hablar conmigo", async () => {
    ranking = () => json({ ...RANKING, filas: [fila(10, "Iván Camargo", 1), fila(7, "Luis Joel Aguilar", 2, { soyYo: true })] });
    render(<DesempenoPage />);
    const p = await panel();
    expect(within(p).getByRole("heading", { name: "Luis Joel Aguilar" })).toBeInTheDocument();
    expect(await within(p).findByRole("heading", { name: "Qué te bajó la semana" })).toBeInTheDocument();
    expect(within(p).queryByRole("button", { name: /Hablar con/ })).toBeNull();
  });

  it("un compañero no ve estrellas ajenas: la cifra pasa a ser el índice del rango", async () => {
    const sin = { ...FORMA, estrellas: null, calificadas: 0 };
    ranking = () => json({ ...RANKING, grupos: [RANKING.grupos[0]], equipoForma: sin, filas: RANKING.filas.map((f) => ({ ...f, veDetalle: false, forma: sin })) });
    render(<DesempenoPage />);
    await lista();
    expect(screen.queryByText("estrellas promedio")).toBeNull();
    expect(screen.queryByText("Estrellas")).toBeNull();
    expect(screen.getByText("índice de tu rango")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Rango" })).toBeNull();
  });

  it("cambia de rango y de semana, y no deja avanzar al futuro", async () => {
    render(<DesempenoPage />);
    await lista();
    await userEvent.click(screen.getByRole("button", { name: "Administración y mandos" }));
    await waitFor(() => expect(pedidas.some((u) => u.includes("grupo=mandos"))).toBe(true));
    await userEvent.click(screen.getByRole("button", { name: "Semana anterior" }));
    await waitFor(() => expect(pedidas.some((u) => u.includes("desde=2026-12-07"))).toBe(true));
    await userEvent.click(screen.getByRole("button", { name: "Mes" }));
    expect(screen.getByRole("button", { name: "Mes siguiente" })).toBeDisabled();
  });

  it("sin actividades ofrece la semana pasada; si falla, deja reintentar", async () => {
    window.history.replaceState(null, "", "/erp/desempeno");
    ranking = () => json({ ...RANKING, filas: [fila(10, "Iván Camargo", null, { forma: { ...FORMA, total: 0 } })] });
    const { unmount } = render(<DesempenoPage />);
    expect(await screen.findByRole("button", { name: "Ver la semana pasada" })).toBeInTheDocument();
    unmount();
    ranking = () => json({ message: "Solo puedes ver el ranking de tu rango." }, 403);
    render(<DesempenoPage />);
    const aviso = await screen.findByRole("alert");
    expect(aviso).toHaveTextContent("Solo puedes ver el ranking de tu rango.");
    ranking = () => json(RANKING);
    await userEvent.click(within(aviso).getByRole("button", { name: "Reintentar" }));
    expect(await lista()).toBeInTheDocument();
  });
});
