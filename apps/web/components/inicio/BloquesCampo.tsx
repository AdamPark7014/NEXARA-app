"use client";

import { PersonaTocable } from "@/components/persona/PersonaTocable";
import Link from "next/link";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { Button } from "@/components/base";
import type { Atrasada, CotizacionSemana, HoyEnCampo } from "@/lib/inicio-campo";
import { Icono } from "./iconos";
import PersonaAvatar from "./PersonaAvatar";
import type { Carga } from "./useCarga";
import s from "./inicio.module.css";

/** Cabecera de un bloque del Inicio: título, una línea de qué es y, si hay, «Ver todo». */
function Cabeza({ id, titulo, pista, href }: { id: string; titulo: string; pista: string; href?: string }) {
  return (
    <div className={s.cabBloque}>
      <div>
        <h2 id={id}>{titulo}</h2>
        <p className={s.pistaBloque}>{pista}</p>
      </div>
      {href ? (
        <Link href={href} className={s.enlace}>
          Ver todo
          <Icono nombre="chevron" size={14} />
        </Link>
      ) : null}
    </div>
  );
}

function Estado({ carga, sinPermiso }: { carga: Carga<unknown>; sinPermiso: string }) {
  if (carga.sinPermiso) {
    return (
      <div className={s.estadoBloque}>
        <strong>Sin acceso</strong>
        {sinPermiso}
      </div>
    );
  }
  if (carga.cargando) {
    return (
      <div className={s.estadoBloque} aria-busy="true">
        <span className={s.sk} style={{ width: "70%", height: 14, display: "block" }} />
        <span className={s.sk} style={{ width: "45%", height: 13, display: "block", marginTop: 8 }} />
      </div>
    );
  }
  return (
    <div className={`${s.estadoBloque} ${s.estadoError}`} role="alert">
      <span>{carga.error ?? "No pudimos cargar este bloque."}</span>
      <Button size="sm" onClick={() => void carga.recargar()}>
        Reintentar
      </Button>
    </div>
  );
}

function AlDia({ texto }: { texto: string }) {
  return (
    <p className={s.alDia}>
      <Icono nombre="check" size={14} />
      {texto}
    </p>
  );
}

function Numeros({ items }: { items: Array<{ n: number; etiqueta: string; tono?: "warn" }> }) {
  return (
    <div className={s.numeros}>
      {items.map((x) => (
        <div key={x.etiqueta} className={s.numero} data-t={x.n > 0 ? x.tono : undefined}>
          <b className="nx-tnum">{x.n}</b>
          <span>{x.etiqueta}</span>
        </div>
      ))}
    </div>
  );
}

/** 1 · Hoy en campo: cuántos trabajan, quién no ha checado y cuántos ya salieron. */
export function BloqueHoyEnCampo({ carga, vista }: { carga: Carga<unknown>; vista: HoyEnCampo | null }) {
  return (
    <section className={`${s.superficie} ${s.bloqueInicio}`} aria-labelledby="inicio-campo">
      <Cabeza id="inicio-campo" titulo="Hoy en campo" pista="Quién está trabajando y quién no ha checado" href="/erp/asistencias" />
      {!vista ? (
        <Estado carga={carga} sinPermiso="Tu rol no ve al equipo." />
      ) : (
        <>
          <Numeros
            items={[
              { n: vista.trabajando, etiqueta: "trabajando" },
              { n: vista.sinEntrada.length, etiqueta: "sin entrada", tono: "warn" },
              { n: vista.yaSalieron, etiqueta: "ya salieron" },
            ]}
          />
          {vista.sinEntrada.length === 0 ? (
            <AlDia texto="Todos los que debían checar ya checaron." />
          ) : (
            <ul className={s.renglones} aria-label="Sin entrada">
              {vista.sinEntrada.slice(0, 4).map((p) => (
                <li key={p.id} className={s.renglon}>
                  <PersonaTocable foto="con-nombre" id={p.id} nombre={p.nombre} avatarUrl={p.avatarUrl}><PersonaAvatar nombre={p.nombre} avatarUrl={p.avatarUrl} size={28} /></PersonaTocable>
                  <div className={s.texto}>
                    <div className={s.titulo}><PersonaTocable id={p.id} nombre={p.nombre} avatarUrl={p.avatarUrl}>{p.nombre}</PersonaTocable></div>
                    <div className={s.meta}>{p.linea}</div>
                  </div>
                </li>
              ))}
              {vista.sinEntrada.length > 4 ? <li className={s.masRenglones}>y {vista.sinEntrada.length - 4} más</li> : null}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

/** 2 · Actividades atrasadas: lo que pasó su fecha y sigue abierto, y el renglón entero la abre. */
export function BloqueAtrasadas({ carga, vista }: { carga: Carga<unknown>; vista: { lista: Atrasada[]; total: number } | null }) {
  return (
    <section className={`${s.superficie} ${s.bloqueInicio}`} aria-labelledby="inicio-atrasadas">
      <Cabeza id="inicio-atrasadas" titulo="Actividades atrasadas" pista="Pasaron su fecha y siguen abiertas" href="/erp/pizarra?vista=equipo" />
      {!vista ? (
        <Estado carga={carga} sinPermiso="Tu rol no ve las actividades del equipo." />
      ) : vista.lista.length === 0 ? (
        <AlDia texto="Todo al día: nada atrasado." />
      ) : (
        <ul className={s.renglones} aria-label="Atrasadas">
          {vista.lista.map((a) => (
            <li key={a.id} className={s.renglon}>
              <span className={s.etiquetaAtraso}>{a.cuanto}</span>
              <div className={s.texto}>
                <div className={s.titulo} title={a.titulo}>
                  <Link href={a.href} className={s.enlaceRenglon} aria-label={`Ver ${a.titulo}`}>
                    {a.titulo}
                  </Link>
                </div>
                <div className={s.meta}>{a.quien}</div>
              </div>
              <ChevronRightIcon className={s.flechaRenglon} fontSize="small" aria-hidden="true" />
            </li>
          ))}
          {vista.total > vista.lista.length ? <li className={s.masRenglones}>y {vista.total - vista.lista.length} más</li> : null}
        </ul>
      )}
    </section>
  );
}

/** 4 · Cotizaciones de la semana: enviadas, firmadas y por vencer, sin pesos. */
export function BloqueCotizaciones({
  carga,
  vista,
}: {
  carga: Carga<unknown>;
  vista: { enviadas: number; firmadas: number; porVencer: number; lista: CotizacionSemana[] } | null;
}) {
  return (
    <section className={`${s.superficie} ${s.bloqueInicio}`} aria-labelledby="inicio-cotizaciones">
      <Cabeza id="inicio-cotizaciones" titulo="Cotizaciones de la semana" pista="Enviadas desde el lunes" href="/erp/cotizaciones" />
      {!vista ? (
        <Estado carga={carga} sinPermiso="Tu rol no ve las cotizaciones." />
      ) : (
        <>
          <Numeros
            items={[
              { n: vista.enviadas, etiqueta: "enviadas" },
              { n: vista.firmadas, etiqueta: "firmadas" },
              { n: vista.porVencer, etiqueta: "por vencer", tono: "warn" },
            ]}
          />
          {vista.lista.length === 0 ? (
            <AlDia texto="Esta semana no se ha movido ninguna." />
          ) : (
            <ul className={s.renglones} aria-label="Cotizaciones de la semana">
              {vista.lista.map((c) => (
                <li key={c.id} className={s.renglon}>
                  <span className={s.chip} data-t={c.etiqueta === "Firmada" ? "ok" : c.etiqueta === "Por vencer" ? "warn" : undefined}>
                    {c.etiqueta}
                  </span>
                  <div className={s.texto}>
                    <Link href={c.href} className={s.tituloLiga} title={c.titulo}>
                      {c.titulo}
                    </Link>
                  </div>
                  <span className={s.meta}>{c.cuando}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
