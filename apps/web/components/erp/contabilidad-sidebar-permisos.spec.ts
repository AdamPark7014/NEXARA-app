/**
 * El menú del hub contable no debe ofrecer puertas que la API cierra con 403.
 *
 * Esto NO sustituye a la autorización —esa vive en `RbacGuard`/`UrlAccessGuard` y se prueba en
 * `apps/api/src/common/rbac/contabilidad-rbac.spec.ts`—, pero sí evita enseñarle a cada puesto
 * módulos que no son suyos.
 */
import { describe, expect, it } from "vitest";
import { filtrarGruposContabilidad } from "./ContabilidadSidebar";
import { PERMISSIONS, type UserPermissions } from "@/lib/permissions";

type Persona = UserPermissions & { roleKey?: string };

function idsVisibles(user: Persona | null): string[] {
  return filtrarGruposContabilidad(user).flatMap((g) => g.items.map((i) => i.id));
}

/** Permisos reales del rol `contabilidad` (ver `AuthService.addV2RolePermissions`). */
const CONTADORA: Persona = {
  roleKey: "contabilidad",
  permissions: [
    PERMISSIONS.CONTABILIDAD_VIEW,
    PERMISSIONS.CONTABILIDAD_MANAGE,
    PERMISSIONS.ACCOUNTING_VIEW,
    PERMISSIONS.ACCOUNTING_MANAGE,
    PERMISSIONS.INVOICING_VIEW,
    PERMISSIONS.INVOICING_MANAGE,
    PERMISSIONS.BANKING_VIEW,
    PERMISSIONS.BANKING_MANAGE,
    PERMISSIONS.DOCUMENTS_VIEW,
    PERMISSIONS.COTIZACIONES_ACCESS,
    PERMISSIONS.ATTENDANCE_VIEW,
    PERMISSIONS.TOOLS_VIEW,
    PERMISSIONS.TOOLS_REQUEST,
  ],
};

/** Permisos reales del rol `rh`. */
const RH: Persona = {
  roleKey: "rh",
  permissions: [PERMISSIONS.HR_VIEW, PERMISSIONS.HR_MANAGE, PERMISSIONS.DOCUMENTS_VIEW],
};

/** Ingeniero de campo: nada financiero. */
const ING_CAMPO: Persona = {
  roleKey: "ing_campo",
  permissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.EVIDENCES_CREATE, PERMISSIONS.TOOLS_REQUEST],
};

describe("menú del hub contable", () => {
  it("la contadora ve su trabajo: dinero, documentos, nómina y costos", () => {
    const ids = idsVisibles(CONTADORA);
    for (const id of [
      "home",
      "movimientos",
      "cxc",
      "cxp",
      "conciliacion",
      "facturas",
      "proveedores",
      "prenomina",
      "proyectos",
      "presupuestos",
      "reportes",
      "cierres",
    ]) {
      expect(ids).toContain(id);
    }
  });

  it("la contadora NO ve la bitácora: `GET /api/audit` exige audit.view y ella no lo tiene", () => {
    expect(idsVisibles(CONTADORA)).not.toContain("auditoria");
  });

  it("RH no abre Contabilidad: su nómina está en su propio módulo, no en esta barra", () => {
    expect(idsVisibles(RH)).toEqual([]);
  });

  it("coordinación administrativa lleva la contabilidad pero no los sueldos: la API le niega la pre-nómina", () => {
    const ids = idsVisibles({ ...CONTADORA, roleKey: "coord_admin" });
    expect(ids).toEqual(expect.arrayContaining(["home", "cxc", "cxp", "conciliacion", "cierres"]));
    expect(ids).not.toContain("prenomina");
  });

  it("un ingeniero de campo no ve ninguna entrada", () => {
    expect(idsVisibles(ING_CAMPO)).toHaveLength(0);
    expect(filtrarGruposContabilidad(ING_CAMPO)).toHaveLength(0);
  });

  it("sin sesión no se pinta nada", () => {
    expect(filtrarGruposContabilidad(null)).toHaveLength(0);
  });

  it("super admin lo ve todo, incluida la bitácora", () => {
    const ids = idsVisibles({ isSuperAdmin: true, permissions: [] });
    expect(ids).toContain("auditoria");
    expect(ids).toContain("cierres");
  });

  it("no quedan grupos vacíos con su encabezado colgando", () => {
    for (const user of [CONTADORA, RH, ING_CAMPO]) {
      for (const grupo of filtrarGruposContabilidad(user)) {
        expect(grupo.items.length).toBeGreaterThan(0);
      }
    }
  });
});
