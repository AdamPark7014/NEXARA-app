import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import HrPage from "./page";

const { sesion, peticiones, leaves } = vi.hoisted(() => ({
  sesion: { user: { id: 7, token: "t", roleKey: "rh", nombre: "RH", permissions: ["hr.view", "hr.manage"] } },
  peticiones: [] as Array<{ url: string; method: string; body: unknown }>,
  leaves: { filas: [] as unknown[] },
}));
vi.mock("@/components/UserContext", () => ({ useUser: () => sesion }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/erp/hr",
  useSearchParams: () => new URLSearchParams(),
}));

const permiso = (id: number, nombre: string, extra: Record<string, unknown>) => ({
  id, type: "PERSONAL", status: "PENDING", startDate: "2027-01-11T00:00:00.000Z", endDate: "2027-01-11T00:00:00.000Z",
  days: 1, createdAt: "2026-12-24T00:00:00.000Z", user: { id: 100 + id, nombre }, puedeDecidir: false, puedeRegresar: false, ...extra,
});

beforeEach(() => {
  peticiones.length = 0;
  leaves.filas = [
    permiso(1, "Persona Uno", { puedeDecidir: true, days: 0, horaDesde: "16:00", horaHasta: "18:00" }),
    permiso(2, "La Propia", {}),
  ];
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada);
    peticiones.push({ url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : null });
    const cuerpo = url.includes("hr/leaves") ? leaves.filas : url.includes("/decidir") ? { id: 1, estado: "REJECTED" } : [];
    return new Response(JSON.stringify(cuerpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});

const fila = async (nombre: string) => (await screen.findByText(nombre)).closest("tr") as HTMLElement;

describe("Permisos en Personas", () => {
  it("los botones salen de lo que dice la API, y un permiso por horas enseña sus horas", async () => {
    render(<HrPage />);
    fireEvent.click(await screen.findByRole("tab", { name: /Permisos/ }));
    const una = await fila("Persona Uno");
    expect(within(una).getByRole("button", { name: "Aprobar" })).toBeInTheDocument();
    expect(una).toHaveTextContent("De 16:00 a 18:00");
    expect(within(await fila("La Propia")).queryByRole("button", { name: /Aprobar|Rechazar|Regresar/ })).toBeNull();
  });

  it("rechazar pide el motivo, lo manda y vuelve a leer la lista", async () => {
    render(<HrPage />);
    fireEvent.click(await screen.findByRole("tab", { name: /Permisos/ }));
    fireEvent.click(within(await fila("Persona Uno")).getByRole("button", { name: "Rechazar" }));
    const hoja = await screen.findByRole("dialog");
    fireEvent.change(within(hoja).getByRole("textbox"), { target: { value: "Ese día hay instalación" } });
    const antes = peticiones.filter((p) => p.url.includes("hr/leaves")).length;
    fireEvent.click(within(hoja).getByRole("button", { name: "Rechazar" }));
    await waitFor(() => expect(peticiones.find((p) => p.url.includes("ausencias/1/decidir"))).toMatchObject({
      method: "POST", body: { aprobar: false, motivo: "Ese día hay instalación" },
    }));
    await waitFor(() => expect(peticiones.filter((p) => p.url.includes("hr/leaves")).length).toBeGreaterThan(antes));
  });
});
