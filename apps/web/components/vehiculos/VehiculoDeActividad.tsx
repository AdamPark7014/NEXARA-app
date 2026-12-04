"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { RecordSection } from "@/components/base";
import { Tag } from "@/components/ui/DataTable";
import { useUser } from "@/components/UserContext";
import { pesos } from "@/lib/costos";
import { MIS_VEHICULOS_PATH, VEHICULOS_REVISION_PATH, puedeRevisarVehiculos } from "@/lib/recursos-core";
import { unidadSigueFuera, vehiculosDeActividad, type UsoDeActividad } from "@/lib/vehiculos-captura";
import s from "./VehiculoDeActividad.module.css";

const hora = (iso: string | null | undefined) =>
  iso
    ? new Intl.DateTimeFormat("es-MX", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Mexico_City" }).format(new Date(iso))
    : null;

const km = (n: number | null | undefined) => (n == null ? "—" : `${n.toLocaleString("es-MX")} km`);

/**
 * Bloque «Vehículo» de la actividad: qué unidad se usó, quién respondía por ella, km de salida y de
 * regreso, avisos de km, daños e incidencias. Si la actividad no usó vehículo, no se pinta nada. La
 * API decide qué ve cada quien (montos solo dirección); aquí no se recalcula.
 */
export default function VehiculoDeActividad({ activityId }: { activityId: number }) {
  const { user } = useUser();
  const token = user?.token ?? "";
  const gestor = puedeRevisarVehiculos(user);
  const [usos, setUsos] = useState<UsoDeActividad[] | null>(null);

  useEffect(() => {
    if (!token || !activityId) return;
    let vivo = true;
    vehiculosDeActividad(token, activityId)
      .then((d) => vivo && setUsos(d.usos))
      .catch(() => vivo && setUsos([]));
    return () => {
      vivo = false;
    };
  }, [token, activityId]);

  if (!usos || usos.length === 0) return null;

  return (
    <RecordSection title="Vehículo" subtitle="La unidad que se usó en esta actividad, de la salida al regreso.">
      <ul className={s.lista}>
        {usos.map((u) => {
          const fuera = unidadSigueFuera(u);
          const salida = hora(u.salida?.en);
          const regreso = hora(u.devolucion?.en);
          return (
            <li key={u.id} className={s.uso}>
              <div className={s.cabeza}>
                <div className={s.nombre}>
                  <strong>{u.unidad.nombre}</strong>
                  {u.unidad.placas ? <span className={s.tenue}>{u.unidad.placas}</span> : null}
                </div>
                <Tag variant={fuera ? "warning" : u.devolucion ? "positive" : "neutral"}>{fuera ? "Fuera" : u.devolucion ? "Devuelta" : u.estatus}</Tag>
              </div>
              <dl className={s.datos}>
                <div>
                  <dt>Responde</dt>
                  <dd>{u.encargado?.nombre ?? u.solicitante?.nombre ?? "—"}</dd>
                </div>
                <div>
                  <dt>Salida</dt>
                  <dd>{salida ? `${salida} · ${km(u.salida?.km)}` : "—"}</dd>
                </div>
                <div>
                  <dt>Regreso</dt>
                  <dd>{regreso ? `${regreso} · ${km(u.devolucion?.km)}` : u.regresoPrevisto ? `Previsto ${hora(u.regresoPrevisto)}` : "—"}</dd>
                </div>
                <div>
                  <dt>Recorrido</dt>
                  <dd>
                    {km(u.kmRecorridos)}
                    {u.kmEsperados != null ? <span className={s.tenue}> de {km(u.kmEsperados)} esperados</span> : null}
                  </dd>
                </div>
                {u.costoViaje != null && (
                  <div>
                    <dt>Costo del viaje</dt>
                    <dd>{pesos(u.costoViaje)}</dd>
                  </div>
                )}
              </dl>
              {u.alertasKm.length > 0 && (
                <ul className={s.avisos}>
                  {u.alertasKm.map((a, i) => (
                    <li key={`${a.tipo}-${i}`}>{a.mensaje}</li>
                  ))}
                </ul>
              )}
              {(u.danos.propuestos > 0 || u.danos.confirmados > 0 || u.incidencias.length > 0) && (
                <div className={s.pie}>
                  {u.danos.propuestos > 0 && (
                    <Tag variant="warning">
                      {u.danos.propuestos} daño{u.danos.propuestos === 1 ? "" : "s"} por revisar
                    </Tag>
                  )}
                  {u.danos.confirmados > 0 && <Tag variant="danger">{u.danos.confirmados} confirmado{u.danos.confirmados === 1 ? "" : "s"}</Tag>}
                  {u.incidencias.length > 0 && (
                    <span className={s.tenue}>
                      {u.incidencias.length} incidencia{u.incidencias.length === 1 ? "" : "s"}
                      {u.costoIncidencias != null ? ` · ${pesos(u.costoIncidencias)}` : ""}
                    </span>
                  )}
                  {gestor && (
                    <Link href={VEHICULOS_REVISION_PATH} className={s.enlace}>
                      Revisar
                    </Link>
                  )}
                </div>
              )}
              {fuera && (
                <p className={s.recordatorio}>
                  La unidad sigue fuera. Al terminar, registra el regreso con sus fotos en{" "}
                  <Link href={MIS_VEHICULOS_PATH}>Mis vehículos</Link>.
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </RecordSection>
  );
}
