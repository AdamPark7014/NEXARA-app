import { describe, expect, it } from "vitest";
import { accesoHerramientas, canCreateToolLoan, canManageTools } from "@/lib/tools-access";
import { CEO_EQUIVALENT_EMAILS } from "@/lib/platform-accounts";
import { ROLES } from "@/lib/rbac/roles";
import type { UserAccessInput } from "@/lib/rbac/role-mapping";
import { PERMISSIONS } from "@/lib/permissions";

describe("tools-access (web mirror)", () => {
  it("administran el encargado y quien hace lo de dirección", () => {
    expect(canManageTools("gerencia@nexara.com.mx")).toBe(true);
    expect(canManageTools("administracion.ventas@nexara.com.mx")).toBe(true);
    expect(canManageTools("operaciones@nexara.com.mx")).toBe(false);
    expect(canManageTools("jose.ramirez@nexara.com.mx")).toBe(false);
  });

  it("todo el personal pide préstamo; dirección y clientes no", () => {
    expect(canCreateToolLoan({ roleKey: "ing_soporte" })).toBe(true);
    expect(canCreateToolLoan({ roleKey: "administrativo" })).toBe(true);
    expect(canCreateToolLoan({ roleKey: "ceo" })).toBe(false);
    expect(canCreateToolLoan({ roleKey: "ing_campo", isSuperAdmin: true })).toBe(false);
    expect(canCreateToolLoan({ roleKey: "cliente" })).toBe(false);
    expect(canCreateToolLoan(null)).toBe(false);
  });
});

describe("accesoHerramientas: qué le toca a cada perfil", () => {
  const como = (email: string, roleKey: string, extra: Partial<UserAccessInput> = {}) => accesoHerramientas({ email, roleKey, ...extra });

  it("dirección y Dirección General deciden e inventarían, y no piden prestado", () => {
    for (const email of ["gerencia@nexara.com.mx", ...CEO_EQUIVALENT_EMAILS]) {
      expect(como(email, ROLES.CEO)).toEqual({ decidir: true, inventariar: true, consultar: true, pedir: false, material: false });
    }
  });

  it("el encargado decide por persona aunque su rol sea de campo, y también pide", () => {
    expect(como("administracion.ventas@nexara.com.mx", ROLES.ING_CAMPO)).toEqual({ decidir: true, inventariar: true, consultar: true, pedir: true, material: false });
  });

  it("los mandos ven el inventario y los préstamos, sin botones que la API les niega", () => {
    for (const rol of [ROLES.DIR_OPERACIONES, ROLES.COORD_OPERACIONES, ROLES.COORD_ADMIN, ROLES.ARQUITECTO]) {
      expect(como("mando@nexara.com.mx", rol, { permissions: [PERMISSIONS.TOOLS_INVENTORY] })).toEqual({
        decidir: false,
        inventariar: false,
        consultar: true,
        pedir: true,
        material: false,
      });
    }
  });

  it("la cuenta técnica inventaría, pero no decide: la API se lo niega por persona", () => {
    expect(como("developer@nexara.com.mx", ROLES.SUPER_ADMIN, { isSuperAdmin: true })).toEqual({
      decidir: false,
      inventariar: true,
      consultar: true,
      pedir: false,
      material: true,
    });
  });

  it("el resto del personal pide y ve lo suyo", () => {
    for (const rol of [ROLES.ING_CAMPO, ROLES.ING_SOPORTE, ROLES.ADMINISTRATIVO]) {
      expect(como("persona@nexara.com.mx", rol)).toEqual({ decidir: false, inventariar: false, consultar: false, pedir: true, material: false });
    }
  });

  it("quien mueve existencias atiende el material", () => {
    expect(como("administracion.ventas@nexara.com.mx", ROLES.ING_CAMPO, { permissions: [PERMISSIONS.STOCK_MANAGE] }).material).toBe(true);
    expect(como("persona@nexara.com.mx", ROLES.ING_CAMPO, { permissions: [PERMISSIONS.STOCK_VIEW] }).material).toBe(false);
  });

  it("sin sesión no le toca nada", () => {
    expect(accesoHerramientas(null)).toEqual({ decidir: false, inventariar: false, consultar: false, pedir: false, material: false });
  });
});
