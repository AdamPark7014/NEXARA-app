import { describirInvitado, leerInvitados } from './invitados-externos.js';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { promises as fs } from 'fs';
import * as path from 'path';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { runScheduledJob } from '../common/cron/run-scheduled-job.js';
import { runWithTenantAsync } from '../common/tenant/tenant-context.js';
import { companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { getUploadSubdir } from '../common/upload-paths.js';
import { JobQueueService } from '../jobs/job-queue.service.js';
import { EmailService } from '../common/email/email.service.js';
import { aTextoPlano, correoNexara, escaparHtml, parrafo, saludo } from '../common/email/correo-nexara.js';
import { TranscriptorService } from '../ai/voz/transcriptor.service.js';
import { EXTENSIONES_AUDIO, extensionAudio, palabrasDeReunion, promptTranscriptor } from '../ai/voz/transcriptor.js';
import { ClaudeService, type UsoClaude } from '../ai/claude/claude.service.js';
import { ENTIDAD_REUNION, PROCESO_MINUTA, RegistroIaService } from '../ai/registro/registro-ia.service.js';
import { completarRegistro } from '../ai/registro/registro-ia.js';
import { AGREEMENT_KINDS, MEETING_DEFAULTS, agreementRequiresOwner, type AgreementKind, type MeetingType } from './meeting-rhythm.js';
import { MeetingsService } from './meetings.service.js';
import { SELECT_VISIBILIDAD } from './visibilidad.js';
import {
  MAX_PARTES,
  carpetaGrabacion,
  msValidos,
  nombreParte,
  partirTexto,
  resumirPartes,
} from './grabacion.js';
import {
  MAX_DURACION_MS,
  construirMinuta,
  contarPalabras,
  entradaMinuta,
  aplicarEdicionMinuta,
  antecedentesDe,
  minutaEnBlanco,
  minutaTexto,
  type EdicionMinuta,
  partesNuevas,
  minutaDeAsunto,
  peticionMinuta,
  peticionNotas,
  siguienteTramo,
  tramoAlConcluir,
  transcripcionConMarcas,
  type AcuerdoPrevio,
  type ContextoReunion,
  type Minuta,
  type MinutaPlan,
  type NotasGuardadas,
  type NotasTramo,
  type ParteTexto,
  type PersonaMinuta,
  type Prioridad,
  type ReunionAnterior,
} from './minuta-ia.js';
import { generarMinutaPdf, type MinutaPdfPayload } from './minuta-pdf.js';
import { nombreArchivoActa } from './acta-pdf.js';

const TRANSCRIBIR = 'reunion.transcribir-parte';
const NOTAS = 'reunion.notas';
const MINUTA = 'reunion.minuta';
const REPARTIR = 'reunion.repartir';
/** «Aprobar se puede deshacer 10 segundos» (maqueta aprobada el 24-12-2026). */
export const DESHACER_MS = 10_000;
const MAX_ACUERDOS = 60;
const INTENTOS = 3;
/** Un candado de notas más viejo que esto es de un proceso que murió. */
const LEASE_MS = 4 * 60_000;
/**
 * Una parte que no se transcribe en este tiempo se da por perdida al concluir. Holgado: con el
 * modelo grande el transcriptor puede ir detrás de la junta y ponerse al día después de concluir.
 */
const PARTE_PERDIDA_MS = 3 * 60 * 60_000;
const MAX_TEXTO_PEGADO = 400_000;
/**
 * Pasar a whisper el final de la parte anterior como prompt (continuidad entre partes): medido
 * en el servidor (23-10, large-v3-turbo, partes de 30 s) empeora el WER (18.8 → 20.5 % limpio,
 * 54.3 → 56.7 % de sala), así que va apagado. El prompt lleva vocabulario y clientes de la empresa.
 */
const CONTINUIDAD_ENTRE_PARTES = false;

type ArchivoSubido = { buffer: Buffer; mimetype: string; size: number };

export type CuerpoParte = { parte?: unknown; inicioMs?: unknown; duracionMs?: unknown };

export type AcuerdoConfirmado = {
  tipo?: AgreementKind;
  descripcion: string;
  responsableId?: number | null;
  fechaCompromiso?: string | null;
  prioridad?: Prioridad;
  crearActividad?: boolean;
};

/** Lo que quedó por repartir al aprobar y, ya repartido, cómo salió. */
export type Reparto = {
  acuerdos: AcuerdoConfirmado[];
  correo: boolean;
  resultado?: { guardados: number; actividades: number; enviados: number; errores: string[] };
};

const YA_APROBADA = 'Esta minuta ya está aprobada: los acuerdos se corrigen uno por uno.';

const dia = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Grabación de juntas con minuta automática (Adam, 22-10-2026): «le pulsas comenzar a grabar
 * reunión y tiene que empezar a tomar todas las notas… en cuanto le das que concluyó, genera el
 * PDF». Todo lo pesado va en la cola: transcribir cada parte, las notas por tramo y la minuta.
 */
@Injectable()
export class GrabacionService implements OnModuleInit {
  private readonly logger = new Logger('GrabacionReunion');

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobQueueService,
    private readonly transcriptor: TranscriptorService,
    private readonly claude: ClaudeService,
    private readonly meetings: MeetingsService,
    private readonly email: EmailService,
    @Optional() private readonly registro?: RegistroIaService,
  ) {}

  onModuleInit() {
    this.jobs.register(TRANSCRIBIR, async (p, intento) => {
      await this.transcribirParte(Number(p.companyId), Number(p.meetingId), Number(p.parte), intento);
    });
    this.jobs.register(NOTAS, async (p) => {
      await this.tomarNotas(Number(p.companyId), Number(p.meetingId));
    });
    this.jobs.register(MINUTA, async (p, intento) => {
      await this.escribirMinuta(Number(p.companyId), Number(p.meetingId), intento);
    });
    this.jobs.register(REPARTIR, async (p) => {
      await this.repartir(Number(p.companyId), Number(p.meetingId));
    });
  }

  // ── Grabar ─────────────────────────────────────────────────────────────

  private carpeta(companyId: number, meetingId: number): string {
    return getUploadSubdir(__dirname, carpetaGrabacion(companyId, meetingId));
  }

  private async reunion(meetingId: number, companyId: number) {
    const r = await this.prisma.operationalMeeting.findFirst({
      where: { id: meetingId, ...companyWhere(companyId) },
      select: { id: true, tipo: true, titulo: true, fecha: true, horaInicio: true, agenda: true, estado: true, notas: true },
    });
    if (!r) throw new NotFoundException('Reunión no encontrada');
    return r;
  }

  private grabacionDe(meetingId: number) {
    return this.prisma.meetingRecording.findUnique({ where: { meetingId } });
  }

  async subirParte(meetingId: number, cuerpo: CuerpoParte, file: ArchivoSubido | undefined, companyId: number | null) {
    const tenantId = requireCompanyId(companyId);
    if (!this.transcriptor.url()) {
      throw new ServiceUnavailableException('El transcriptor no está configurado en el servidor (TRANSCRIPTOR_URL).');
    }
    const parte = Number(cuerpo?.parte);
    if (!Number.isInteger(parte) || parte < 1 || parte > MAX_PARTES) throw new BadRequestException('Número de parte inválido.');
    if (!file?.buffer?.length) throw new BadRequestException('No llegó el audio.');
    const ext = extensionAudio(file.mimetype);
    if (!ext) throw new BadRequestException('Ese archivo no es de audio.');
    const inicioMs = msValidos(cuerpo?.inicioMs, MAX_DURACION_MS + 10 * 60_000);
    const duracionMs = msValidos(cuerpo?.duracionMs, 15 * 60_000);
    if (inicioMs != null && inicioMs >= MAX_DURACION_MS) {
      throw new BadRequestException('La grabación llegó al máximo de 3 horas: concluye la reunión.');
    }
    await this.reunion(meetingId, tenantId);

    const grabacion = await this.prisma.meetingRecording.upsert({
      where: { meetingId },
      create: { meetingId, companyId: tenantId },
      update: {},
    });
    if (grabacion.estado === 'LISTA') throw new ConflictException('Esta reunión ya concluyó y tiene su minuta.');

    const previa = await this.prisma.meetingRecordingPart.findUnique({
      where: { recordingId_parte: { recordingId: grabacion.id, parte } },
      select: { estado: true },
    });
    // Reintento de la web tras un corte: lo que ya se transcribió no se repite.
    if (previa?.estado !== 'LISTA') {
      const dir = this.carpeta(tenantId, meetingId);
      for (const n of await this.archivos(dir)) {
        if (n.startsWith(nombreParte(parte, ''))) await fs.rm(path.join(dir, n), { force: true });
      }
      await fs.writeFile(path.join(dir, nombreParte(parte, ext)), file.buffer);
      await this.prisma.meetingRecordingPart.upsert({
        where: { recordingId_parte: { recordingId: grabacion.id, parte } },
        create: { recordingId: grabacion.id, parte, inicioMs, duracionMs },
        update: { estado: 'PENDIENTE', error: null, inicioMs, duracionMs },
      });
      if (grabacion.estado === 'ERROR') {
        await this.prisma.meetingRecording.update({ where: { id: grabacion.id }, data: { estado: 'GRABANDO', error: null } });
      }
      await this.jobs.enqueue(
        TRANSCRIBIR,
        { companyId: tenantId, meetingId, parte },
        { maxAttempts: INTENTOS, jobId: `reunion-${tenantId}-${meetingId}-${parte}-${Date.now()}` },
      );
    }
    return { ok: true, parte };
  }

  private async archivos(dir: string): Promise<string[]> {
    try {
      return await fs.readdir(dir);
    } catch {
      return [];
    }
  }

  /** Trabajo de la cola: una parte de audio → texto. El audio se borra pase lo que pase al final. */
  async transcribirParte(companyId: number, meetingId: number, parte: number, intento: number) {
    const grabacion = await this.grabacionDe(meetingId);
    if (!grabacion) return; // se borró mientras esperaba
    const fila = await this.prisma.meetingRecordingPart.findUnique({
      where: { recordingId_parte: { recordingId: grabacion.id, parte } },
    });
    if (!fila || fila.estado === 'LISTA') return;
    const dir = this.carpeta(companyId, meetingId);
    const audio = (await this.archivos(dir)).find((n) => EXTENSIONES_AUDIO.some((ext) => n === nombreParte(parte, ext)));
    if (!audio) {
      await this.marcarParte(fila.id, 'ERROR', null, 'El audio ya no estaba en el servidor.');
      return this.despuesDeParte(companyId, meetingId);
    }
    const ext = audio.split('.').pop()!;
    try {
      const buffer = await fs.readFile(path.join(dir, audio));
      const prompt = await this.promptParte(companyId, meetingId, grabacion.id, parte);
      const texto = await this.transcriptor.transcribir(buffer, audio, mimeDe(ext), 600_000, { prompt });
      await this.marcarParte(fila.id, 'LISTA', texto, null);
      await this.borrarAudio(dir, audio);
    } catch (error) {
      const mensaje = (error as Error)?.message || String(error);
      this.logger.warn(`reunión ${meetingId} parte ${parte} intento ${intento}: ${mensaje}`);
      if (intento < INTENTOS) throw error;
      await this.marcarParte(fila.id, 'ERROR', null, mensaje);
      await this.borrarAudio(dir, audio);
    }
    await this.despuesDeParte(companyId, meetingId);
  }

  /**
   * Clientes de la empresa para el prompt de whisper (así escribe bien «Grupo Tox» y no «Tocs»),
   * 10 min en memoria. Sin nombres de personas: en el banco (23-10) una lista larga de nombres
   * de pila subió el WER de 21.3 a 22.3 % y metió un bucle; los nombres comunes los escribe bien.
   */
  private readonly nombresPorEmpresa = new Map<number, { nombres: string[]; at: number }>();

  private async nombresEmpresa(companyId: number): Promise<string[]> {
    const guardado = this.nombresPorEmpresa.get(companyId);
    if (guardado && Date.now() - guardado.at < 10 * 60_000) return guardado.nombres;
    // Clientes de los dos portales (el de tickets y el de servicio de 12-2026) y los proyectos activos.
    const [clientes, servicio, proyectos] = await Promise.all([
      this.prisma.serviceClient.findMany({ where: { companyId, isActive: true }, select: { name: true }, orderBy: { updatedAt: 'desc' }, take: 12 }),
      this.prisma.servicioCliente
        .findMany({ where: { companyId, archivadoEn: null }, select: { nombre: true }, orderBy: { updatedAt: 'desc' }, take: 12 })
        .catch(() => [] as Array<{ nombre: string }>),
      this.prisma.operationalProject
        .findMany({ where: { companyId }, select: { title: true }, orderBy: { updatedAt: 'desc' }, take: 8 })
        .catch(() => [] as Array<{ title: string }>),
    ]);
    const nombres = [
      ...new Set(
        [...servicio.map((c) => c.nombre), ...clientes.map((c) => c.name), ...proyectos.map((p) => p.title)]
          .map((n) => n.trim().slice(0, 40))
          .filter(Boolean),
      ),
    ];
    this.nombresPorEmpresa.set(companyId, { nombres, at: Date.now() });
    return nombres;
  }

  /**
   * Prompt de cada parte: vocabulario, clientes de la empresa y, si se enciende, el final de la
   * parte anterior (continuidad; medido con el banco del transcriptor, `scripts/banco-transcriptor`).
   */
  private async promptParte(companyId: number, meetingId: number, recordingId: number, parte: number): Promise<string> {
    const [deLaJunta, nombres, anterior] = await Promise.all([
      this.prisma.operationalMeeting
        .findFirst({ where: { id: meetingId, companyId }, select: { titulo: true, agenda: true, invitadosExternos: true } })
        .then((r) =>
          r
            ? palabrasDeReunion({
                titulo: r.titulo,
                agenda: r.agenda,
                invitados: Array.isArray(r.invitadosExternos) ? (r.invitadosExternos as Array<{ nombre?: string; empresa?: string }>) : [],
              })
            : [],
        )
        .catch(() => [] as string[]),
      this.nombresEmpresa(companyId).catch(() => [] as string[]),
      CONTINUIDAD_ENTRE_PARTES && parte > 1
        ? this.prisma.meetingRecordingPart.findUnique({
            where: { recordingId_parte: { recordingId, parte: parte - 1 } },
            select: { estado: true, texto: true },
          })
        : null,
    ]);
    return promptTranscriptor(process.env, {
      // Primero lo de esta junta (invitados, empresas del título): es lo que más se va a decir.
      nombres: [...deLaJunta, ...nombres],
      anterior: CONTINUIDAD_ENTRE_PARTES && anterior?.estado === 'LISTA' ? anterior.texto : null,
    });
  }

  private async borrarAudio(dir: string, audio: string) {
    // Privacidad y disco: el audio no se guarda (GRABACION_CONSERVAR_AUDIO=1 solo para depurar).
    if (process.env.GRABACION_CONSERVAR_AUDIO !== '1') await fs.rm(path.join(dir, audio), { force: true });
  }

  private marcarParte(id: number, estado: 'LISTA' | 'ERROR', texto: string | null, error: string | null) {
    return this.prisma.meetingRecordingPart.update({
      where: { id },
      data: {
        estado,
        texto,
        palabras: contarPalabras(texto),
        error: error ? error.slice(0, 300) : null,
        transcritaAt: new Date(),
      },
    });
  }

  /** Cada parte lista puede completar un tramo de notas; al concluir, puede destrabar la minuta. */
  private async despuesDeParte(companyId: number, meetingId: number) {
    const g = await this.prisma.meetingRecording.findUnique({ where: { meetingId }, select: { estado: true } });
    if (!g) return;
    if (g.estado === 'CONCLUYENDO') {
      await this.jobs.enqueue(MINUTA, { companyId, meetingId }, { maxAttempts: 2, jobId: `minuta-${meetingId}-${Date.now()}` });
    } else if (g.estado === 'GRABANDO') {
      await this.jobs.enqueue(NOTAS, { companyId, meetingId }, { maxAttempts: 1, jobId: `notas-${meetingId}-${Date.now()}` });
    }
  }

  // ── Notas en vivo ──────────────────────────────────────────────────────

  private async tomarCandado(recordingId: number): Promise<boolean> {
    const r = await this.prisma.meetingRecording.updateMany({
      where: { id: recordingId, OR: [{ notasLease: null }, { notasLease: { lt: new Date(Date.now() - LEASE_MS) } }] },
      data: { notasLease: new Date() },
    });
    return r.count === 1;
  }

  private soltarCandado(recordingId: number) {
    return this.prisma.meetingRecording.update({ where: { id: recordingId }, data: { notasLease: null } });
  }

  /** Partes después de `hasta`, sin texto de las ya cubiertas (una junta de 3 h no se relee entera). */
  private async partesDesde(recordingId: number, hasta: number): Promise<ParteTexto[]> {
    const filas = await this.prisma.meetingRecordingPart.findMany({
      where: { recordingId, parte: { gt: hasta } },
      select: { parte: true, estado: true, texto: true, inicioMs: true, duracionMs: true },
      orderBy: { parte: 'asc' },
    });
    return filas.map((f) => ({ ...f, estado: f.estado as ParteTexto['estado'] }));
  }

  /** Trabajo de la cola: anota los tramos completos que haya (uno tras otro, con candado). */
  async tomarNotas(companyId: number, meetingId: number, opciones: { alConcluir?: boolean } = {}) {
    const g = await this.grabacionDe(meetingId);
    if (!g || (g.estado !== 'GRABANDO' && !opciones.alConcluir)) return;
    if (!opciones.alConcluir && !(await this.tomarCandado(g.id))) return; // otro trabajo ya está anotando
    try {
      let ctx: ContextoReunion | null = null;
      let notas = (g.notas as unknown as NotasGuardadas[]) ?? [];
      let hasta = g.notasHasta;
      for (let vuelta = 0; vuelta < 60; vuelta++) {
        const partes = await this.partesDesde(g.id, hasta);
        const tramo = opciones.alConcluir
          ? tramoAlConcluir(await this.todasLasPartes(g.id), hasta)
          : siguienteTramo(partesNuevas(partes, hasta));
        if (!tramo) break;
        ctx ??= (await this.contexto(companyId, meetingId)).ctx;
        const temas = [...new Set(notas.flatMap((n) => n.notas.temas.map((t) => t.titulo)))];
        const p = peticionNotas(ctx, tramo, temas);
        const { datos, uso } = await this.claude.json<NotasTramo>({
          ...p,
          proceso: 'reunion-notas',
          companyId,
          registro: {
            origen: 'voz',
            dichoEn: 'meeting_recording_parts',
            entidad: ENTIDAD_REUNION,
            entidadId: meetingId,
            entrada: { desde: tramo[0].parte, hasta: tramo[tramo.length - 1].parte },
          },
          modelo: process.env.ANTHROPIC_NOTAS_MODEL || p.modelo,
        });
        const ult = tramo[tramo.length - 1];
        notas = [
          ...notas,
          {
            desde: tramo[0].parte,
            hasta: ult.parte,
            inicioMs: tramo[0].inicioMs,
            finMs: ult.inicioMs != null ? ult.inicioMs + (ult.duracionMs ?? 0) : null,
            palabras: tramo.reduce((s, x) => s + contarPalabras(x.texto), 0),
            notas: datos,
          },
        ];
        hasta = ult.parte;
        await this.prisma.meetingRecording.update({
          where: { id: g.id },
          data: { notas: notas as object[], notasHasta: hasta, notasLease: opciones.alConcluir ? undefined : new Date(), ...this.gasto(uso) },
        });
      }
    } catch (error) {
      // Sin reintento: la siguiente parte que llegue lo vuelve a intentar con el mismo tramo.
      this.logger.warn(`reunión ${meetingId}: notas pendientes (${(error as Error)?.message})`);
      if (opciones.alConcluir) throw error;
    } finally {
      if (!opciones.alConcluir) await this.soltarCandado(g.id);
    }
  }

  private async todasLasPartes(recordingId: number) {
    return this.partesDesde(recordingId, 0);
  }

  private gasto(uso: UsoClaude) {
    return { usdIa: { increment: uso.usdAprox ?? 0 }, tokensIa: { increment: uso.tokensEntrada + uso.tokensSalida + uso.tokensCacheLeidos } };
  }

  /** Datos de la reunión, personas de la empresa y acuerdos de la reunión anterior de la serie. */
  private async contexto(companyId: number, meetingId: number) {
    const r = await this.prisma.operationalMeeting.findFirst({
      where: { id: meetingId, ...companyWhere(companyId) },
      select: {
        id: true,
        tipo: true,
        titulo: true,
        fecha: true,
        horaInicio: true,
        agenda: true,
        invitadosExternos: true,
        proyecto: { select: { title: true, client: { select: { name: true } } } },
        cliente: { select: { name: true } },
        clienteFinal: { select: { nombre: true } },
        facilitador: { select: { nombre: true, avatarUrl: true } },
        asistentes: { select: { user: { select: { nombre: true, avatarUrl: true } } } },
      },
    });
    if (!r) throw new NotFoundException('Reunión no encontrada');
    // `User` no lleva `companyId`: la pertenencia vive en `UserCompany`.
    const personas: PersonaMinuta[] = await this.prisma.user.findMany({
      where: { isActive: true, companyMemberships: { some: { companyId } } },
      select: { id: true, nombre: true, puesto: true },
      orderBy: { nombre: 'asc' },
    });
    const { anterior, previos } = await this.reunionAnterior(companyId, r);
    const ctx: ContextoReunion = {
      titulo: r.titulo,
      fecha: dia(r.fecha),
      horaInicio: r.horaInicio,
      tipo: r.tipo,
      conduce: r.facilitador?.nombre ?? null,
      deQueEs: [r.proyecto?.title, r.proyecto?.client?.name, r.cliente?.name, r.clienteFinal?.nombre].filter(Boolean).join(' · ') || null,
      // Los invitados de fuera entran con su empresa: así la minuta los nombra bien.
      asistentes: [
        ...(r.asistentes.map((a) => a.user?.nombre).filter(Boolean) as string[]),
        ...leerInvitados(r.invitadosExternos).map(describirInvitado),
      ],
      agenda: r.agenda,
      personas,
      anterior,
      previos,
    };
    return { ctx, personas, reunion: r };
  }

  /**
   * La reunión anterior de la misma serie (mismo tipo; en extraordinarias, mismo título) y sus
   * acuerdos: los guardados o, si nadie los confirmó, los que propuso su minuta.
   */
  private async reunionAnterior(
    companyId: number,
    r: { id: number; tipo: string; titulo: string; fecha: Date },
  ): Promise<{ anterior: ReunionAnterior | null; previos: AcuerdoPrevio[] }> {
    const previa = await this.prisma.operationalMeeting.findFirst({
      where: {
        ...companyWhere(companyId),
        tipo: r.tipo as MeetingType,
        ...(r.tipo === 'EXTRAORDINARIA' ? { titulo: r.titulo } : {}),
        estado: { not: 'CANCELADA' },
        id: { not: r.id },
        OR: [{ fecha: { lt: r.fecha } }, { fecha: r.fecha, id: { lt: r.id } }],
      },
      orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        titulo: true,
        fecha: true,
        acuerdos: {
          where: { tipo: 'ACUERDO' },
          select: { id: true, descripcion: true, fechaCompromiso: true, estado: true, responsable: { select: { nombre: true, avatarUrl: true } } },
          orderBy: { createdAt: 'asc' },
          take: 30,
        },
        grabacion: { select: { minuta: true } },
      },
    });
    if (!previa) return { anterior: null, previos: [] };
    const anterior = { id: previa.id, titulo: previa.titulo, fecha: dia(previa.fecha) };
    if (previa.acuerdos.length) {
      return {
        anterior,
        previos: previa.acuerdos.map((a, i) => ({
          ref: `A${i + 1}`,
          agreementId: a.id,
          descripcion: a.descripcion,
          responsable: a.responsable?.nombre ?? null,
          fechaCompromiso: a.fechaCompromiso ? dia(a.fechaCompromiso) : null,
          estado: a.estado,
        })),
      };
    }
    const propuestos = ((previa.grabacion?.minuta as unknown as Minuta | null)?.acuerdos ?? []).slice(0, 30);
    return {
      anterior,
      previos: propuestos.map((a, i) => ({
        ref: `A${i + 1}`,
        agreementId: null,
        descripcion: a.descripcion,
        responsable: a.responsable?.nombre ?? a.textoResponsable,
        fechaCompromiso: a.fechaCompromiso,
        estado: 'PROPUESTO',
      })),
    };
  }

  /**
   * Minutas de los 60 días anteriores que tratan de lo mismo. Solo de juntas donde estuvieron todos los de esta: así nadie
   * se entera por aquí de una que no podía ver (visibilidad.ts). Si falla, la minuta sale igual sin ellas.
   */
  private async antecedentes(companyId: number, r: { id: number; fecha: Date }, transcripcion: string) {
    const desde = new Date(r.fecha.getTime() - 60 * 86_400_000);
    const actual = await this.prisma.operationalMeeting.findUnique({ where: { id: r.id }, select: SELECT_VISIBILIDAD }).catch(() => null);
    if (!actual) return [];
    const presentes = (x: { facilitadorId: number | null; asistentes: Array<{ userId: number }> }) =>
      [...x.asistentes.map((a) => a.userId), ...(x.facilitadorId == null ? [] : [x.facilitadorId])];
    const previas = await this.prisma.operationalMeeting
      .findMany({
        where: { ...companyWhere(companyId), id: { not: r.id }, fecha: { gte: desde, lte: r.fecha }, estado: { not: 'CANCELADA' }, grabacion: { estado: 'LISTA' } },
        select: { ...SELECT_VISIBILIDAD, titulo: true, fecha: true, grabacion: { select: { minuta: true } } },
        orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
        take: 20,
      })
      .catch(() => []);
    return antecedentesDe(
      previas
        .filter((p) => (actual.soloDireccion || !p.soloDireccion) && presentes(actual).every((id) => presentes(p).includes(id)))
        .map((p) => ({ titulo: p.titulo, fecha: dia(p.fecha), minuta: (p.grabacion?.minuta as unknown as Minuta | null) ?? null })),
      transcripcion,
    );
  }

  // ── Concluir y minuta ──────────────────────────────────────────────────

  async concluir(meetingId: number, companyId: number | null) {
    const tenantId = requireCompanyId(companyId);
    await this.reunion(meetingId, tenantId);
    const g = await this.grabacionDe(meetingId);
    if (!g) throw new BadRequestException('Esta reunión no tiene grabación.');
    if (g.estado === 'LISTA' && !(g.minuta == null)) return this.estado(meetingId, companyId);
    await this.prisma.meetingRecording.update({
      where: { id: g.id },
      data: { estado: 'CONCLUYENDO', concluidaAt: g.concluidaAt ?? new Date(), error: null },
    });
    await this.jobs.enqueue(MINUTA, { companyId: tenantId, meetingId }, { maxAttempts: 2, jobId: `minuta-${meetingId}-${Date.now()}` });
    return this.estado(meetingId, companyId);
  }

  /** Volver a escribir la minuta (si falló o se quiere otra versión). */
  async regenerar(meetingId: number, companyId: number | null) {
    const tenantId = requireCompanyId(companyId);
    const g = await this.grabacionDe(meetingId);
    if (!g) throw new BadRequestException('Esta reunión no tiene grabación.');
    await this.reunion(meetingId, tenantId);
    this.exigirSinReparto(g);
    await this.prisma.meetingRecording.update({ where: { id: g.id }, data: { estado: 'CONCLUYENDO', error: null } });
    void this.registro?.minutaRehecha(tenantId, meetingId);
    await this.jobs.enqueue(MINUTA, { companyId: tenantId, meetingId }, { maxAttempts: 2, jobId: `minuta-${meetingId}-${Date.now()}` });
    return this.estado(meetingId, companyId);
  }

  /**
   * Correcciones a mano sobre el borrador de la IA, antes de bajar el PDF o mandarlo. No llama a
   * la IA. Si las notas de la reunión eran el texto del borrador tal cual, se ponen al día.
   */
  async editarMinuta(meetingId: number, cambios: EdicionMinuta, companyId: number | null) {
    const tenantId = requireCompanyId(companyId);
    const r = await this.reunion(meetingId, tenantId);
    const g = await this.grabacionDe(meetingId);
    if (!g || g.estado !== 'LISTA' || g.minuta == null) throw new BadRequestException('Esta reunión todavía no tiene minuta.');
    this.exigirSinReparto(g);
    const anterior = g.minuta as unknown as Minuta;
    let nueva: Minuta;
    try {
      nueva = aplicarEdicionMinuta(anterior, cambios ?? {});
    } catch (e) {
      throw new BadRequestException(e instanceof Error ? e.message : 'No se pudo guardar la minuta.');
    }
    await this.prisma.meetingRecording.update({ where: { id: g.id }, data: { minuta: nueva as object } });
    void this.registro?.minutaEditada(tenantId, meetingId, nueva);
    if (r.notas != null && r.notas.trim() === minutaTexto(anterior).trim()) {
      await this.prisma.operationalMeeting.update({ where: { id: meetingId }, data: { notas: minutaTexto(nueva) } });
    }
    return this.estado(meetingId, companyId);
  }

  /** Trabajo de la cola: espera a que todo esté transcrito, anota la cola y escribe la minuta. */
  async escribirMinuta(companyId: number, meetingId: number, intento: number) {
    const g = await this.grabacionDe(meetingId);
    if (!g || g.estado !== 'CONCLUYENDO') return;

    const pendientes = await this.prisma.meetingRecordingPart.findMany({
      where: { recordingId: g.id, estado: 'PENDIENTE' },
      select: { id: true, createdAt: true },
    });
    const perdidas = pendientes.filter((p) => Date.now() - p.createdAt.getTime() > PARTE_PERDIDA_MS);
    if (perdidas.length) {
      await this.prisma.meetingRecordingPart.updateMany({
        where: { id: { in: perdidas.map((p) => p.id) } },
        data: { estado: 'ERROR', error: 'No se transcribió a tiempo.' },
      });
    }
    if (pendientes.length > perdidas.length) return; // la última parte transcrita vuelve a llamar
    if (!(await this.tomarCandado(g.id))) {
      // Unas notas en vivo siguen en curso: reintento en unos segundos.
      await this.jobs.enqueue(MINUTA, { companyId, meetingId }, { maxAttempts: 2, delayMs: 15_000, jobId: `minuta-${meetingId}-${Date.now()}` });
      return;
    }
    try {
      await this.tomarNotas(companyId, meetingId, { alConcluir: true });
      const fresca = await this.prisma.meetingRecording.findUniqueOrThrow({ where: { id: g.id } });
      const partes = await this.todasLasPartes(g.id);
      const notas = (fresca.notas as unknown as NotasGuardadas[]) ?? [];
      const entrada = entradaMinuta(partes, notas);
      if (!entrada.texto.trim()) {
        await this.prisma.meetingRecording.update({
          where: { id: g.id },
          data: { estado: 'ERROR', error: 'No se escuchó nada en la grabación: revisa el micrófono.' },
        });
        return;
      }
      const { ctx, personas, reunion } = await this.contexto(companyId, meetingId);
      ctx.antecedentes = await this.antecedentes(companyId, reunion, transcripcionConMarcas(partes));
      ctx.duracionMs = resumirPartes(partes.map((p) => ({ ...p, palabras: 0 }))).duracionMs || null;
      const p = peticionMinuta(ctx, entrada);
      const { datos, uso, registroId } = await this.claude.json<MinutaPlan>({
        ...p,
        proceso: PROCESO_MINUTA,
        companyId,
        registro: {
          // Una transcripción pegada no trae tiempos.
          origen: partes.some((x) => x.inicioMs != null) ? 'voz' : 'texto',
          dichoEn: 'meeting_recording_parts',
          entidad: ENTIDAD_REUNION,
          entidadId: meetingId,
          entrada: { fuente: entrada.fuente, palabras: entrada.palabras, partes: partes.length, partesConError: partes.filter((x) => x.estado === 'ERROR').length },
        },
        modelo: process.env.ANTHROPIC_MINUTA_MODEL || p.modelo,
      });
      const minuta = construirMinuta(datos, personas, ctx.previos, {
        anterior: ctx.anterior ?? null,
        fuente: entrada.fuente,
        comprobar: { transcripcion: transcripcionConMarcas(partes), cuenta: ctx.conduce ?? null, presentes: ctx.asistentes },
        antecedentes: ctx.antecedentes,
      });
      // Antes de revisarla: una minuta en blanco también es un caso que hay que poder ver.
      void completarRegistro(this.prisma, registroId, { resultado: minuta });
      if (minutaEnBlanco(minuta, contarPalabras(transcripcionConMarcas(partes)))) throw new Error('La IA devolvió la minuta en blanco');
      await this.prisma.meetingRecording.update({
        where: { id: g.id },
        data: { estado: 'LISTA', minuta: minuta as object, minutaAt: new Date(), error: null, ...this.gasto(uso) },
      });
      await this.cerrarReunion(meetingId, reunion, minuta);
    } catch (error) {
      const mensaje = (error as Error)?.message || String(error);
      this.logger.error(`reunión ${meetingId}: minuta intento ${intento}: ${mensaje}`);
      if (intento < 2) throw error;
      await this.prisma.meetingRecording.update({
        where: { id: g.id },
        data: { estado: 'ERROR', error: mensaje.slice(0, 500) },
      });
    } finally {
      await this.soltarCandado(g.id);
    }
  }

  /**
   * Con la minuta lista, la reunión queda realizada y llena lo que la IA dedujo (Adam, 23-10-2026:
   * «que se llene como título y como descripción… y todo el tema de los participantes»):
   * - la minuta en `notas` y la descripción en `agenda`, si estaban vacías;
   * - si seguía con el título genérico del botón de grabar («Junta de cierre»): el título y el tipo
   *   que sugiere la IA (una junta con un cliente no es el cierre semanal y no debe entrar a esa serie);
   * - quien conduce y las personas de NEXARA que tomaron parte quedan como asistentes presentes.
   * Los acuerdos no: esos se confirman a mano.
   */
  private async cerrarReunion(meetingId: number, r: { tipo: string; titulo: string }, minuta: Minuta) {
    const actual = await this.prisma.operationalMeeting.findUnique({
      where: { id: meetingId },
      select: { estado: true, notas: true, agenda: true, realizadaAt: true, facilitadorId: true },
    });
    if (!actual) return;
    const generico = Object.values(MEETING_DEFAULTS).some((d) => d.titulo === r.titulo);
    const tipo = generico && minuta.tipoSugerido && minuta.tipoSugerido !== r.tipo ? minuta.tipoSugerido : null;
    await this.prisma.operationalMeeting.update({
      where: { id: meetingId },
      data: {
        ...(actual.notas?.trim() ? {} : { notas: minutaTexto(minuta) }),
        ...(actual.agenda?.trim() || !minuta.descripcion ? {} : { agenda: minuta.descripcion }),
        ...(generico && minuta.tituloSugerido ? { titulo: minuta.tituloSugerido.slice(0, 200) } : {}),
        ...(tipo ? { tipo } : {}),
        ...(actual.estado === 'PROGRAMADA' ? { estado: 'REALIZADA', realizadaAt: actual.realizadaAt ?? new Date() } : {}),
      },
    });
    const presentes = [
      ...new Set(
        [
          // En una junta con gente de fuera, la cuenta que grabó solo cuenta como presente si la minuta la reconoció.
          minuta.organizaciones?.length && minuta.participantes?.some((p) => p.persona) ? null : actual.facilitadorId,
          ...(minuta.participantes ?? []).map((p) => p.persona?.id),
        ].filter((id): id is number => typeof id === 'number'),
      ),
    ];
    if (presentes.length) {
      await this.prisma.meetingAttendee.createMany({
        data: presentes.map((userId) => ({ meetingId, userId, asistio: true })),
        skipDuplicates: true,
      });
      await this.prisma.meetingAttendee.updateMany({ where: { meetingId, userId: { in: presentes } }, data: { asistio: true } });
    }
  }

  // ── Texto pegado ───────────────────────────────────────────────────────

  /** Transcripción o notas pegadas: mismo camino que una grabación, sin audio. */
  async desdeTexto(meetingId: number, textoRaw: unknown, companyId: number | null) {
    const tenantId = requireCompanyId(companyId);
    const texto = String(textoRaw ?? '').trim();
    if (contarPalabras(texto) < 15) throw new BadRequestException('Pega la transcripción o las notas de la reunión.');
    if (texto.length > MAX_TEXTO_PEGADO) throw new BadRequestException('El texto es demasiado largo (más de 4 horas de junta).');
    await this.reunion(meetingId, tenantId);
    const existente = await this.grabacionDe(meetingId);
    if (existente) {
      const partes = await this.prisma.meetingRecordingPart.count({ where: { recordingId: existente.id } });
      if (partes) throw new ConflictException('Esta reunión ya tiene grabación: bórrala antes de pegar otro texto.');
      await this.prisma.meetingRecording.delete({ where: { id: existente.id } });
    }
    const trozos = partirTexto(texto);
    await this.prisma.meetingRecording.create({
      data: {
        meetingId,
        companyId: tenantId,
        estado: 'GRABANDO',
        partes: {
          create: trozos.map((t, i) => ({ parte: i + 1, estado: 'LISTA', texto: t, palabras: contarPalabras(t), transcritaAt: new Date() })),
        },
      },
    });
    return this.concluir(meetingId, companyId);
  }

  // ── Leer ───────────────────────────────────────────────────────────────

  /**
   * Estado de la grabación. `notasDesde` manda solo las notas nuevas; `textoDesde` (si viene) agrega
   * el texto de whisper de las partes ya transcritas después de esa: la pantalla de grabación
   * sustituye con él la vista previa del navegador.
   */
  async estado(meetingId: number, companyId: number | null, notasDesde = 0, textoDesde: number | null = null) {
    const tenantId = requireCompanyId(companyId);
    await this.reunion(meetingId, tenantId);
    const disponible = Boolean(this.transcriptor.url());
    const g = await this.grabacionDe(meetingId);
    if (!g) return { disponible, existe: false as const };
    const partes = await this.prisma.meetingRecordingPart.findMany({
      where: { recordingId: g.id },
      select: { parte: true, estado: true, duracionMs: true, palabras: true },
    });
    const notas = (g.notas as unknown as NotasGuardadas[]) ?? [];
    const desde = Math.max(0, Math.min(Number(notasDesde) || 0, notas.length));
    const textos =
      textoDesde == null
        ? undefined
        : await this.prisma.meetingRecordingPart.findMany({
            where: { recordingId: g.id, estado: 'LISTA', parte: { gt: Math.max(0, textoDesde) } },
            select: { parte: true, inicioMs: true, duracionMs: true, texto: true },
            orderBy: { parte: 'asc' },
            take: 60,
          });
    return {
      ...(textos ? { textos: textos.map((t) => ({ ...t, texto: t.texto ?? '' })) } : {}),
      disponible,
      existe: true as const,
      estado: g.estado,
      iniciadaAt: g.iniciadaAt,
      concluidaAt: g.concluidaAt,
      ...resumirPartes(partes),
      totalNotas: notas.length,
      notasDesde: desde,
      notas: notas.slice(desde),
      minuta: g.minuta as unknown as Minuta | null,
      minutaAt: g.minutaAt,
      error: g.error,
      usdIa: Number(g.usdIa.toFixed(4)),
      acuerdosConfirmadosAt: g.acuerdosConfirmadosAt,
      ...(await this.aprobacionDe(g)),
    };
  }

  /** Entre «Aprobar» y el reparto la minuta no se toca: primero se deshace. */
  private exigirSinReparto(g: { repartirAt: Date | null; acuerdosConfirmadosAt: Date | null }) {
    if (g.repartirAt && !g.acuerdosConfirmadosAt) throw new ConflictException('Se está repartiendo: deshaz la aprobación para corregirla.');
  }

  /** Quién la aprobó, cuándo se reparte (si aún se puede deshacer) y cómo salió el reparto. */
  private async aprobacionDe(g: { repartirAt: Date | null; aprobadaPorId: number | null; acuerdosConfirmadosAt: Date | null; reparto: unknown }) {
    const quien = g.aprobadaPorId ? await this.prisma.user.findUnique({ where: { id: g.aprobadaPorId }, select: { id: true, nombre: true } }) : null;
    const reparto = (g.reparto ?? null) as Reparto | null;
    return {
      repartirAt: g.acuerdosConfirmadosAt ? null : g.repartirAt,
      aprobadaPor: quien,
      reparto: reparto
        ? {
            correo: reparto.correo,
            resultado: reparto.resultado ?? null,
            // El servidor se reinició a la mitad: puede faltar un acuerdo o una actividad.
            incompleto: Boolean(!reparto.resultado && g.acuerdosConfirmadosAt && Date.now() - g.acuerdosConfirmadosAt.getTime() > 2 * 60_000),
          }
        : null,
    };
  }

  /**
   * La minuta para quien puede ver la reunión y no la conduce: solo leer, sin transcripción, notas ni gasto de IA. Es
   * lo mismo que ya baja en PDF.
   */
  async minutaParaLeer(meetingId: number, companyId: number | null) {
    const tenantId = requireCompanyId(companyId);
    await this.reunion(meetingId, tenantId);
    const g = await this.grabacionDe(meetingId);
    if (!g) return { existe: false as const };
    const partes = await this.prisma.meetingRecordingPart.aggregate({ where: { recordingId: g.id }, _sum: { duracionMs: true } });
    const { aprobadaPor } = await this.aprobacionDe(g);
    return {
      existe: true as const,
      estado: g.estado,
      duracionMs: partes._sum.duracionMs ?? 0,
      minuta: g.estado === 'LISTA' ? (g.minuta as unknown as Minuta | null) : null,
      minutaAt: g.minutaAt,
      acuerdosConfirmadosAt: g.acuerdosConfirmadosAt,
      aprobadaPor,
    };
  }

  async transcripcion(meetingId: number, companyId: number | null) {
    const tenantId = requireCompanyId(companyId);
    await this.reunion(meetingId, tenantId);
    const g = await this.grabacionDe(meetingId);
    if (!g) return { texto: '' };
    return { texto: transcripcionConMarcas(await this.todasLasPartes(g.id)) };
  }

  /** Borra audio, texto, notas y minuta de la grabación (el acta y los acuerdos guardados se quedan). */
  async borrar(meetingId: number, companyId: number | null) {
    const tenantId = requireCompanyId(companyId);
    await this.reunion(meetingId, tenantId);
    await this.prisma.meetingRecording.deleteMany({ where: { meetingId } });
    await fs.rm(this.carpeta(tenantId, meetingId), { recursive: true, force: true });
    // Borrar la grabación borra también la copia de lo que la IA escribió con ella.
    await this.registro?.borrarContenidoDe(tenantId, ENTIDAD_REUNION, meetingId);
    return { ok: true };
  }

  // ── Después de la minuta ───────────────────────────────────────────────

  /** Guarda los acuerdos que la persona dejó marcados (y sus actividades). Nada se crea solo. */
  async confirmarAcuerdos(meetingId: number, lista: AcuerdoConfirmado[], userId: number | null, companyId: number | null) {
    const tenantId = requireCompanyId(companyId);
    await this.reunion(meetingId, tenantId);
    if (!Array.isArray(lista)) throw new BadRequestException('Lista de acuerdos inválida.');
    // Se aparta antes de guardar: con doble toque los acuerdos (y sus actividades) salían dos veces.
    const { count } = await this.prisma.meetingRecording.updateMany({
      where: { meetingId, acuerdosConfirmadosAt: null, repartirAt: null },
      data: { acuerdosConfirmadosAt: new Date(), aprobadaPorId: userId },
    });
    if (!count) throw new ConflictException(YA_APROBADA);
    return this.guardarAcuerdos(meetingId, lista, userId, tenantId);
  }

  private async guardarAcuerdos(meetingId: number, lista: AcuerdoConfirmado[], userId: number | null, tenantId: number) {
    void this.registro?.minutaAprobada(tenantId, meetingId, lista, userId);
    let guardados = 0;
    let actividades = 0;
    const errores: string[] = [];
    for (const a of lista.slice(0, MAX_ACUERDOS)) {
      try {
        const r = (await this.meetings.addAgreement(
          meetingId,
          {
            tipo: a.tipo,
            descripcion: a.descripcion,
            responsableId: a.responsableId ?? null,
            fechaCompromiso: a.fechaCompromiso ?? null,
            crearActividad: Boolean(a.crearActividad),
            prioridad: a.prioridad,
          },
          tenantId,
          userId,
        )) as { activity?: { id: number } | null; avisoActividad?: string };
        guardados++;
        if (r.activity?.id && a.crearActividad) actividades++;
        if (r.avisoActividad) errores.push(`${a.descripcion}: ${r.avisoActividad}`);
      } catch (e) {
        errores.push(`${String(a?.descripcion ?? '').slice(0, 80)}: ${(e as Error)?.message}`);
      }
    }
    return { guardados, actividades, errores };
  }

  /**
   * «Aprobar y repartir»: deja escrito qué se va a repartir y lo hace 10 segundos después, así que se puede deshacer.
   * La cuenta la lleva el servidor: cerrar la página no pierde lo aprobado ni lo reparte dos veces.
   */
  async aprobar(meetingId: number, cuerpo: { acuerdos?: unknown; correo?: unknown }, userId: number | null, companyId: number | null) {
    const tenantId = requireCompanyId(companyId);
    await this.reunion(meetingId, tenantId);
    const g = await this.grabacionDe(meetingId);
    if (!g || g.estado !== 'LISTA' || g.minuta == null) throw new BadRequestException('Esta reunión todavía no tiene minuta.');
    if (g.acuerdosConfirmadosAt || g.repartirAt) throw new ConflictException(YA_APROBADA);
    const acuerdos = this.leerAcuerdos(cuerpo?.acuerdos);
    await this.meetings.exigirPersonas(acuerdos.map((a) => a.responsableId).filter((id): id is number => Boolean(id)), tenantId);
    const reparto: Reparto = { acuerdos, correo: cuerpo?.correo !== false };
    const repartirAt = new Date(Date.now() + DESHACER_MS);
    const { count } = await this.prisma.meetingRecording.updateMany({
      where: { id: g.id, acuerdosConfirmadosAt: null, repartirAt: null },
      data: { repartirAt, reparto: reparto as object, aprobadaPorId: userId },
    });
    if (!count) throw new ConflictException(YA_APROBADA);
    await this.jobs.enqueue(REPARTIR, { companyId: tenantId, meetingId }, { delayMs: DESHACER_MS + 200, maxAttempts: 2, jobId: `repartir-${meetingId}-${Date.now()}` });
    return this.estado(meetingId, companyId);
  }

  /** «Deshacer», mientras no se haya repartido. */
  async deshacerAprobacion(meetingId: number, companyId: number | null) {
    const tenantId = requireCompanyId(companyId);
    await this.reunion(meetingId, tenantId);
    const { count } = await this.prisma.meetingRecording.updateMany({
      where: { meetingId, acuerdosConfirmadosAt: null, repartirAt: { not: null } },
      data: { repartirAt: null, reparto: Prisma.DbNull, aprobadaPorId: null },
    });
    // Sin nada que deshacer (segundo toque) se devuelve cómo está; repartida, ya no se puede.
    if (!count && (await this.grabacionDe(meetingId))?.acuerdosConfirmadosAt) {
      throw new ConflictException('Ya se repartió. Los acuerdos se corrigen uno por uno.');
    }
    return this.estado(meetingId, companyId);
  }

  private leerAcuerdos(entrada: unknown): AcuerdoConfirmado[] {
    if (entrada == null) return [];
    if (!Array.isArray(entrada)) throw new BadRequestException('Lista de acuerdos inválida.');
    if (entrada.length > MAX_ACUERDOS) throw new BadRequestException(`Son demasiados acuerdos: caben ${MAX_ACUERDOS}.`);
    return entrada.map((a: AcuerdoConfirmado) => {
      const descripcion = String(a?.descripcion ?? '').trim();
      const tipo = (a?.tipo ?? 'ACUERDO') as AgreementKind;
      if (!(AGREEMENT_KINDS as readonly string[]).includes(tipo)) throw new BadRequestException('Tipo de acuerdo inválido.');
      if (!descripcion) throw new BadRequestException('Hay un acuerdo sin texto.');
      const responsableId = Number(a.responsableId) || null;
      if (agreementRequiresOwner(tipo) && !responsableId) {
        throw new BadRequestException(`Falta a quién le toca «${descripcion.slice(0, 80)}».`);
      }
      const fechaCompromiso = a.fechaCompromiso ? String(a.fechaCompromiso).slice(0, 10) : null;
      if (fechaCompromiso && Number.isNaN(Date.parse(`${fechaCompromiso}T00:00:00Z`))) throw new BadRequestException('Fecha compromiso inválida.');
      return { tipo, descripcion, responsableId, fechaCompromiso, prioridad: a.prioridad, crearActividad: Boolean(a.crearActividad) };
    });
  }

  /** Trabajo de la cola: reparte lo aprobado. Se aparta con un solo UPDATE, así que nunca sale dos veces. */
  async repartir(companyId: number, meetingId: number) {
    const g = await this.grabacionDe(meetingId);
    if (!g?.repartirAt || g.acuerdosConfirmadosAt) return;
    if (g.repartirAt.getTime() > Date.now() + 500) return; // se deshizo y se volvió a aprobar: le toca a otro trabajo
    const { count } = await this.prisma.meetingRecording.updateMany({
      where: { id: g.id, acuerdosConfirmadosAt: null, repartirAt: g.repartirAt },
      data: { acuerdosConfirmadosAt: new Date() },
    });
    if (count !== 1) return;
    const reparto = (g.reparto ?? { acuerdos: [], correo: false }) as unknown as Reparto;
    await runWithTenantAsync({ companyId, bypass: false, userId: g.aprobadaPorId }, async () => {
      const { guardados, actividades, errores } = await this.guardarAcuerdos(meetingId, reparto.acuerdos ?? [], g.aprobadaPorId, companyId);
      let enviados = 0;
      if (reparto.correo) {
        try {
          enviados = (await this.enviar(meetingId, companyId)).enviados;
        } catch (e) {
          errores.push(`Correo: ${(e as Error)?.message}`);
        }
      }
      const resultado = { guardados, actividades, enviados, errores };
      if (errores.length) this.logger.warn(`reunión ${meetingId}: reparto con pendientes: ${errores.join('; ').slice(0, 400)}`);
      await this.prisma.meetingRecording.update({ where: { id: g.id }, data: { reparto: { ...reparto, resultado } as object } });
      await this.meetings.avisarMinuta(meetingId, companyId, g.aprobadaPorId);
    });
  }

  /** Lo aprobado que se quedó sin repartir (la cola se reinició en esos 10 segundos). */
  @Cron('* * * * *', { name: 'reuniones:repartir' })
  async repartirPendientes() {
    await runScheduledJob('reuniones:repartir', this.logger, async () => {
      const filas = await this.prisma.meetingRecording.findMany({
        where: { acuerdosConfirmadosAt: null, repartirAt: { lt: new Date(Date.now() - 30_000) } },
        select: { companyId: true, meetingId: true },
        take: 50,
      });
      for (const f of filas) await this.repartir(f.companyId, f.meetingId);
    });
  }

  /** Lo que necesita el PDF de la minuta, o null si la reunión no tiene minuta. */
  async datosPdf(meetingId: number, companyId: number | null): Promise<MinutaPdfPayload | null> {
    const tenantId = requireCompanyId(companyId);
    const g = await this.grabacionDe(meetingId);
    if (!g?.minuta) return null;
    const r = await this.prisma.operationalMeeting.findFirst({
      where: { id: meetingId, ...companyWhere(tenantId) },
      select: {
        id: true,
        tipo: true,
        titulo: true,
        fecha: true,
        horaInicio: true,
        facilitador: { select: { nombre: true, avatarUrl: true } },
        asistentes: { select: { asistio: true, user: { select: { nombre: true, avatarUrl: true } } }, orderBy: { id: 'asc' } },
        invitadosExternos: true,
      },
    });
    if (!r) return null;
    const partes = await this.todasLasPartes(g.id);
    return {
      ...r,
      invitadosExternos: leerInvitados(r.invitadosExternos),
      minuta: g.minuta as unknown as Minuta,
      duracionMs: resumirPartes(partes.map((p) => ({ ...p, palabras: 0 }))).duracionMs,
      iniciadaAt: g.iniciadaAt,
    };
  }

  /**
   * PDF de la minuta. Con `asunto`, solo la parte de esa empresa o proyecto (una junta que pasó de ARTA a
   * ACROBAT da un PDF por cada uno); un asunto que no está en la minuta responde como si no hubiera minuta.
   */
  async pdf(meetingId: number, companyId: number | null, asunto?: string | null) {
    const datos = await this.datosPdf(meetingId, companyId);
    if (!datos) return null;
    const nombre = nombreArchivoActa(datos).replace(/^acta-/, 'minuta-');
    if (!asunto?.trim()) return { pdf: await generarMinutaPdf(datos), nombre };
    const parte = minutaDeAsunto(datos.minuta, asunto.trim());
    if (!parte) return null;
    const sufijo = asunto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);
    return { pdf: await generarMinutaPdf({ ...datos, minuta: parte }), nombre: nombre.replace(/\.pdf$/, `-${sufijo || 'asunto'}.pdf`) };
  }

  /** Manda el PDF de la minuta a los convocados que tienen correo. */
  async enviar(meetingId: number, companyId: number | null) {
    const tenantId = requireCompanyId(companyId);
    const archivo = await this.pdf(meetingId, tenantId);
    if (!archivo) throw new BadRequestException('Esta reunión todavía no tiene minuta.');
    const r = await this.prisma.operationalMeeting.findFirst({
      where: { id: meetingId, ...companyWhere(tenantId) },
      select: { titulo: true, fecha: true, asistentes: { select: { user: { select: { email: true } } } } },
    });
    const correos = [...new Set((r?.asistentes ?? []).map((a) => a.user?.email?.trim()).filter((c): c is string => Boolean(c)))];
    if (!correos.length) throw new BadRequestException('Ningún convocado tiene correo registrado: agrega asistentes a la reunión.');
    // La fecha de la reunión es un día, no un instante: se lee en UTC para que no se recorra.
    const fecha = (opciones: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat('es-MX', { ...opciones, timeZone: 'UTC' }).format(r!.fecha);
    const cuerpo = [
      saludo(),
      parrafo(
        `Adjuntamos la minuta de la reunión <strong>${escaparHtml(r!.titulo)}</strong> del ${fecha({ day: 'numeric', month: 'long', year: 'numeric' })}, con el resumen, los temas tratados y los acuerdos.`,
      ),
    ].join('\n');
    const ok = await this.email.send({
      to: correos,
      subject: `[NEXARA] Minuta: ${r!.titulo} (${fecha({ day: 'numeric', month: 'short', year: 'numeric' })})`,
      html: correoNexara({ etiqueta: 'Minuta de reunión', cuerpo, pie: 'Enviado desde Reuniones, en NEXARA.' }),
      text: aTextoPlano(cuerpo),
      attachments: [{ filename: archivo.nombre, content: archivo.pdf, contentType: 'application/pdf' }],
    });
    if (!ok) throw new ServiceUnavailableException('No se pudo enviar el correo: intenta de nuevo más tarde.');
    return { enviados: correos.length };
  }
}

function mimeDe(ext: string): string {
  if (ext === 'm4a') return 'audio/mp4';
  if (ext === 'mp3') return 'audio/mpeg';
  return `audio/${ext}`;
}
