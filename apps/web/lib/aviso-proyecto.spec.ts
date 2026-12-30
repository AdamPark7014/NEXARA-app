import { describe, expect, it } from "vitest";
import { avisoDeProyecto, etiquetaDeSalud } from "./aviso-proyecto";
import type { FlujoProyecto, ProyectoDetalle } from "./proyectos-api";

const f = (...claves: string[]) => claves.map((clave) => ({ clave, etiqueta: clave, ayuda: "" }));
const proyecto = (cambios: Record<string, unknown> = {}, completitud?: Record<string, unknown>) =>
  ({ status: "PLANNED", endDate: null, cotizacion: null, scopeItems: [], activities: [], members: [], requirements: [], factura: null, resumen: { completitud }, ...cambios }) as unknown as ProyectoDetalle;
const flujo = (actual: string) => ({ pasos: [], actual, anterior: false, cancelado: false }) as unknown as FlujoProyecto;
const plan = (...claves: string[]) => ({ fichaOk: true, planOk: false, listoOk: false, faltantes: f(...claves) });

describe("el único aviso del proyecto", () => {
  it("junta lo que falta del plan, sin lo de la entrega", () => {
    const a = avisoDeProyecto(proyecto({}, plan("actividad", "equipo_con_papel", "trabajo_cerrado", "acta")), flujo("cierre"), false);
    expect(a?.titulo).toBe("Para arrancar faltan 2 cosas");
    expect(a?.acciones.map((x) => x.id)).toEqual(["actividad", "equipo"]);
  });

  it("en curso con el plan a medias lo dice de otro modo, y con una sola cosa no la numera", () => {
    const a = avisoDeProyecto(proyecto({ status: "ACTIVE", activities: [{}] }, plan("cronograma")), null, false);
    expect(a).toMatchObject({ titulo: "Para seguir en curso falta 1 cosa", texto: "Poner al menos dos etapas con fecha." });
  });

  it("con la ficha a medias manda su formulario", () => {
    expect(avisoDeProyecto(proyecto({}, { fichaOk: false, planOk: false, listoOk: false, faltantes: f("tipo") }), null, false)).toBeNull();
  });

  it("con el plan listo ofrece arrancar, y con todo cerrado, terminar", () => {
    const listo = { fichaOk: true, planOk: true, listoOk: false, faltantes: f("acta") };
    expect(avisoDeProyecto(proyecto({ activities: [{}] }, listo), null, false)?.acciones[0].id).toBe("arrancar");
    expect(avisoDeProyecto(proyecto({ status: "ACTIVE", activities: [{}] }, listo), null, false)).toBeNull();
    expect(avisoDeProyecto(proyecto({ status: "ACTIVE", activities: [{}] }, { ...listo, listoOk: true, faltantes: [] }), null, false)?.acciones[0].id).toBe("terminar");
  });

  it("el paso que toca se asigna; facturar solo con permiso; cancelado no pide nada", () => {
    expect(avisoDeProyecto(proyecto({ status: "ACTIVE", activities: [{}] }), flujo("planos"), false)).toMatchObject({ titulo: "Toca: planos", paso: "planos" });
    expect(avisoDeProyecto(proyecto({ status: "ACTIVE", activities: [{}] }), flujo("cronologia"), false)?.titulo ?? "").not.toMatch(/^Toca/);
    const entregado = proyecto({ status: "COMPLETED", cotizacion: { id: 1 } });
    expect(avisoDeProyecto(entregado, null, false)?.acciones).toEqual([]);
    expect(avisoDeProyecto(entregado, null, true)?.acciones[0].id).toBe("facturar");
    expect(avisoDeProyecto(proyecto({ status: "CANCELLED" }), null, true)).toBeNull();
  });
});

describe("etiqueta de salud", () => {
  it("dice cuántas etapas vencieron en vez de «En riesgo»", () => {
    expect(etiquetaDeSalud({ salud: "EN_RIESGO", etiqueta: "En riesgo", hitosVencidos: 1 })).toBe("Una etapa vencida");
    expect(etiquetaDeSalud({ salud: "EN_RIESGO", etiqueta: "En riesgo", hitosVencidos: 12 })).toBe("12 etapas vencidas");
    expect(etiquetaDeSalud({ salud: "EN_RIESGO", etiqueta: "En riesgo", hitosVencidos: 0 })).toBe("En riesgo");
    expect(etiquetaDeSalud({ salud: "TERMINADO", etiqueta: "Entregado", hitosVencidos: 2 })).toBe("Entregado");
  });
});
