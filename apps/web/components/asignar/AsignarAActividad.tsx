"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import type { ActividadFija } from "@/components/asignar/ParaQuien";
import Link from "next/link";
import { Badge, RecordSection } from "@/components/base";
import IconoColor from "@/components/ui/IconoColor";
import { fetchOpcionesAsignar, fetchRecursosDe, leeLoAsignado, NADA_QUE_ASIGNAR, type PuedeAsignar, type RecursoAsignado } from "@/lib/asignaciones-api";
import s from "./AsignarAActividad.module.css";

// Solo se cargan al tocar su botón: casi nadie que abre una actividad asigna recursos.
const FormularioVehiculo = dynamic(() => import("@/app/(panels)/erp/vehiculos/_piezas/FormularioVehiculo"), { ssr: false });
const AsignarViatico = dynamic(() => import("@/app/(panels)/erp/finance/viatics/AsignarViatico"), { ssr: false });
const FormularioHerramienta = dynamic(() => import("@/components/herramientas/FormularioHerramienta"), { ssr: false });
const FormularioMaterial = dynamic(() => import("@/components/material/FormularioMaterial"), { ssr: false });

type Recurso = keyof PuedeAsignar;

const RECURSOS: Array<{ id: Recurso; texto: string; icono: string }> = [
  { id: "vehiculo", texto: "Vehículo", icono: "erp-vehiculos" },
  { id: "viatico", texto: "Viático", icono: "gestion-viaticos" },
  { id: "herramienta", texto: "Herramienta", icono: "erp-herramientas" },
  { id: "material", texto: "Material", icono: "erp-almacen" },
];

/** A un trabajo ya cerrado o cancelado no se le aparta nada. */
export const admiteRecursos = (estatus: string | null | undefined) =>
  !/cancelada|no cumplida|incumplida|validar|finalizada|completada|aprobada/i.test(estatus ?? "");

/**
 * «Asignar a esta actividad» (Adam, 25-12-2026): vehículo, viático, herramienta y material sin que los pidan, con la
 * persona y el trabajo ya puestos. Cada quien ve solo lo que la API le deja asignar; sin nada, no se pinta.
 */
export default function AsignarAActividad({
  token,
  miId,
  estatus,
  actividad,
  onListo,
}: {
  token: string;
  miId: number;
  estatus?: string | null;
  actividad: ActividadFija;
  onListo?: () => void;
}) {
  const [puede, setPuede] = useState<PuedeAsignar>(NADA_QUE_ASIGNAR);
  const [abierto, setAbierto] = useState<Recurso | null>(null);
  const [asignado, setAsignado] = useState<RecursoAsignado[]>([]);
  const [vez, setVez] = useState(0);
  const admite = admiteRecursos(estatus);

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    fetchOpcionesAsignar().then(
      (o) => vivo && setPuede(o.puede),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, [token]);

  const lee = leeLoAsignado(puede);
  useEffect(() => {
    if (!token || !lee) return;
    let vivo = true;
    fetchRecursosDe(actividad.id).then(
      (r) => vivo && setAsignado(r),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, [token, lee, actividad.id, vez]);

  const recursos = admite ? RECURSOS.filter((r) => puede[r.id]) : [];
  if (!recursos.length && !asignado.length) return null;

  const cerrar = () => setAbierto(null);
  const listo = () => {
    setAbierto(null);
    setVez((n) => n + 1);
    onListo?.();
  };

  return (
    <RecordSection
      title={recursos.length ? "Asignar a esta actividad" : "Asignado a esta actividad"}
      subtitle={recursos.length ? "Queda apartado para la persona; al terminar, comprueba su uso." : undefined}
    >
      {recursos.length ? <div className={s.recursos}>
        {recursos.map((r) => (
          <button key={r.id} type="button" className={s.recurso} onClick={() => setAbierto(r.id)} aria-label={`Asignar ${r.texto.toLowerCase()}`}>
            <IconoColor clave={r.icono} size={28} />
            <span>{r.texto}</span>
          </button>
        ))}
      </div> : null}
      {asignado.length ? (
        <ul className={s.asignado} aria-label="Ya asignado">
          {asignado.map((r) => (
            <li key={`${r.tipo}-${r.id}`}>
              <IconoColor clave={RECURSOS.find((x) => x.id === r.tipo)?.icono ?? "erp-almacen"} size={24} />
              <span className={s.que}>
                {r.tipo === "viatico" ? <Link href={`/erp/finance/viatics?id=${r.id}`}>{r.titulo}</Link> : <strong>{r.titulo}</strong>}
                {r.detalle ? <small>{r.detalle}</small> : null}
              </span>
              <Badge tone={r.tono} size="sm">{r.estado}</Badge>
            </li>
          ))}
        </ul>
      ) : null}
      {abierto === "vehiculo" ? <FormularioVehiculo modo="asignar" token={token} actividad={actividad} onCerrar={cerrar} onListo={listo} /> : null}
      {abierto === "viatico" ? <AsignarViatico token={token} actividad={actividad} onCerrar={cerrar} onListo={listo} /> : null}
      {abierto === "herramienta" ? <FormularioHerramienta modo="asignar" token={token} miId={miId} actividad={actividad} onCerrar={cerrar} onListo={listo} /> : null}
      {abierto === "material" ? <FormularioMaterial modo="asignar" token={token} actividad={actividad} onCerrar={cerrar} onListo={listo} /> : null}
    </RecordSection>
  );
}
