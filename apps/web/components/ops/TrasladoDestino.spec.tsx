import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Adam (16-12-2026): un traslado «tengan que ponerle… de qué proyecto es o de qué servicio», con el título
 * «Traslado Tlaxcala» el sistema «detecte qué cliente es y puedan cambiarlo si está mal».
 */
const api = vi.hoisted(() => ({ fetchPropuestaDeTraslado: vi.fn() }));
vi.mock("@/lib/ops-activities-api", async (original) => ({ ...(await original<typeof import("@/lib/ops-activities-api")>()), ...api }));

import TrasladoDestino from "./TrasladoDestino";

const PROYECTOS = [
  { id: 11, title: "Videovigilancia planta Tlaxcala", status: "ACTIVE", client: { id: 4, name: "Ánfora Industrial" } },
  { id: 12, title: "Migración Centro de monitoreo", status: "ACTIVE", client: { id: 7, name: "IPADE" } },
  { id: 13, title: "Renovación CCTV", status: "ACTIVE", client: { id: 7, name: "IPADE" } },
];

const SERVICIO = [{ id: 40, nombre: "TaskUs" }];

function pintar(titulo: string) {
  const onChange = vi.fn();
  function Formulario() {
    const [value, setValue] = React.useState("");
    return <TrasladoDestino token="tok" titulo={titulo} proyectos={PROYECTOS} clientesServicio={SERVICIO} value={value} onChange={(v) => { onChange(v); setValue(v); }} esperaMs={0} />;
  }
  render(<Formulario />);
  return { onChange };
}

describe("De qué proyecto es el traslado", () => {
  beforeEach(() => api.fetchPropuestaDeTraslado.mockReset());

  it("con «Traslado Tlaxcala» propone el proyecto, dice por qué y lo deja cambiar", async () => {
    api.fetchPropuestaDeTraslado.mockResolvedValue({
      esTraslado: true,
      exigir: true,
      propuesta: { proyectoId: 11, clienteId: 4, cliente: "Ánfora Industrial", porque: "Tlaxcala", texto: "Proyecto «Videovigilancia planta Tlaxcala» de Ánfora Industrial (por «Tlaxcala»)" },
    });
    const { onChange } = pintar("Traslado Tlaxcala");
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("11"));
    expect(await screen.findByText(/Lo propuso el título: Proyecto «Videovigilancia planta Tlaxcala» de Ánfora Industrial/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("¿De qué es este traslado?"), { target: { value: "12" } });
    expect(onChange).toHaveBeenLastCalledWith("12");
  });

  it("si solo el cliente es claro, enseña sus proyectos y pide cuál", async () => {
    api.fetchPropuestaDeTraslado.mockResolvedValue({
      esTraslado: true,
      exigir: true,
      propuesta: { proyectoId: null, clienteId: 7, cliente: "IPADE", porque: "IPADE", texto: "Cliente IPADE (por «IPADE»): elige cuál de sus proyectos" },
    });
    const { onChange } = pintar("Traslado IPADE");
    expect(await screen.findByText("Parece de IPADE: elige cuál de sus proyectos.")).toBeTruthy();
    const opciones = Array.from((screen.getByLabelText("¿De qué es este traslado?") as HTMLSelectElement).options).map((o) => o.textContent);
    expect(opciones).toEqual(["Elige de qué es", "Migración Centro de monitoreo · IPADE", "Renovación CCTV · IPADE", "Otro cliente…"]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("sin pista, pide el proyecto y explica cómo escribir el título", async () => {
    api.fetchPropuestaDeTraslado.mockResolvedValue({ esTraslado: true, exigir: true, propuesta: null });
    pintar("Traslado a la planta");
    expect(await screen.findByText(/Pon el cliente o el lugar en el título, por ejemplo «Traslado Tlaxcala», o elige el proyecto, el cliente de servicio o «De oficina»/)).toBeTruthy();
  });

  it("Adam 17-12: además del proyecto, un cliente de servicio o «De oficina»", async () => {
    api.fetchPropuestaDeTraslado.mockResolvedValue({ esTraslado: true, exigir: true, propuesta: null });
    const { onChange } = pintar("Traslado a la planta");
    const select = (await screen.findByLabelText("¿De qué es este traslado?")) as HTMLSelectElement;
    const opciones = Array.from(select.options).map((o) => o.textContent);
    expect(opciones).toContain("TaskUs · cliente de servicio");
    expect(opciones).toContain("De oficina (interno)");
    fireEvent.change(select, { target: { value: "s:40" } });
    expect(onChange).toHaveBeenLastCalledWith("s:40");
    expect(await screen.findByText("Su pasaje y sus gastos entran al cliente de servicio TaskUs.")).toBeTruthy();
    fireEvent.change(select, { target: { value: "oficina" } });
    expect(onChange).toHaveBeenLastCalledWith("oficina");
    expect(await screen.findByText("De oficina: sin proyecto ni cliente, su pasaje queda en Operativo.")).toBeTruthy();
  });

  it("si el título no es un traslado no enseña nada", async () => {
    api.fetchPropuestaDeTraslado.mockResolvedValue({ esTraslado: false, exigir: true, propuesta: null });
    const { container } = render(<TrasladoDestino token="tok" titulo="Revisar NVR" proyectos={PROYECTOS} value="" onChange={vi.fn()} esperaMs={0} />);
    await waitFor(() => expect(container.textContent).toBe(""));
    expect(api.fetchPropuestaDeTraslado).not.toHaveBeenCalled();
  });
});
