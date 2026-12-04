"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { SkeletonRows } from "@/components/base";
import InicioDirector from "@/components/inicio/InicioDirector";
import VistaEjecutiva from "./vista-ejecutiva";

/**
 * `/erp/executive` — el módulo «Inicio» (dirección visual v2, 04-12-2026).
 *
 *   · `/erp/executive`                    → Inicio del director: el día en una frase, cifras, aprobaciones, equipo.
 *   · `/erp/executive?vista=ejecutiva`    → la Vista ejecutiva de siempre (BI, cadena del negocio, clientes clave),
 *                                           intacta, con su enlace desde el Inicio.
 * Mismo módulo y mismo permiso que antes: no se abre nada nuevo.
 */
function Decide() {
  const vista = useSearchParams().get("vista");
  return vista === "ejecutiva" ? <VistaEjecutiva /> : <InicioDirector />;
}

export default function ExecutivePage() {
  return (
    <Suspense fallback={<SkeletonRows rows={5} label="Cargando el inicio" />}>
      <Decide />
    </Suspense>
  );
}
