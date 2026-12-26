"use client";

import Link from "next/link";
import { Button } from "@/components/base";
import ModuloTile from "@/components/ui/ModuloTile";
import { recortar, type EventoVivo } from "@/lib/inicio-reglas";
import { useAnchoMenorQue } from "@/lib/use-ancho-menor";
import type { Carga } from "./useCarga";
import s from "./inicio.module.css";

function Contenido({ e, telefono }: { e: EventoVivo; telefono: boolean }) {
  const completo = [e.actor, e.detalle].filter(Boolean).join(" · ");
  return (
    <>
      <ModuloTile tinta={e.tinta} glifo={e.glifo} size={24} />
      <div className={s.tx}>
        <b title={e.titulo}>{e.titulo}</b>
        {completo ? <span title={completo}>{recortar(completo, telefono ? 44 : 72)}</span> : null}
      </div>
      <span className={s.hora}>{e.hora}</span>
    </>
  );
}

function Esqueleto() {
  return (
    <div role="status" aria-busy="true" aria-label="Cargando la actividad">
      {[0, 1, 2, 3].map((i) => (
        <div className={s.evento} key={i}>
          <span className={s.sk} style={{ width: 24, height: 24, borderRadius: 6 }} />
          <div>
            <span className={s.sk} style={{ width: "75%", height: 13, marginBottom: 6 }} />
            <span className={s.sk} style={{ width: "50%", height: 13 }} />
          </div>
          <span className={s.sk} style={{ width: 32, height: 12 }} />
        </div>
      ))}
    </div>
  );
}

/**
 * «Actividad en vivo»: lo más reciente del centro de avisos (`activity-feed`), que se refresca solo cada minuto
 * mientras la pestaña está a la vista. Sin el registro de auditoría (sus títulos son códigos) ni lo que aún no pasa.
 */
export default function ActividadViva({ carga, eventos: todos, hora }: { carga: Carga<unknown>; eventos: EventoVivo[] | null; hora: string }) {
  // En el teléfono la tarjeta no puede ocupar media pantalla: tres avisos; el resto está en el centro de avisos (la campana).
  const telefono = useAnchoMenorQue(641);
  const eventos = todos && telefono ? todos.slice(0, 3) : todos;
  return (
    <div className={s.bloque}>
      <div className={s.cab}>
        <h2>Actividad en vivo</h2>
        <span className={s.pulso} role="img" aria-label="Se actualiza sola" />
        <span className={s.sp} />
        <span className={s.hora}>{hora}</span>
      </div>
      {carga.sinPermiso ? (
        <p className={s.estadoLado}>Tu rol no ve la actividad reciente.</p>
      ) : carga.cargando && !eventos ? (
        <Esqueleto />
      ) : !eventos ? (
        <div className={`${s.estadoLado} ${s.estadoError}`} role="alert">
          <span>{carga.error ?? "No pudimos cargar la actividad."}</span>
          <Button size="sm" onClick={() => void carga.recargar()}>
            Reintentar
          </Button>
        </div>
      ) : eventos.length === 0 ? (
        <p className={s.estadoLado}>Sin movimientos recientes. Lo que pase en las últimas horas aparecerá aquí.</p>
      ) : (
        <div role="list" aria-label="Actividad reciente">
          {eventos.map((e) => (
            // El renglón es el elemento de la lista; el enlace va dentro (un <a> no puede ser role="listitem").
            <div key={e.id} role="listitem">
              {e.href ? (
                <Link href={e.href} className={s.evento}>
                  <Contenido e={e} telefono={telefono} />
                </Link>
              ) : (
                <div className={s.evento}>
                  <Contenido e={e} telefono={telefono} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
