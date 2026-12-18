import { describe, expect, it } from "vitest";
import { MODULES } from "@/lib/access-matrix";
import { adaptModulePresentation } from "@/lib/section-views";

/** Adam, 17-12-2026: «cada texto y cosa vaya acorde a rol». */
const texto = (user: Parameters<typeof adaptModulePresentation>[0], id: "kpis-equipo" | "erp-herramientas" | "erp-vehiculos") =>
  adaptModulePresentation(user, MODULES[id]).description;

describe("menú: descripciones según el papel", () => {
  it("a RH le habla del equipo, no de «tu rango» ni de pedir para sí", () => {
    const rh = { email: "rh@nexara.test", roleKey: "rh" };
    expect(texto(rh, "kpis-equipo")).toMatch(/del equipo/);
    expect(texto(rh, "erp-herramientas")).not.toMatch(/tu kit/);
    expect(texto(rh, "erp-vehiculos")).not.toMatch(/^Pide/);
  });

  it("a un técnico le sigue diciendo lo suyo", () => {
    const tecnico = { email: "tecnico@nexara.test", roleKey: "ing_campo" };
    expect(texto(tecnico, "kpis-equipo")).toMatch(/tu rango/);
    expect(texto(tecnico, "erp-herramientas")).toMatch(/tu kit/);
  });
});
