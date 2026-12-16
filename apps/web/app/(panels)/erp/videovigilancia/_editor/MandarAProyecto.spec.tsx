import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  proyectosParaPlanos: vi.fn(async (): Promise<unknown> => [
    { id: 9, nombre: "CCTV bodega norte", cliente: "TaskUs", estado: "ACTIVE" },
    { id: 10, nombre: "Control de acceso", cliente: null, estado: "ACTIVE" },
  ]),
  actividadesParaPlano: vi.fn(async (): Promise<unknown> => [
    { id: 31, folio: "A-0031", titulo: "Armar planos de la bodega", delProyecto: true },
    { id: 32, folio: "A-0032", titulo: "Planos pendientes", delProyecto: false },
  ]),
  enviarPlanosAProyecto: vi.fn(async (): Promise<unknown> => null),
  vinculoProyecto: vi.fn(async () => null),
}));
vi.mock("@/lib/cctv/api", async (original) => ({ ...(await original<object>()), ...api }));
vi.mock("@/lib/cctv/planoImagen", () => ({ elementoAPng: vi.fn(async () => new Blob(["x"], { type: "image/png" })) }));

import { MandarAProyecto } from "./JuegoDePlanos";

/**
 * Puntos 3.16 y 8.6 (Adam, 13-12-2026): «Cuando hace un plano uno de los arquitectos para un proyecto… tiene que
 * poder llenarlo en el sistema… Todo este tema administrativo también se tiene que llevar». Al mandar los planos,
 * quien los armó dice de qué actividad suya salen, y esa actividad queda ligada al plano y al proyecto.
 */
function montar(actual: number | null = null) {
  const onHecho = vi.fn();
  render(
    <MandarAProyecto
      token="jwt"
      disenoId={40}
      version={3}
      laminas={1}
      actual={actual}
      hojas={() => [document.createElement("article")]}
      guardar={async () => undefined}
      onCerrar={vi.fn()}
      onHecho={onHecho}
    />,
  );
  return { onHecho };
}

/** Elige el proyecto y deja que termine de llegar la lista de actividades de ese proyecto. */
const elegirProyecto = async (nombre: string) => {
  const radio = await screen.findByRole("radio", { name: new RegExp(nombre) });
  await act(async () => {
    fireEvent.click(radio);
  });
};
const actividad = () => screen.findByRole("combobox", { name: "Actividad de la que sale este plano" });

describe("Mandar al proyecto: el plano cuenta como actividad", () => {
  beforeEach(() => {
    Object.values(api).forEach((f) => f.mockClear());
  });

  it("no pregunta por la actividad hasta que se elige el proyecto", async () => {
    montar();
    await screen.findByRole("radio", { name: /CCTV bodega norte/ });

    expect(screen.queryByRole("combobox", { name: "Actividad de la que sale este plano" })).toBeNull();
    expect(api.actividadesParaPlano).not.toHaveBeenCalled();
  });

  it("al elegir el proyecto trae las actividades abiertas de quien manda", async () => {
    montar();
    await elegirProyecto("CCTV bodega norte");

    const lista = await actividad();
    expect(api.actividadesParaPlano).toHaveBeenCalledWith("jwt", 9);
    expect([...lista.querySelectorAll("option")].map((o) => o.textContent)).toEqual([
      "Ninguna: solo mandar los planos",
      "A-0031 · Armar planos de la bodega",
      "A-0032 · Planos pendientes (aún sin proyecto)",
    ]);
  });

  it("manda la actividad elegida junto con los planos", async () => {
    const { onHecho } = montar();
    await elegirProyecto("CCTV bodega norte");
    fireEvent.change(await actividad(), { target: { value: "31" } });
    fireEvent.click(screen.getByRole("button", { name: "Mandar planos" }));

    await waitFor(() => expect(onHecho).toHaveBeenCalled());
    expect(api.enviarPlanosAProyecto).toHaveBeenCalledWith("jwt", 40, 9, 3, expect.any(Array), 31);
  });

  it("sin elegir actividad, los planos se mandan como siempre", async () => {
    const { onHecho } = montar();
    await elegirProyecto("CCTV bodega norte");
    await actividad();
    fireEvent.click(screen.getByRole("button", { name: "Mandar planos" }));

    await waitFor(() => expect(onHecho).toHaveBeenCalled());
    expect(api.enviarPlanosAProyecto).toHaveBeenCalledWith("jwt", 40, 9, 3, expect.any(Array), null);
  });

  it("al cambiar de proyecto se olvida la actividad del anterior", async () => {
    const { onHecho } = montar();
    await elegirProyecto("CCTV bodega norte");
    fireEvent.change(await actividad(), { target: { value: "31" } });
    api.actividadesParaPlano.mockResolvedValueOnce([{ id: 50, folio: "A-0050", titulo: "Planos de acceso", delProyecto: true }]);
    await elegirProyecto("Control de acceso");
    await waitFor(() => expect(api.actividadesParaPlano).toHaveBeenLastCalledWith("jwt", 10));
    await screen.findByRole("option", { name: "A-0050 · Planos de acceso" });
    fireEvent.click(screen.getByRole("button", { name: "Mandar planos" }));

    await waitFor(() => expect(onHecho).toHaveBeenCalled());
    expect(api.enviarPlanosAProyecto).toHaveBeenCalledWith("jwt", 40, 10, 3, expect.any(Array), null);
  });

  it("si no tiene actividades abiertas, lo dice en una línea y deja mandar", async () => {
    api.actividadesParaPlano.mockResolvedValueOnce([]);
    montar();
    await elegirProyecto("CCTV bodega norte");

    expect(await screen.findByText(/No tienes actividades abiertas de este proyecto/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mandar planos" })).toBeEnabled();
  });

  it("si la lista de actividades falla, los planos se pueden mandar igual", async () => {
    api.actividadesParaPlano.mockRejectedValueOnce(new Error("sin red"));
    const { onHecho } = montar(9);
    await screen.findByRole("radio", { name: /CCTV bodega norte/ });
    await waitFor(() => expect(api.actividadesParaPlano).toHaveBeenCalledWith("jwt", 9));
    fireEvent.click(screen.getByRole("button", { name: "Mandar planos" }));

    await waitFor(() => expect(onHecho).toHaveBeenCalled());
    expect(api.enviarPlanosAProyecto).toHaveBeenCalledWith("jwt", 40, 9, 3, expect.any(Array), null);
  });
});

describe("enviarPlanosAProyecto", () => {
  it("lleva la actividad en la forma solo cuando se eligió", async () => {
    const real = await vi.importActual<typeof import("@/lib/cctv/api")>("@/lib/cctv/api");
    const cuerpos: FormData[] = [];
    const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) => {
      cuerpos.push(init?.body as FormData);
      return new Response("null", { status: 200, headers: { "content-type": "application/json" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    try {
      await real.enviarPlanosAProyecto("jwt", 40, 9, 3, [new Blob(["x"])], 31);
      await real.enviarPlanosAProyecto("jwt", 40, 9, 3, [new Blob(["x"])]);
    } finally {
      vi.unstubAllGlobals();
    }

    expect(cuerpos[0].get("actividadId")).toBe("31");
    expect(cuerpos[1].has("actividadId")).toBe(false);
  });
});
