/**
 * Catálogo de equipos del modelo único de actividades (Adam, 18-12-2026): «que no solo sean cámaras, que puedas
 * tener distintos tipos de dispositivos… campos personalizables adecuados, como de cámaras, de impresoras… que se
 * puedan buscar como en un catálogo, le puedas poner otro».
 *
 * Las familias y sus campos son fijos (los llena el técnico en sitio). Los equipos base son genéricos; cada empresa
 * suma los suyos con marca y modelo («Agregar otro») en `equipos_catalogo`.
 */

export type CampoEquipo = { clave: string; etiqueta: string; tipo: 'texto' | 'numero' };

export type FamiliaEquipo = { clave: string; nombre: string; campos: CampoEquipo[] };

const texto = (clave: string, etiqueta: string): CampoEquipo => ({ clave, etiqueta, tipo: 'texto' });
const numero = (clave: string, etiqueta: string): CampoEquipo => ({ clave, etiqueta, tipo: 'numero' });

const SERIE = texto('serie', 'Número de serie');
const IP = texto('ip', 'Dirección IP');
const UBICACION = texto('ubicacion', 'Ubicación');

export const FAMILIAS_EQUIPO: readonly FamiliaEquipo[] = [
  { clave: 'camaras', nombre: 'Cámaras', campos: [UBICACION, numero('altura', 'Altura (m)'), IP, SERIE] },
  { clave: 'grabacion', nombre: 'Grabación', campos: [IP, SERIE, numero('canales', 'Canales usados'), texto('discos', 'Discos')] },
  { clave: 'acceso', nombre: 'Control de acceso', campos: [UBICACION, IP, SERIE] },
  { clave: 'alarmas', nombre: 'Alarmas', campos: [UBICACION, texto('zona', 'Zona'), SERIE] },
  { clave: 'red', nombre: 'Red', campos: [IP, texto('rack', 'Ubicación en el rack'), numero('puertos', 'Puertos usados'), SERIE] },
  { clave: 'computo', nombre: 'Cómputo e impresión', campos: [UBICACION, IP, SERIE, numero('contador', 'Contador de páginas'), texto('usuario', 'Quién lo usa')] },
  { clave: 'energia', nombre: 'Energía', campos: [UBICACION, numero('capacidad', 'Capacidad (VA)'), numero('autonomia', 'Autonomía medida (min)'), SERIE] },
  { clave: 'cableado', nombre: 'Cableado y canalización', campos: [numero('metros', 'Metros'), texto('ruta', 'Ruta')] },
  { clave: 'otros', nombre: 'Otro', campos: [UBICACION, SERIE, texto('notas', 'Notas')] },
];

const FAMILIAS = new Map(FAMILIAS_EQUIPO.map((f) => [f.clave, f]));

export function familiaEquipo(clave: unknown): FamiliaEquipo | null {
  return typeof clave === 'string' ? FAMILIAS.get(clave) ?? null : null;
}

/** Equipos genéricos que toda empresa ve sin dar de alta nada. */
export const EQUIPOS_BASE: ReadonlyArray<{ clave: string; familia: string; nombre: string }> = [
  ['camaras', 'Cámara domo'],
  ['camaras', 'Cámara bala'],
  ['camaras', 'Cámara turret'],
  ['camaras', 'Cámara PTZ'],
  ['camaras', 'Cámara ojo de pez'],
  ['grabacion', 'NVR'],
  ['grabacion', 'DVR'],
  ['grabacion', 'Disco duro de videovigilancia'],
  ['acceso', 'Lector de tarjetas'],
  ['acceso', 'Lector biométrico'],
  ['acceso', 'Cerradura electromagnética'],
  ['acceso', 'Botón de salida'],
  ['acceso', 'Videoportero'],
  ['acceso', 'Torniquete'],
  ['alarmas', 'Panel de alarma'],
  ['alarmas', 'Sensor de movimiento'],
  ['alarmas', 'Contacto magnético'],
  ['alarmas', 'Sirena'],
  ['red', 'Switch'],
  ['red', 'Switch PoE'],
  ['red', 'Router'],
  ['red', 'Access point'],
  ['red', 'Firewall'],
  ['computo', 'Computadora de escritorio'],
  ['computo', 'Laptop'],
  ['computo', 'Impresora'],
  ['computo', 'Multifuncional'],
  ['computo', 'Servidor'],
  ['computo', 'Monitor'],
  ['energia', 'UPS'],
  ['energia', 'Fuente de poder'],
  ['energia', 'Regulador'],
  ['cableado', 'Cable UTP'],
  ['cableado', 'Fibra óptica'],
  ['cableado', 'Canaleta'],
  ['cableado', 'Tubería'],
  ['cableado', 'Rack o gabinete'],
].map(([familia, nombre], i) => ({ clave: `base-${i + 1}`, familia, nombre }));

export function sinAcentos(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

/** Coincide si cada palabra buscada está en el nombre, la marca, el modelo o la familia. */
export function coincide(q: string, campos: Array<string | null | undefined>): boolean {
  const palabras = sinAcentos(q).split(/\s+/).filter(Boolean);
  if (!palabras.length) return true;
  const texto = sinAcentos(campos.filter(Boolean).join(' '));
  return palabras.every((p) => texto.includes(p));
}

/** Valores que el técnico llena: solo los campos de la familia, recortados; números como número. */
export function valoresValidos(familia: string, crudo: unknown, campos?: CampoEquipo[]): Record<string, string | number> {
  const f = familiaEquipo(familia) ?? familiaEquipo('otros')!;
  const o = (crudo && typeof crudo === 'object' ? crudo : {}) as Record<string, unknown>;
  const out: Record<string, string | number> = {};
  for (const c of campos ?? f.campos) {
    const v = o[c.clave];
    if (v == null || v === '') continue;
    if (c.tipo === 'numero') {
      const n = Number(v);
      if (Number.isFinite(n)) out[c.clave] = n;
    } else {
      const t = String(v).trim().slice(0, 200);
      if (t) out[c.clave] = t;
    }
  }
  return out;
}

/** Nombre de cada unidad a documentar: «Cámara domo 1», «Cámara domo 2»… (una sola: sin número). */
export function puntosDeEquipo(nombre: string, cantidad: number): string[] {
  const n = Math.max(1, Math.min(200, Math.round(cantidad)));
  return n === 1 ? [nombre] : Array.from({ length: n }, (_, i) => `${nombre} ${i + 1}`);
}
