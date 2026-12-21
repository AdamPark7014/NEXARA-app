import { describe, expect, it } from "vitest";
import { hecho, ordenarDecisiones } from "./TeTocaDecidir";
import type { GrupoDecision } from "@/lib/decisiones";

const el = (id: number, monto: number | null, aprobable = true) => ({
  id, titulo: `T${id}`, detalle: "", persona: "Ana", monto, fecha: null, href: `/x/${id}`, aprobable,
});

describe("Te toca decidir en Inicio", () => {
  it("pone primero lo que se decide aquí y, dentro de eso, lo de más dinero", () => {
    const grupos: GrupoDecision[] = [
      { clave: "gastos", titulo: "Gastos", cantidad: 2, importe: null, href: "", elementos: [el(1, 1200), el(2, 18400)] },
      { clave: "cotizaciones", titulo: "Cotizaciones", cantidad: 1, importe: null, href: "", elementos: [el(3, 486200, false)] },
      { clave: "vehiculos", titulo: "Vehículos", cantidad: 1, importe: null, href: "", elementos: [el(4, null)] },
    ];
    expect(ordenarDecisiones(grupos).map((d) => `${d.clave}-${d.id}`)).toEqual(["gastos-2", "gastos-1", "vehiculos-4", "cotizaciones-3"]);
  });

  it("dice lo que se hizo con las palabras del botón", () => {
    expect(hecho({ ...el(1, 10), clave: "gastos" }, "aprobar")).toBe("Autorizaste «T1».");
    expect(hecho({ ...el(1, 10), clave: "vehiculos" }, "aprobar")).toBe("Aprobaste «T1».");
    expect(hecho({ ...el(1, 10), clave: "gastos" }, "rechazar")).toBe("Rechazaste «T1».");
  });
});
