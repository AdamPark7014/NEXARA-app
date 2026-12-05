"use client";

import { ModulePage } from "@/components/base";
import CuandoNoEste from "@/components/approvals/CuandoNoEste";
import TuFirma from "@/components/approvals/TuFirma";
import { useUser } from "@/components/UserContext";
import s from "@/components/approvals/cuando-no-este.module.css";

/**
 * «Cuando no esté» y «Tu firma» (API v2: `workflow/delegaciones…` y `workflow/mi-firma`). Cuelgan de Aprobaciones; el
 * perfil de cada quien enlaza aquí. Todos los permisos y reglas los hace cumplir el servidor.
 */
export default function CuandoNoEstePage() {
  const { user } = useUser();
  const token = user?.token ?? "";
  const miId = Number(user?.id ?? 0);

  return (
    <ModulePage
      title="Cuando no esté"
      description="Cede tus aprobaciones mientras faltas y mira qué firmaste cada semana."
      back={{ href: "/erp/approvals", label: "Aprobaciones" }}
      card={false}
    >
      {token && miId > 0 ? (
        <div className={s.pagina}>
          <CuandoNoEste token={token} miId={miId} />
          <TuFirma token={token} />
        </div>
      ) : null}
    </ModulePage>
  );
}
