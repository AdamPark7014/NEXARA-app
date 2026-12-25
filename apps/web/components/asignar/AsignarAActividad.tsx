"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import type { ActividadFija } from "@/components/asignar/ParaQuien";
import { RecordSection } from "@/components/base";
import IconoColor from "@/components/ui/IconoColor";
import { fetchOpcionesAsignar, NADA_QUE_ASIGNAR, type PuedeAsignar } from "@/lib/asignaciones-api";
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
  const admite = admiteRecursos(estatus);

  useEffect(() => {
    if (!token || !admite) return;
    let vivo = true;
    fetchOpcionesAsignar().then(
      (o) => vivo && setPuede(o.puede),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, [token, admite]);

  const recursos = admite ? RECURSOS.filter((r) => puede[r.id]) : [];
  if (!recursos.length) return null;

  const cerrar = () => setAbierto(null);
  const listo = () => {
    setAbierto(null);
    onListo?.();
  };

  return (
    <RecordSection title="Asignar a esta actividad" subtitle="Queda apartado para la persona; al terminar, comprueba su uso.">
      <div className={s.recursos}>
        {recursos.map((r) => (
          <button key={r.id} type="button" className={s.recurso} onClick={() => setAbierto(r.id)} aria-label={`Asignar ${r.texto.toLowerCase()}`}>
            <IconoColor clave={r.icono} size={28} />
            <span>{r.texto}</span>
          </button>
        ))}
      </div>
      {abierto === "vehiculo" ? <FormularioVehiculo modo="asignar" token={token} actividad={actividad} onCerrar={cerrar} onListo={listo} /> : null}
      {abierto === "viatico" ? <AsignarViatico token={token} actividad={actividad} onCerrar={cerrar} onListo={listo} /> : null}
      {abierto === "herramienta" ? <FormularioHerramienta modo="asignar" token={token} miId={miId} actividad={actividad} onCerrar={cerrar} onListo={listo} /> : null}
      {abierto === "material" ? <FormularioMaterial modo="asignar" token={token} actividad={actividad} onCerrar={cerrar} onListo={listo} /> : null}
    </RecordSection>
  );
}
