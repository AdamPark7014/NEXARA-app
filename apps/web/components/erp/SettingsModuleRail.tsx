"use client";

import { usePathname } from "next/navigation";
import ContextRail from "@/components/ui/ContextRail";
import { useUser } from "@/components/UserContext";

const SETTINGS_LINKS = [
  { id: "params", label: "Parámetros", href: "/erp/settings" },
  { id: "billing", label: "Facturación y asientos", href: "/erp/settings/billing" },
  { id: "webhooks", label: "Webhooks", href: "/erp/settings/webhooks" },
  { id: "api", label: "Claves API", href: "/erp/settings/api-keys" },
  { id: "companies", label: "Empresas", href: "/erp/companies" },
] as const;

/** Llaves, avisos a otros sistemas y plan: la API solo se los contesta a dirección. */
const SOLO_DIRECCION = new Set<string>(["billing", "webhooks", "api"]);

export default function SettingsModuleRail() {
  const pathname = usePathname() ?? "";
  const { user } = useUser();
  const enlaces = SETTINGS_LINKS.filter((l) => user?.isSuperAdmin || !SOLO_DIRECCION.has(l.id));

  return (
    <ContextRail
      ariaLabel="Configuración de la empresa"
      items={enlaces.map((l) => {
        const active =
          l.id === "params"
            ? pathname === "/erp/settings"
            : pathname === l.href || pathname.startsWith(`${l.href}/`);
        return { id: l.id, label: l.label, href: l.href, active };
      })}
    />
  );
}
