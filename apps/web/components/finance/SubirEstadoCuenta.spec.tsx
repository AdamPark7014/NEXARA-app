import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SubirEstadoCuenta from "./SubirEstadoCuenta";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

afterEach(() => vi.unstubAllGlobals());

describe("Subir estado de cuenta (FIN-04)", () => {
  it("enseña la vista previa y guarda solo lo nuevo", async () => {
    const llamadas: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        llamadas.push(String(url));
        if (String(url).includes("soloVer=1")) {
          return json({
            total: 2, nuevos: 1, duplicados: 1, abonos: 11600, cargos: 0, saldoArchivo: 50000, saldoPlataforma: 38400, diferencia: 11600,
            movimientos: [
              { date: "2026-12-02", amount: 11600, isDebit: false, description: "SPEI CLIENTE", reference: "S1", yaEstaba: false },
              { date: "2026-12-01", amount: 500, isDebit: true, description: "COMISION", reference: null, yaEstaba: true },
            ],
          });
        }
        return json({ count: 1, duplicados: 1 });
      }),
    );
    const onImportado = vi.fn();
    const { container } = render(<SubirEstadoCuenta token="jwt" cuentaId={5} cuentaNombre="BBVA" onImportado={onImportado} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "edo.csv", { type: "text/csv" })] } });
    expect(await screen.findByText(/1 nuevos/)).toBeTruthy();
    expect(screen.getByText("Ya estaba")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Guardar 1 nuevo" }));
    await waitFor(() => expect(onImportado).toHaveBeenCalled());
    expect(llamadas.filter((u) => u.includes("accounts/5/estado-cuenta"))).toHaveLength(2);
  });
});
