"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Button, ButtonLink } from "@/components/base";
import ModuloTile from "@/components/ui/ModuloTile";
import {
  ESTILO_CLASE,
  UMBRAL_RUTINARIA,
  cuantoEspera,
  esRutinaria,
  importeTexto,
  pesos,
  separarEsperas,
  totalDeEsperas,
  type Espera,
} from "@/lib/inicio-reglas";
import { Icono } from "./iconos";
import type { Carga } from "./useCarga";
import s from "./inicio.module.css";

function FilaEspera({ e, ahora, onAprobar }: { e: Espera; ahora: Date; onAprobar: (lista: Espera[]) => void }) {
  const estilo = ESTILO_CLASE[e.clase];
  const cuanto = e.origen === "workflow" ? cuantoEspera(e.creadaAt, ahora) : null;
  return (
    <div className={s.fila} role="listitem">
      <ModuloTile tinta={estilo.tinta} glifo={estilo.glifo} size={32} />
      <div className={s.texto}>
        <div className={s.titulo} title={e.titulo}>
          {e.titulo}
        </div>
        <div className={s.meta}>
          {e.detalle ? (
            e.detalle
          ) : (
            <>
              {e.solicita ?? "Sin solicitante"}
              {cuanto ? (
                <>
                  {" · "}
                  <span className={cuanto.atrasada ? s.ambar : undefined}>{cuanto.texto}</span>
                </>
              ) : null}
              {e.cubres ? (
                <>
                  {" · "}
                  <span className={s.cubres}>{e.cubres}</span>
                </>
              ) : null}
            </>
          )}
        </div>
      </div>
      <div className={s.accion}>
        {e.importe != null ? <span className={`${s.monto} nx-tnum`}>{importeTexto(e.importe, e.moneda)}</span> : <span className={s.sinMonto}>Sin importe</span>}
        <span className={s.boton}>
          {esRutinaria(e) ? (
            <Button variant="tonal" iconStart={<Icono nombre="check" />} aria-label={`Aprobar ${e.titulo}`} onClick={() => onAprobar([e])}>
              Aprobar
            </Button>
          ) : (
            <ButtonLink href={e.href} variant="secondary" aria-label={`Revisar ${e.titulo}`}>
              Revisar
            </ButtonLink>
          )}
        </span>
      </div>
    </div>
  );
}

function Esqueleto() {
  return (
    <div role="status" aria-busy="true" aria-label="Cargando lo que espera tu aprobación">
      <div className={s.subcab}>
        <span className={s.sk} style={{ width: 180, height: 13 }} />
      </div>
      {[0, 1].map((i) => (
        <div className={s.fila} key={i}>
          <span className={s.sk} style={{ width: 32, height: 32, borderRadius: 8 }} />
          <div className={s.texto}>
            <span className={s.sk} style={{ width: "62%", height: 14, marginBottom: 6 }} />
            <span className={s.sk} style={{ width: "38%", height: 13 }} />
          </div>
          <span className={s.sk} style={{ width: 90, height: 14, justifySelf: "end" }} />
          <span className={s.sk} style={{ width: 88, height: 32, borderRadius: 8 }} />
        </div>
      ))}
    </div>
  );
}

/**
 * «Esperan tu aprobación»: separado en «Para revisar» (de $5,000 en adelante, o sin importe conocido: se abre el
 * detalle) y «Rutinarias» (bajo $5,000, con «Aprobar» y «Aprobar las N», y 5 s para deshacer). Solo se aprueba lo
 * que el rol puede: lo decide la API y, si rechaza, se muestra su mensaje.
 */
export default function Aprobaciones({
  carga,
  visibles,
  ahora,
  error,
  onCerrarError,
  onAprobar,
}: {
  carga: Carga<Espera[]>;
  visibles: Espera[] | null;
  ahora: Date;
  /** Lo que respondió la API al aprobar (en español). */
  error: string | null;
  onCerrarError: () => void;
  onAprobar: (lista: Espera[]) => void;
}) {
  const { paraRevisar, rutinarias } = useMemo(() => separarEsperas(visibles ?? []), [visibles]);
  const total = visibles ? totalDeEsperas(visibles) : null;
  const umbral = pesos(UMBRAL_RUTINARIA).replace(/\.00$/, "");

  return (
    <section className={`${s.superficie} ${s.aprob}`} aria-labelledby="inicio-aprobaciones">
      <div className={s.cab}>
        <h2 id="inicio-aprobaciones">Espera tu firma</h2>
        {total != null ? (
          <span className={s.total}>
            Total <b className="nx-tnum">{pesos(total)}</b>
          </span>
        ) : null}
        <span className={s.sp} />
        <Link href="/erp/approvals" className={s.enlace}>
          Ver todas
          <Icono nombre="chevron" size={14} />
        </Link>
      </div>

      {error ? (
        <p className={s.avisoError} role="alert">
          <span style={{ flex: 1 }}>{error}</span>
          <Button size="sm" variant="ghost" onClick={onCerrarError}>
            Cerrar
          </Button>
        </p>
      ) : null}

      {carga.sinPermiso ? (
        <div className={s.estadoBloque}>
          <strong>Sin acceso</strong>
          Tu rol no tiene bandeja de aprobaciones.
        </div>
      ) : carga.cargando && !visibles ? (
        <Esqueleto />
      ) : !visibles ? (
        <div className={`${s.estadoBloque} ${s.estadoError}`} role="alert">
          <span>{carga.error ?? "No pudimos cargar tus aprobaciones."}</span>
          <Button size="sm" onClick={() => void carga.recargar()}>
            Reintentar
          </Button>
        </div>
      ) : visibles.length === 0 ? (
        <div className={s.estadoBloque}>
          <strong>Nada espera tu aprobación</strong>
          Cuando alguien pida tu firma, aparecerá aquí.{" "}
          <Link href="/erp/approvals" className={s.enlace}>
            Ir a Aprobaciones
          </Link>
        </div>
      ) : (
        <div className={carga.actualizando ? s.actualizando : undefined}>
          {carga.error ? (
            <p className={s.avisoError} role="status">
              <span style={{ flex: 1 }}>No pudimos actualizar; mostramos lo último. {carga.error}</span>
              <Button size="sm" variant="ghost" onClick={() => void carga.recargar()}>
                Reintentar
              </Button>
            </p>
          ) : null}
          {paraRevisar.length > 0 ? (
            <>
              <div className={s.subcab}>
                <span>Para revisar · {paraRevisar.length}</span>
                <span className={s.pista}>De {umbral} en adelante o sin importe: se revisa antes de aprobar</span>
              </div>
              <div role="list" aria-label="Para revisar">
                {paraRevisar.map((e) => (
                  <FilaEspera key={e.clave} e={e} ahora={ahora} onAprobar={onAprobar} />
                ))}
              </div>
            </>
          ) : null}
          {rutinarias.length > 0 ? (
            <>
              <div className={s.subcab}>
                <span>Rutinarias · {rutinarias.length}</span>
                <span className={s.pista}>Menos de {umbral}: aprueba aquí, con 5 s para deshacer</span>
                <span className={s.sp} />
                {rutinarias.length > 1 ? (
                  <Button size="sm" variant="tonal" iconStart={<Icono nombre="checks" />} onClick={() => onAprobar(rutinarias)}>
                    Aprobar las {rutinarias.length}
                  </Button>
                ) : null}
              </div>
              <div role="list" aria-label="Rutinarias">
                {rutinarias.map((e) => (
                  <FilaEspera key={e.clave} e={e} ahora={ahora} onAprobar={onAprobar} />
                ))}
              </div>
            </>
          ) : null}
        </div>
      )}
    </section>
  );
}
