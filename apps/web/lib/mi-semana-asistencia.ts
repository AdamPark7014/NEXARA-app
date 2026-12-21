/**
 * «Hoy» y «Esta semana» de mi asistencia en la web (maqueta v4, igual que las apps:
 * AsistenciaPremiumReglas.filasHoy / filasSemana). Sale de `GET attendance/range`.
 */
import { erpFetch } from "@/lib/erp-api";
import { isoLocal, lunesDe } from "@/lib/control-nomina";
import { horaCorta, minutosCortos } from "@/components/asistencias/formato";

export type RangoPropio = {
  totalMinutes: number;
  days: Array<{ date: string; totalMinutes: number; isOpen?: boolean }>;
  attendances: Array<{ id: number; type: string; timestamp: string }>;
};

export type FilaAsistencia = { clave: "entrada" | "salida" | "horas" | "dias" | "promedio"; titulo: string; valor: string; tenue?: boolean };

export function fetchMiSemana(token: string, hoy: Date = new Date()): Promise<RangoPropio> {
  return erpFetch<RangoPropio>(`attendance/range?from=${lunesDe(hoy)}&to=${isoLocal(hoy)}`, token);
}

const diaDe = (iso: string) => isoLocal(new Date(iso));

/** Entrada y salida de hoy (la primera entrada y la última salida). */
export function filasHoy(r: RangoPropio | null, hoy: Date = new Date()): FilaAsistencia[] {
  const dia = isoLocal(hoy);
  const deHoy = (r?.attendances ?? []).filter((a) => diaDe(a.timestamp) === dia);
  const entrada = deHoy.find((a) => a.type === "entrada");
  const salidas = deHoy.filter((a) => a.type === "salida");
  const salida = salidas[salidas.length - 1];
  return [
    { clave: "entrada", titulo: "Entrada", valor: entrada ? horaCorta(entrada.timestamp) : "Sin checar", tenue: !entrada },
    { clave: "salida", titulo: "Salida", valor: salida ? horaCorta(salida.timestamp) : entrada ? "En jornada" : "—", tenue: !salida },
  ];
}

/** Horas de la semana, días con jornada (de los días hábiles que ya pasaron) y entrada promedio. */
export function filasSemana(r: RangoPropio | null, hoy: Date = new Date()): FilaAsistencia[] {
  const lunes = lunesDe(hoy);
  const dow = (hoy.getDay() + 6) % 7; // lunes = 0
  const habiles = Math.min(dow + 1, 5);
  const dias = new Set((r?.days ?? []).filter((d) => d.date >= lunes && (d.totalMinutes > 0 || d.isOpen)).map((d) => d.date));
  const primeras = new Map<string, Date>();
  for (const a of r?.attendances ?? []) {
    if (a.type !== "entrada") continue;
    const k = diaDe(a.timestamp);
    if (!primeras.has(k)) primeras.set(k, new Date(a.timestamp));
  }
  let promedio = "—";
  if (primeras.size) {
    const mins = [...primeras.values()].map((d) => d.getHours() * 60 + d.getMinutes());
    const media = Math.round(mins.reduce((s, m) => s + m, 0) / mins.length);
    const ref = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate(), Math.floor(media / 60), media % 60);
    promedio = horaCorta(ref.toISOString());
  }
  return [
    { clave: "horas", titulo: "Horas trabajadas", valor: minutosCortos(r?.totalMinutes ?? 0) },
    { clave: "dias", titulo: "Días con jornada", valor: `${dias.size} de ${habiles}` },
    { clave: "promedio", titulo: "Entrada promedio", valor: promedio, tenue: promedio === "—" },
  ];
}
