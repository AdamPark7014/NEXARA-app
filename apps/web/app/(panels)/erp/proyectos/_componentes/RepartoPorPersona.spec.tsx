import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlaneacionProyecto, RepartoPlan } from "@/lib/proyectos-api";

const api = vi.hoisted(() => ({ guardarReparto: vi.fn(async (): Promise<unknown> => ({})) }));
vi.mock("@/lib/proyectos-api", async (original) => ({ ...(await original<object>()), ...api }));

import RepartoPorPersona, { calcularReparto, textoPorDia } from "./RepartoPorPersona";

/**
 * Punto 3.5 (Adam, 13-12-2026): «que dividan el trabajo entre las 4 personas, pero tú puedas customizarlo a darle a
 * cada quien el trabajo que tú creas apto… Puede ser que a cada quien le toquen 10 metros de tubería, 10 metros de
 * cableado y 10 cámaras, o puede ser que a uno le toquen 30 cámaras y al otro 10 cámaras y 40 metros de tubería…
 * ¿cuánto te tiene que hacer cada persona por día?».
 */
const PARTIDAS = [
  { concepto: "Cámaras", cantidad: 40, horasPorUnidad: 1.5 },
  { concepto: "Tubería (m)", cantidad: 40, horasPorUnidad: 0.2 },
];
const persona = (userId: number, nombre: string, camaras = 10, tuberia = 10) => ({
  userId,
  nombre,
  partidas: [
    { concepto: "Cámaras", cantidad: camaras, horas: camaras * 1.5, porDia: camaras / 10 },
    { concepto: "Tubería (m)", cantidad: tuberia, horas: tuberia * 0.2, porDia: tuberia / 10 },
  ],
  horas: camaras * 1.5 + tuberia * 0.2,
  horasPorDia: Math.round(((camaras * 1.5 + tuberia * 0.2) / 10) * 10) / 10,
  pasaLaJornada: false,
});
const REPARTO: RepartoPlan = {
  origen: "PAREJO",
  dias: 10,
  personas: [persona(11, "Pedro"), persona(12, "Juan"), persona(13, "Oscar"), persona(14, "Genaro")],
  partidas: [
    { concepto: "Cámaras", cantidad: 40, repartido: 40, falta: 0 },
    { concepto: "Tubería (m)", cantidad: 40, repartido: 40, falta: 0 },
  ],
  completo: true,
};
const plan = (reparto: RepartoPlan = REPARTO) => ({ proyectoId: 7, tienePlan: true, partidas: PARTIDAS, jornada: 8, reparto }) as unknown as PlaneacionProyecto;

function montar(p: PlaneacionProyecto = plan(), puedeEditar = true) {
  const onGuardado = vi.fn();
  render(<RepartoPorPersona proyectoId={7} token="jwt" plan={p} puedeEditar={puedeEditar} onGuardado={onGuardado} />);
  return { onGuardado };
}
const de = (nombre: string) => within(screen.getByRole("listitem", { name: nombre }));
const campo = (concepto: string, nombre: string) => screen.getByRole("spinbutton", { name: `${concepto} de ${nombre}` }) as HTMLInputElement;

describe("calcularReparto", () => {
  it("con lo que se escribe dice horas, cuánto por día y lo que falta de cada partida", () => {
    const r = calcularReparto(PARTIDAS, [11, 12], { "11:Cámaras": "30", "12:Cámaras": "5", "12:Tubería (m)": "40" }, 10, 8);

    expect(r.personas[11]).toEqual({ horas: 45, horasPorDia: 4.5, pasaLaJornada: false, porDia: { "Cámaras": 3, "Tubería (m)": 0 } });
    expect(r.personas[12]).toMatchObject({ horas: 15.5, horasPorDia: 1.6 });
    expect(r.partidas).toEqual([
      { concepto: "Cámaras", cantidad: 40, repartido: 35, falta: 5 },
      { concepto: "Tubería (m)", cantidad: 40, repartido: 40, falta: 0 },
    ]);
  });

  it("avisa cuando a alguien le toca más de su jornada", () => {
    const r = calcularReparto(PARTIDAS, [11], { "11:Cámaras": "40" }, 5, 8);
    expect(r.personas[11]).toMatchObject({ horas: 60, horasPorDia: 12, pasaLaJornada: true });
  });

  it("sin días estipulados no dice cuánto por día", () => {
    const r = calcularReparto(PARTIDAS, [11], { "11:Cámaras": "40" }, 0, 8);
    expect(r.personas[11]).toMatchObject({ horasPorDia: null, pasaLaJornada: false, porDia: { "Cámaras": null } });
  });
});

describe("textoPorDia", () => {
  it("dice cuánto toca por día", () => {
    expect(textoPorDia(20, 2, 10)).toBe("2 por día");
    expect(textoPorDia(12, 0.4, 32)).toBe("0.4 por día");
  });

  it("una pieza suelta en muchos días no es «0 por día»: dice cuántas son en todo el plazo", () => {
    expect(textoPorDia(1, 0, 32)).toBe("1 en los 32 días");
    expect(textoPorDia(2, 0, 45)).toBe("2 en los 45 días");
  });

  it("sin cantidad no promete nada, y sin días estipulados no dice nada", () => {
    expect(textoPorDia(0, 0, 32)).toBe("0 por día");
    expect(textoPorDia(5, null, 0)).toBeUndefined();
  });
});

describe("Reparto por persona", () => {
  beforeEach(() => api.guardarReparto.mockClear());

  it("enseña el reparto parejo: a cada quien lo suyo y cuánto por día", () => {
    montar();

    expect(screen.getByText(/El sistema lo repartió parejo entre 4 personas de campo/)).toBeInTheDocument();
    expect(screen.getByText(/Para terminar en 10 días de trabajo/)).toBeInTheDocument();
    expect(campo("Cámaras", "Pedro").value).toBe("10");
    expect(campo("Tubería (m)", "Genaro").value).toBe("10");
    expect(de("Pedro").getByText("17 h en total · 1.7 h al día")).toBeInTheDocument();
    expect(de("Pedro").getAllByText("1 por día")).toHaveLength(2);
  });

  it("al ajustar a una persona se recalculan sus horas y lo que falta por repartir", () => {
    montar();
    fireEvent.change(campo("Cámaras", "Pedro"), { target: { value: "30" } });
    fireEvent.change(campo("Cámaras", "Juan"), { target: { value: "0" } });
    fireEvent.change(campo("Cámaras", "Oscar"), { target: { value: "0" } });
    fireEvent.change(campo("Cámaras", "Genaro"), { target: { value: "5" } });

    expect(de("Pedro").getByText("47 h en total · 4.7 h al día")).toBeInTheDocument();
    expect(de("Pedro").getByText("3 por día")).toBeInTheDocument();
    expect(screen.getByText("Faltan 5 de «Cámaras» por repartir.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar reparto" })).toBeEnabled();
  });

  it("no deja guardar si se repartió más de lo que tiene el plan, y dice cuánto", () => {
    montar();
    fireEvent.change(campo("Cámaras", "Pedro"), { target: { value: "15" } });

    expect(screen.getByText("Repartiste 45 de «Cámaras» y el plan tiene 40.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar reparto" })).toBeDisabled();
  });

  it("avisa si a alguien le toca más de su jornada", () => {
    montar(plan({ ...REPARTO, dias: 5 }));
    fireEvent.change(campo("Cámaras", "Pedro"), { target: { value: "40" } });

    expect(de("Pedro").getByText("Más de su jornada de 8 h")).toBeInTheDocument();
  });

  it("guarda lo que quedó escrito, sin los ceros, y avisa con el plan nuevo", async () => {
    const nuevo = { ...plan(), reparto: { ...REPARTO, origen: "AJUSTADO" as const } };
    api.guardarReparto.mockResolvedValueOnce(nuevo);
    const { onGuardado } = montar();
    fireEvent.change(campo("Cámaras", "Pedro"), { target: { value: "30" } });
    fireEvent.change(campo("Cámaras", "Juan"), { target: { value: "10" } });
    fireEvent.change(campo("Cámaras", "Oscar"), { target: { value: "" } });
    fireEvent.change(campo("Cámaras", "Genaro"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar reparto" }));

    await waitFor(() => expect(onGuardado).toHaveBeenCalledWith(nuevo));
    expect(api.guardarReparto).toHaveBeenCalledWith("jwt", 7, {
      reparto: [
        { userId: 11, concepto: "Cámaras", cantidad: 30 },
        { userId: 11, concepto: "Tubería (m)", cantidad: 10 },
        { userId: 12, concepto: "Cámaras", cantidad: 10 },
        { userId: 12, concepto: "Tubería (m)", cantidad: 10 },
        { userId: 13, concepto: "Tubería (m)", cantidad: 10 },
        { userId: 14, concepto: "Tubería (m)", cantidad: 10 },
      ],
    });
    expect(await screen.findByText("Reparto guardado.")).toBeInTheDocument();
  });

  it("si la API no lo acepta, enseña su mensaje y lo escrito se queda", async () => {
    api.guardarReparto.mockRejectedValueOnce(new Error("Solo se reparte entre la gente de campo del equipo de este proyecto."));
    montar();
    fireEvent.change(campo("Cámaras", "Pedro"), { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar reparto" }));

    expect(await screen.findByText(/Solo se reparte entre la gente de campo/)).toBeInTheDocument();
    expect(campo("Cámaras", "Pedro").value).toBe("8");
  });

  it("con un reparto ajustado ofrece volver al parejo", async () => {
    const parejo = plan();
    api.guardarReparto.mockResolvedValueOnce(parejo);
    const { onGuardado } = montar(plan({ ...REPARTO, origen: "AJUSTADO" }));

    expect(screen.getByText(/Ajustado por quien lleva el proyecto/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Volver al reparto parejo" }));

    await waitFor(() => expect(onGuardado).toHaveBeenCalledWith(parejo));
    expect(api.guardarReparto).toHaveBeenCalledWith("jwt", 7, { parejo: true });
  });

  it("con el reparto parejo no ofrece volver a él", () => {
    montar();
    expect(screen.queryByRole("button", { name: "Volver al reparto parejo" })).toBeNull();
  });

  it("sin gente de campo en el equipo dice qué hacer y no enseña campos", () => {
    montar(plan({ ...REPARTO, personas: [], completo: false }));

    expect(screen.getByText(/Suma al equipo a quienes van a trabajar en campo/)).toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(screen.queryByRole("button", { name: "Guardar reparto" })).toBeNull();
  });

  it("quien no puede editar lo ve sin poder cambiarlo", () => {
    montar(plan(), false);

    expect(campo("Cámaras", "Pedro")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Guardar reparto" })).toBeNull();
  });

  it("sin reparto (plan sin partidas o API vieja) no pinta nada", () => {
    const { container } = render(
      <RepartoPorPersona proyectoId={7} token="jwt" plan={{ ...plan(), reparto: null } as PlaneacionProyecto} puedeEditar onGuardado={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
