import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import ProyectoDetallePage from "./page";

/** La pestaña Historial de un proyecto: el expediente del proyecto, dentro de su ficha. */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useParams: () => ({ id: "7" }),
  usePathname: () => "/erp/proyectos/7",
  useSearchParams: () => new URLSearchParams(""),
}));

vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ user: { id: 1, nombre: "Ada Lovelace", email: "ada@nexara.mx" }, token: "jwt" }),
}));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const ADA = { id: 1, nombre: "Ada Lovelace", email: "ada@nexara.mx" };

const PROYECTO = {
  id: 7,
  title: "Videovigilancia Plaza Norte",
  description: "Cámaras en accesos y estacionamiento.",
  objective: "Ver todas las entradas desde la oficina central.",
  scopeSummary: null,
  projectType: "INSTALACION_CCTV",
  siteCount: 2,
  status: "ACTIVE",
  vendorId: 1,
  responsableId: 1,
  clientId: 50,
  startDate: "2026-09-01T00:00:00.000Z",
  endDate: "2026-10-30T00:00:00.000Z",
  actualStartDate: "2026-09-02T00:00:00.000Z",
  actualEndDate: null,
  budgetAmount: 250000,
  currency: "MXN",
  cotizacionId: null,
  cancelReason: null,
  vendor: ADA,
  responsable: ADA,
  client: { id: 50, name: "Plaza Norte", contactEmail: null, contactPhone: null },
  salesProject: null,
  cotizacion: null,
  milestones: [],
  scopeItems: [],
  requirements: [],
  members: [{ id: 1, userId: 1, role: "RESPONSABLE", rolEtiqueta: "Responsable", user: ADA }],
  documents: [],
  activities: [],
  resumen: {
    salud: "EN_RIESGO",
    etiqueta: "En riesgo",
    enRiesgo: true,
    diasDeRetraso: 0,
    diasRestantes: 43,
    hitosVencidos: 0,
    motivo: "Sin hitos.",
    avance: { total: 0, cerradas: 0, finalizadas: 0, abiertas: 0, porcentaje: 0, origen: "hitos" },
    requerimientos: { total: 0, cumplidos: 0, pendientes: 0, porcentaje: null },
    estadoEtiqueta: "En curso",
  },
};

const EXPEDIENTE = {
  tipo: "OperationalProject",
  registroId: 7,
  puedeComentar: true,
  entradas: [
    {
      id: 31,
      at: "2026-11-27T14:02:00.000Z",
      clase: "cambio",
      origen: "web",
      autor: { id: 1, nombre: "Ada Lovelace" },
      titulo: "cambió la fecha de fin",
      campos: [{ campo: "endDate", etiqueta: "Fin planeado", antes: "30 oct 2026", despues: "15 nov 2026" }],
      nota: null,
      motor: null,
    },
  ],
};

describe("proyecto · pestaña Historial", () => {
  it("abre el historial del proyecto dentro de su ficha, con el antes y el después", async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        urls.push(url);
        if (url.includes("expediente/OperationalProject/7")) return json(EXPEDIENTE);
        if (url.includes("users/assignable")) return json([]);
        if (url.endsWith("proyectos/7")) return json(PROYECTO);
        return json({ message: "Sin respuesta de prueba" }, 500);
      }),
    );
    const user = userEvent.setup();
    render(<ProyectoDetallePage />);

    // El expediente solo se pide cuando se abre la pestaña.
    await screen.findByRole("heading", { name: "Videovigilancia Plaza Norte" });
    expect(urls.some((u) => u.includes("expediente/OperationalProject"))).toBe(false);

    await user.click(screen.getByRole("button", { name: "Historial de cambios" }));
    expect(screen.getByRole("tab", { name: "General" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: "General" })).toBeInTheDocument();

    const panel = screen.getByRole("tabpanel", { name: "Historial" });
    expect(await within(panel).findByText("Fin planeado")).toBeInTheDocument();
    expect(within(panel).getByText("30 oct 2026")).toHaveTextContent("Antes: 30 oct 2026");
    expect(within(panel).getByText("15 nov 2026")).toHaveTextContent("Después: 15 nov 2026");
    expect(urls.some((u) => u.includes("/api/expediente/OperationalProject/7?limite=100"))).toBe(true);
    expect(within(panel).getByRole("button", { name: "Agregar" })).toBeInTheDocument();
  });
});
