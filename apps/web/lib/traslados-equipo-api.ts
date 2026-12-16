import { erpFetch } from "@/lib/erp-api";

/**
 * Operativo › Traslados (maqueta «Traslados en vivo», aprobada 16-12-2026): los traslados de hoy de la gente a
 * cargo, con su ruta, si van fuera de ruta y el pasaje. La API decide estados y cifras (`me/board/traslados`).
 */

export type EstadoTraslado = "por_salir" | "en_ruta" | "fuera_de_ruta" | "llego" | "termino";

export type PasoTraslado = {
  tipo: string;
  minutos: number;
  metros: number;
  texto: string;
  linea?: string;
  paradas?: number;
};

export type TrasladoEquipo = {
  activityId: number;
  trayectoId: number | null;
  persona: { id: number; nombre: string; avatarUrl: string | null };
  titulo: string;
  destino: string | null;
  proyecto: string | null;
  cliente: string | null;
  tipo: "IDA" | "REGRESO" | null;
  modo: "AUTO" | "TRANSPORTE" | null;
  estado: EstadoTraslado;
  salioAt: string | null;
  llegoAt: string | null;
  llegadaEstimadaAt: string | null;
  estimadoMin: number | null;
  minutos: number;
  aTiempo: boolean | null;
  pasos: PasoTraslado[];
  km: number | null;
  pasaje: number | null;
  desvioMaxM: number | null;
};

export type TrasladosDeHoy = {
  fecha: string;
  resumen: {
    todos: number;
    enRuta: number;
    fueraDeRuta: number;
    porSalir: number;
    llegaron: number;
    pasajesHoy: number;
    llegadasATiempoMes: number | null;
  };
  traslados: TrasladoEquipo[];
  reglas: { desvioMetros: number; tarifa: number };
};

export type FiltroTraslados = "todos" | "en_ruta" | "fuera_de_ruta" | "por_salir" | "llegaron";

export function fetchTrasladosDeHoy(token: string): Promise<TrasladosDeHoy> {
  return erpFetch<TrasladosDeHoy>("me/board/traslados", token);
}

/** Como el boleto: con centavos ($8.50). */
export const pasaje = (n: number) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);

/** «9:58», «13:04»: hora de México, sin cero a la izquierda. */
const hora = (iso: string) =>
  new Intl.DateTimeFormat("es-MX", {
    hour: "numeric",
    minute: "2-digit",
    hour12: false,
    timeZone: "America/Mexico_City",
  })
    .format(new Date(iso))
    .replace(/^0(\d)/, "$1");

const MODO: Record<"AUTO" | "TRANSPORTE", string> = { TRANSPORTE: "Camión", AUTO: "En auto" };

/** «Camión · salió 10:10 · llega 10:42», «En auto · llegó 9:58 · 4 min antes», «Aún no sale». */
export function lineaDeTiempo(t: TrasladoEquipo): string {
  if (!t.salioAt) return "Aún no sale";
  const partes = [t.modo ? MODO[t.modo] : null];
  if (t.llegoAt) {
    partes.push(`llegó ${hora(t.llegoAt)}`);
    if (t.llegadaEstimadaAt) {
      const dif = Math.round((new Date(t.llegoAt).getTime() - new Date(t.llegadaEstimadaAt).getTime()) / 60_000);
      if (dif < 0) partes.push(`${-dif} min antes`);
      else if (dif > 0) partes.push(`${dif} min tarde`);
      else partes.push("a la hora");
    }
  } else {
    partes.push(`salió ${hora(t.salioAt)}`);
    if (t.llegadaEstimadaAt) partes.push(`llega ${hora(t.llegadaEstimadaAt)}`);
  }
  return partes.filter(Boolean).join(" · ");
}

const distancia = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`);

/** Lo que el jefe necesita saber del renglón, en una frase: el desvío o a dónde va el pasaje. */
export function quePasaCon(t: TrasladoEquipo): string | null {
  if (t.estado === "fuera_de_ruta") {
    return `Se salió${t.desvioMaxM ? ` hasta ${distancia(t.desvioMaxM)}` : ""} de la ruta. Ya le avisamos en su teléfono.`;
  }
  if (!t.pasaje || t.pasaje <= 0) return null;
  const aQuien = t.proyecto ? `al proyecto ${t.proyecto}` : t.cliente ? `al servicio de ${t.cliente}` : "a su actividad";
  const nombre = t.persona.nombre.trim().split(/\s+/)[0] || t.persona.nombre;
  return `${pasaje(t.pasaje)} ${aQuien}. Entra como viático de ${nombre}: lo confirma al llegar.`;
}

export function filtrarTraslados(lista: readonly TrasladoEquipo[], filtro: FiltroTraslados): TrasladoEquipo[] {
  if (filtro === "todos") return [...lista];
  if (filtro === "llegaron") return lista.filter((t) => t.estado === "llego" || t.estado === "termino");
  return lista.filter((t) => t.estado === filtro);
}
