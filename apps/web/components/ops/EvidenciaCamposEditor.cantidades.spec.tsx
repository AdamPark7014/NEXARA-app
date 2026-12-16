import React, { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import EvidenciaCamposEditor from "./EvidenciaCamposEditor";
import { campoVacio, sumarPropuesta, type CampoBorrador } from "@/lib/evidencia-campos";

/**
 * «Evidencia antes y después por cámara; cable y tubería por tramo de máximo 30 m; también NVR y racks»
 * (Adam, lista del 14-12-2026, punto 3.8). Quien arma la actividad da las cantidades y el servidor propone los puntos.
 */

vi.mock("@/components/UserContext", () => ({ useUser: () => ({ token: "jwt", user: { id: 1 } }) }));

const proponerCamposEstandar = vi.hoisted(() => vi.fn());
vi.mock("@/lib/evidencia-campos", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/evidencia-campos")>();
  return { ...real, proponerCamposEstandar };
});

function Editor({ inicial = [] as CampoBorrador[] }) {
  const [filas, setFilas] = useState<CampoBorrador[]>(inicial);
  return <EvidenciaCamposEditor value={filas} onChange={setFilas} />;
}

const nombres = () => screen.queryAllByLabelText(/Qué fotografiar/).map((el) => (el as HTMLInputElement).value);

// La configuración de vitest ya limpia y restaura los mocks entre pruebas (`clearMocks`, `restoreMocks`).

describe("sumarPropuesta", () => {
  it("agrega lo propuesto sin repetir lo que ya estaba y sin tocar lo existente", () => {
    const ya = [campoVacio("Cámara 1", ["ANTES"])];
    const r = sumarPropuesta(ya, [
      { nombre: "cámara 1", momentos: ["ANTES", "DESPUES"], notas: null },
      { nombre: "Cámara 2", momentos: ["ANTES", "DESPUES"], notas: "Antes: el punto." },
    ]);
    expect(r.filas.map((f) => f.nombre)).toEqual(["Cámara 1", "Cámara 2"]);
    expect(r.filas[0].momentos).toEqual(["ANTES"]);
    expect(r.filas[1]).toMatchObject({ momentos: ["ANTES", "DESPUES"], notas: "Antes: el punto." });
    expect(r).toMatchObject({ agregados: 1, sinLugar: 0 });
  });

  it("no pasa del tope de puntos y dice cuántos no cupieron", () => {
    const ya = Array.from({ length: 39 }, (_, i) => campoVacio(`Punto ${i + 1}`));
    const r = sumarPropuesta(ya, [
      { nombre: "Cámara 1", momentos: ["ANTES", "DESPUES"], notas: null },
      { nombre: "Cámara 2", momentos: ["ANTES", "DESPUES"], notas: null },
    ]);
    expect(r.filas).toHaveLength(40);
    expect(r).toMatchObject({ agregados: 1, sinLugar: 1 });
  });
});

describe("generar puntos por cantidades", () => {
  it("manda las cantidades al servidor y agrega los puntos que propone", async () => {
    proponerCamposEstandar.mockResolvedValue({
      tramoMaxM: 30, total: 4, tope: 40, cabe: true, aviso: null,
      campos: [
        { nombre: "Cable · tramo 1 (0 a 30 m)", momentos: ["ANTES", "DESPUES"], notas: null },
        { nombre: "Cable · tramo 2 (30 a 40 m)", momentos: ["ANTES", "DESPUES"], notas: null },
        { nombre: "Cámara 1", momentos: ["ANTES", "DESPUES"], notas: null },
        { nombre: "Cámara 2", momentos: ["ANTES", "DESPUES"], notas: null },
      ],
    });
    const user = userEvent.setup();
    render(<Editor />);

    await user.type(screen.getByLabelText("Cámaras"), "2");
    await user.type(screen.getByLabelText("Cable (m)"), "40");
    await user.click(screen.getByRole("button", { name: "Generar puntos" }));

    expect(proponerCamposEstandar).toHaveBeenCalledWith("jwt", { camaras: 2, cableM: 40, tuberiaM: 0, nvr: 0, racks: 0 });
    expect(await screen.findByDisplayValue("Cable · tramo 2 (30 a 40 m)")).toBeInTheDocument();
    expect(nombres()).toEqual(["Cable · tramo 1 (0 a 30 m)", "Cable · tramo 2 (30 a 40 m)", "Cámara 1", "Cámara 2"]);
    expect(screen.getByRole("status")).toHaveTextContent("Se agregaron 4 puntos, cada uno con su antes y su después.");
  });

  it("si no cabe en una actividad muestra el aviso del servidor", async () => {
    proponerCamposEstandar.mockResolvedValue({
      tramoMaxM: 30, total: 45, tope: 40, cabe: false, campos: [],
      aviso: "Son 45 puntos y en una actividad caben 40: divide el trabajo en más actividades (por día o por persona).",
    });
    const user = userEvent.setup();
    render(<Editor />);
    await user.type(screen.getByLabelText("Cámaras"), "45");
    await user.click(screen.getByRole("button", { name: "Generar puntos" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Son 45 puntos y en una actividad caben 40");
    expect(nombres()).toEqual([]);
  });

  it("sin cantidades el botón no hace nada", async () => {
    render(<Editor />);
    expect(screen.getByRole("button", { name: "Generar puntos" })).toBeDisabled();
  });

  it("si el servidor falla lo dice y no pierde lo que ya había", async () => {
    proponerCamposEstandar.mockImplementation(async () => {
      throw new Error("Sin permiso");
    });
    const user = userEvent.setup();
    render(<Editor inicial={[campoVacio("Rack")]} />);
    await user.type(screen.getByLabelText("Cámaras"), "2");
    await user.click(screen.getByRole("button", { name: "Generar puntos" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Sin permiso");
    expect(nombres()).toEqual(["Rack"]);
  });
});

/** Un solo estándar (Adam, 15-12-2026): los momentos los pone el tipo de actividad, igual que en «Asignar con IA». */
describe("el tipo de actividad viaja con las cantidades", () => {
  it("manda el tipo y el subtipo para que un mantenimiento pida antes y después", async () => {
    proponerCamposEstandar.mockResolvedValue({ tramoMaxM: 30, total: 1, tope: 40, cabe: true, aviso: null, campos: [{ nombre: "Cámara", momentos: ["ANTES", "DESPUES"], notas: null }] });
    function ConTipo() {
      const [filas, setFilas] = useState<CampoBorrador[]>([]);
      return <EvidenciaCamposEditor value={filas} onChange={setFilas} tipo="tarea" subtipo="Mantenimiento preventivo" />;
    }
    render(<ConTipo />);
    await userEvent.type(screen.getByLabelText("Cámaras"), "1");
    await userEvent.click(screen.getByRole("button", { name: "Generar puntos" }));
    expect(proponerCamposEstandar).toHaveBeenCalledWith("jwt", expect.objectContaining({ camaras: 1 }), { tipo: "tarea", subtipo: "Mantenimiento preventivo" });
  });
});
