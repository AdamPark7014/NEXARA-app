"use client";

import Link from "next/link";
import { Button } from "@/components/base";
import type { ItemAgenda } from "@/lib/inicio-reglas";
import type { Carga } from "./useCarga";
import s from "./inicio.module.css";

/** «Tu agenda de hoy»: las reuniones programadas para hoy, por hora. */
export default function Agenda({ carga, items }: { carga: Carga<unknown>; items: ItemAgenda[] | null }) {
  return (
    <div className={s.bloque}>
      <div className={s.cab}>
        <h2>Tu agenda de hoy</h2>
        <span className={s.sp} />
        <Link href="/erp/reuniones?tab=agenda" className={s.enlace}>
          Calendario
        </Link>
      </div>
      {carga.sinPermiso ? (
        <p className={s.estadoLado}>Tu rol no tiene agenda de reuniones.</p>
      ) : carga.cargando && !items ? (
        <div role="status" aria-busy="true" aria-label="Cargando la agenda">
          {[0, 1].map((i) => (
            <div className={s.agenda} key={i}>
              <span className={s.sk} style={{ width: 40, height: 13 }} />
              <div>
                <span className={s.sk} style={{ width: "70%", height: 13, marginBottom: 6 }} />
                <span className={s.sk} style={{ width: "45%", height: 12 }} />
              </div>
            </div>
          ))}
        </div>
      ) : !items ? (
        <div className={`${s.estadoLado} ${s.estadoError}`} role="alert">
          <span>{carga.error ?? "No pudimos cargar tu agenda."}</span>
          <Button size="sm" onClick={() => void carga.recargar()}>
            Reintentar
          </Button>
        </div>
      ) : items.length === 0 ? (
        <p className={s.estadoLado}>No hay reuniones programadas para hoy.</p>
      ) : (
        <div role="list" aria-label="Reuniones de hoy">
          {items.map((r) => (
            <div className={s.agenda} key={r.id} role="listitem">
              <span className={s.hr}>{r.hora ?? "—"}</span>
              <div>
                <div className={s.tt}>{r.titulo}</div>
                <div className={s.ss}>{r.sub}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
