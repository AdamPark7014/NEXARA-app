import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import CompletarFicha, { pendientesDeAhora } from "./CompletarFicha";
import type { SeccionProps } from "./tipos";
import { actualizarProyecto } from "@/lib/proyectos-api";

vi.mock("@/lib/proyectos-api", () => ({ actualizarProyecto: vi.fn().mockResolvedValue({ id: 4 }) }));
const props = (): SeccionProps => ({
  proyecto: { id: 4, title: "Anfora", client: { id: 10, name: "Anfora" }, projectType: "INSTALACION_CCTV", responsableId: 8, startDate: "2026-11-01", endDate: null, resumen: { completitud: { fichaOk: false, planOk: false, listoOk: false, nivel: "FICHA", faltantes: [{ clave: "nombre_descriptivo", etiqueta: "Nombre descriptivo", ayuda: "Describe el trabajo" }, { clave: "fecha_fin", etiqueta: "Fecha de fin", ayuda: "Pon fecha" }] } } } as SeccionProps["proyecto"],
  token: "jwt", hoy: "2026-11-16", ocupado: false, personas: [{ id: 8, nombre: "Responsable" }], confirmar: vi.fn(), irA: vi.fn(),
  mutar: vi.fn(async (accion) => { await accion(); return true; }),
});

describe("pendientes de ahora", () => {
  const faltantes = ["equipo_con_papel", "trabajo_cerrado", "acta"].map((clave) => ({ clave, etiqueta: clave, ayuda: "" }));
  it("con el plan a medias no pide cerrar el trabajo ni el acta; con el plan listo, sí", () => {
    expect(pendientesDeAhora({ planOk: false, faltantes }).map((f) => f.clave)).toEqual(["equipo_con_papel"]);
    expect(pendientesDeAhora({ planOk: true, faltantes })).toHaveLength(3);
  });
});

describe("completar ficha en el proyecto", () => {
  it("con el plan a medias la lista va fija; al cierre se puede plegar", () => {
    const p = props();
    const con = (planOk: boolean) => ({ ...p, proyecto: { ...p.proyecto, resumen: { completitud: { fichaOk: true, planOk, listoOk: false, nivel: "FICHA", faltantes: [{ clave: planOk ? "acta" : "actividad", etiqueta: "X", ayuda: "Y" }] } } } as unknown as SeccionProps["proyecto"] });
    const { rerender } = render(<CompletarFicha {...con(false)} />);
    expect(screen.getByRole("region", { name: "Al plan le falta" }).tagName).toBe("SECTION");
    rerender(<CompletarFicha {...con(true)} />);
    expect(screen.getByText("Para entregar falta").closest("details")).not.toHaveAttribute("open");
  });

  it("enfoca el primer faltante con completar=1 y guarda lo editado sin reenviar al responsable", async () => {
    window.history.replaceState({}, "", "/erp/proyectos/4?completar=1");
    const user = userEvent.setup();
    const p = props();
    render(<CompletarFicha {...p} />);
    expect(screen.getByLabelText(/Nombre descriptivo/)).toHaveFocus();
    expect(screen.getByRole("list", { name: "Completitud del proyecto" })).toHaveTextContent("Ficha");
    await user.click(screen.getByRole("button", { name: /Usar sugerencia/ }));
    expect(screen.getByLabelText(/Nombre descriptivo/)).toHaveValue("Instalación de cámaras Anfora");
    await user.type(screen.getByLabelText("Fin planeado"), "2026-11-30");
    await user.click(screen.getByRole("button", { name: "Guardar ficha" }));
    await waitFor(() => expect(actualizarProyecto).toHaveBeenCalledWith("jwt", 4, { title: "Instalación de cámaras Anfora", endDate: "2026-11-30" }));
  });
});
