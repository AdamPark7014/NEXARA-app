"use client";

import { useEffect, useState } from "react";
import EditorCotizacion from "../_editor/EditorCotizacion";
import EmpezarDesdeActividad from "./EmpezarDesdeActividad";

/**
 * Nueva cotización: el mismo editor, en blanco o desde una plantilla de la empresa (arriba se
 * ofrecen; `?plantilla=` la aplica directo). Se guarda sola en cuanto tiene cliente (ahí se emite el
 * folio). Siempre llega con `?activityId=`: sin él, primero se elige o se crea la actividad y se inicia.
 */
export default function NuevaCotizacionPage() {
  const [origen, setOrigen] = useState<{ activityId: number | null; plantillaId: number | null; resto: URLSearchParams } | null>(null);

  // El editor arranca con los parámetros ya leídos: la plantilla y la actividad se aplican al montar.
  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    setOrigen({
      activityId: Number(qs.get("activityId")) || null,
      plantillaId: Number(qs.get("plantilla")) || null,
      resto: qs,
    });
  }, []);

  if (!origen) return null;
  // Para cotizar se inicia primero la actividad de la cotización (Adam, 18-12-2026).
  if (!origen.activityId) return <EmpezarDesdeActividad resto={origen.resto} />;
  return <EditorCotizacion inicial={null} activityId={origen.activityId} plantillaId={origen.plantillaId} />;
}
