"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { SkeletonRows } from "@/components/base";
import { useUser } from "@/components/UserContext";
import PantallaAsistente from "./_componentes/PantallaAsistente";

function Contenido() {
  const { token } = useUser();
  const parametros = useSearchParams();
  const caso = Number(parametros.get("caso"));
  return <PantallaAsistente token={token ?? ""} casoInicial={Number.isInteger(caso) && caso > 0 ? caso : null} tabInicial={parametros.get("tab")} />;
}

/** Lo que dirección y Recursos Humanos administran del Asistente NEXARA: soporte, textos de la empresa y preguntas del sitio. */
export default function AsistenteAdminPage() {
  return (
    <Suspense fallback={<SkeletonRows rows={5} label="Cargando el asistente" />}>
      <Contenido />
    </Suspense>
  );
}
