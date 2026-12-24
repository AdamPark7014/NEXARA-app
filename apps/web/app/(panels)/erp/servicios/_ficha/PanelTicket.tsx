"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert, Badge, LinkButton, SkeletonRows } from "@/components/base";
import { Desplegable, OpcionDeMenu } from "@/components/cotizaciones/desplegable";
import { Ico } from "@/components/cotizaciones/iconos";
import { conRegreso } from "@/lib/regreso";
import { CATEGORIA_ETIQUETA, PRIORIDAD_ETIQUETA, duracion, type TicketDetalle, type TicketFila } from "@/lib/servicios-api";
import { cuandoCorto, plazoDeTicket } from "@/lib/servicios-tickets";
import { Acciones, puedeCancelarse, type Pide } from "./Acciones";
import { Visitas } from "./Visitas";
import { useTicket } from "./useTicket";
import s from "./ficha.module.css";

const LISTA = "/erp/servicios";
const enlace = (id: number) => conRegreso(`${LISTA}/tickets/${id}`, LISTA);

/** El ticket elegido, al lado de la lista (maqueta del 24-12-2026): quién reportó, las visitas con sus fotos y qué sigue. */
export default function PanelTicket({ fila, onCambio }: { fila: TicketFila; onCambio: () => void }) {
  const control = useTicket(fila.id, onCambio);
  const [pide, setPide] = useState<Pide | null>(null);
  const t = control.ticket;
  const plazo = plazoDeTicket(t ?? fila);

  return (
    <div className={s.panel} aria-busy={!t && !control.error}>
      <div className={s.arriba}>
        <span className={s.rotulo}>
          {fila.folio} · {PRIORIDAD_ETIQUETA[(t ?? fila).prioridad]} · {CATEGORIA_ETIQUETA[(t ?? fila).categoria] ?? fila.categoria}
        </span>
        <Badge tone={plazo.tono} dot>
          {plazo.texto}
        </Badge>
        <Desplegable etiqueta="Más acciones" tituloBoton="Más acciones" boton={<Ico nombre="more" size={18} />} claseBoton={s.mas}>
          {(cerrar) => (
            <>
              <OpcionDeMenu href={enlace(fila.id)} icono={<Ico nombre="eye" />}>
                Abrir completo, con su historial
              </OpcionDeMenu>
              {t?.puedeGestionar ? (
                <OpcionDeMenu href={`${LISTA}/${fila.cliente.id}`} icono={<Ico nombre="folder" />}>
                  Ver a {fila.cliente.nombre}
                </OpcionDeMenu>
              ) : null}
              {t && puedeCancelarse(t) ? (
                <OpcionDeMenu
                  peligro
                  icono={<Ico nombre="ban" />}
                  onClick={() => {
                    cerrar();
                    setPide("cancelar");
                  }}
                >
                  Cancelar ticket
                </OpcionDeMenu>
              ) : null}
            </>
          )}
        </Desplegable>
      </div>
      <h2 className={s.titulo}>{fila.titulo}</h2>
      <p className={s.sub}>
        {[fila.cliente.nombre, fila.sucursal?.nombre].filter(Boolean).join(" · ")}
        {t ? ` · reportó ${t.levantadoPor ?? "alguien"}, ${cuandoCorto(t.creado)}` : ""}
        {" · "}
        <Link href={enlace(fila.id)}>Abrir completo</Link>
      </p>

      {control.error ? (
        <Alert
          tone="danger"
          role="alert"
          onDismiss={t ? () => control.setError(null) : undefined}
          action={t ? undefined : <LinkButton onClick={() => void control.cargar()}>Reintentar</LinkButton>}
        >
          {control.error}
        </Alert>
      ) : null}

      {t ? (
        <>
          <Contexto ticket={t} />
          <Visitas ticket={t} control={control} />
          {t.puedeGestionar || control.soyYo ? (
            <div className={s.sigue}>
              <Acciones key={`${t.estado}-${t.atiende?.id ?? 0}`} ticket={t} control={control} pide={pide} setPide={setPide} />
            </div>
          ) : null}
        </>
      ) : control.error ? null : (
        <SkeletonRows rows={5} label="Abriendo el ticket" />
      )}
    </div>
  );
}

/** Lo que cambia cómo se lee el ticket: lo que escribieron, cómo quedó y lo que dijo el cliente. */
export function Contexto({ ticket: t }: { ticket: TicketDetalle }) {
  return (
    <>
      {t.descripcion ? <p className={s.descripcion}>{t.descripcion}</p> : null}
      {t.comentarioCliente && !["RESUELTO", "CERRADO"].includes(t.estado) ? (
        <Alert tone="warning" title="El cliente no quedó conforme">
          {t.comentarioCliente}
        </Alert>
      ) : null}
      {t.canceladoMotivo && t.estado === "CANCELADO" ? (
        <Alert tone="neutral" title="Por qué se canceló">
          {t.canceladoMotivo}
        </Alert>
      ) : null}
      {t.resolucion && ["RESUELTO", "CERRADO"].includes(t.estado) ? (
        <div className={s.resolucion}>
          <b>Cómo quedó</b>
          <p>{t.resolucion}</p>
          <small>
            {[
              t.resueltoEn ? cuandoCorto(t.resueltoEn) : null,
              t.minutosEnSitio ? `${duracion(t.minutosEnSitio)} en sitio` : null,
              t.calificacion ? `el cliente lo calificó con ${t.calificacion} de 5` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
          {t.comentarioCliente ? <small>«{t.comentarioCliente}»</small> : null}
        </div>
      ) : null}
    </>
  );
}
