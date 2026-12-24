import { describe, expect, it } from "vitest";
import { MODULES } from "@/lib/access-matrix";
import { CORE_OLA1_MODULE_IDS } from "@/lib/core-surface";
import { ORG_EMAILS } from "@/lib/activity-kinds";
import { buildUserSidebar, canUserAccessPath } from "@/lib/user-access";
import {
  CORE_GROUP_ORDER,
  DEFAULT_FOLDED_GROUP_IDS,
  FUERA_DEL_MENU,
  formatNavCount,
  grupoCore,
  presentSidebarGroups,
} from "./sidebar-presentation";

const g = (title: string, ids: string[]) => ({ title, items: ids.map((id) => ({ id })) });

describe("presentSidebarGroups (menú simple, 11-12-2026)", () => {
  it("ordena Core: Inicio, Trabajo, Clientes y obra, Recursos, Dinero, Personas y Ajustes", () => {
    const out = presentSidebarGroups(
      [
        g("Mi cuenta", ["settings"]),
        g("Finanzas", ["employee-payments"]),
        g("Equipo y recursos", ["erp-almacen"]),
        g("Hoy", ["pizarra", "chat"]),
        g("Clientes y obra", ["erp-clients"]),
        g("Gobierno", ["users"]),
      ],
      "erp",
    );
    expect(out.map((x) => x.title)).toEqual(["Inicio", "Trabajo", "Clientes y obra", "Recursos", "Dinero", "Personas", "Ajustes"]);
  });

  it("de cada tarea sale un solo renglón: Inicio y Actividades una vez", () => {
    const out = presentSidebarGroups([g("Hoy", ["dashboard", "mis-actividades", "pizarra", "executive", "chat"])], "erp");
    const items = out.flatMap((x) => x.items) as Array<{ id: string; label?: string }>;
    expect(items.map((i) => [i.id, i.label])).toEqual([
      ["executive", "Inicio"],
      ["chat", undefined],
      ["pizarra", "Actividades"],
    ]);
  });

  it("RH sin «Usuarios» ve su plantilla con ese nombre", () => {
    const [personas] = presentSidebarGroups([g("Personas", ["hr", "fines"])], "erp");
    expect((personas!.items as Array<{ id: string; label?: string }>).map((i) => [i.id, i.label])).toEqual([
      ["hr", "Usuarios"],
      ["fines", "Incidencias y sanciones"],
    ]);
  });

  it("lo redundante sale del menú", () => {
    const out = presentSidebarGroups(
      [g("Hoy", ["supervision", "approvals", "bi", "erp-control", "kpis-hr", "erp-contabilidad", "erp-costos", "exports", "pizarra"])],
      "erp",
    );
    expect(out.flatMap((x) => x.items.map((i) => i.id))).toEqual(["pizarra"]);
  });

  it("un módulo que el mapa no conoce va a Ajustes y no se pierde", () => {
    const out = presentSidebarGroups([g("Otro", ["x"]), g("Hoy", ["pizarra"])], "erp");
    expect(out.map((x) => x.title)).toEqual(["Trabajo", "Ajustes"]);
  });

  it("fuera de Core no toca el orden", () => {
    const input = [g("Pipeline", ["crm-dashboard"]), g("Mi cuenta", ["my-profile"])];
    expect(presentSidebarGroups(input, "crm")).toBe(input);
  });

  it("todo módulo de Core que se queda en el menú cae en una familia", () => {
    for (const id of CORE_OLA1_MODULE_IDS) {
      if (FUERA_DEL_MENU.has(id)) continue;
      const m = MODULES[id as keyof typeof MODULES];
      expect(CORE_GROUP_ORDER, id).toContain(grupoCore(id, m.group));
    }
  });

  it("los grupos plegados por omisión son los que existen", () => {
    const ajustes = presentSidebarGroups([g("Gobierno", ["settings"])], "erp")[0] as unknown as { id: string };
    expect(DEFAULT_FOLDED_GROUP_IDS).toContain(ajustes.id);
  });
});

// Punto 2.1 (Adam, 13-12-2026): el módulo Clientes sale del menú. Quien cotiza encuentra a sus clientes finales en
// Operativo, que el servidor ya le abría (`COTIZACIONES_CORE_URL_RULES`) y la web no le ponía en el menú.
describe("el menú de cada persona", () => {
  const usuario = (roleKey: string, email = "persona@nexara.com.mx") =>
    ({ id: 1, nombre: "x", email, roleKey, role: roleKey, orgRoleKey: roleKey }) as never;
  const menu = (roleKey: string, email?: string) =>
    Object.fromEntries(
      presentSidebarGroups(buildUserSidebar("erp", usuario(roleKey, email)), "erp").map((grupo) => [
        grupo.title,
        grupo.items.map((i) => i.label),
      ]),
    );

  it("técnicos", () => {
    expect(menu("ing_campo")).toEqual({
      Inicio: ["Chat"],
      Trabajo: ["Actividades", "Asistencia", "Desempeño"],
      "Clientes y obra": ["Servicios"],
      Recursos: ["Vehículos", "Herramientas", "Reuniones"],
      Dinero: ["Viáticos y gastos"],
      Personas: ["Organigrama"],
    });
  });

  it("soporte también ve Desempeño (14-12: todo el personal)", () => {
    expect(menu("ing_soporte").Trabajo).toContain("Desempeño");
  });

  it("administración", () => {
    expect(menu("administrativo", ORG_EMAILS.daniela)).toEqual({
      Inicio: ["Chat"],
      Trabajo: ["Actividades", "Asistencia", "Desempeño"],
      "Clientes y obra": ["Servicios", "Cotizaciones", "Proyectos", "Diseño de cámaras", "Operativo", "Documentos"],
      Recursos: ["Reuniones"],
      Dinero: ["Viáticos y gastos", "Facturar"],
      Personas: ["Organigrama"],
    });
  });

  it("encargados", () => {
    expect(menu("coord_operaciones", ORG_EMAILS.david)).toEqual({
      Inicio: ["Chat"],
      Trabajo: ["Actividades", "Asistencia", "Desempeño"],
      "Clientes y obra": ["Servicios", "Cotizaciones", "Proyectos", "Diseño de cámaras", "Operativo", "Documentos"],
      Recursos: ["Vehículos", "Herramientas", "Reuniones"],
      Dinero: ["Viáticos y gastos"],
      Personas: ["Organigrama"],
    });
  });

  it("dirección", () => {
    expect(menu("ceo")).toEqual({
      Inicio: ["Inicio", "Chat"],
      Trabajo: ["Actividades", "Asistencia", "Desempeño"],
      "Clientes y obra": ["Ventas", "Servicios", "Cotizaciones", "Proyectos", "Diseño de cámaras", "Operativo", "Documentos"],
      Recursos: ["Vehículos", "Herramientas", "Reuniones"],
      Dinero: ["Viáticos y gastos", "Nómina y pagos", "Facturar"],
      Personas: ["Usuarios", "Incidencias y sanciones", "Organigrama"],
    });
  });

  it("lo que sale del menú sigue abriendo por su liga", () => {
    for (const ruta of ["/erp/supervision", "/erp/approvals", "/erp/costos", "/erp/contabilidad"]) {
      expect(canUserAccessPath(usuario("ceo"), ruta), ruta).toBe(true);
    }
  });
});

describe("formatNavCount", () => {
  it("oculta el cero y recorta arriba de 99", () => {
    expect(formatNavCount(0)).toBeNull();
    expect(formatNavCount(undefined)).toBeNull();
    expect(formatNavCount(7)).toBe("7");
    expect(formatNavCount(140)).toBe("99+");
  });
});
