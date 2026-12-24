"use client";

import { usePathname } from "next/navigation";
import ContextRail from "@/components/ui/ContextRail";
import { useUser } from "@/components/UserContext";
import { useHiddenModuleIds } from "@/lib/use-hidden-modules";
import { canUserAccessPath } from "@/lib/user-access";

/**
 * Rail para pantallas financieras que aún no viven bajo `/erp/contabilidad/*`
 * (facturación, bancos, viáticos…). La entrada Contabilidad apunta al hub;
 * las pólizas al ítem del hub — no hay segunda «Contabilidad».
 * Solo enseña lo que la persona puede abrir: quien factura por su puesto no ve pólizas ni bancos.
 */
const FINANCE_LINKS = [
  { id: "hub", label: "Contabilidad", href: "/erp/contabilidad" },
  { id: "polizas", label: "Pólizas y cuentas", href: "/erp/contabilidad/polizas" },
  { id: "invoicing", label: "Facturación", href: "/erp/invoicing" },
  { id: "banking", label: "Bancos", href: "/erp/banking" },
  { id: "viatics", label: "Viáticos", href: "/erp/finance/viatics" },
  { id: "expenses", label: "Gastos", href: "/erp/finance/expenses" },
  { id: "payments", label: "Nómina", href: "/erp/finance/employee-payments", moduleId: "employee-payments" },
  { id: "prenomina", label: "Pre-nómina", href: "/erp/finance/prenomina", moduleId: "employee-payments" },
] as const;

export default function FinanceModuleRail() {
  const pathname = usePathname() ?? "";
  const { user } = useUser();
  const { hidden } = useHiddenModuleIds();

  return (
    <ContextRail
      ariaLabel="Módulos de finanzas"
      items={FINANCE_LINKS.filter(
        (l) => canUserAccessPath(user, l.href) && (!("moduleId" in l) || !hidden.has(l.moduleId)),
      ).map((l) => ({
        id: l.id,
        label: l.label,
        href: l.href,
        active:
          l.href === "/erp/contabilidad"
            ? pathname === "/erp/contabilidad"
            : pathname === l.href || pathname.startsWith(`${l.href}/`),
      }))}
    />
  );
}
