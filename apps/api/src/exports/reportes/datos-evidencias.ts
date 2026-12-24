/**
 * Reporte de evidencias: las fotos de antes, durante y después de cada actividad, en PDF, y la lista en Excel.
 * La evidencia es de quien la mandó y de sus jefes: `gente` es a quién ve esta persona, nunca toda la empresa por omisión.
 */
import type { PrismaService } from '../../prisma/prisma.service.js';
import { companyWhere } from '../../common/tenant/tenant-scope.js';
import { workDateRange } from '../../common/time/workday.js';
import { miniaturaDe, rutaDeArchivoSubido } from '../../common/archivo-subido.js';
import { ETIQUETA_PRIORIDAD, etiquetaDe } from '../../common/excel/etiquetas.js';
import { generarReporteHistorialEvidencias, type FilaDeHistorial, type MedioDeEvidencia } from '../../activities/evidence/reporte-historial-evidencias-pdf.js';
import { deQuienEs } from '../../panel-actividades/quien-hace-que.js';
import { periodoLegible, type Periodo } from './catalogo.js';
import { TOPE_FILAS, avisoDeTope, type ReporteArmado } from './armado.js';

/** Fotos por archivo: más que esto el PDF ya no se abre bien en un teléfono. */
export const TOPE_FOTOS = 300;

const REVISION: Record<string, string> = { APPROVED: 'Aprobada', REJECTED: 'Rechazada' };
const revisionDe = (v: string | null | undefined) => REVISION[String(v ?? '').toUpperCase()] ?? 'Pendiente';

const MOMENTOS = ['ANTES', 'EN_PROGRESO', 'DESPUES'] as const;
const MOMENTO: Record<string, string> = { ANTES: 'Antes', EN_PROGRESO: 'Durante', DESPUES: 'Después' };

export type FotoDeEvidencia = { etiqueta: string; momento: string; pieza: string; url: string; tipo: 'imagen' | 'pdf'; tomada: Date | null };

type EvidenciaConFotos = {
  entryPhotoUrl: string | null;
  entryPhotoUploadedAt: Date | null;
  evidencePhotos: string[];
  evidencePhotosUploadedAt: Date | null;
  serviceSheetPdfUrl: string | null;
  serviceSheetUploadedAt: Date | null;
  exitPhotoUrl: string | null;
  exitPhotoUploadedAt: Date | null;
};
type FotoDeCampo = { momento: string; photoUrl: string; capturedAt: Date | null; createdAt: Date; field: { nombre: string; orden: number } };

/** Todo lo que mandó una persona en una actividad, en el orden en que se cuenta: llegó, cada pieza antes/durante/después, lo demás y salió. */
export function fotosEnOrden(e: EvidenciaConFotos, deCampo: readonly FotoDeCampo[]): FotoDeEvidencia[] {
  const salida: FotoDeEvidencia[] = [];
  const poner = (etiqueta: string, momento: string, pieza: string, url: string | null | undefined, tomada: Date | null) => {
    if (!url?.trim()) return;
    salida.push({ etiqueta, momento, pieza, url, tomada, tipo: /\.pdf(?:$|[?#])/i.test(url) ? 'pdf' : 'imagen' });
  };
  poner('Entrada', 'Entrada', '', e.entryPhotoUrl, e.entryPhotoUploadedAt);
  const orden = (m: string) => {
    const i = MOMENTOS.indexOf(m as (typeof MOMENTOS)[number]);
    return i < 0 ? MOMENTOS.length : i;
  };
  for (const f of [...deCampo].sort((a, b) => a.field.orden - b.field.orden || a.field.nombre.localeCompare(b.field.nombre, 'es') || orden(a.momento) - orden(b.momento))) {
    const momento = MOMENTO[f.momento] ?? 'Foto';
    poner(`${momento} · ${f.field.nombre}`, momento, f.field.nombre, f.photoUrl, f.capturedAt ?? f.createdAt);
  }
  e.evidencePhotos.forEach((url, i) => poner(`Evidencia ${i + 1}`, 'Evidencia', '', url, e.evidencePhotosUploadedAt));
  if (e.serviceSheetPdfUrl) salida.push({ etiqueta: 'Hoja de servicio', momento: 'Hoja de servicio', pieza: '', url: e.serviceSheetPdfUrl, tipo: 'pdf', tomada: e.serviceSheetUploadedAt });
  poner('Salida', 'Salida', '', e.exitPhotoUrl, e.exitPhotoUploadedAt);
  return salida;
}

async function leerEvidencias(prisma: PrismaService, companyId: number, p: Periodo, gente: readonly number[] | null) {
  const evidencias = await prisma.activityEvidence.findMany({
    where: {
      ...companyWhere(companyId),
      ...(gente ? { userId: { in: [...gente] } } : {}),
      createdAt: workDateRange(p.desde, p.hasta),
      activity: { deletedAt: null },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: TOPE_FILAS,
    select: {
      activityId: true,
      userId: true,
      entryPhotoUrl: true,
      entryPhotoUploadedAt: true,
      evidencePhotos: true,
      evidencePhotosUploadedAt: true,
      serviceSheetPdfUrl: true,
      serviceSheetUploadedAt: true,
      exitPhotoUrl: true,
      exitPhotoUploadedAt: true,
      completedAt: true,
      createdAt: true,
      reviewStatus: true,
      reviewNotes: true,
      reviewedAt: true,
      reviewedBy: { select: { nombre: true } },
      user: { select: { nombre: true } },
      activity: {
        select: {
          anNumber: true,
          titulo: true,
          prioridad: true,
          branchName: true,
          branchCity: true,
          branchState: true,
          projectId: true,
          clientId: true,
          clienteFinalId: true,
          project: { select: { title: true, client: { select: { id: true, name: true } } } },
          client: { select: { name: true } },
          clienteFinal: { select: { nombre: true } },
        },
      },
    },
  });
  const deCampo = evidencias.length
    ? await prisma.activityEvidenceFieldPhoto.findMany({
        where: { ...companyWhere(companyId), activityId: { in: [...new Set(evidencias.map((e) => e.activityId))] } },
        select: { activityId: true, userId: true, momento: true, photoUrl: true, capturedAt: true, createdAt: true, field: { select: { nombre: true, orden: true } } },
      })
    : [];
  const porDueno = new Map<string, FotoDeCampo[]>();
  for (const f of deCampo) {
    const llave = `${f.activityId}:${f.userId}`;
    const lista = porDueno.get(llave);
    if (lista) lista.push(f);
    else porDueno.set(llave, [f]);
  }
  return evidencias
    .map((e) => ({ ...e, fotos: fotosEnOrden(e, porDueno.get(`${e.activityId}:${e.userId}`) ?? []) }))
    // Una evidencia que se abrió y nunca recibió nada no es evidencia todavía.
    .filter((e) => e.fotos.length > 0);
}

export async function armarEvidencias(prisma: PrismaService, companyId: number, p: Periodo, gente: readonly number[] | null): Promise<ReporteArmado> {
  const evidencias = await leerEvidencias(prisma, companyId, p, gente);
  const cuenta = (fotos: FotoDeEvidencia[], momento: string) => fotos.filter((f) => f.momento === momento).length;
  const filas = evidencias.map((e) => {
    const quien = deQuienEs(e.activity);
    return {
      folio: e.activity.anNumber,
      actividad: e.activity.titulo,
      donde: quien.proyecto ?? quien.cliente ?? 'Interna',
      persona: e.user?.nombre ?? '',
      fecha: e.completedAt ?? e.createdAt,
      antes: cuenta(e.fotos, 'Antes'),
      durante: cuenta(e.fotos, 'Durante'),
      despues: cuenta(e.fotos, 'Después'),
      total: e.fotos.length,
      completa: Boolean(e.completedAt),
      revision: revisionDe(e.reviewStatus),
      reviso: e.reviewedBy?.nombre ?? '',
      revisada: e.reviewedAt,
      nota: e.reviewNotes ?? '',
      fotos: e.fotos,
    };
  });
  const subtitulo = periodoLegible(p);
  return {
    filas: filas.length,
    notas: ['Cada evidencia cuenta el día en que se empezó a mandar.', ...avisoDeTope(filas.length)],
    hojas: [
      {
        hoja: 'Evidencias',
        titulo: 'Evidencias',
        subtitulo,
        filas,
        columnas: [
          { clave: 'folio', titulo: 'Folio', ancho: 14 },
          { clave: 'actividad', titulo: 'Actividad', ancho: 42 },
          { clave: 'donde', titulo: 'Proyecto o cliente', ancho: 32 },
          { clave: 'persona', titulo: 'La mandó', ancho: 26 },
          { clave: 'fecha', titulo: 'Fecha', tipo: 'fechaHora' },
          { clave: 'antes', titulo: 'Fotos antes', tipo: 'entero', total: 'suma', ancho: 10 },
          { clave: 'durante', titulo: 'Fotos durante', tipo: 'entero', total: 'suma', ancho: 10 },
          { clave: 'despues', titulo: 'Fotos después', tipo: 'entero', total: 'suma', ancho: 10 },
          { clave: 'total', titulo: 'Archivos en total', tipo: 'entero', total: 'suma', ancho: 11 },
          { clave: 'completa', titulo: 'Completa', tipo: 'booleano', ancho: 10 },
          { clave: 'revision', titulo: 'Revisión', ancho: 12 },
          { clave: 'reviso', titulo: 'La revisó', ancho: 26 },
          { clave: 'revisada', titulo: 'Revisada el', tipo: 'fechaHora' },
          { clave: 'nota', titulo: 'Qué le dijeron', ancho: 40 },
        ],
      },
      {
        hoja: 'Fotos',
        titulo: 'Fotos y archivos',
        subtitulo,
        filas: filas.flatMap((f) => f.fotos.map((x) => ({ folio: f.folio, actividad: f.actividad, persona: f.persona, momento: x.momento, pieza: x.pieza, tomada: x.tomada }))),
        columnas: [
          { clave: 'folio', titulo: 'Folio', ancho: 14 },
          { clave: 'actividad', titulo: 'Actividad', ancho: 42 },
          { clave: 'persona', titulo: 'La mandó', ancho: 26 },
          { clave: 'momento', titulo: 'Momento', ancho: 16 },
          { clave: 'pieza', titulo: 'De qué', ancho: 30 },
          { clave: 'tomada', titulo: 'Tomada', tipo: 'fechaHora' },
        ],
      },
    ],
  };
}

/** Prepara las fotos de cuatro en cuatro: rápido, sin llenar la memoria del servidor. */
async function enTandas<T, R>(lista: readonly T[], cuantas: number, hacer: (x: T) => Promise<R>): Promise<R[]> {
  const salida: R[] = new Array(lista.length);
  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < lista.length) {
      const i = siguiente++;
      salida[i] = await hacer(lista[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(cuantas, lista.length) }, trabajador));
  return salida;
}

/** El PDF con las fotos. `null` si en el periodo no hay ninguna evidencia. */
export async function pdfDeEvidencias(prisma: PrismaService, companyId: number, p: Periodo, gente: readonly number[] | null, ahora = new Date()): Promise<{ archivo: Buffer; filas: number } | null> {
  const evidencias = await leerEvidencias(prisma, companyId, p, gente);
  if (!evidencias.length) return null;
  let caben = TOPE_FOTOS;
  const porPreparar: Array<{ fila: number; foto: FotoDeEvidencia }> = [];
  const totalFotos = evidencias.reduce((s, e) => s + e.fotos.length, 0);
  evidencias.forEach((e, fila) => {
    // O entra la actividad completa o no entra: media evidencia se leería como evidencia incompleta.
    if (e.fotos.length > caben && porPreparar.length) {
      caben = 0;
      return;
    }
    caben -= e.fotos.length;
    for (const foto of e.fotos) porPreparar.push({ fila, foto });
  });
  const medios = await enTandas(porPreparar, 4, async ({ fila, foto }): Promise<{ fila: number; medio: MedioDeEvidencia }> => {
    if (foto.tipo === 'pdf') return { fila, medio: { etiqueta: foto.etiqueta, tipo: 'pdf', ruta: null } };
    const ruta = rutaDeArchivoSubido(foto.url);
    return { fila, medio: { etiqueta: foto.etiqueta, tipo: 'imagen', ruta: ruta ? await miniaturaDe(ruta) : null } };
  });
  const porFila = new Map<number, MedioDeEvidencia[]>();
  for (const { fila, medio } of medios) porFila.set(fila, [...(porFila.get(fila) ?? []), medio]);

  const filas: FilaDeHistorial[] = evidencias.map((e, i) => ({
    fecha: e.completedAt ?? e.createdAt,
    ticket: e.activity.anNumber,
    actividad: e.activity.titulo,
    responsable: e.user?.nombre ?? '-',
    sucursal: [e.activity.branchName, e.activity.branchCity, e.activity.branchState].filter(Boolean).join(', ') || deQuienEs(e.activity).proyecto || deQuienEs(e.activity).cliente || '-',
    estatus: revisionDe(e.reviewStatus),
    prioridad: etiquetaDe(ETIQUETA_PRIORIDAD, e.activity.prioridad),
    medios: porFila.get(i) ?? [],
  }));
  const cuantas = (estatus: string) => filas.filter((f) => f.estatus === estatus).length;
  const archivo = await generarReporteHistorialEvidencias({
    desde: p.desde,
    hasta: p.hasta,
    generadoEn: ahora,
    aprobadas: cuantas('Aprobada'),
    rechazadas: cuantas('Rechazada'),
    pendientes: cuantas('Pendiente'),
    filas,
    nota:
      porPreparar.length < totalFotos
        ? `Van las fotos de las actividades más recientes: ${porPreparar.length} de ${totalFotos}. Para ver las demás, descarga un periodo más corto.`
        : null,
  });
  return { archivo, filas: filas.length };
}
