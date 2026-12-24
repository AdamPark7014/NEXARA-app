import { describe, expect, it } from "vitest";
import { pestanasDeNomina } from "./nomina-pestanas";

/**
 * Barrido por perfil (18-12-2026): Tere (RH) abría «Pagos a empleados» y leía «No tienes permisos para esta acción»,
 * porque la pantalla abría en «Lista», que pide `contabilidad.view`. RH lee el control semanal con `hr.manage`.
 */
describe("pestanasDeNomina", () => {
  it("quien lleva las cuentas ve las cuatro pestañas y abre en la lista", () => {
    const r = pestanasDeNomina({ permissions: ["contabilidad.view"] });
    expect(r.pestanas.map((p) => p.id)).toEqual(["lista", "analytics", "sugerencia", "control"]);
    expect(r.inicial).toBe("lista");
    expect(r.vePagos).toBe(true);
  });
  it("quien paga abre en «Pagar»", () => {
    const r = pestanasDeNomina({ permissions: ["contabilidad.view"], email: "gerencia@nexara.com.mx" });
    expect(r.pestanas[0]).toEqual({ id: "periodo", label: "Pagar" });
    expect(r.inicial).toBe("periodo");
  });
  it("RH sin contabilidad solo ve el control semanal y abre ahí", () => {
    const r = pestanasDeNomina({ permissions: ["hr.manage"] });
    expect(r.pestanas.map((p) => p.id)).toEqual(["control"]);
    expect(r.inicial).toBe("control");
    expect(r.vePagos).toBe(false);
  });
});
