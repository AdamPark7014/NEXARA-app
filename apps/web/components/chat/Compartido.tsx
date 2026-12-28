"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatApiError } from "@/lib/erp-api";
import styles from "./chat-v2.module.css";
import s from "./chat-info.module.css";
import { ChatIcon } from "./ChatIcons";
import { apiFetch, attachmentHref } from "./chat-utils";
import { horaDeFila } from "./chat-visual";

export type TipoCompartido = "fotos" | "links" | "archivos";

export type ItemCompartido = {
  id: number;
  parentId: number | null;
  createdAt: string;
  autor: string;
  clase: "foto" | "video" | "archivo" | "link";
  url?: string | null;
  nombre?: string | null;
  links?: Array<{ texto: string; href: string }>;
};

type Pagina = { conteos: Record<TipoCompartido, number>; hasMore: boolean; items: ItemCompartido[] };

const TIPOS: Array<{ id: TipoCompartido; etiqueta: string; vacio: string }> = [
  { id: "fotos", etiqueta: "Fotos", vacio: "Aquí van a salir las fotos y videos que se manden." },
  { id: "links", etiqueta: "Links", vacio: "Aquí van a salir los links y lo que se ligue de NEXARA." },
  { id: "archivos", etiqueta: "Archivos", vacio: "Aquí van a salir los archivos que se manden." },
];

function pedir(canalId: number, token: string, tipo: TipoCompartido, antesDe?: number): Promise<Pagina> {
  const qs = new URLSearchParams({ tipo, ...(antesDe ? { beforeId: String(antesDe) } : {}) });
  return apiFetch(`chat/channels/${canalId}/compartido?${qs}`, token).then((r) => ({
    conteos: { fotos: 0, links: 0, archivos: 0, ...(r?.conteos ?? {}) },
    hasMore: Boolean(r?.hasMore),
    items: Array.isArray(r?.items) ? r.items : [],
  }));
}

function Miniatura({ item }: { item: ItemCompartido }) {
  const url = attachmentHref(item.url ?? "");
  return item.clase === "video" ? (
    <>
      <video src={url} preload="metadata" muted playsInline aria-hidden="true" />
      <span className={s.esVideo} aria-hidden="true">
        <ChatIcon name="play" size={14} />
      </span>
    </>
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" loading="lazy" />
  );
}

/** El renglón «Fotos, links y archivos» de la info, con las últimas fotos. `pulso` cambia cuando llega algo nuevo. */
export function ResumenCompartido({ canalId, token, pulso, onAbrir }: { canalId: number; token: string; pulso: number; onAbrir: (tipo: TipoCompartido) => void }) {
  const [pagina, setPagina] = useState<Pagina | null>(null);
  useEffect(() => {
    let vivo = true;
    pedir(canalId, token, "fotos")
      .then((p) => vivo && setPagina(p))
      // Sin conteos el renglón se abre igual y ahí se explica la falla.
      .catch(() => vivo && setPagina(null));
    return () => {
      vivo = false;
    };
  }, [canalId, token, pulso]);

  const c = pagina?.conteos;
  const total = c ? c.fotos + c.links + c.archivos : null;
  const inicio: TipoCompartido = !c || c.fotos ? "fotos" : c.links ? "links" : c.archivos ? "archivos" : "fotos";
  const fotos = pagina?.items.slice(0, 4) ?? [];
  return (
    <>
      <button type="button" className={s.renglon} onClick={() => onAbrir(inicio)}>
        <ChatIcon name="image" size={18} />
        <span>Fotos, links y archivos</span>
        {total != null ? <small>{total}</small> : null}
        <ChatIcon name="right" size={16} />
      </button>
      {fotos.length ? (
        <div className={s.tira}>
          {fotos.map((f) => (
            <button key={f.id} type="button" className={s.foto} aria-label={`Ver las fotos: ${f.nombre || "foto"} de ${f.autor}`} onClick={() => onAbrir("fotos")}>
              <Miniatura item={f} />
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}

/** Todo lo que se ha mandado en la conversación, en tres pestañas, como en WhatsApp. */
export function VistaCompartido({
  canalId,
  token,
  inicial,
  onVolver,
  onIrAlMensaje,
}: {
  canalId: number;
  token: string;
  inicial: TipoCompartido;
  onVolver: () => void;
  onIrAlMensaje: (id: number) => void;
}) {
  const [tipo, setTipo] = useState(inicial);
  const [conteos, setConteos] = useState<Pagina["conteos"] | null>(null);
  const [items, setItems] = useState<ItemCompartido[]>([]);
  const [hayMas, setHayMas] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const turno = useRef(0);

  const cargar = useCallback(
    async (antesDe?: number) => {
      const mio = ++turno.current;
      setCargando(true);
      setError(null);
      try {
        const p = await pedir(canalId, token, tipo, antesDe);
        if (mio !== turno.current) return;
        setConteos(p.conteos);
        setHayMas(p.hasMore);
        setItems((prev) => (antesDe ? [...prev, ...p.items] : p.items));
      } catch (e) {
        if (mio === turno.current) setError(formatApiError(e, "No se pudo cargar lo compartido"));
      } finally {
        if (mio === turno.current) setCargando(false);
      }
    },
    [canalId, token, tipo],
  );
  useEffect(() => {
    setItems([]);
    setHayMas(false);
    void cargar();
  }, [cargar]);

  const irA = (i: ItemCompartido) => (
    <button type="button" className={s.irA} aria-label={`Ir al mensaje de ${i.autor}`} title="Ir al mensaje" onClick={() => onIrAlMensaje(i.parentId ?? i.id)}>
      <ChatIcon name="chat" size={16} />
    </button>
  );
  const pie = (i: ItemCompartido) => `${i.autor} · ${horaDeFila(i.createdAt)}`;

  return (
    <div className={styles.panelScroll}>
      <div className={s.cabecera}>
        <button type="button" className={styles.iconBtn} aria-label="Volver a la info" onClick={onVolver}>
          <ChatIcon name="left" size={20} />
        </button>
        <h3>Compartido</h3>
      </div>
      <div className={s.pestanas} role="group" aria-label="Qué ver">
        {TIPOS.map((t) => (
          <button key={t.id} type="button" className={`${styles.filtro} ${tipo === t.id ? styles.filtroOn : ""}`} aria-pressed={tipo === t.id} onClick={() => setTipo(t.id)}>
            {t.etiqueta}
            {conteos?.[t.id] ? <b>{conteos[t.id]}</b> : null}
          </button>
        ))}
      </div>
      {error ? (
        <div className={styles.listaFalla} role="alert">
          <span>{error}</span>
          <button type="button" className={`${styles.btn} ${styles.btnOut}`} onClick={() => void cargar(items.at(-1)?.id)}>
            Reintentar
          </button>
        </div>
      ) : null}
      {!cargando && !error && items.length === 0 ? <div className={styles.listaNota}>{TIPOS.find((t) => t.id === tipo)?.vacio}</div> : null}
      {tipo === "fotos" ? (
        <div className={s.cuadricula}>
          {items.map((i) => (
            <div key={i.id} className={s.celda}>
              <a className={s.foto} href={attachmentHref(i.url ?? "")} target="_blank" rel="noreferrer" title={pie(i)} aria-label={`Abrir ${i.nombre || "foto"} de ${i.autor}`}>
                <Miniatura item={i} />
              </a>
              {irA(i)}
            </div>
          ))}
        </div>
      ) : tipo === "archivos" ? (
        items.map((i) => (
          <div key={i.id} className={s.fila}>
            <a href={attachmentHref(i.url ?? "")} target="_blank" rel="noreferrer">
              <ChatIcon name="file" size={18} />
              <span>
                <strong>{i.nombre || "Archivo"}</strong>
                <small>{pie(i)}</small>
              </span>
            </a>
            {irA(i)}
          </div>
        ))
      ) : (
        items.flatMap((i) =>
          (i.links ?? []).map((l, n) => (
            <div key={`${i.id}-${n}`} className={s.fila}>
              <a href={l.href} {...(/^https?:/.test(l.href) ? { target: "_blank", rel: "noreferrer" } : {})}>
                <ChatIcon name="link" size={18} />
                <span>
                  <strong>{l.texto}</strong>
                  <small>{pie(i)}</small>
                </span>
              </a>
              {irA(i)}
            </div>
          )),
        )
      )}
      {cargando ? (
        <div className={styles.listaNota} role="status">
          Cargando…
        </div>
      ) : hayMas ? (
        <button type="button" className={styles.verMas} onClick={() => void cargar(items.at(-1)?.id)}>
          Ver más
        </button>
      ) : null}
    </div>
  );
}
