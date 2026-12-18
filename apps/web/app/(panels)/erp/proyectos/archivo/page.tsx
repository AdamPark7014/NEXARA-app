"use client";

import { useCallback } from "react";
import { useUser } from "@/components/UserContext";
import ArchivoDeVencidos, { type FilaDeArchivo } from "@/components/erp/ArchivoDeVencidos";
import { listarArchivoProyectos, reactivarProyecto } from "@/lib/proyectos-api";

const fecha = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Mexico_City" }) : null;

const ESTADO: Record<string, string> = { PLANNED: "Planeado", ON_HOLD: "En pausa", ACTIVE: "En curso", COMPLETED: "Terminado", CANCELLED: "Cancelado" };
const hoy = () => new Date().toISOString().slice(0, 10);

/** Archivo de proyectos: planeados o en pausa que pasaron su fecha de fin (Adam, 18-12-2026). */
export default function ArchivoProyectosPage() {
  const { token } = useUser();

  const cargar = useCallback(async (): Promise<FilaDeArchivo[]> => {
    if (!token) return [];
    const filas = await listarArchivoProyectos(token);
    return filas.map((p) => ({
      id: p.id,
      titulo: p.client?.name ? `${p.title} · ${p.client.name}` : p.title,
      detalle: [ESTADO[p.status] ?? p.status, fecha(p.endDate) ? `su fin era el ${fecha(p.endDate)}` : null].filter(Boolean).join(" · "),
      href: `/erp/proyectos/${p.id}`,
      vencioFin: Boolean(p.endDate && p.endDate.slice(0, 10) < hoy()),
    }));
  }, [token]);

  const reactivar = useCallback(
    async (id: number, fin?: string) => {
      const r = await reactivarProyecto(token ?? "", id, fin);
      return `«${r.title}» regresó a Proyectos.`;
    },
    [token],
  );

  return (
    <ArchivoDeVencidos
      titulo="Archivo de proyectos"
      explicacion="Los planeados o en pausa que pasaron su fecha de fin quedan aquí. Ábrelos cuando quieras; para reactivar uno se pone su nueva fecha de fin."
      volverHref="/erp/proyectos"
      volverTexto="Volver a Proyectos"
      cargar={cargar}
      reactivar={reactivar}
      vacio="No hay proyectos en el archivo."
    />
  );
}
