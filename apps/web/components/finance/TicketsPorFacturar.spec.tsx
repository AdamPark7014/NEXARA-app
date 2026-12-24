import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import TicketsPorFacturar from "./TicketsPorFacturar";
import { facturarTicket, fetchPorFacturar } from "@/lib/gestion-viaticos-api";

vi.mock("@/lib/gestion-viaticos-api", async (orig) => ({
  ...(await orig<typeof import("@/lib/gestion-viaticos-api")>()),
  fetchPorFacturar: vi.fn(),
  facturarTicket: vi.fn(),
}));

const ticket = { id: 31, tipo: "GASOLINA", monto: 500, fotoUrl: "/a.jpg", viatico: { User: { nombre: "Erick" } } };

describe("tickets por facturar", () => {
  it("la contadora sube el XML y el PDF juntos; otro archivo no se manda", async () => {
    vi.mocked(fetchPorFacturar).mockResolvedValue({ items: [ticket], puedeFacturarTickets: true } as never);
    vi.mocked(facturarTicket).mockResolvedValue({} as never);
    const { container } = render(<TicketsPorFacturar token="tok" />);
    await userEvent.click(await screen.findByRole("button", { name: "Subir factura" }));
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const xml = new File(["x"], "f.xml", { type: "text/xml" });
    const pdf = new File(["x"], "f.pdf", { type: "application/pdf" });
    await userEvent.upload(input, [xml, pdf]);
    await waitFor(() => expect(facturarTicket).toHaveBeenCalledWith("tok", 31, { accion: "facturado" }, { xml, pdf }));
  });

  it("quien no factura solo ve el ticket", async () => {
    vi.mocked(fetchPorFacturar).mockResolvedValue({ items: [ticket], puedeFacturarTickets: false } as never);
    render(<TicketsPorFacturar token="tok" />);
    expect(await screen.findByRole("button", { name: "Ver ticket" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "No facturable" })).toBeNull();
  });
});
