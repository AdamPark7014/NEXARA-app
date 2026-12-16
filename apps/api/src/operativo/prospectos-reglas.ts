/**
 * Prospectos (punto 5.4): cuando quien escribe ya es cliente, no se le trata como desconocido;
 * se manda directo a un proyecto o a un ticket de servicio de ese cliente.
 *
 * Aquí solo vive la regla: cómo se reconoce a un cliente que ya existe y qué se pide para mandarlo.
 */

export type DestinoProspecto = 'proyecto' | 'servicio';

/** Los estados en los que un prospecto sigue esperando atención. */
export const ESTADOS_ABIERTOS_PROSPECTO = ['NEW', 'NURTURING', 'QUALIFIED'] as const;

export type DatosProspecto = {
  name?: string | null;
  company?: string | null;
  email?: string | null;
  phone?: string | null;
};

/** Un cliente de proyecto o de servicio, con lo que sirve para reconocerlo. */
export type ClienteConocido = {
  vertiente: DestinoProspecto;
  id: number;
  /** Nombre comercial primero; después razón social u otros nombres. */
  nombres: Array<string | null | undefined>;
  correo?: string | null;
  telefono?: string | null;
};

export type RazonCoincidencia = 'correo' | 'telefono' | 'nombre' | 'dominio';

export type Coincidencia = { vertiente: DestinoProspecto; id: number; nombre: string; por: RazonCoincidencia };

const FUERZA: Record<RazonCoincidencia, number> = { correo: 0, telefono: 1, nombre: 2, dominio: 3 };

/** Correos que cualquiera puede tener: su dominio no dice de qué empresa es la persona. */
const DOMINIOS_PERSONALES = new Set([
  'gmail.com',
  'hotmail.com',
  'hotmail.es',
  'outlook.com',
  'outlook.es',
  'live.com',
  'live.com.mx',
  'yahoo.com',
  'yahoo.com.mx',
  'icloud.com',
  'me.com',
  'msn.com',
  'prodigy.net.mx',
  'proton.me',
  'protonmail.com',
]);

const RAZON_SOCIAL = /\s+(?:sapi de cv|sa(?:pi)?(?: de cv)?|s de rl(?: de cv)?|sc|ac)$/;

/** «Grupo Ánfora, S.A. de C.V.» → «grupo anfora»: para comparar nombres escritos de formas distintas. */
export function nombreComparable(valor: string | null | undefined): string {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/[^a-z0-9ñ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(RAZON_SOCIAL, '')
    .trim();
}

const correoLimpio = (v: string | null | undefined) => String(v ?? '').trim().toLowerCase();

const dominioDe = (correo: string): string => {
  const i = correo.lastIndexOf('@');
  return i > 0 ? correo.slice(i + 1) : '';
};

/** Los últimos 10 dígitos: así «+52 222 123 45 67» y «(222) 123-4567» son el mismo teléfono. */
const telefonoComparable = (v: string | null | undefined): string => {
  const digitos = String(v ?? '').replace(/\D/g, '');
  return digitos.length >= 10 ? digitos.slice(-10) : '';
};

function razonDe(p: DatosProspecto, c: ClienteConocido): RazonCoincidencia | null {
  const correo = correoLimpio(p.email);
  const correoCliente = correoLimpio(c.correo);
  if (correo && correo === correoCliente) return 'correo';

  const telefono = telefonoComparable(p.phone);
  if (telefono && telefono === telefonoComparable(c.telefono)) return 'telefono';

  const empresa = nombreComparable(p.company);
  if (empresa.length >= 3 && c.nombres.some((n) => nombreComparable(n) === empresa)) return 'nombre';

  const dominio = dominioDe(correo);
  if (dominio && !DOMINIOS_PERSONALES.has(dominio) && dominio === dominioDe(correoCliente)) return 'dominio';

  return null;
}

/** Los clientes que ya existen y parecen ser quien escribe. Los más seguros primero. */
export function clientesQueCoinciden(p: DatosProspecto, clientes: ClienteConocido[]): Coincidencia[] {
  const salida: Coincidencia[] = [];
  for (const c of clientes) {
    const por = razonDe(p, c);
    if (!por) continue;
    const nombre = c.nombres.map((n) => String(n ?? '').trim()).find(Boolean) ?? `Cliente ${c.id}`;
    salida.push({ vertiente: c.vertiente, id: c.id, nombre, por });
  }
  return salida.sort((a, b) => FUERZA[a.por] - FUERZA[b.por] || a.nombre.localeCompare(b.nombre, 'es'));
}

/** Lo que escribió la persona, sin el renglón «Origen: … Página: …» que antepone el formulario del sitio. */
export function mensajeDelProspecto(notas: string | null | undefined): string {
  const texto = String(notas ?? '').trim();
  if (!/^origen:/i.test(texto)) return texto;
  const corte = texto.indexOf('\n\n');
  return corte < 0 ? '' : texto.slice(corte).trim();
}

/** «Ana Ruiz (TaskUs) · ana@taskus.com · 2221234567», con lo que haya. */
export function contactoDelProspecto(p: DatosProspecto): string {
  const nombre = String(p.name ?? '').trim();
  const empresa = String(p.company ?? '').trim();
  const quien = nombre && empresa ? `${nombre} (${empresa})` : nombre || empresa;
  return [quien, String(p.email ?? '').trim(), String(p.phone ?? '').trim()].filter(Boolean).join(' · ');
}

export type MandarProspecto = { destino: DestinoProspecto; clienteId: number; titulo: string };

export function limpiarMandarProspecto(cuerpo: Record<string, unknown> | null | undefined): { datos: MandarProspecto } | { error: string } {
  const c = cuerpo ?? {};
  const destino = c.destino;
  if (destino !== 'proyecto' && destino !== 'servicio') return { error: 'Elige si va a un proyecto o a un servicio.' };
  const clienteId = Number(c.clienteId);
  if (!Number.isInteger(clienteId) || clienteId <= 0) return { error: 'Elige el cliente.' };
  const titulo = String(c.titulo ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
  if (!titulo) return { error: destino === 'proyecto' ? 'Escribe el nombre del proyecto.' : 'Escribe qué pide el cliente.' };
  return { datos: { destino, clienteId, titulo } };
}
