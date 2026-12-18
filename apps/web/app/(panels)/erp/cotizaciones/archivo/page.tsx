"use client";

import { useCallback } from "react";
import { useUser } from "@/components/UserContext";
import ArchivoDeVencidos, { type FilaDeArchivo } from "@/components/erp/ArchivoDeVencidos";
import { ESTADO_LABEL, formatoMoneda, listarArchivoCotizaciones, reactivarCotizacion } from "@/lib/cotizaciones-api";

const fecha = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Mexico_City" }) : null;

/** Archivo de cotizaciones: las que pasaron su vigencia (Adam, 18-12-2026). Se ven y se reactivan; nada se borra. */
export default function ArchivoCotizacionesPage() {
  const { token } = useUser();

  const cargar = useCallback(async (): Promise<FilaDeArchivo[]> => {
    if (!token) return [];
    const filas = await listarArchivoCotizaciones(token);
    return filas.map((r) => ({
      id: r.id,
      titulo: `${r.folio} · ${r.clienteEmpresa || r.clienteNombre || "Sin cliente"}`,
      detalle: [ESTADO_LABEL[r.estado] ?? r.estadoEtiqueta, formatoMoneda(r.total, r.currency ?? "MXN"), fecha(r.validUntil) ? `venció el ${fecha(r.validUntil)}` : null]
        .filter(Boolean)
        .join(" · "),
      href: `/erp/cotizaciones/${r.id}`,
    }));
  }, [token]);

  const reactivar = useCallback(
    async (id: number) => {
      const r = await reactivarCotizacion(token ?? "", id);
      return `${r.quoteNumber} regresó a Cotizaciones como borrador${r.validUntil ? `, vigente hasta el ${fecha(r.validUntil)}` : ""}.`;
    },
    [token],
  );

  return (
    <ArchivoDeVencidos
      titulo="Archivo de cotizaciones"
      explicacion="Las que pasaron su vigencia salen de la lista y quedan aquí. Ábrelas cuando quieras; «Reactivar» la regresa como borrador con vigencia nueva."
      volverHref="/erp/cotizaciones"
      volverTexto="Volver a Cotizaciones"
      cargar={cargar}
      reactivar={reactivar}
      vacio="No hay cotizaciones en el archivo."
    />
  );
}
