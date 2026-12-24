"use client";

import { useEffect, useState, type ChangeEvent } from "react";
import PhotoCameraOutlinedIcon from "@mui/icons-material/PhotoCameraOutlined";
import AccessTimeRoundedIcon from "@mui/icons-material/AccessTimeRounded";
import { Badge } from "@/components/base";
import { Persona } from "@/components/cotizaciones/persona";
import { resolveAssetUrl } from "@/lib/evidence-display";
import { duracion, serviciosApi, type Evidencia, type TicketDetalle } from "@/lib/servicios-api";
import { cuandoCorto, diaCorto, faltanFotos, hora12, minutosEnSitio, textoDeUbicacion, visitasConFotos, type VisitaConFotos } from "@/lib/servicios-tickets";
import type { ControlDeTicket } from "./useTicket";
import s from "./ficha.module.css";

const MOMENTO = { ANTES: "Antes", DESPUES: "Después" } as const;
type Momento = keyof typeof MOMENTO;

/** Hora que avanza sola mientras hay alguien en sitio. */
function useAhora(corre: boolean): Date {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    if (!corre) return;
    const t = window.setInterval(() => setAhora(new Date()), 30_000);
    return () => window.clearInterval(t);
  }, [corre]);
  return ahora;
}

/** Las visitas del ticket: quién fue, a qué hora entró y salió, si estaba en el sitio, y sus fotos de antes y después. */
export function Visitas({ ticket: t, control }: { ticket: TicketDetalle; control: ControlDeTicket }) {
  const { visitas, sueltas } = visitasConFotos(t);
  const abierta = visitas.some((v) => !v.salida);
  const ahora = useAhora(abierta);
  const vivo = !["CERRADO", "CANCELADO"].includes(t.estado);
  const puedeSubir = vivo && (Boolean(t.puedeGestionar) || control.soyYo);
  // Con una visita propia abierta, las fotos van a esa visita; si no, aparte.
  const enMiVisita = puedeSubir && Boolean(t.miVisitaAbierta);
  const fotosSueltas = (
    <Fotos ticket={t} antes={sueltas.filter((e) => e.momento === "ANTES")} despues={sueltas.filter((e) => e.momento === "DESPUES")} control={control} puedeSubir={puedeSubir && !enMiVisita} />
  );

  return (
    <div className={s.visitas}>
      {visitas.map((v) => (
        <Visita key={v.id} visita={v} ticket={t} ahora={ahora} control={control} puedeSubir={enMiVisita && v.id === t.miVisitaAbierta} />
      ))}
      {!visitas.length && t.atiende ? (
        <section className={s.visita} aria-label="Sin visitas todavía">
          <header className={s.visitaCabeza}>
            <Persona nombre={t.atiende.nombre} avatarUrl={t.atiende.avatarUrl} tam={36} />
            <div className={s.visitaQuien}>
              <h3 className={s.visitaTitulo}>{t.atiende.nombre}</h3>
              <span>{vivo ? "Todavía no registra su entrada" : "Sin visitas registradas"}</span>
            </div>
          </header>
          {fotosSueltas}
        </section>
      ) : sueltas.length || (puedeSubir && !enMiVisita && visitas.length && faltanFotos(t)) ? (
        <section className={s.visita}>
          <h3 className={s.visitaTitulo}>Fotos fuera de una visita</h3>
          {fotosSueltas}
        </section>
      ) : null}
      {abierta ? (
        <p className={s.aviso}>
          <AccessTimeRoundedIcon aria-hidden />
          Si olvida marcar la salida, se cierra sola con la salida de su jornada y queda señalada.
        </p>
      ) : null}
    </div>
  );
}

function Visita({ visita: v, ticket, ahora, control, puedeSubir }: { visita: VisitaConFotos; ticket: TicketDetalle; ahora: Date; control: ControlDeTicket; puedeSubir: boolean }) {
  const entrada = textoDeUbicacion(v.gpsEntrada);
  const salida = textoDeUbicacion(v.gpsSalida);
  const minutos = duracion(minutosEnSitio(v, ahora));
  return (
    <section className={s.visita} aria-label={`Visita ${v.numero}`}>
      <header className={s.visitaCabeza}>
        <Persona nombre={v.persona} avatarUrl={v.avatarUrl} tam={36} />
        <div className={s.visitaQuien}>
          <h3 className={s.visitaTitulo}>
            Visita {v.numero} · {diaCorto(v.entrada, ahora)}
          </h3>
          <span>{v.persona}</span>
        </div>
        <Badge tone={v.salida ? "success" : "info"} dot>
          {v.salida ? minutos : `En sitio · ${minutos}`}
        </Badge>
      </header>
      <dl className={s.horas}>
        <div>
          <dt>Entrada</dt>
          <dd>
            {hora12(v.entrada)} · <span data-aviso={entrada.aviso ? "" : undefined}>{entrada.texto}</span>
          </dd>
        </div>
        <div>
          <dt>Salida</dt>
          {v.salida ? (
            <dd>
              {hora12(v.salida)} · {v.salidaSola ? <span data-aviso="">se cerró sola</span> : <span data-aviso={salida.aviso ? "" : undefined}>{salida.texto}</span>}
            </dd>
          ) : (
            <dd data-aviso="">sin salida</dd>
          )}
        </div>
      </dl>
      <Fotos ticket={ticket} antes={v.antes} despues={v.despues} nota={v.salidaSola ? null : v.nota} control={control} puedeSubir={puedeSubir} pendientes={!v.salida} />
    </section>
  );
}

function Fotos({
  ticket,
  antes,
  despues,
  nota,
  control,
  puedeSubir,
  pendientes = false,
}: {
  ticket: TicketDetalle;
  antes: Evidencia[];
  despues: Evidencia[];
  nota?: string | null;
  control: ControlDeTicket;
  puedeSubir: boolean;
  /** Todavía se esperan fotos: el hueco se ve aunque no las suba quien mira. */
  pendientes?: boolean;
}) {
  const hueco = (momento: Momento, hay: number) => {
    if (puedeSubir) return <Subir key={`+${momento}`} momento={momento} ticket={ticket} control={control} otra={hay > 0} />;
    if (!hay && pendientes) {
      return (
        <span key={`-${momento}`} className={s.hueco} title={`Falta la foto de ${MOMENTO[momento].toLowerCase()}`}>
          <PhotoCameraOutlinedIcon aria-hidden />
          <span className="ui-sr-only">Falta la foto de {MOMENTO[momento].toLowerCase()}</span>
        </span>
      );
    }
    return null;
  };
  if (!antes.length && !despues.length && !puedeSubir && !pendientes && !nota) return null;
  return (
    <div className={s.evidencia}>
      <div className={s.fotos}>
        {antes.map((f) => (
          <Foto key={f.id} foto={f} folio={ticket.folio} />
        ))}
        {hueco("ANTES", antes.length)}
        {despues.map((f) => (
          <Foto key={f.id} foto={f} folio={ticket.folio} />
        ))}
        {hueco("DESPUES", despues.length)}
      </div>
      {nota ? <p className={s.nota}>{nota}</p> : null}
    </div>
  );
}

function Foto({ foto, folio }: { foto: Evidencia; folio: string }) {
  const url = resolveAssetUrl(foto.url);
  const momento = MOMENTO[foto.momento];
  return (
    <a href={url} target="_blank" rel="noreferrer" className={s.foto} title={`${momento} · ${cuandoCorto(foto.creado)}${foto.nota ? ` · ${foto.nota}` : ""}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={`Foto de ${momento.toLowerCase()} del ${folio}`} loading="lazy" />
      <span aria-hidden="true">{momento}</span>
    </a>
  );
}

function Subir({ momento, ticket, control, otra }: { momento: Momento; ticket: TicketDetalle; control: ControlDeTicket; otra: boolean }) {
  const clave = `foto-${momento}`;
  const subiendo = control.ocupado === clave;
  const alElegir = async (e: ChangeEvent<HTMLInputElement>) => {
    const archivos = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!archivos.length) return;
    await control.hacer(
      clave,
      async (token) => {
        for (const a of archivos) await serviciosApi.subirFoto(token, ticket.id, momento, a);
      },
      archivos.length === 1 ? "Foto subida." : `${archivos.length} fotos subidas.`,
    );
  };
  return (
    <label className={s.hueco} data-sube="" aria-busy={subiendo || undefined}>
      <PhotoCameraOutlinedIcon aria-hidden />
      <span>{subiendo ? "Subiendo…" : `${otra ? "Otra de" : "Foto de"} ${MOMENTO[momento].toLowerCase()}`}</span>
      <input type="file" accept="image/*" capture="environment" multiple onChange={(e) => void alElegir(e)} disabled={Boolean(control.ocupado)} />
    </label>
  );
}
