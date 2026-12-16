import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SeccionExpediente from "./SeccionExpediente";
import type { ExpedienteProyecto } from "@/lib/proyectos-api";

/**
 * «Factura de un proyecto se liga al proyecto» (Adam, lista del 14-12-2026, punto 3.15): dentro del
 * proyecto, junto a sus cotizaciones, salen sus facturas; solo si el servidor las manda (quien ve facturas).
 */

const obtenerExpediente = vi.hoisted(() => vi.fn());
vi.mock("@/lib/proyectos-api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/proyectos-api")>();
  return { ...real, obtenerExpediente };
});

const BASE: ExpedienteProyecto = {
  proyectoId: 9,
  cotizaciones: { delProyecto: [], otrasDelCliente: [], conversion: { total: 0, aprobadas: 0, rechazadas: 0, abiertas: 0, porcentaje: null } },
  disenos: [],
  viaticos: [],
  vehiculos: [],
  herramientas: [],
  facturas: null,
  asistencias: [],
  gente: [],
  actividades: { total: 0, campo: 0, administrativas: 0 },
};

beforeEach(() => obtenerExpediente.mockReset());

describe("facturas dentro del proyecto", () => {
  it("lista las facturas con su folio, estado y total, y resume lo facturado y lo que falta por cobrar", async () => {
    obtenerExpediente.mockResolvedValue({
      ...BASE,
      facturas: {
        filas: [
          { id: 20, folio: "FAC-20", status: "PARTIALLY_PAID", emitida: true, timbrada: true, esAnticipo: true, fecha: "2026-12-01T00:00:00.000Z", liga: "cotizacion", total: 1160, pagado: 160, saldo: 1000, currency: "MXN" },
          { id: 21, folio: "FAC-21", status: "DRAFT", emitida: false, timbrada: false, esAnticipo: false, fecha: "2026-12-05T00:00:00.000Z", liga: "directa", total: 500, pagado: 0, saldo: 0, currency: "MXN" },
        ],
        resumen: { emitidas: 1, facturado: 1160, cobrado: 160, porCobrar: 1000 },
      },
    });
    render(<SeccionExpediente proyectoId={9} token="t" vista="cotizaciones" />);

    const liga = await screen.findByRole("link", { name: "FAC-20" });
    expect(liga.getAttribute("href")).toContain("/erp/invoicing/20");
    expect(screen.getByText("Pago parcial")).toBeInTheDocument();
    expect(screen.getByText("Borrador")).toBeInTheDocument();
    expect(screen.getByText(/Anticipo/)).toBeInTheDocument();
    expect(screen.getByText(/\$1,160\.00 facturados · \$160\.00 cobrados · \$1,000\.00 por cobrar/)).toBeInTheDocument();
  });

  it("con permiso pero sin facturas lo dice en una línea", async () => {
    obtenerExpediente.mockResolvedValue({ ...BASE, facturas: { filas: [], resumen: { emitidas: 0, facturado: 0, cobrado: 0, porCobrar: 0 } } });
    render(<SeccionExpediente proyectoId={9} token="t" vista="cotizaciones" />);
    expect(await screen.findByText("Este proyecto todavía no tiene facturas.")).toBeInTheDocument();
  });

  it("si el servidor no las manda (quien no ve facturas) la sección no aparece", async () => {
    obtenerExpediente.mockResolvedValue(BASE);
    render(<SeccionExpediente proyectoId={9} token="t" vista="cotizaciones" />);
    await screen.findByText("Este proyecto todavía no tiene cotizaciones ligadas.");
    expect(screen.queryByText(/Facturas/)).not.toBeInTheDocument();
  });
});
