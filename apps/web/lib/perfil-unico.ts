/**
 * Perfil único de instaladores y soporte (punto 6.6 de la reestructura).
 *
 * Adam, 13-12-2026: «todos los que son instaladores y de soporte pues ven todos de un perfil único… Como si fuera una
 * escuela y ellos son estudiantes». Espejo de `apps/api/src/perfil-unico`: la API junta en una respuesta sus
 * actividades, viáticos, vehículo, herramienta, kit y rendimiento; aquí solo se decide qué dice cada tarjeta.
 */
import { erpFetch } from "@/lib/erp-api";
import { pesos2 } from "@/lib/costos";
import { NIVEL, type Nivel } from "@/lib/desempeno-ranking";

export type PartePerfil = "actividades" | "viaticos" | "vehiculo" | "herramienta" | "kit" | "rendimiento";

export type ActividadDelPerfil = {
  id: number;
  folio: string;
  titulo: string;
  estatus: string;
  entrega: string | null;
  vencida: boolean;
  lugar: string;
};

export type PerfilUnico = {
  persona: { id: number; nombre: string; puesto: string | null; avatarUrl: string | null };
  /** Instalador o soporte: a ellos se les enseña como su perfil. */
  campo: boolean;
  actividades: { abiertas: number; vencidas: number; enCurso: ActividadDelPerfil | null; proximas: ActividadDelPerfil[]; enRevision?: number } | null;
  viaticos: { porComprobar: number; porComprobarCuantos: number; enTramite: number; enTramiteMonto?: number } | null;
  vehiculo: { nombre: string; placas: string | null; estado: "EN_USO" | "POR_RECOGER" | "ASIGNADO"; hasta: string | null; porAutorizar?: boolean } | null;
  herramienta: { enMiPoder: number; vencidas: number; piezas: Array<{ id: number; nombre: string; devolverEl: string; vencida: boolean }> } | null;
  kit: { piezas: number; nombres: string[]; proximaInspeccion: string | null; inspeccionVencida: boolean } | null;
  rendimiento: { desde: string; hasta: string; nivel: string | null; indice: number | null; medidas: number; noCumplidas: number } | null;
  /** Partes que la API no pudo leer: se dice, en vez de enseñar un cero falso. */
  sinLeer: PartePerfil[];
};

/** El mío. */
export function obtenerMiPerfilUnico(token: string): Promise<PerfilUnico> {
  return erpFetch<PerfilUnico>("me/perfil", token);
}

/** El de alguien de mi gente (la API decide si lo alcanzo). */
export function obtenerPerfilUnicoDe(token: string, userId: number): Promise<PerfilUnico> {
  return erpFetch<PerfilUnico>(`me/perfil/de/${userId}`, token);
}

export type TonoTarjeta = "default" | "warning" | "danger";

export type TarjetaPerfil = {
  clave: PartePerfil;
  titulo: string;
  /** La cifra o la palabra grande. */
  valor: string;
  /** Una línea que dice qué hay detrás. */
  detalle: string;
  /** Lo que pide atención («1 vencida»); `null` si nada. */
  aviso: string | null;
  tono: TonoTarjeta;
  /** El módulo donde se resuelve. */
  href: string;
  sinLeer: boolean;
};

const DESTINO: Record<PartePerfil, { titulo: string; href: string }> = {
  actividades: { titulo: "Actividades", href: "/erp/mis-actividades" },
  viaticos: { titulo: "Viáticos", href: "/erp/finance/viatics" },
  vehiculo: { titulo: "Vehículo", href: "/erp/vehiculos" },
  herramienta: { titulo: "Herramienta", href: "/erp/almacen/herramientas" },
  kit: { titulo: "Kit", href: "/erp/almacen/herramientas" },
  rendimiento: { titulo: "Rendimiento", href: "/erp/desempeno" },
};

const ORDEN: PartePerfil[] = ["actividades", "viaticos", "vehiculo", "herramienta", "kit", "rendimiento"];

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** «17 dic», en el día de México (las fechas llegan en UTC). */
function diaMes(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const enMexico = new Date(d.getTime() - 6 * 3_600_000);
  return `${enMexico.getUTCDate()} ${MESES[enMexico.getUTCMonth()]}`;
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

type Cuerpo = Pick<TarjetaPerfil, "valor" | "detalle"> & Partial<Pick<TarjetaPerfil, "aviso" | "tono">>;

function actividades(a: NonNullable<PerfilUnico["actividades"]>): Cuerpo {
  const sigue = a.proximas[0];
  return {
    valor: String(a.abiertas),
    detalle: a.enCurso
      ? `En curso: ${a.enCurso.titulo} · ${a.enCurso.lugar}`
      : sigue
        ? `Sigue: ${sigue.titulo} · ${sigue.lugar}`
        : a.enRevision
          ? `${a.enRevision} en revisión`
          : "Sin actividades abiertas",
    aviso: a.vencidas ? plural(a.vencidas, "vencida", "vencidas") : null,
    tono: a.vencidas ? "danger" : "default",
  };
}

function viaticos(v: NonNullable<PerfilUnico["viaticos"]>): Cuerpo {
  const partes = [
    v.porComprobarCuantos ? `${v.porComprobarCuantos} por comprobar` : null,
    v.enTramite ? `${v.enTramite} en trámite` : null,
  ].filter(Boolean);
  return {
    // Sin nada por comprobar, «$0.00» junto a «1 en trámite» parecía que pidió cero.
    valor: pesos2(v.porComprobar || v.enTramiteMonto || 0),
    detalle: partes.length ? partes.join(" · ") : "Nada por comprobar",
    tono: v.porComprobar > 0 ? "warning" : "default",
  };
}

function vehiculo(v: PerfilUnico["vehiculo"]): Cuerpo {
  if (!v) return { valor: "Ninguno", detalle: "Sin vehículo a su nombre" };
  const estado =
    v.estado === "EN_USO"
      ? v.hasta
        ? `En uso hasta el ${diaMes(v.hasta)}`
        : "En uso"
      : v.estado === "POR_RECOGER"
        ? v.porAutorizar
          ? "Pedido, espera autorización"
          : "Aprobado, por recoger"
        : "Asignado a su nombre";
  return { valor: v.nombre, detalle: [v.placas, estado].filter(Boolean).join(" · ") };
}

function herramienta(h: NonNullable<PerfilUnico["herramienta"]>): Cuerpo {
  const primera = h.piezas[0];
  if (!h.enMiPoder || !primera) return { valor: "0", detalle: "Sin herramienta prestada" };
  if (h.vencidas) {
    return {
      valor: String(h.enMiPoder),
      detalle: `Devolver ya: ${primera.nombre}`,
      aviso: plural(h.vencidas, "vencida", "vencidas"),
      tono: "danger",
    };
  }
  return { valor: String(h.enMiPoder), detalle: `${primera.nombre}, se devuelve el ${diaMes(primera.devolverEl)}` };
}

function kit(k: PerfilUnico["kit"]): Cuerpo {
  if (!k) return { valor: "Sin kit", detalle: "No tiene kit asignado" };
  const valor = plural(k.piezas, "pieza", "piezas");
  if (k.inspeccionVencida && k.proximaInspeccion) {
    return { valor, detalle: `Inspección pendiente desde el ${diaMes(k.proximaInspeccion)}`, tono: "warning" };
  }
  const nombres = k.nombres.slice(0, 3).join(", ");
  const inspeccion = k.proximaInspeccion ? `inspección el ${diaMes(k.proximaInspeccion)}` : null;
  return { valor, detalle: [nombres, inspeccion].filter(Boolean).join(" · ") || "Kit asignado" };
}

function rendimiento(r: NonNullable<PerfilUnico["rendimiento"]>): Cuerpo {
  const nivel = r.nivel && r.nivel in NIVEL ? NIVEL[r.nivel as Nivel] : null;
  if (!nivel || !r.medidas) return { valor: "Sin medir", detalle: "Aún no hay actividades medidas esta semana" };
  const partes = [
    `${plural(r.medidas, "medida", "medidas")} esta semana`,
    r.noCumplidas ? plural(r.noCumplidas, "no cumplida", "no cumplidas") : null,
  ].filter(Boolean);
  return { valor: nivel.label, detalle: partes.join(" · "), tono: r.nivel === "BAJO" ? "warning" : "default" };
}

/**
 * Las seis tarjetas del perfil, siempre en el mismo orden. Lo vencido ya lo marca la API.
 * `deOtro`: lo abre su jefe; ahí Actividades lleva al tablero de esa persona, no a las actividades de quien mira.
 */
export function tarjetasDelPerfil(p: PerfilUnico, opciones: { deOtro?: boolean } = {}): TarjetaPerfil[] {
  const cuerpo = (clave: PartePerfil): Cuerpo | null => {
    if (p.sinLeer.includes(clave)) return null;
    switch (clave) {
      case "actividades":
        return p.actividades ? actividades(p.actividades) : null;
      case "viaticos":
        return p.viaticos ? viaticos(p.viaticos) : null;
      case "vehiculo":
        return vehiculo(p.vehiculo);
      case "herramienta":
        return p.herramienta ? herramienta(p.herramienta) : null;
      case "kit":
        return kit(p.kit);
      case "rendimiento":
        return p.rendimiento ? rendimiento(p.rendimiento) : null;
    }
  };
  return ORDEN.map((clave) => {
    const c = cuerpo(clave);
    return {
      clave,
      ...DESTINO[clave],
      ...(opciones.deOtro && clave === "actividades" ? { href: `/erp/pizarra/${p.persona.id}` } : {}),
      valor: c?.valor ?? "—",
      detalle: c?.detalle ?? "No se pudo leer",
      aviso: c?.aviso ?? null,
      tono: c?.tono ?? "default",
      sinLeer: !c,
    };
  });
}
