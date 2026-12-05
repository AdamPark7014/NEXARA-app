/**
 * «Dinero» (FIN-11): la única fuente de caja, por cobrar y por pagar. `GET accounting/dinero`.
 * Hoy, el Inicio del director y la vista ejecutiva leen de aquí para decir lo mismo que contabilidad.
 * La API lo permite con `contabilidad.view`, `contabilidad.manage` o `accounting.view`; sin alguno, no se pide
 * y no se muestra nada (ni una cifra «sin acceso»).
 */
import { erpFetch } from "@/lib/erp-api";
import { hasAnyPermission, PERMISSIONS, type UserPermissions } from "@/lib/permissions";

export type CuentaDeCaja = { id: number; nombre: string; saldo: number; moneda: string };
export type SemanaDeFlujo = { desde: string; hasta: string; entra: number; sale: number; neto: number; acumulado: number };

export type DineroResumen = {
  hoy: string;
  caja: { total: number; cuentas: CuentaDeCaja[] };
  porCobrar: number;
  porPagar: { proveedores: number; nomina: number; gastos: number; viaticos: number; total: number };
  capitalDeTrabajo: number;
  flujo13: SemanaDeFlujo[];
  /** «La caja no alcanza la semana del 2026-12-14»: la API lo dice cuando el acumulado se pone en rojo. */
  alerta: string | null;
};

/** Los mismos permisos que pide la API: aquí solo se evita pedir lo que se sabe que se niega. */
export function puedeVerDinero(user: UserPermissions | null | undefined): boolean {
  return hasAnyPermission(user, [PERMISSIONS.CONTABILIDAD_VIEW, PERMISSIONS.CONTABILIDAD_MANAGE, PERMISSIONS.ACCOUNTING_VIEW]);
}

export function cargarDinero(token: string): Promise<DineroResumen> {
  return erpFetch<DineroResumen>("accounting/dinero", token);
}
