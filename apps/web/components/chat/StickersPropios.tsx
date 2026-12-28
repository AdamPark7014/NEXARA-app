"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { formatApiError } from "@/lib/erp-api";
import styles from "./chat-v2.module.css";
import m from "./chat-medios.module.css";
import { ChatIcon } from "./ChatIcons";
import { apiFetch, attachmentHref } from "./chat-utils";
import { centrar, crearSticker, type Recorte, type StickerPropio } from "./chat-medios";

/** «Mis stickers»: tocar uno lo manda; «Crear» lo hace con una foto; «Editar» deja quitarlos. */
export function StickersPropios({ token, onEnviar }: { token: string; onEnviar: (s: StickerPropio) => void }) {
  const [lista, setLista] = useState<StickerPropio[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [foto, setFoto] = useState<File | null>(null);
  const archivoRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let vivo = true;
    apiFetch("chat/stickers", token)
      .then((r) => vivo && setLista(Array.isArray(r?.stickers) ? r.stickers : []))
      .catch((e) => {
        if (!vivo) return;
        setLista([]);
        setError(formatApiError(e, "No se pudieron cargar tus stickers"));
      });
    return () => {
      vivo = false;
    };
  }, [token]);

  const quitar = async (s: StickerPropio) => {
    const antes = lista;
    setError(null);
    setLista((l) => (l ?? []).filter((x) => x.id !== s.id));
    try {
      await apiFetch(`chat/stickers/${s.id}`, token, { method: "DELETE" });
    } catch (e) {
      setLista(antes);
      setError(formatApiError(e, "No se pudo quitar el sticker"));
    }
  };

  return (
    <section aria-label="Mis stickers">
      <div className={m.barra}>
        <span>Mis stickers</span>
        {lista?.length ? (
          <button type="button" aria-pressed={editando} onClick={() => setEditando((v) => !v)}>
            {editando ? "Listo" : "Editar"}
          </button>
        ) : null}
      </div>
      {error ? <p className={m.falla} role="alert">{error}</p> : null}
      <div className={m.mios}>
        <button type="button" className={`${m.stickerBtn} ${m.nuevo}`} onClick={() => archivoRef.current?.click()}>
          <ChatIcon name="plus" size={20} />
          Crear
        </button>
        {lista?.map((s, i) => (
          <div key={s.id} className={m.mio}>
            <button type="button" className={m.stickerBtn} aria-label={`Mandar mi sticker ${i + 1}`} disabled={editando} onClick={() => onEnviar(s)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={attachmentHref(s.url)} alt="" loading="lazy" />
            </button>
            {editando ? (
              <button type="button" className={m.quitar} aria-label={`Quitar mi sticker ${i + 1}`} onClick={() => void quitar(s)}>
                <ChatIcon name="x" size={13} />
              </button>
            ) : null}
          </div>
        ))}
      </div>
      <input
        ref={archivoRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        aria-label="Foto para el sticker"
        onChange={(e) => {
          setFoto(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />
      {foto
        ? createPortal(
            <CrearSticker
              foto={foto}
              onCrear={async (r) => {
                const nuevo = await crearSticker(token, foto, r);
                setLista((l) => [nuevo, ...(l ?? []).filter((x) => x.id !== nuevo.id)]);
                setFoto(null);
              }}
              onCerrar={() => setFoto(null)}
            />,
            document.body,
          )
        : null}
    </section>
  );
}

/** Elegir qué parte de la foto se vuelve sticker. El cuadro se arrastra o se mueve con las flechas. */
export function CrearSticker({ foto, onCrear, onCerrar }: { foto: File; onCrear: (r: Recorte) => Promise<void>; onCerrar: () => void }) {
  const [url, setUrl] = useState("");
  const [medida, setMedida] = useState<{ ancho: number; alto: number } | null>(null);
  const [r, setR] = useState<Recorte>({ x: 0.5, y: 0.5, lado: 0.9, forma: "cuadro" });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cajaRef = useRef<HTMLDivElement | null>(null);
  const fotoRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const u = URL.createObjectURL(foto);
    setUrl(u);
    cajaRef.current?.focus();
    return () => URL.revokeObjectURL(u);
  }, [foto]);

  const poner = (cambio: Partial<Recorte>) => medida && setR((v) => centrar({ ...v, ...cambio }, medida.ancho, medida.alto));
  const arrastrar = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const caja = fotoRef.current?.getBoundingClientRect();
    if (!caja || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    poner({ x: (e.clientX - caja.left) / caja.width, y: (e.clientY - caja.top) / caja.height });
  };
  const guardar = async () => {
    setGuardando(true);
    setError(null);
    try {
      await onCrear(r);
    } catch (e) {
      setError(formatApiError(e, "No se pudo crear el sticker"));
      setGuardando(false);
    }
  };

  const corto = medida ? Math.min(medida.ancho, medida.alto) * r.lado : 0;
  return (
    // El panel de emojis se cierra al tocar fuera de él: este diálogo sale de su árbol y no debe contar como «fuera».
    <div className={styles.modalBackdrop} role="presentation" onMouseDown={(e) => e.nativeEvent.stopPropagation()}>
      <div
        ref={cajaRef}
        tabIndex={-1}
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="chat-crear-sticker"
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape" && !guardando) onCerrar();
        }}
      >
        <h2 id="chat-crear-sticker">Crear sticker</h2>
        <div className={m.cuerpo}>
          {url ? (
            <div className={m.foto} ref={fotoRef}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt="La foto que elegiste"
                draggable={false}
                onLoad={(e) => {
                  const medidas = { ancho: e.currentTarget.naturalWidth, alto: e.currentTarget.naturalHeight };
                  setMedida(medidas);
                  setR((v) => centrar(v, medidas.ancho, medidas.alto));
                }}
                onError={() => setError("No se pudo leer esa foto. Prueba con otra.")}
              />
              {medida ? (
                <button
                  type="button"
                  className={`${m.marco} ${r.forma === "circulo" ? m.marcoRedondo : ""}`}
                  aria-label="Parte de la foto que se queda. Muévela con las flechas."
                  style={{
                    width: `${(corto / medida.ancho) * 100}%`,
                    height: `${(corto / medida.alto) * 100}%`,
                    left: `${(r.x - corto / 2 / medida.ancho) * 100}%`,
                    top: `${(r.y - corto / 2 / medida.alto) * 100}%`,
                  }}
                  onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
                  onPointerMove={arrastrar}
                  onKeyDown={(e) => {
                    const paso = { ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, -0.03], ArrowDown: [0, 0.03] }[e.key];
                    if (!paso) return;
                    e.preventDefault();
                    poner({ x: r.x + paso[0]!, y: r.y + paso[1]! });
                  }}
                />
              ) : null}
            </div>
          ) : null}
          <div className={m.controles}>
            <div className={m.formas} role="group" aria-label="Forma del sticker">
              {(["cuadro", "circulo"] as const).map((forma) => (
                <button key={forma} type="button" aria-pressed={r.forma === forma} onClick={() => setR((v) => ({ ...v, forma }))}>
                  {forma === "cuadro" ? "Cuadro" : "Círculo"}
                </button>
              ))}
            </div>
            <label>
              Tamaño del recorte
              <input type="range" min={0.2} max={1} step={0.01} value={r.lado} disabled={!medida} onChange={(e) => poner({ lado: Number(e.target.value) })} />
            </label>
          </div>
          {error ? <p className={m.ayuda} role="alert">{error}</p> : null}
        </div>
        <div className={m.acciones}>
          <button type="button" className={`${styles.btn} ${styles.btnOut}`} disabled={guardando} onClick={onCerrar}>Cancelar</button>
          <button type="button" className={`${styles.btn} ${styles.btnPri}`} disabled={!medida || guardando} onClick={() => void guardar()}>
            {guardando ? "Creando…" : "Crear sticker"}
          </button>
        </div>
      </div>
    </div>
  );
}
