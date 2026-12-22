import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LiquidacionResumen } from "./_parts";

describe("Anticipo: tickets por el mismo importe", () => {
  const base = { entregado: 249, comprobado: null, saldo: null, estado: "SIN_COMPROBAR" as const, enRevision: 250, ticketsEnRevision: 1 };

  it("dice cuántos no se suman, y no los cuenta como comprobados", () => {
    const { container } = render(<LiquidacionResumen liquidacion={{ ...base, ticketsSinConfirmar: 2 }} />);
    expect(container.textContent).toContain("1 ticket por $250.00 espera");
    expect(container.textContent).toContain("Hay otros 2 tickets por el mismo importe que no se suman hasta confirmar si son otros gastos.");
  });

  it("con una API vieja, sin ese dato, no agrega nada", () => {
    const { container } = render(<LiquidacionResumen liquidacion={base} />);
    expect(container.textContent).not.toContain("mismo importe");
  });
});
