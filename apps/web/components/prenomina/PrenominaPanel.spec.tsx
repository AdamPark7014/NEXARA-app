import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "@/lib/finance-api";
import PrenominaPanel from "./PrenominaPanel";

vi.mock("@/components/UserContext", () => ({ useUser: () => ({ token: "t", user: { id: 25, roleKey: "rh" } }) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/erp/hr/prenomina",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/correcciones/Corregir", () => ({ default: () => null }));
vi.mock("@/lib/finance-api", async (real) => ({
  ...(await real<typeof api>()),
  fetchPrenominaPreview: vi.fn(),
  fetchOvertimeApprovals: vi.fn(),
  upsertOvertimeCandidates: vi.fn(),
}));

const extra = (id: number, nombre: string, puedeDecidir?: boolean) => ({ id, userId: id, fecha: "2026-12-21", minutos: 90, estado: "PENDIENTE", user: { nombre }, puedeDecidir });

async function calcular(filas: unknown[]) {
  vi.mocked(api.fetchOvertimeApprovals).mockResolvedValue(filas as never);
  render(<PrenominaPanel eyebrow="RR. HH." paymentsHref="/x" />);
  await userEvent.click(screen.getAllByRole("button", { name: /Calcular/ })[0]);
}

describe("PrenominaPanel · quién decide las horas extra", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.upsertOvertimeCandidates).mockResolvedValue({} as never);
    vi.mocked(api.fetchPrenominaPreview).mockResolvedValue({ rows: [] } as never);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200 })));
  });

  it("los botones salen solo en las filas que la API deja decidir", async () => {
    await calcular([extra(1, "Laura Méndez", true), extra(2, "Efraín Pérez", false)]);
    const laura = (await screen.findByText("Laura Méndez")).closest("tr, li, [role=row]") as HTMLElement;
    const efrain = screen.getByText("Efraín Pérez").closest("tr, li, [role=row]") as HTMLElement;
    expect(within(laura).getByRole("button", { name: "Aprobar" })).toBeInTheDocument();
    expect(within(efrain).queryByRole("button", { name: "Aprobar" })).toBeNull();
    expect(within(efrain).queryByRole("button", { name: "Rechazar" })).toBeNull();
  });

  it("si no decide ninguna, se explica quién sí", async () => {
    await calcular([extra(2, "Efraín Pérez")]);
    expect(await screen.findByText(/Las decide el jefe de cada persona o dirección/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Aprobar" })).toBeNull();
  });
});
