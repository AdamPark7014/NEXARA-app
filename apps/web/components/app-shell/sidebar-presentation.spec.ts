import { describe, expect, it } from "vitest";
import { MODULES } from "@/lib/access-matrix";
import { CORE_OLA1_MODULE_IDS } from "@/lib/core-surface";
import { ORG_EMAILS } from "@/lib/activity-kinds";
import { buildUserSidebar } from "@/lib/user-access";
import { CORE_GROUP_ORDER, DEFAULT_FOLDED_GROUP_IDS, formatNavCount, grupoCore, presentSidebarGroups } from "./sidebar-presentation";

const g = (title: string, ids: string[]) => ({ title, items: ids.map((id) => ({ id })) });

describe("presentSidebarGroups (menú por familias, 04-12)", () => {
  it("ordena Core por familias: Hoy, Clientes y obra, Equipo, Recursos, Dinero y Plataforma al final", () => {
    const out = presentSidebarGroups(
      [
        g("Mi cuenta", ["my-profile"]),
        g("Finanzas", ["erp-contabilidad"]),
        g("Equipo y recursos", ["erp-almacen"]),
        g("Hoy", ["pizarra"]),
        g("Clientes y obra", ["erp-clients"]),
        g("Gobierno", ["users"]),
      ],
      "erp",
    );
    expect(out.map((x) => x.title)).toEqual(["Hoy", "Clientes y obra", "Equipo", "Recursos", "Dinero", "Plataforma"]);
  });

  it("acomoda «Hoy»: Inicio, actividades, chat y aprobaciones", () => {
    const [hoy] = presentSidebarGroups([g("Hoy", ["approvals", "chat", "mis-actividades", "pizarra", "executive"])], "erp");
    expect(hoy!.items.map((i) => i.id)).toEqual(["executive", "mis-actividades", "pizarra", "chat", "approvals"]);
  });

  it("un módulo que el mapa no conoce va a Plataforma y no se pierde ninguno", () => {
    const out = presentSidebarGroups([g("Mi cuenta", ["my-profile"]), g("Otro", ["x"]), g("Hoy", ["pizarra"])], "erp");
    expect(out.map((x) => x.title)).toEqual(["Hoy", "Equipo", "Plataforma"]);
    expect(out.flatMap((x) => x.items.map((i) => i.id)).sort()).toEqual(["my-profile", "pizarra", "x"]);
  });

  it("fuera de Core no toca el orden", () => {
    const input = [g("Pipeline", ["crm-dashboard"]), g("Mi cuenta", ["my-profile"])];
    expect(presentSidebarGroups(input, "crm")).toBe(input);
  });

  it("todo módulo de Core cae en una familia del menú", () => {
    for (const id of CORE_OLA1_MODULE_IDS) {
      const m = MODULES[id as keyof typeof MODULES];
      expect(CORE_GROUP_ORDER, id).toContain(grupoCore(id, m.group));
    }
  });

  it("los grupos plegados por omisión son los que existen", () => {
    const plataforma = presentSidebarGroups([g("Gobierno", ["users"])], "erp")[0] as unknown as { id: string };
    expect(DEFAULT_FOLDED_GROUP_IDS).toContain(plataforma.id);
  });
});

/**
 * Cada persona, con el permiso real de su rol. Dos cosas se prueban: que el agrupado sea el aprobado y,
 * sobre todo, que reagrupar NO quitó ningún módulo (la lista plana es la de antes de las familias).
 */
describe("el menú de cada persona", () => {
  const grupos = (roleKey: string, email = "persona@nexara.com.mx") =>
    presentSidebarGroups(buildUserSidebar("erp", { id: 1, nombre: "x", email, roleKey, role: roleKey, orgRoleKey: roleKey } as never), "erp");
  const menu = (roleKey: string, email?: string) =>
    Object.fromEntries(grupos(roleKey, email).map((grupo) => [grupo.title, grupo.items.map((i) => i.label)]));
  const plano = (roleKey: string, email?: string) =>
    grupos(roleKey, email)
      .flatMap((grupo) => grupo.items.map((i) => i.label))
      .sort();

  it("técnicos: Equipo trae Asistencias, Reuniones y Organigrama; nada se les quita", () => {
    expect(menu("ing_campo")).toEqual({
      Hoy: ["Actividades", "Chat"],
      Equipo: ["Asistencias", "Reuniones", "Organigrama", "Mi perfil"],
      Recursos: ["Herramientas", "Vehículos"],
    });
    expect(plano("ing_campo")).toEqual(["Actividades", "Asistencias", "Chat", "Herramientas", "Mi perfil", "Organigrama", "Reuniones", "Vehículos"]);
  });

  it("soporte además ve Desempeño", () => {
    expect(menu("ing_soporte").Equipo).toContain("Desempeño");
  });

  it("administración: Facturación sigue a la vista, porque no tiene Mesa contable", () => {
    expect(menu("administrativo", ORG_EMAILS.daniela)).toEqual({
      Hoy: ["Actividades", "Supervisión", "Chat", "Aprobaciones"],
      "Clientes y obra": ["Clientes", "Cotizaciones", "Proyectos", "Diseños de cámaras"],
      Equipo: ["Asistencias", "Reuniones", "Organigrama", "Mi perfil"],
      Recursos: ["Almacén"],
      Dinero: ["Facturación", "Viáticos", "Mesa de viáticos", "Gastos", "Costos"],
    });
    expect(plano("administrativo", ORG_EMAILS.daniela)).toEqual(
      [
        "Actividades", "Supervisión", "Asistencias", "Chat", "Reuniones", "Aprobaciones", "Clientes", "Cotizaciones", "Diseños de cámaras",
        "Proyectos", "Almacén", "Facturación", "Viáticos", "Mesa de viáticos", "Gastos", "Costos", "Organigrama", "Mi perfil",
      ].sort(),
    );
  });

  it("encargados", () => {
    expect(menu("coord_operaciones", ORG_EMAILS.david)).toEqual({
      Hoy: ["Actividades", "Supervisión", "Chat", "Aprobaciones"],
      "Clientes y obra": ["Clientes", "Cotizaciones", "Proyectos", "Diseños de cámaras"],
      Equipo: ["Asistencias", "Desempeño", "Reuniones", "Organigrama", "Mi perfil"],
      Recursos: ["Almacén", "Herramientas", "Vehículos"],
      Dinero: ["Costos"],
    });
  });

  it("Clientes sigue siendo de quien lleva actividades comerciales, no de todo el rol", () => {
    expect(menu("administrativo")["Clientes y obra"]).toEqual(["Cotizaciones", "Proyectos", "Diseños de cámaras"]);
  });

  it("dirección: Facturación y Bancos se abren desde Mesa contable", () => {
    expect(menu("ceo")).toEqual({
      Hoy: ["Inicio", "Actividades", "Supervisión", "Chat", "Aprobaciones"],
      "Clientes y obra": ["Clientes", "Cotizaciones", "Proyectos", "Diseños de cámaras"],
      Equipo: ["Asistencias", "Desempeño", "Reuniones", "Plantilla RRHH", "Multas y sanciones", "Organigrama", "Mi perfil"],
      Recursos: ["Almacén", "Herramientas", "Vehículos"],
      Dinero: ["Mesa contable", "Viáticos", "Mesa de viáticos", "Gastos", "Nómina", "Costos"],
      Plataforma: ["Usuarios y roles"],
    });
    expect(plano("ceo")).toEqual(
      [
        "Inicio", "Actividades", "Supervisión", "Asistencias", "Chat", "Reuniones", "Aprobaciones", "Clientes", "Cotizaciones",
        "Diseños de cámaras", "Proyectos", "Almacén", "Herramientas", "Vehículos", "Mesa contable", "Viáticos", "Mesa de viáticos",
        "Gastos", "Nómina", "Plantilla RRHH", "Multas y sanciones", "Costos", "Desempeño", "Organigrama", "Mi perfil", "Usuarios y roles",
      ].sort(),
    );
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
