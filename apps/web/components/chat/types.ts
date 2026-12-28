import type { KindLiga } from "@/lib/ligas";

export type Attachment = { url: string; name: string; mime: string; size: number; /** Duración en ms si es audio (API v2); `null` si no. */ duracionMs?: number | null };

export type ChannelKind = "PUBLIC" | "PRIVATE" | "DIRECT";

export type ChatUser = { id: number; nombre: string; email: string; avatarUrl?: string | null };

export type ChannelMember = ChatUser & {
  role?: string;
  lastReadAt?: string | null;
  puesto?: string | null;
  /** Lo decide la API: quien creó el grupo o dirección, y nunca en los canales de toda la empresa. */
  sePuedeQuitar?: boolean;
};

export type Channel = {
  id: number;
  kind: ChannelKind;
  slug: string | null;
  name: string;
  topic?: string | null;
  description?: string | null;
  /** Foto del canal (gana sobre el ícono) y emoji que eligió la IA por el nombre (18-12-2026). */
  fotoUrl?: string | null;
  icono?: string | null;
  iconoColor?: string | null;
  peer?: ChatUser | null;
  members?: ChannelMember[];
  memberCount: number;
  /** La persona puede agregar a otras aquí. Ausente con un API anterior. */
  puedeAgregar?: boolean;
  lastMessageAt?: string | null;
  lastMessagePreview?: string | null;
  unread?: boolean;
  unreadCount?: number;
  lastReadAt?: string | null;
  muted?: boolean;
  mutedUntil?: string | null;
  /** Hay un cliente en la conversación (sala, prospectos o una cuenta de cliente): no se llama al grupo (18-12-2026). */
  conCliente?: boolean;
  /** Vista por jerarquía (dueño / supervisor), no membresía propia */
  supervised?: boolean;
  readOnly?: boolean;
};

export type ReactionUser = { id: number; nombre: string; avatarUrl?: string | null; reactedAt?: string | null };

export type Reaction = { emoji: string; count: number; userIds: number[]; users?: ReactionUser[] };

export type MentionEntity = {
  /** `USER` menciona a una persona; los demás ligan un registro (ver `lib/ligas.ts`). */
  kind: KindLiga;
  id: number;
  label: string;
  subtitle: string;
  href?: string;
};

export type ReceiptState = "sent" | "delivered" | "read";

export type MessageReceipt = {
  state: ReceiptState;
  readCount: number;
  recipientCount: number;
};

export type ReadPerson = {
  id: number;
  nombre: string;
  avatarUrl: string | null;
  readAt?: string;
  delivered?: boolean;
};

export type Message = {
  id: number;
  channelId: number;
  authorId: number;
  parentId: number | null;
  kind: string;
  body: string;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  /** Duración de la nota de voz en ms (API v2); `null` o ausente en notas viejas: se lee del nombre. */
  duracionMs?: number | null;
  pinnedAt?: string | null;
  editedAt?: string | null;
  createdAt: string;
  author: ChatUser;
  replyCount: number;
  reactions: Reaction[];
  channel?: { id: number; name: string; kind: ChannelKind; slug: string | null };
  receipt?: MessageReceipt | null;
  /** Cita del mensaje padre cuando ese mensaje ya se eliminó. */
  replyTo?: { id: number; deleted: true; body: string } | null;
  /** Marcador local del hilo abierto: el original ya no está en la lista. */
  deleted?: boolean;
  /** Respuesta de Nexi publicada en el canal: su autor visible es el asistente (id 0). */
  asistente?: boolean;
  /** Quién arrobó al asistente para que contestara esto. */
  pedidoPor?: { id: number; nombre: string } | null;
  /** Carril de la sala del cliente donde vive el mensaje (null = todo el canal). */
  audienciaId?: number | null;
  /** Escrito desde el portal de servicio: nombre del cliente o la sucursal. */
  portalAutor?: string | null;
  /** Optimistic client id until server ack */
  clientMsgId?: string;
  pending?: boolean;
  failed?: boolean;
};

export type DeletedPayload = {
  id: number;
  channelId: number;
  parentId?: number | null;
  authorId?: number;
  createdAt?: string;
  lastMessagePreview?: string | null;
  lastMessageAt?: string | null;
};

export type SearchScope = "channel" | "all";
