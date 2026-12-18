/**
 * Catálogo de equipos y equipos por actividad (modelo único, Adam 18-12-2026). Familias, campos y base viven
 * en la API (`apps/api/src/activities/equipos/familias-equipo.ts`).
 */
import { buildApiUrl } from "@/lib/api-base";
import type { CampoBorrador, Momento } from "@/lib/evidencia-campos";
import { campoVacio } from "@/lib/evidencia-campos";

export type CampoEquipo = { clave: string; etiqueta: string; tipo: "texto" | "numero" };
export type FamiliaEquipo = { clave: string; nombre: string; campos: CampoEquipo[] };
export type EquipoDelCatalogo = { clave: string; familia: string; nombre: string; marca: string; modelo: string; base: boolean };
export type EquipoElegido = { clave: string | null; familia: string; nombre: string; cantidad: number };

async function pedir<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(buildApiUrl(path), {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  });
  const cuerpo = await res.json().catch(() => null);
  if (!res.ok) {
    const m = cuerpo && typeof cuerpo === "object" ? (cuerpo as { message?: unknown }).message : null;
    throw new Error(typeof m === "string" ? m : Array.isArray(m) ? String(m[0]) : "No se pudo completar.");
  }
  return cuerpo as T;
}

export function buscarEquipos(token: string, q: string, familia?: string | null) {
  const p = new URLSearchParams();
  if (q.trim()) p.set("q", q.trim());
  if (familia) p.set("familia", familia);
  const qs = p.toString();
  return pedir<{ familias: FamiliaEquipo[]; equipos: EquipoDelCatalogo[] }>(`equipos-catalogo${qs ? `?${qs}` : ""}`, token);
}

export function agregarEquipoAlCatalogo(token: string, datos: { familia: string; nombre: string; marca?: string; modelo?: string }) {
  return pedir<EquipoDelCatalogo>("equipos-catalogo", token, { method: "POST", body: JSON.stringify(datos) });
}

export type EquipoDeActividad = {
  id: number;
  clave: string | null;
  familia: string;
  nombre: string;
  cantidad: number;
  campos: CampoEquipo[];
  valores: Array<Record<string, string | number>>;
};

export function equiposDeActividad(token: string, activityId: number) {
  return pedir<EquipoDeActividad[]>(`activities/${activityId}/equipos`, token);
}

export function guardarDatosDeEquipo(token: string, activityId: number, filaId: number, valores: Array<Record<string, string | number>>) {
  return pedir<{ id: number; valores: Array<Record<string, string | number>> }>(`activities/${activityId}/equipos/${filaId}`, token, {
    method: "PATCH",
    body: JSON.stringify({ valores }),
  });
}

export function guardarEquiposDeActividad(token: string, activityId: number, equipos: EquipoElegido[]) {
  return pedir<unknown>(`activities/${activityId}/equipos`, token, { method: "PUT", body: JSON.stringify({ equipos }) });
}

/** Nombre con el que se muestra: «Impresora · HP LaserJet M404». */
export function nombreDeEquipo(e: Pick<EquipoDelCatalogo, "nombre" | "marca" | "modelo">): string {
  const extra = [e.marca, e.modelo].filter(Boolean).join(" ");
  return extra ? `${e.nombre} · ${extra}` : e.nombre;
}

/** Cada unidad es un punto a documentar: «Cámara domo 1», «Cámara domo 2»… (una sola: sin número). */
export function puntosDeEquipo(nombre: string, cantidad: number): string[] {
  const n = Math.max(1, Math.min(200, Math.round(cantidad)));
  return n === 1 ? [nombre] : Array.from({ length: n }, (_, i) => `${nombre} ${i + 1}`);
}

/** En qué momento se pide la foto de cada equipo según el tipo de actividad. */
export function momentosDeEquipo(tipoClave?: string | null): Momento[] {
  if (!tipoClave) return ["ANTES", "DESPUES"];
  if (tipoClave.endsWith(".levantamiento")) return ["ANTES"];
  if (tipoClave.endsWith(".entrega") || tipoClave.endsWith(".pruebas")) return ["DESPUES"];
  return ["ANTES", "DESPUES"];
}

/** Lo que el formulario manda como campos: lo que escribió quien asigna más un punto por unidad de equipo. */
export function camposConEquipos(
  campos: CampoBorrador[],
  equipos: EquipoElegido[],
  tipoClave?: string | null,
  max = 40,
): CampoBorrador[] {
  const ya = new Set(campos.map((c) => c.nombre.trim().toLowerCase()));
  const out = [...campos];
  for (const e of equipos) {
    for (const nombre of puntosDeEquipo(e.nombre, e.cantidad)) {
      if (out.length >= max) return out;
      if (ya.has(nombre.toLowerCase())) continue;
      ya.add(nombre.toLowerCase());
      out.push(campoVacio(nombre.slice(0, 120), momentosDeEquipo(tipoClave)));
    }
  }
  return out;
}
