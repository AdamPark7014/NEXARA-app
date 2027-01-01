/**
 * Cotizaciones en Core (contrato del viernes, sección D).
 *
 * Espejo en la web de `apps/api/src/cotizaciones`: el folio, el estado y los términos los decide el
 * servidor; aquí solo se leen y se pintan. Las etiquetas viven aquí para no repetir cadenas sueltas
 * en cada pantalla.
 */
import type { HiloCobro, HiloFactura } from "./hilo-negocio";
import { buildApiUrl } from "@/lib/api-base";
import type { CondicionesSugeridas, Moneda, OpcionesCotizacion } from "@/lib/cotizacion-personalizacion";
import type { MargenModo } from "@/lib/cotizacion-valores";

export const SEGMENTOS = ["COMERCIAL", "OBRA", "LICITACION", "SERVICIO"] as const;
export type Segmento = (typeof SEGMENTOS)[number];

export const SEGMENTO_LABEL: Record<Segmento, string> = {
  COMERCIAL: "Comercial",
  OBRA: "Obra",
  LICITACION: "Licitación",
  SERVICIO: "Servicio",
};

/** Las secciones de Cotizaciones: lo que falta mandar y las áreas a las que ya se mandó. `OPERATIVO` es un cliente final, o sea Comercial. */
export const SECCIONES = ["SIN_DESTINO", "PROYECTO", "SERVICIO", "OPERATIVO"] as const;
export type SeccionCotizacion = (typeof SECCIONES)[number];

/** Las que se pueden elegir; «Sin sección» es la falta de todas. */
export type AreaDeCotizacion = Exclude<SeccionCotizacion, "SIN_DESTINO">;

export const SECCION_LABEL: Record<SeccionCotizacion, string> = {
  SIN_DESTINO: "Sin sección",
  PROYECTO: "Proyectos",
  SERVICIO: "Servicios",
  OPERATIVO: "Comercial",
};

export const ESTADOS = ["BORRADOR", "ENVIADA", "APROBADA", "RECHAZADA", "VENCIDA"] as const;
export type EstadoCotizacion = (typeof ESTADOS)[number];

export const ESTADO_LABEL: Record<EstadoCotizacion, string> = {
  BORRADOR: "Borrador",
  ENVIADA: "Enviada",
  APROBADA: "Ganada",
  RECHAZADA: "Perdida",
  VENCIDA: "Vencida",
};

export const ESTADO_TONO: Record<EstadoCotizacion, "neutral" | "info" | "ok" | "alerta"> = {
  BORRADOR: "neutral",
  ENVIADA: "info",
  APROBADA: "ok",
  RECHAZADA: "alerta",
  VENCIDA: "alerta",
};

export const GRUPOS_PARTIDA = ["EQUIPOS", "MATERIALES", "MANO_DE_OBRA"] as const;
export type GrupoPartida = (typeof GRUPOS_PARTIDA)[number];

export const GRUPO_LABEL: Record<GrupoPartida, string> = {
  EQUIPOS: "Equipos",
  MATERIALES: "Materiales",
  MANO_DE_OBRA: "Mano de obra",
};

export type ParticipanteCotizacion = {
  userId: number;
  nombre: string;
  puesto?: string | null;
  avatarUrl?: string | null;
  clave: string;
  siglas: string;
  rol: "ELABORO" | "LEVANTAMIENTO" | "REVISO" | "APROBO" | "ENVIO" | "REVISION_PEDIDA";
  rolEtiqueta: string;
  at: string;
};

export type VersionCotizacion = {
  version: number;
  note?: string | null;
  at: string;
  por?: { id: number; nombre: string } | null;
  folio?: string | null;
  total: number;
};

export type PartidaCotizacion = {
  id?: number;
  grupo?: GrupoPartida | null;
  category?: string | null;
  name: string;
  description?: string | null;
  unit?: string | null;
  qty: number;
  unitPrice: number;
  discount?: number;
  tax?: number;
  laborHours?: number;
  laborRate?: number;
  lineTotal?: number;
  paqueteClave?: string | null;
  paqueteCantidad?: number | null;
  /** Columnas opcionales del PDF (Personalizar). */
  brand?: string | null;
  model?: string | null;
  imagenUrl?: string | null;
  /** Número impreso («1», «1.1»). Vacío = el orden de captura. */
  partida?: string | null;
  /** Costo mayorista. Interno: no sale en el PDF. */
  unitCost?: number | null;
  /**
   * Margen % de esta partida. Con costo interno, el precio al cliente sale de ahí (costo × (1 +
   * margen/100)); sin margen aquí, el precio se sigue escribiendo a mano. Independiente del margen
   * de la cotización, que sigue yendo sobre el total ya con IVA.
   */
  marginPercent?: number | null;
  /** Lleva IVA (el cliente requiere factura). false = sin IVA ni retenciones. */
  conIva?: boolean;
  /**
   * Lo demás que guarda la partida. El editor no lo enseña, pero lo devuelve al guardar
   * (`CAMPOS_SIN_EDITAR` en `cotizacion-documento.ts`).
   */
  productId?: number | null;
  scope?: string | null;
  sku?: string | null;
  partNumber?: string | null;
  batchReference?: string | null;
  supplierId?: number | null;
  supplierSku?: string | null;
  productCtId?: number | null;
  supplierCode?: string | null;
  supplierWarehouseCode?: string | null;
  stockSnapshot?: number | null;
  leadTimeDays?: number | null;
  scoreReason?: string | null;
  optimizationMode?: string | null;
  ieps?: number;
  retention?: number;
  warrantyMonths?: number;
  deliveryTime?: string | null;
  countryOrigin?: string | null;
  notes?: string | null;
};

/** 02 Alcance: una subsección numerada (título, párrafo y viñetas). */
export type BloqueAlcance = {
  clave: string;
  titulo: string;
  texto?: string | null;
  vinetas?: string[];
  parametros?: Record<string, unknown> | null;
};

/** 01 Objetivo en sus tres partes, como lo imprime el PDF. */
export type ObjetivoPartes = { intro: string; beneficios: string[]; cierre: string };

export const CLAVES_TERMINO = ["pago", "alcance", "noIncluye", "disponibilidad", "otras"] as const;
export type ClaveTermino = (typeof CLAVES_TERMINO)[number];

export const TITULO_TERMINO: Record<ClaveTermino, string> = {
  pago: "Forma de pago",
  alcance: "Alcance de la cotización",
  noIncluye: "No incluye",
  disponibilidad: "Disponibilidad",
  otras: "Otras condiciones",
};

export type ParteTermino = {
  /** `entrega` y `garantia` salen de las condiciones comerciales (Personalizar). */
  clave: ClaveTermino | "vigencia" | "entrega" | "garantia";
  titulo: string;
  texto: string;
  personalizado: boolean;
};

export type TerminosCotizacion = {
  modalidad: string;
  titulo: string;
  lineas: string[];
  partes?: ParteTermino[];
};

/** Quien hizo la cotización, con la clave (nomenclatura) de la que sale su folio. */
export type AutorCotizacion = {
  id: number;
  nombre: string;
  avatarUrl?: string | null;
  clave?: string | null;
  siglas?: string | null;
};

export type PlanoCotizacion = {
  url: string;
  nombre?: string | null;
  tipo?: string | null;
  origen?: string | null;
  activityId?: number | null;
};

/** Alguien del personal que cotiza: a quien se le puede pasar una cotización. */
export type CompaneroQueCotiza = {
  id: number;
  nombre: string;
  email: string;
  /** Su puesto, o la etiqueta de su rol si RH no lo capturó. */
  puesto?: string | null;
  avatarUrl?: string | null;
};

/** A quién le toca ahora la cotización (envío interno). No es el cliente. */
export type AsignacionCotizacion = {
  id: number;
  nombre: string;
  puesto?: string | null;
  avatarUrl?: string | null;
};

export type CotizacionRow = {
  id: number;
  folio: string;
  clienteNombre?: string | null;
  clienteEmpresa?: string | null;
  segmento: Segmento;
  segmentoEtiqueta: string;
  estado: EstadoCotizacion;
  estadoEtiqueta: string;
  total: number;
  currency?: string | null;
  issueDate?: string | null;
  validUntil?: string | null;
  sentAt?: string | null;
  enviadaPor?: string | null;
  /** Cuándo se registró que el cliente aceptó. */
  aceptadaAt?: string | null;
  /** El proyecto que nació de ella, si ya existe. */
  proyectoId?: number | null;
  /** Lo que deja sobre su costo, en %. `null`: no se puede medir (faltan costos). Una API vieja no lo trae. */
  margen?: number | null;
  /** La lleva otra persona y quien mira no ve el margen ajeno: no se escribe nada en su lugar. */
  margenReservado?: boolean;
  /** Solo en «Mandadas»: dónde quedó. */
  mandadaA?: { tipo: "PROYECTO" | "SERVICIO" | "OPERATIVO"; id: number; nombre: string } | null;
  /** En qué sección vive. La decide la API (`seccion-cotizacion.ts`). */
  seccion?: SeccionCotizacion;
  revision?: number;
  /** El folio sigue la nomenclatura (`NEX-LJ75100126-0007…`). Los viejos (`NXR-2026-…`) no. */
  conNomenclatura?: boolean;
  /** Borrador viejo que nunca salió: se le puede dar folio con nomenclatura. */
  necesitaRefolio?: boolean;
  folioNomenclatura?: string | null;
  folioConsecutivo?: number | null;
  projectName?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  elaboro?: AutorCotizacion | null;
  intervinieron: Array<{ userId: number; nombre: string; siglas: string; rol: string }>;
  actividades?: Array<{ id: number; anNumber?: string | null }>;
};

/** Cuánto deja la cotización contra la meta de la empresa (`tablero-cotizaciones.ts` de la API). */
export type MargenDeCotizacion = {
  porcentaje: number | null;
  meta: number;
  /** Debajo de este la autoriza dirección. `null` = no se exige. */
  minimo: number | null;
  /** Lo que falta vender, sin IVA, para llegar a la meta. */
  falta: number | null;
  /** Partidas sin costo ni margen: por ellas no se mide. */
  sinCosto: number;
  flojo: { grupo: string; etiqueta: string; porcentaje: number } | null;
};

/** La firma de dirección. `motivo: null` = no hace falta. */
export type AutorizacionDeCotizacion = {
  motivo: "monto" | "margen" | null;
  estado: "por_pedir" | "pendiente" | "autorizada" | null;
};

export type CotizacionDetalle = {
  id: number;
  folio: string;
  quoteNumber: string;
  estado: EstadoCotizacion;
  estadoEtiqueta: string;
  bloqueada: boolean;
  segmento: Segmento;
  segmentoEtiqueta: string;
  /** En qué sección vive (Proyectos, Servicios, Comercial o sin destino). */
  seccion?: SeccionCotizacion;
  proyectoId?: number | null;
  revision: number;
  folioBase?: string | null;
  folioEnviado?: string | null;
  folioNomenclatura?: string | null;
  folioConsecutivo?: number | null;
  conNomenclatura?: boolean;
  necesitaRefolio?: boolean;
  cadenaParticipantes?: string | null;
  elaboro?: AutorCotizacion | null;
  /** Envío interno: a quién le toca, quién se la pasó y por qué. */
  asignadoA?: AsignacionCotizacion | null;
  asignadoPor?: AsignacionCotizacion | null;
  asignadoNota?: string | null;
  asignadoEn?: string | null;
  createdById?: number | null;
  issueDate?: string | null;
  validUntil?: string | null;
  sentAt?: string | null;
  enviadaPor?: string | null;
  signedAt?: string | null;
  aceptadaVia?: string | null;
  aceptadaAt?: string | null;
  /** En qué va el negocio después de ganarla. */
  hilo?: HiloNegocio | null;
  /** La empresa exige decir para qué es (proyecto, cliente de servicio o cliente final) y esta todavía no lo dice. */
  faltaDestino?: boolean;
  /** Los tres siguientes solo vienen al abrirla (`GET core/:id`), no en lo que contesta una acción. */
  margen?: MargenDeCotizacion | null;
  /** La lleva otra persona y quien mira no ve el margen ajeno: llega con los precios del cliente y no se edita. */
  margenReservado?: boolean;
  autorizacion?: AutorizacionDeCotizacion | null;
  /** `restringida`: nadie más entra a ella, salvo dirección. */
  laVen?: { restringida: boolean; personas: Array<{ id: number; nombre: string; avatarUrl: string | null }> } | null;
  sentToEmail?: string | null;
  clientName?: string | null;
  clientCompany?: string | null;
  clientEmail?: string | null;
  clientPhone?: string | null;
  clientAddress?: string | null;
  atencion?: string | null;
  trabajo?: string | null;
  /** Tiempo de entrega legado. Las condiciones comerciales lo pisan si traen el suyo. */
  deliveryTime?: string | null;
  salesClientId?: number | null;
  projectName?: string | null;
  /** Párrafo de entrada de 02 Alcance (debajo del título del proyecto). */
  scope?: string | null;
  objetivo?: string | null;
  objetivoPartes?: ObjetivoPartes | null;
  /** Lo que el PDF pondría con las partidas si el objetivo se deja vacío. */
  objetivoSugerido?: ObjetivoPartes | null;
  alcanceBloques?: BloqueAlcance[] | null;
  /** Los puntos que el PDF y la portada llevan si no se escriben otros. */
  alcanceSugerido?: BloqueAlcance[] | null;
  planos?: PlanoCotizacion[] | null;
  note?: string | null;
  depositPercent?: number;
  /** Porcentaje sobre el total ya con IVA. 20 → total × 1.20. Null = sin margen. */
  marginPercent?: number | null;
  /**
   * Dónde se aplica `marginPercent`. Una cotización guardada que no trae el campo (o trae otra cosa) es
   * `DESPUES_IVA`, la forma de siempre: usa `margenModoGuardado` para leerlo.
   */
  marginMode?: MargenModo | null;
  /** Lleva IVA (el cliente requiere factura). false = sin IVA ni retenciones. */
  conIva?: boolean;
  currency?: string | null;
  /** Con `marginMode` `ANTES_IVA` ya trae el margen dentro; el total es el mismo en los dos modos. */
  subtotal: number;
  /** Lo guardado: descuento, IEPS y retenciones (la API los devuelve con la cotización). */
  discountTotal?: number | null;
  taxTotal: number;
  iepsTotal?: number | null;
  retentionTotal?: number | null;
  total: number;
  rejectedReason?: string | null;
  rejectedByName?: string | null;
  incluyeInstalacion: boolean;
  /** Los que salen en el PDF (con lo reescrito por quien cotiza). */
  terminos: TerminosCotizacion;
  /** Los del segmento sin tocar (para «Restablecer»). */
  terminosBase?: TerminosCotizacion | null;
  grupos: Array<{ grupo: GrupoPartida; etiqueta: string; subtotal: number; partidas: PartidaCotizacion[] }>;
  totalesPorGrupo: Record<GrupoPartida, number>;
  items: PartidaCotizacion[];
  participantes: ParticipanteCotizacion[];
  actividades: Array<{ id: number; anNumber?: string | null; titulo?: string | null; estatus?: string | null }>;
  /** Personalización (completa: sin guardar, los valores de siempre). */
  opciones?: OpcionesCotizacion | null;
  /** Condiciones comerciales que sugiere el segmento. */
  condicionesSugeridas?: CondicionesSugeridas | null;
  /** La versión de la cotización: el `updatedAt` de la base, texto ISO tal cual. Es la `versionEsperada` del siguiente guardado. */
  updatedAt?: string | null;
};

async function cotFetch<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(buildApiUrl(path), {
    ...init,
    credentials: "include",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers || {}),
    },
  });
  const texto = await res.text();
  const payload = texto ? (() => { try { return JSON.parse(texto); } catch { return texto; } })() : null;
  if (!res.ok) {
    const mensaje =
      payload && typeof payload === "object" && "message" in (payload as Record<string, unknown>)
        ? String(
            Array.isArray((payload as { message: unknown }).message)
              ? ((payload as { message: string[] }).message).join(", ")
              : (payload as { message: string }).message,
          )
        : `No se pudo completar la operación (HTTP ${res.status})`;
    // El estado y el cuerpo quedan en el error: el 409 de edición simultánea trae `codigo` y `actual` (lib/edicion-simultanea.ts).
    // El mensaje es el de siempre: quien solo lee `error.message` no nota la diferencia.
    throw Object.assign(new Error(mensaje), { status: res.status, cuerpo: payload });
  }
  return payload as T;
}

/** Mis actividades de cotización sin cotización todavía (las iniciadas primero), para empezar desde una. */
export type ActividadParaCotizar = { id: number; anNumber: string; titulo: string; estatus: string; iniciada: boolean };
export function actividadesParaCotizar(token: string) {
  return cotFetch<ActividadParaCotizar[]>("cotizaciones/para-cotizar", token);
}

/**
 * Todas las vivas, cada una con su `seccion` (Adam, 30-12-2026: «en el módulo de puras cotizaciones es de todas divididas»).
 * Lo vencido vive en el archivo.
 */
export function listarTodasLasCotizaciones(token: string) {
  return cotFetch<CotizacionRow[]>("cotizaciones/todas", token);
}

/** Cambia de qué área es, sin mandarla a ningún proyecto ni cliente. */
export function cambiarAreaDeCotizacion(token: string, id: number, area: AreaDeCotizacion) {
  return cotFetch<{ id: number; area: AreaDeCotizacion | null }>(`cotizaciones/${id}/area`, token, { method: "POST", body: JSON.stringify({ area }) });
}

/** Las cuatro cifras de arriba, con lo que ve quien pregunta. */
export type ResumenCotizaciones = {
  mes: { cuantas: number; montos: Array<{ moneda: string; total: number }> };
  margenMedio: number | null;
  meta: number;
  minimo: number | null;
  borradoresViejos: number;
  diasBorradorViejo: number;
  esperanSeguimiento: { trabajo: number; mandadas: number };
  diasSeguimiento: number;
  soloMias: boolean;
};
export function resumenDeCotizaciones(token: string) {
  return cotFetch<ResumenCotizaciones>("cotizaciones/resumen", token);
}

/** Le pide a dirección que la autorice, sin enviarla. Pedirla dos veces no duplica la solicitud. */
export function pedirAprobacion(token: string, id: number) {
  return cotFetch<AutorizacionDeCotizacion>(`cotizaciones/${id}/pedir-aprobacion`, token, { method: "POST" });
}

/** El archivo: lo vencido, fuera de la lista de trabajo (Adam, 18-12-2026). Misma fila que la lista. */
export function listarArchivoCotizaciones(token: string) {
  return cotFetch<CotizacionRow[]>("cotizaciones/archivo", token);
}

/** La regresa a la lista: la vencida vuelve a borrador con vigencia nueva. */
export function reactivarCotizacion(token: string, id: number) {
  return cotFetch<{ id: number; quoteNumber: string; reactivada: boolean; status: string; validUntil: string | null }>(
    `cotizaciones/${id}/reactivar`,
    token,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export function listarCotizaciones(token: string, busqueda?: string) {
  const qs = busqueda?.trim() ? `?search=${encodeURIComponent(busqueda.trim())}` : "";
  return cotFetch<CotizacionRow[]>(`cotizaciones/core${qs}`, token);
}

export function obtenerCotizacion(token: string, id: number) {
  return cotFetch<CotizacionDetalle>(`cotizaciones/core/${id}`, token);
}

export type GuardarCotizacion = {
  /** El nombre aún no es un cliente del padrón: se guarda como texto, sin darlo de alta. */
  clienteSinAlta?: boolean;
  /** Solo al crear: la sección desde la que se empezó. Sin ella, la de quien cotiza. */
  area?: AreaDeCotizacion;
  segmento?: Segmento;
  salesClientId?: number | null;
  clientName?: string | null;
  clientEmail?: string | null;
  clientPhone?: string | null;
  clientAddress?: string | null;
  atencion?: string | null;
  trabajo?: string | null;
  clientCompany?: string | null;
  projectName?: string | null;
  scope?: string | null;
  objetivo?: string | null;
  alcanceBloques?: BloqueAlcance[];
  planos?: PlanoCotizacion[];
  issueDate?: string;
  validUntil?: string;
  depositPercent?: number;
  /** Porcentaje sobre el total ya con IVA. `null` lo quita. */
  marginPercent?: number | null;
  /** Dónde se aplica el margen. Sin el campo, la API conserva el guardado (una cotización nueva nace en `ANTES_IVA`). */
  marginMode?: MargenModo;
  /** Lleva IVA (el cliente requiere factura). false = sin IVA ni retenciones. */
  conIva?: boolean;
  /** Términos reescritos por quien cotiza (solo los que cambió), con sus títulos. */
  note?: string | null;
  activityId?: number;
  items?: PartidaCotizacion[];
  /** Solo para retomar como borrador una enviada/rechazada/vencida (la API guarda la versión). */
  status?: "BORRADOR";
  currency?: Moneda;
  opciones?: OpcionesCotizacion;
};

/**
 * Lo que responden crear y guardar. `updatedAt` es la versión nueva de la cotización: la siguiente edición la manda
 * como `versionEsperada` (edición simultánea). La API la devuelve siempre; si algún día no viniera, no se manda versión.
 */
export type CotizacionGuardada = {
  id: number;
  quoteNumber: string;
  salesClientId?: number | null;
  updatedAt?: string | null;
};

/**
 * Los cambios de un guardado. `versionEsperada` es el `updatedAt` de la cotización tal como la tiene quien edita
 * (el texto ISO, igual que llegó): solo `PUT /cotizaciones/:id` lo acepta. Crear (`POST`) no lleva el campo.
 */
export type CambiosCotizacion = Partial<GuardarCotizacion> & { versionEsperada?: string };

export function crearCotizacion(token: string, payload: GuardarCotizacion) {
  return cotFetch<CotizacionGuardada>("cotizaciones", token, {
    method: "POST",
    // La API pide la lista de partidas aunque vaya vacía (el borrador nace sin partidas).
    body: JSON.stringify({ ...payload, items: payload.items ?? [] }),
  });
}

export function actualizarCotizacion(token: string, id: number, payload: CambiosCotizacion) {
  return cotFetch<CotizacionGuardada>(`cotizaciones/${id}`, token, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function enviarCotizacion(
  token: string,
  id: number,
  datos: { email: string; cc?: string[]; message?: string },
) {
  return cotFetch<{ id: number; quoteNumber: string }>(`cotizaciones/${id}/send`, token, {
    method: "POST",
    body: JSON.stringify(datos),
  });
}

export type MedioEnvio = "WHATSAPP" | "CORREO_EXTERNO" | "EN_PERSONA" | "OTRO";

export const MEDIOS_ENVIO: Array<{ id: MedioEnvio; label: string }> = [
  { id: "WHATSAPP", label: "WhatsApp" },
  { id: "CORREO_EXTERNO", label: "Correo fuera de Core" },
  { id: "EN_PERSONA", label: "En persona" },
  { id: "OTRO", label: "Otro" },
];

/** Lo mismo que `seguimiento-cotizacion.ts` y el aviso de por vencer de la API. */
const DIAS_SEGUIMIENTO = [3, 7];
const DIAS_AVISO_POR_VENCER = 3;
const DIA_MS = 24 * 60 * 60 * 1000;

/** Lo que falta por pasar en una cotización enviada: se lo decimos a quien la hizo, en orden. */
export function proximosAvisos(
  sentAt: string | null | undefined,
  validUntil: string | null | undefined,
  ahora = new Date(),
): Array<{ texto: string; fecha: Date }> {
  const avisos: Array<{ texto: string; fecha: Date }> = [];
  const enviada = sentAt ? new Date(sentAt) : null;
  if (enviada && !Number.isNaN(enviada.getTime())) {
    DIAS_SEGUIMIENTO.forEach((dias, i) =>
      avisos.push({
        texto: i === 0 ? "Te preguntamos si ya hubo respuesta" : "Segundo recordatorio",
        fecha: new Date(enviada.getTime() + dias * DIA_MS),
      }),
    );
  }
  const vence = validUntil ? new Date(validUntil) : null;
  if (vence && !Number.isNaN(vence.getTime())) {
    avisos.push({ texto: "Aviso de por vencer, a ti y a tu jefe", fecha: new Date(vence.getTime() - DIAS_AVISO_POR_VENCER * DIA_MS) });
  }
  return avisos.filter((a) => a.fecha.getTime() > ahora.getTime()).sort((a, b) => a.fecha.getTime() - b.fecha.getTime());
}

/** «Ya la envié»: el PDF salió por fuera; la API hace lo mismo que al enviar, menos mandar el correo. */
export function marcarEnviada(token: string, id: number, medio: MedioEnvio) {
  return cotFetch<{ id: number; quoteNumber: string }>(`cotizaciones/${id}/marcar-enviada`, token, {
    method: "POST",
    body: JSON.stringify({ medio }),
  });
}

export function aprobarCotizacion(token: string, id: number) {
  return cotFetch<CotizacionDetalle>(`cotizaciones/${id}/aprobar`, token, { method: "POST" });
}

export function rechazarCotizacion(token: string, id: number, motivo: string) {
  return cotFetch<CotizacionDetalle>(`cotizaciones/${id}/rechazar`, token, {
    method: "POST",
    body: JSON.stringify({ motivo }),
  });
}

/** Cómo aceptó el cliente. También cuenta un sí por WhatsApp o en persona. */
export const MEDIOS_ACEPTACION = [
  { id: "FIRMA", label: "Firmó el enlace" },
  { id: "WHATSAPP", label: "Por WhatsApp" },
  { id: "CORREO", label: "Por correo" },
  { id: "EN_PERSONA", label: "En persona" },
] as const;
export type MedioAceptacion = (typeof MEDIOS_ACEPTACION)[number]["id"];

export const MOTIVOS_PERDIDA = [
  "Por precio",
  "Se fue con otro",
  "Por tiempo de entrega",
  "Ya no lo necesita",
  "Dejó de contestar",
] as const;

export type HiloNegocio = {
  proyecto: { id: number; title: string; status: string } | null;
  factura: HiloFactura;
  cobro: HiloCobro;
};

export type ResultadoGanada = {
  cotizacionId: number;
  proyecto: { id: number; title: string } | null;
  errorProyecto: string | null;
};

/** Registra que se ganó y crea su proyecto. Si ya estaba ganada, solo crea lo que falte. */
export function ganarCotizacion(
  token: string,
  id: number,
  datos: { via?: MedioAceptacion; responsableId?: number; startDate?: string },
) {
  return cotFetch<ResultadoGanada>(`cotizaciones/${id}/ganar`, token, {
    method: "POST",
    body: JSON.stringify(datos),
  });
}

export function marcarRevisada(token: string, id: number) {
  return cotFetch<CotizacionDetalle>(`cotizaciones/${id}/revisar`, token, { method: "POST" });
}

/** El personal que cotiza (sin ti): a quién se le puede pasar. Lo decide el rol, no una lista. */
export function companerosQueCotizan(token: string) {
  return cotFetch<CompaneroQueCotiza[]>(`cotizaciones/companeros`, token);
}

/** «Enviar a un compañero»: se la pasa a otra persona que cotiza, con una nota opcional. */
export function asignarCotizacion(token: string, id: number, destinatarioId: number, nota?: string) {
  return cotFetch<CotizacionDetalle>(`cotizaciones/${id}/asignar`, token, {
    method: "POST",
    body: JSON.stringify({ destinatarioId, nota: nota?.trim() || undefined }),
  });
}

/** Personas a quienes se puede pedir revisión (personal activo de la empresa, sin ti). */
export function revisoresPosibles(token: string) {
  return cotFetch<Array<{ id: number; nombre: string; puesto: string | null }>>(`cotizaciones/revisores`, token);
}

/** «Pedir revisión»: suma a esa persona como revisora; la cotización sigue con quien la tiene. */
export function pedirRevision(token: string, id: number, userId: number, nota?: string) {
  return cotFetch<CotizacionDetalle>(`cotizaciones/${id}/pedir-revision`, token, {
    method: "POST",
    body: JSON.stringify({ userId, nota: nota?.trim() || undefined }),
  });
}

export function participantesDeCotizacion(token: string, id: number) {
  return cotFetch<ParticipanteCotizacion[]>(`cotizaciones/${id}/participantes`, token);
}

export function versionesDeCotizacion(token: string, id: number) {
  return cotFetch<VersionCotizacion[]>(`cotizaciones/${id}/versiones`, token);
}

export function ligarActividadACotizacion(token: string, id: number, activityId: number) {
  return cotFetch<{ activityId: number; cotizacionId: number }>(`cotizaciones/${id}/actividad`, token, {
    method: "POST",
    body: JSON.stringify({ activityId }),
  });
}

/** Sube un plano o anexo (03 Planos). Los del levantamiento llegan solos desde la actividad. */
export async function subirPlano(token: string, id: number, archivo: File, nombre?: string) {
  const cuerpo = new FormData();
  cuerpo.append("file", archivo);
  if (nombre?.trim()) cuerpo.append("nombre", nombre.trim());
  const res = await fetch(buildApiUrl(`cotizaciones/${id}/planos`), {
    method: "POST",
    credentials: "include",
    headers: { Authorization: `Bearer ${token}` },
    body: cuerpo,
  });
  if (!res.ok) {
    const texto = await res.text().catch(() => "");
    throw new Error(texto || `No se pudo subir el anexo (HTTP ${res.status})`);
  }
  return (await res.json()) as CotizacionDetalle;
}

/** 03 Planos: nuevo orden y nombres de los anexos propios (la API no acepta URLs nuevas por aquí). */
export function ordenarPlanos(token: string, id: number, planos: Array<Pick<PlanoCotizacion, "url" | "nombre">>) {
  return cotFetch<{ id: number }>(`cotizaciones/${id}`, token, {
    method: "PUT",
    body: JSON.stringify({ planos }),
  });
}

export function quitarPlano(token: string, id: number, url: string) {
  return cotFetch<CotizacionDetalle>(`cotizaciones/${id}/planos/quitar`, token, {
    method: "POST",
    body: JSON.stringify({ url }),
  });
}

export type PaqueteCotizacion = {
  clave: string;
  titulo: string;
  descripcion: string;
  bloqueAlcance?: string | null;
  partidas: Array<{
    grupo: GrupoPartida;
    name: string;
    unit: string;
    qtyPorPaquete: number;
    unitPrice: number;
    description?: string | null;
  }>;
};

/** Con qué abre una cotización nueva (margen, anticipo, vigencia): lo define la API. */
export function valoresPorOmisionCotizacion(token: string) {
  return cotFetch<unknown>("cotizaciones/valores-por-omision", token);
}

export function listarPaquetes(token: string) {
  return cotFetch<PaqueteCotizacion[]>("cotizaciones/paquetes", token);
}

/** Genera las partidas de N paquetes (el servidor cuadra cantidades y alcance). */
export function aplicarPaquete(
  token: string,
  id: number,
  datos: { clave: string; cantidad: number },
) {
  return cotFetch<CotizacionDetalle>(`cotizaciones/${id}/paquetes`, token, {
    method: "POST",
    body: JSON.stringify(datos),
  });
}

/**
 * Una partida que la empresa ya cotizó, con sus datos de la última vez. No trae margen: en la
 * cotización nueva puede ser otro.
 */
/** Lo que cuesta hoy en CT lo ya cotizado, si difiere más de 3 % de lo guardado. */
export type CostoDeHoy = {
  /** En pesos y sin IVA. */
  costo: number;
  /** Contra el costo guardado: 0.11 es que hoy cuesta 11 % más. */
  diferencia: number;
  /** Piezas en CT; 0 es que se surte sobre pedido. */
  piezas: number;
  clave: string;
  /** CT sincronizó en las últimas 24 horas. Si no, no se puede decir «hoy». */
  alDia: boolean;
  fecha: string | null;
};

export type PartidaFrecuente = {
  name: string;
  description?: string | null;
  brand?: string | null;
  model?: string | null;
  unit?: string | null;
  /** Costo interno de la última vez. */
  unitCost?: number | null;
  /** Precio al cliente de la última vez. */
  unitPrice: number;
  imagenUrl?: string | null;
  grupo?: GrupoPartida | null;
  /** En cuántas cotizaciones distintas salió. */
  veces: number;
  ultimaVez?: string | null;
  costoDeHoy?: CostoDeHoy;
};

/**
 * «Usadas antes»: partidas ya cotizadas que coinciden con lo que se escribe en «Nueva partida».
 * `moneda` deja fuera precios en otra moneda y `excluir`, la cotización que se está editando.
 */
export function buscarPartidasFrecuentes(
  token: string,
  q: string,
  opciones: { moneda?: string | null; excluir?: number | null; signal?: AbortSignal } = {},
) {
  const qs = new URLSearchParams({ q: q.trim() });
  if (opciones.moneda) qs.set("moneda", opciones.moneda);
  if (opciones.excluir) qs.set("excluir", String(opciones.excluir));
  return cotFetch<PartidaFrecuente[]>(`cotizaciones/partidas-frecuentes?${qs.toString()}`, token, {
    signal: opciones.signal,
  });
}

/** Por partida, lo que hoy cuesta distinto en CT. Solo trae lo que difiere. */
export function costosDeHoyDeCotizacion(token: string, id: number) {
  return cotFetch<Record<number, CostoDeHoy>>(`cotizaciones/${id}/costos-de-hoy`, token);
}

/** Una opción para cambiar la partida propuesta con un clic. */
export type OpcionPropuesta = {
  fuente: "usada" | "catalogo" | "formato" | "paquete" | "libre";
  name: string;
  description: string | null;
  brand: string | null;
  model: string | null;
  unit: string | null;
  unitCost: number | null;
  unitPrice: number;
  grupo: string | null;
  imagenUrl: string | null;
  veces: number;
  ultimaVez: string | null;
  stock: number | null;
  productCtId: number | null;
  costoDeHoy?: CostoDeHoy;
};

export type PartidaPropuesta = Omit<OpcionPropuesta, "unit"> & {
  /** Lo que se pidió. */
  pedido: string;
  cantidad: number;
  unidad: string;
  seguridad: "alta" | "media" | "ninguna";
  alternativas: OpcionPropuesta[];
};

export type ClientePropuesta = {
  salesClientId: number | null;
  nombre: string;
  /** alta = es este; media = parece; nuevo = no está; falta = no lo dijeron. */
  seguridad: "alta" | "media" | "nuevo" | "falta";
  parecidos: Array<{ id: number; nombre: string }>;
};

/** Lo que devuelve `POST cotizaciones/interpretar`: una propuesta para revisar, sin nada guardado. */
export type PropuestaCotizacion = {
  via: "lista" | "codigo" | "ia";
  cliente: ClientePropuesta;
  proyecto: string;
  segmento: string;
  /** Margen dicho en la frase; `null` si no se dijo. */
  margen: number | null;
  margenPorOmision: number;
  conIva: boolean;
  partidas: PartidaPropuesta[];
  complementos: PartidaPropuesta[];
  parecida: { id: number; folio: string; cliente: string; proyecto: string | null; enComun: number; deLineas: number } | null;
  avisos: string[];
};

/** La API intenta con la IA hasta unos 16 s y luego responde con lo que leyó el código. */
const ESPERA_INTERPRETAR_MS = 25_000;

/** «Cotizar con IA»: de una frase o una lista pegada a una propuesta. No guarda nada. */
export async function interpretarCotizacion(token: string, texto: string, opciones: { excluir?: number | null; moneda?: string | null } = {}) {
  const senal = typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? AbortSignal.timeout(ESPERA_INTERPRETAR_MS) : undefined;
  try {
    return await cotFetch<PropuestaCotizacion>("cotizaciones/interpretar", token, {
      method: "POST",
      body: JSON.stringify({ texto, ...(opciones.excluir ? { excluir: opciones.excluir } : {}), ...(opciones.moneda ? { moneda: opciones.moneda } : {}) }),
      signal: senal,
    });
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
      throw new Error("Tardó demasiado en contestar: vuelve a intentarlo o captura a mano.");
    }
    throw e;
  }
}

export type TextosRedactados = {
  /** `general`: la IA no respondió y son los textos de siempre. */
  via: "ia" | "general";
  proyecto: string | null;
  objetivo: ObjetivoPartes;
  bloques: Array<{ clave: string; titulo: string; texto: string; vinetas: string[] }>;
  quitadas: number;
};

/** La API intenta con la IA hasta unos 40 s y luego responde con los textos generales. */
const ESPERA_REDACTAR_MS = 50_000;

/** «Redactar con IA»: los textos de la cotización con las partidas del borrador. No guarda nada. */
export async function redactarTextos(
  token: string,
  pedido: { partidas: PartidaCotizacion[]; segmento?: string | null; indicacion?: string | null },
): Promise<TextosRedactados> {
  const senal = typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? AbortSignal.timeout(ESPERA_REDACTAR_MS) : undefined;
  const numero = (valor: unknown) => Number(valor) || 0;
  try {
    return await cotFetch<TextosRedactados>("cotizaciones/redactar", token, {
      method: "POST",
      body: JSON.stringify({
        // Solo lo que describe la partida: el costo no le hace falta.
        partidas: pedido.partidas.map((p) => ({
          name: p.name,
          description: p.description ?? null,
          brand: p.brand ?? null,
          model: p.model ?? null,
          unit: p.unit ?? null,
          grupo: p.grupo ?? null,
          category: p.category ?? null,
          qty: numero(p.qty),
          unitPrice: numero(p.unitPrice),
          laborHours: numero(p.laborHours),
          laborRate: numero(p.laborRate),
        })),
        segmento: pedido.segmento ?? null,
        indicacion: pedido.indicacion?.trim() || null,
      }),
      signal: senal,
    });
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
      throw new Error("Tardó demasiado en contestar: vuelve a intentarlo en un momento.");
    }
    throw e;
  }
}

/** URL del PDF «Propuesta técnica» (requiere sesión). */
export function urlPdfCotizacion(id: number) {
  return buildApiUrl(`cotizaciones/${id}/pdf`);
}

/** PDF interno: costo, markup y precio. Solo quien ve costos (`cotizaciones.access`). */
export function urlPdfCotizacionInterno(id: number) {
  return buildApiUrl(`cotizaciones/${id}/pdf/internal`);
}

/**
 * El PDF real, tal como lo recibe el cliente, para la vista previa.
 *
 * Misma autenticación que «Descargar PDF» (`Authorization` + cookie): un `<iframe src>` directo a la
 * API no mandaría el token.
 */
export async function pdfDeCotizacion(token: string, id: number, signal?: AbortSignal): Promise<Blob> {
  const res = await fetch(urlPdfCotizacion(id), {
    credentials: "include",
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });
  if (!res.ok) {
    throw new Error(`No se pudo generar el PDF (HTTP ${res.status})`);
  }
  return res.blob();
}

/**
 * Vista previa en vivo: el PDF del borrador que está en pantalla, sin guardarlo.
 *
 * `borrador` es lo mismo que guarda el autoguardado (`payloadDeDocumento`). La API responde el PDF y,
 * en `X-Propuesta-Secciones`, la página donde empieza cada sección.
 */
export async function vistaPreviaEnVivo(
  token: string,
  id: number,
  borrador: GuardarCotizacion,
  signal?: AbortSignal,
): Promise<{ bytes: Uint8Array; secciones: string | null }> {
  const res = await fetch(buildApiUrl(`cotizaciones/${id}/pdf/vista-previa`), {
    method: "POST",
    credentials: "include",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/pdf" },
    body: JSON.stringify(borrador),
    signal,
  });
  if (!res.ok) {
    let mensaje = `No se pudo armar la vista previa (HTTP ${res.status})`;
    try {
      const cuerpo = (await res.json()) as { message?: string | string[] };
      if (cuerpo?.message) mensaje = Array.isArray(cuerpo.message) ? cuerpo.message.join(", ") : cuerpo.message;
    } catch {
      /* cuerpo no JSON: se queda el mensaje genérico */
    }
    throw new Error(mensaje);
  }
  return { bytes: new Uint8Array(await res.arrayBuffer()), secciones: res.headers.get("X-Propuesta-Secciones") };
}

export type PlantillasSegmento = {
  segmento: Segmento;
  etiqueta: string;
  objetivo: { intro: string; cierre: string };
  bloques: Array<{ clave: string; titulo: string; texto: string | null; vinetas: string[] }>;
  condiciones?: CondicionesSugeridas;
};

// ─── Plantillas de cotización de la empresa ──────────────────────────────────

export type PlantillaGuardadaResumen = {
  id: number;
  nombre: string;
  segmento: Segmento;
  conPartidas: boolean;
  partidas: number;
  projectName?: string | null;
  currency?: Moneda | null;
  updatedAt?: string | null;
};

export type ContenidoPlantilla = {
  segmento: Segmento;
  projectName: string;
  scope: string;
  objetivo: string;
  alcanceBloques: BloqueAlcance[];
  note: string;
  depositPercent: number;
  currency: Moneda;
  opciones: OpcionesCotizacion;
  items: PartidaCotizacion[];
};

export function listarPlantillasGuardadas(token: string) {
  return cotFetch<PlantillaGuardadaResumen[]>("cotizaciones/plantillas-guardadas", token);
}

export function obtenerPlantillaGuardada(token: string, id: number) {
  return cotFetch<{ id: number; nombre: string; conPartidas: boolean; contenido: ContenidoPlantilla }>(
    `cotizaciones/plantillas-guardadas/${id}`,
    token,
  );
}

/** «Guardar como plantilla»: la API toma la cotización guardada (sin cliente ni folio). */
export function guardarComoPlantilla(token: string, datos: { nombre: string; cotizacionId: number; conPartidas: boolean }) {
  return cotFetch<{ id: number; nombre: string; conPartidas: boolean; partidas: number }>("cotizaciones/plantillas-guardadas", token, {
    method: "POST",
    body: JSON.stringify(datos),
  });
}

export function archivarPlantilla(token: string, id: number) {
  return cotFetch<{ id: number }>(`cotizaciones/plantillas-guardadas/${id}/archivar`, token, { method: "POST" });
}

/** Puntos de partida del editor por segmento (objetivo y subsecciones de alcance). */
export function listarPlantillas(token: string) {
  return cotFetch<PlantillasSegmento[]>("cotizaciones/plantillas", token);
}

/** Borrador viejo sin nomenclatura → folio de quien la hizo (el anterior queda en versiones). */
export function refoliarCotizacion(token: string, id: number) {
  return cotFetch<CotizacionDetalle>(`cotizaciones/${id}/refoliar`, token, { method: "POST" });
}

export function formatoMoneda(valor: number | null | undefined, moneda = "MXN") {
  const n = Number(valor ?? 0);
  return n.toLocaleString("es-MX", { style: "currency", currency: moneda || "MXN" });
}

export function formatoFecha(valor?: string | null) {
  if (!valor) return "—";
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return "—";
  // Emisión y vigencia son fechas sin hora (se guardan a medianoche UTC): en hora de México
  // «2026-09-18» se leía 17 de septiembre.
  const soloFecha = /^\d{4}-\d{2}-\d{2}(T00:00:00(\.000)?Z)?$/.test(String(valor));
  return fecha.toLocaleDateString("es-MX", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(soloFecha ? { timeZone: "UTC" } : {}),
  });
}
