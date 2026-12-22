import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import RevisarEnVisor from "./RevisarEnVisor";
import type { LecturaDeFoto } from "@/lib/gestion-viaticos-api";

const campo = () => screen.getByLabelText("Total del ticket") as HTMLInputElement;
const aprobar = () => screen.getByRole("button", { name: "Aprobar" }) as HTMLButtonElement;

function abrir(leer: () => Promise<LecturaDeFoto>) {
  const onAprobar = vi.fn().mockResolvedValue(undefined);
  render(<RevisarEnVisor leer={leer} onAprobar={onAprobar} onRechazar={vi.fn()} onListo={vi.fn()} />);
  return onAprobar;
}

/** Adam, 22-12-2026: «se supone que la ia debe leer el ticket y ponerselo y ella aprueba o edita el monto». */
describe("el total de la foto suelta", () => {
  it("mientras lee lo dice; al terminar el total ya está puesto y nada se aprueba solo", async () => {
    let listo!: (r: LecturaDeFoto) => void;
    const leer = vi.fn(() => new Promise<LecturaDeFoto>((ok) => (listo = ok)));
    const onAprobar = abrir(leer);
    expect(screen.getByText(/Leyendo el total/)).toBeTruthy();
    expect(aprobar().disabled).toBe(true);
    await act(async () => listo({ importe: 120.5, mensaje: "La IA leyó este total. Compáralo con la foto." }));
    expect(campo().value).toBe("120.5");
    expect(screen.getByText(/Compáralo con la foto/)).toBeTruthy();
    expect(onAprobar).not.toHaveBeenCalled();
    fireEvent.click(aprobar());
    await waitFor(() => expect(onAprobar).toHaveBeenCalledWith(120.5));
    expect(leer).toHaveBeenCalledTimes(1);
  });

  it("se puede corregir, y dice qué había leído la IA", async () => {
    const onAprobar = abrir(async () => ({ importe: 120.5, mensaje: "La IA leyó este total." }));
    await screen.findByDisplayValue("120.5");
    fireEvent.change(campo(), { target: { value: "" } });
    expect(screen.getByText("Escribe el total para aprobar.")).toBeTruthy();
    expect(aprobar().disabled).toBe(true);
    fireEvent.change(campo(), { target: { value: "125" } });
    expect(screen.getByText(/La IA leyó \$120\.50/)).toBeTruthy();
    fireEvent.click(aprobar());
    await waitFor(() => expect(onAprobar).toHaveBeenCalledWith(125));
  });

  it("una lectura que llega tarde no pisa lo que ya se escribió", async () => {
    let listo!: (r: LecturaDeFoto) => void;
    abrir(() => new Promise<LecturaDeFoto>((ok) => (listo = ok)));
    fireEvent.change(campo(), { target: { value: "99" } });
    expect(aprobar().disabled).toBe(false);
    await act(async () => listo({ importe: 120.5, mensaje: "La IA leyó este total." }));
    expect(campo().value).toBe("99");
    expect(screen.getByText(/La IA leyó \$120\.50/)).toBeTruthy();
  });

  it("si la lectura falla, pide escribirlo y deja aprobar", async () => {
    const onAprobar = abrir(async () => {
      throw new Error("HTTP 404");
    });
    expect(await screen.findByText("No se pudo leer la foto. Escribe el total que se ve.")).toBeTruthy();
    fireEvent.change(campo(), { target: { value: "80" } });
    fireEvent.click(aprobar());
    await waitFor(() => expect(onAprobar).toHaveBeenCalledWith(80));
  });
});
