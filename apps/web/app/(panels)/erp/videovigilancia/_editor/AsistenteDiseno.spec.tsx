import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const leer = vi.hoisted(() => vi.fn());
vi.mock("@/lib/cctv/api", () => ({ leerFraseDeSitio: leer }));

import AsistenteDiseno from "./AsistenteDiseno";

describe("Diseñar con IA en un solo chat", () => {
  it("con plano: lo manda al editor con lo que se escribió, sin gastar la IA de frase", () => {
    const onPlano = vi.fn();
    const { container } = render(<AsistenteDiseno token="t" hayContenido={false} tiposPlano=".png" onCerrar={() => {}} onArmado={() => {}} onPlano={onPlano} />);
    const input = document.body.querySelector('input[type="file"]') as HTMLInputElement;
    const f = new File(["x"], "planta.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [f] } });
    fireEvent.change(screen.getByLabelText("Qué necesitas"), { target: { value: "8 cámaras en el patio" } });
    fireEvent.click(screen.getByRole("button", { name: "Leer el plano" }));
    expect(onPlano).toHaveBeenCalledWith(f, "8 cámaras en el patio");
    expect(leer).not.toHaveBeenCalled();
    expect(container).toBeTruthy();
  });

  it("solo texto: arma el diseño con la frase", async () => {
    leer.mockResolvedValue({ anchoM: 20, fondoM: 10, alturaM: 3, camaras: 4, accesos: 0, barrera: false, sismica: false, sirena: false, grabacionDias: 15, marca: "", areas: [] });
    const onArmado = vi.fn();
    render(<AsistenteDiseno token="t" hayContenido={false} tiposPlano=".png" onCerrar={() => {}} onArmado={onArmado} onPlano={() => {}} />);
    fireEvent.change(screen.getByLabelText("Qué necesitas"), { target: { value: "Oficina de 20 por 10 con 4 cámaras" } });
    fireEvent.click(screen.getByRole("button", { name: "Diseñar" }));
    await vi.waitFor(() => expect(onArmado).toHaveBeenCalled());
    expect(leer).toHaveBeenCalledWith("t", "Oficina de 20 por 10 con 4 cámaras");
  });
});
