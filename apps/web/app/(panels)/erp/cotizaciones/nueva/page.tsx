"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { esAreaDeCotizacion } from "@/lib/cotizaciones-lista";
import type { AreaDeCotizacion } from "@/lib/cotizaciones-api";
import EditorCotizacion from "../_editor/EditorCotizacion";
import EmpezarDesdeActividad from "./EmpezarDesdeActividad";

/**
 * Nueva cotización: el mismo editor, en blanco o desde una plantilla de la empresa (arriba se
 * ofrecen; `?plantilla=` la aplica directo). Se guarda sola en cuanto tiene cliente (ahí se emite el
 * folio). Siempre llega con `?activityId=`: sin él, primero se elige o se crea la actividad y se inicia.
 *
 * Los parámetros se leen de la dirección en cada cambio (21-12-2026): «Cotizar» en la lista de actividades
 * navega a esta misma página con `?activityId=` y antes no pasaba nada hasta recargar (David).
 */
function NuevaCotizacion() {
  const qs = useSearchParams();
  const activityId = Number(qs.get("activityId")) || null;
  const plantillaId = Number(qs.get("plantilla")) || null;
  const area = esAreaDeCotizacion(qs.get("area")) ? (qs.get("area") as AreaDeCotizacion) : null;
  // Para cotizar se inicia primero la actividad de la cotización (Adam, 18-12-2026).
  if (!activityId) return <EmpezarDesdeActividad resto={new URLSearchParams(qs.toString())} />;
  // La llave vuelve a montar el editor si cambia la actividad o la plantilla.
  return <EditorCotizacion key={`${activityId}-${plantillaId ?? ""}`} inicial={null} activityId={activityId} plantillaId={plantillaId} importar={qs.get("importar") === "1"} area={area} />;
}

export default function NuevaCotizacionPage() {
  return (
    <Suspense fallback={null}>
      <NuevaCotizacion />
    </Suspense>
  );
}
