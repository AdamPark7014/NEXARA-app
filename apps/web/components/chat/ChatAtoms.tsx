"use client";

import IconoColor from "@/components/ui/IconoColor";
import Skeleton from "@/components/ui/Skeleton";
import { useState, type CSSProperties, type ReactNode } from "react";
import styles from "./chat-v2.module.css";
import { attachmentHref } from "./chat-utils";
import { ChatIcon } from "./ChatIcons";
import { glifoDeCanal, inicialesDe, inicialesDeCanal, tintaDeCanal, tinteDeAvatar } from "./chat-visual";
import type { Channel, ChannelKind, MessageReceipt, ReactionUser, ReceiptState } from "./types";

type AvatarSize = 24 | 28 | 32 | 36 | 40 | 44;
/** Los cuatro tamaños con nombre del encabezado anterior (`ChannelHeader.tsx`, sin uso desde la v2). */
type AvatarSizeLegacy = "lg" | "md" | "sm" | "xs";
const TAMANO_LEGACY: Record<AvatarSizeLegacy, AvatarSize> = { lg: 36, md: 32, sm: 28, xs: 24 };

/** Estado del punto del avatar: en línea, ausente o sin conexión (o sin punto). */
export type EstadoPunto = "ok" | "warn" | "off" | null;

/**
 * Avatar de iniciales (`nx-av` de la dirección v2): foto de perfil si la API la trae; si no hay o
 * falla la imagen, iniciales sobre un tinte estable por persona. El punto de presencia es opcional.
 */
export function Avatar({
  user,
  size = 32,
  estado = null,
  className,
}: {
  user: { id: number; nombre: string; avatarUrl?: string | null };
  size?: AvatarSize | AvatarSizeLegacy;
  estado?: EstadoPunto;
  className?: string;
}) {
  const [imgError, setImgError] = useState(false);
  const px: AvatarSize = typeof size === "string" ? TAMANO_LEGACY[size] : size;
  const { fondo, tinta } = tinteDeAvatar(user.nombre || String(user.id));
  const estilo = { "--ab": fondo, "--ac": tinta } as CSSProperties;
  const conFoto = Boolean(user.avatarUrl) && !imgError;
  return (
    <span
      className={["nx-av", styles.avatarTinte, className].filter(Boolean).join(" ")}
      data-s={px === 32 ? undefined : px}
      data-st={estado === "ok" ? "" : (estado ?? undefined)}
      style={estilo}
      aria-hidden="true"
    >
      {conFoto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={attachmentHref(user.avatarUrl as string)} alt="" onError={() => setImgError(true)} />
      ) : (
        inicialesDe(user.nombre)
      )}
    </span>
  );
}

/** La cara de un canal: foto, ícono de la IA, dibujo de color de su tipo o iniciales en su tinta (`data-m` pone `--t`). */
export function MonoCanal({
  canal,
  grande = false,
  className,
}: {
  canal: Pick<Channel, "id" | "slug" | "name"> & Partial<Pick<Channel, "kind" | "fotoUrl" | "icono">>;
  grande?: boolean;
  className?: string;
}) {
  const [fotoRota, setFotoRota] = useState(false);
  const clase = [grande ? styles.panelMono : styles.mono, className].filter(Boolean).join(" ");
  // Foto del canal primero; luego el ícono de la IA; si no, el dibujo de su tipo o las iniciales (Adam, 18-12-2026 y maqueta v4).
  if (canal.fotoUrl && !fotoRota) {
    return (
      <span className={`${clase} ${styles.monoFoto}`} data-m={tintaDeCanal(canal)} aria-hidden="true">
        <img src={attachmentHref(canal.fotoUrl)} alt="" onError={() => setFotoRota(true)} />
      </span>
    );
  }
  const glifo = canal.icono ? null : glifoDeCanal(canal);
  if (glifo) {
    return (
      <span className={clase} style={{ "--t": glifo.tinte } as CSSProperties} aria-hidden="true">
        <IconoColor clave={glifo.clave} size={grande ? 32 : 22} />
      </span>
    );
  }
  return (
    <span className={clase} data-m={tintaDeCanal(canal)} aria-hidden="true">
      {canal.icono ? <span className={styles.monoIcono}>{canal.icono}</span> : inicialesDeCanal(canal.name)}
    </span>
  );
}

/** Avatar de un reactor: foto si hay, si no iniciales. */
export function ReactorAvatar({ user }: { user: ReactionUser }) {
  return <Avatar user={user} size={32} />;
}

function CheckMark() {
  return (
    <svg className={styles.tickSvg} width="15" height="11" viewBox="0 0 16 11" aria-hidden="true">
      <path
        fill="currentColor"
        d="M15.01 1.01a1 1 0 0 0-1.42 0L6.3 8.3 2.41 4.4A1 1 0 1 0 1 5.82l4.6 4.6a1 1 0 0 0 1.41 0l8-8a1 1 0 0 0 0-1.41z"
      />
    </svg>
  );
}

export function ReceiptTicks({
  receipt,
  pending,
  failed,
}: {
  receipt?: MessageReceipt | null;
  pending?: boolean;
  failed?: boolean;
}) {
  if (failed) return <span className={styles.receiptFalla}>No se envió</span>;
  const state: ReceiptState = pending || !receipt ? "sent" : receipt.state;
  const title = state === "read" ? "Visto por todos" : state === "delivered" ? "Entregado" : "Enviado";
  const double = state === "delivered" || state === "read";
  return (
    <span className={`${styles.ticks} ${state === "read" ? styles.ticksRead : ""}`} role="img" title={title} aria-label={title}>
      <CheckMark />
      {double ? (
        <span className={styles.tickSecond}>
          <CheckMark />
        </span>
      ) : null}
    </span>
  );
}

/** Prefijo visual del canal: candado para privados, «#» para públicos, nada para directos. */
export function channelPrefixNode(kind: ChannelKind): ReactNode {
  if (kind === "DIRECT") return null;
  if (kind === "PRIVATE") {
    return (
      <span title="Canal privado" role="img" aria-label="Canal privado" style={{ display: "inline-flex" }}>
        <ChatIcon name="lock" size={12} />
      </span>
    );
  }
  return "#";
}

/** Mensajes mientras llegan: la silueta de la conversación, no un «Cargando…» suelto. */
export function MensajesCargando() {
  return (
    <div className={styles.esqMensajes} role="status" aria-label="Cargando mensajes">
      {[72, 46, 88].map((ancho, i) => (
        <div key={ancho} className={styles.esqMensaje} style={i === 1 ? { justifyContent: "flex-end" } : undefined}>
          {i === 1 ? null : <Skeleton width={32} height={32} radius={16} />}
          <div className={styles.esqBurbuja} style={{ width: `${ancho}%`, maxWidth: 360 }}>
            {i === 1 ? null : <Skeleton width={110} height={11} />}
            <Skeleton width="86%" height={11} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Lista de conversaciones mientras llega. */
export function CanalesCargando() {
  return (
    <div role="status" aria-label="Cargando conversaciones">
      {[64, 82, 54, 72, 60].map((ancho) => (
        <div key={ancho} className={styles.esqFila}>
          <Skeleton width={40} height={40} radius={8} />
          <div className={styles.esqLineas}>
            <Skeleton width={`${ancho}%`} height={12} />
            <Skeleton width={`${Math.max(30, ancho - 18)}%`} height={11} />
          </div>
        </div>
      ))}
    </div>
  );
}
