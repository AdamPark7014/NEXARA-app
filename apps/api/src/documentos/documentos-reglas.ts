/**
 * Documentos (Adam, 13-12-2026): «documentos que hay que mandar a clientes… no necesariamente son cotizaciones, pero
 * que tengan un formato muy parecido, igual de bien hecho, y que lleve la misma portada». Se ligan a un proyecto, a
 * un cliente de servicio (y su ticket), a un cliente final, o se quedan internos (un proveedor, la oficina).
 */

export const TIPOS_DOCUMENTO = ['CARTA', 'OFICIO', 'INFORME', 'CONSTANCIA', 'CONTRATO', 'OTRO'] as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];

export const NOMBRE_TIPO: Record<TipoDocumento, string> = {
  CARTA: 'Carta',
  OFICIO: 'Oficio',
  INFORME: 'Informe',
  CONSTANCIA: 'Constancia',
  CONTRATO: 'Contrato',
  OTRO: 'Documento',
};

/** Título grande de la portada, en renglones cortos como el de la cotización. */
export const PORTADA_DE: Record<TipoDocumento, readonly string[]> = {
  CARTA: ['CARTA'],
  OFICIO: ['OFICIO'],
  INFORME: ['INFORME', 'TÉCNICO'],
  CONSTANCIA: ['CONSTANCIA'],
  CONTRATO: ['CONTRATO DE', 'PRESTACIÓN DE', 'SERVICIOS'],
  OTRO: ['DOCUMENTO'],
};

export const DESTINOS_DOCUMENTO = ['PROYECTO', 'SERVICIO', 'OPERATIVO', 'INTERNO'] as const;
export type DestinoDocumento = (typeof DESTINOS_DOCUMENTO)[number];

export type DocumentoEntrada = {
  tipo?: unknown;
  titulo?: unknown;
  destinatario?: unknown;
  atencion?: unknown;
  cuerpo?: unknown;
  destino?: unknown;
  proyectoId?: unknown;
  servicioClienteId?: unknown;
  servicioTicketId?: unknown;
  clienteFinalId?: unknown;
};

export type DocumentoLimpio = {
  tipo: TipoDocumento;
  titulo: string;
  destinatario: string | null;
  atencion: string | null;
  cuerpo: string;
  destino: DestinoDocumento;
  proyectoId: number | null;
  servicioClienteId: number | null;
  servicioTicketId: number | null;
  clienteFinalId: number | null;
};

function texto(valor: unknown, max: number): string | null {
  if (valor == null) return null;
  const limpio = String(valor).replace(/\s+/g, ' ').trim();
  return limpio ? limpio.slice(0, max) : null;
}

function id(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === '') return null;
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : NaN;
}

/** Cada destino pide su liga y solo la suya: un documento interno no se cuelga de un proyecto. */
export function limpiarDocumento(e: DocumentoEntrada): { error: string } | { datos: DocumentoLimpio } {
  const tipo = String(e.tipo ?? '').toUpperCase() as TipoDocumento;
  if (!TIPOS_DOCUMENTO.includes(tipo)) return { error: 'Elige qué tipo de documento es.' };
  const titulo = texto(e.titulo, 220);
  if (!titulo || titulo.length < 4) return { error: 'Escribe el asunto del documento.' };
  const cuerpo = e.cuerpo == null ? '' : String(e.cuerpo).replace(/\r\n/g, '\n').trim();
  if (cuerpo.length < 10) return { error: 'El documento está vacío: escribe su contenido.' };
  if (cuerpo.length > 40000) return { error: 'El documento es demasiado largo (máximo 40,000 letras).' };
  const destino = String(e.destino ?? 'INTERNO').toUpperCase() as DestinoDocumento;
  if (!DESTINOS_DOCUMENTO.includes(destino)) return { error: 'Elige a dónde va el documento.' };
  const proyectoId = id(e.proyectoId);
  const servicioClienteId = id(e.servicioClienteId);
  const servicioTicketId = id(e.servicioTicketId);
  const clienteFinalId = id(e.clienteFinalId);
  if ([proyectoId, servicioClienteId, servicioTicketId, clienteFinalId].some((n) => Number.isNaN(n))) {
    return { error: 'Hay una liga que no se entiende.' };
  }
  const ligas = {
    proyectoId: destino === 'PROYECTO' ? proyectoId : null,
    servicioClienteId: destino === 'SERVICIO' ? servicioClienteId : null,
    servicioTicketId: destino === 'SERVICIO' ? servicioTicketId : null,
    clienteFinalId: destino === 'OPERATIVO' ? clienteFinalId : null,
  };
  if (destino === 'PROYECTO' && !ligas.proyectoId) return { error: 'Elige el proyecto.' };
  if (destino === 'SERVICIO' && !ligas.servicioClienteId) return { error: 'Elige el cliente de servicio.' };
  if (destino === 'OPERATIVO' && !ligas.clienteFinalId) return { error: 'Elige el cliente final.' };
  return {
    datos: {
      tipo,
      titulo,
      destinatario: texto(e.destinatario, 200),
      atencion: texto(e.atencion, 180),
      cuerpo,
      destino,
      ...ligas,
    },
  };
}

/** `DOC-2026-0007`: consecutivo por empresa y año. */
export function folioDocumento(anio: number, consecutivo: number): string {
  return `DOC-${anio}-${String(consecutivo).padStart(4, '0')}`;
}

export type BloqueDocumento = { tipo: 'titulo' | 'parrafo' | 'vineta'; texto: string };

/**
 * El cuerpo se escribe como texto llano: un renglón con `## ` es un apartado, uno con `- ` o `• ` es viñeta, y lo
 * demás son párrafos (separados por renglón en blanco). Así se escribe rápido y el PDF sale igual de ordenado.
 */
export function bloquesDelCuerpo(cuerpo: string): BloqueDocumento[] {
  const bloques: BloqueDocumento[] = [];
  let parrafo: string[] = [];
  const cerrar = () => {
    if (parrafo.length) bloques.push({ tipo: 'parrafo', texto: parrafo.join(' ').replace(/\s+/g, ' ').trim() });
    parrafo = [];
  };
  for (const crudo of cuerpo.replace(/\r\n/g, '\n').split('\n')) {
    const linea = crudo.trim();
    if (!linea) {
      cerrar();
      continue;
    }
    const titulo = /^#{1,3}\s+(.+)$/.exec(linea);
    const vineta = /^[-•*]\s+(.+)$/.exec(linea);
    if (titulo) {
      cerrar();
      bloques.push({ tipo: 'titulo', texto: titulo[1]!.trim() });
    } else if (vineta) {
      cerrar();
      bloques.push({ tipo: 'vineta', texto: vineta[1]!.trim() });
    } else parrafo.push(linea);
  }
  cerrar();
  return bloques;
}

/** Índice de la portada: los apartados del cuerpo o, si no tiene, el asunto. */
export function indiceDeDocumento(titulo: string, bloques: BloqueDocumento[]): Array<{ numero: number; titulo: string }> {
  const apartados = bloques.filter((b) => b.tipo === 'titulo').map((b) => b.texto);
  return (apartados.length ? apartados : [titulo]).slice(0, 8).map((t, i) => ({ numero: i + 1, titulo: t }));
}
