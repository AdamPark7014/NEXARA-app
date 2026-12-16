import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { NotificationsService } from '../../../notifications/notifications.service.js';
import { ROLES } from '../../../common/rbac/roles.v2.js';
import { PLATFORM_DEVELOPER_EMAIL, isDeveloperSuperAdminEmail } from '../../../common/platform-accounts.js';
import { isChainTopAuthority } from '../../../activities/activity-superiors.js';
import { withTenantBypassAsync } from '../../../common/tenant/tenant-context.js';
import { WORKDAY_TIMEZONE, addDaysToKey, parseWorkDate, parseWorkDateEnd, workDateKey } from '../../../common/time/workday.js';
import type { ControlProtegido } from './controles-protegidos.js';
import { esSeguimiento, minutoDicho, type ReporteDetectado, type TemaSoporte } from './soporte-intencion.js';
import { aHora, dictaminar, type Intento, type Rastro, type Rechazo, type Registro } from './soporte-dictamen.js';
import { casoParaClaude, type EvidenciaCaso } from './soporte-caso.js';

type Quien = { id: number; nombre?: string | null; email?: string | null; roleKey?: string | null; isSuperAdmin?: boolean };

export type RespuestaSoporte = { texto: string; veredicto: string; casoId: number | null; avisado: boolean };

/** Primer tramo de la ruta (`entityType` de la bitácora de mutaciones) de cada parte de la plataforma. */
const TIPOS_DE_BITACORA: Record<TemaSoporte, string[] | null> = {
  asistencia: ['attendance', 'lunch-breaks'],
  evidencia: ['evidences', 'activity-evidence', 'activities'],
  actividad: ['activities'],
  viaticos: ['viatics', 'gestion-viaticos', 'expenses'],
  cotizacion: ['cotizaciones', 'smart-quote'],
  app: null,
  otro: null,
};
const PARTE: Record<TemaSoporte, string> = {
  asistencia: 'asistencia',
  evidencia: 'evidencias',
  actividad: 'actividades',
  viaticos: 'viáticos',
  cotizacion: 'cotizaciones',
  app: 'la plataforma',
  otro: 'la plataforma',
};
const LIGA: Partial<Record<TemaSoporte, string>> = {
  asistencia: '/erp/asistencias',
  evidencia: '/erp/actividades',
  actividad: '/erp/actividades',
  viaticos: '/erp/viaticos',
  cotizacion: '/erp/cotizaciones',
};

const ACEPTADAS = ['POST_OK', 'PUT_OK', 'PATCH_OK', 'DELETE_OK'];
const RECHAZADAS = ['POST_FAIL', 'PUT_FAIL', 'PATCH_FAIL', 'DELETE_FAIL'];
const ORIGEN: Record<string, string> = { ANDROID: 'la app de Android', IOS: 'la app de iPhone', WEB: 'la plataforma web' };
const GUARDADO: Record<string, string> = { POST: 'Alta guardada', PUT: 'Cambio guardado', PATCH: 'Cambio guardado', DELETE: 'Baja guardada' };

/** El mismo reporte repetido en estos minutos actualiza el caso en vez de abrir otro. */
const MINUTOS_MISMO_CASO = 10;
/** «Dime a qué hora y desde qué teléfono»: la respuesta cuenta como seguimiento durante este rato. */
const MINUTOS_SEGUIMIENTO = 30;
const ESTADOS = ['nuevo', 'atendido', 'descartado'] as const;

const formatoHora = new Intl.DateTimeFormat('es-MX', { timeZone: WORKDAY_TIMEZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const formatoFecha = new Intl.DateTimeFormat('es-MX', { timeZone: WORKDAY_TIMEZONE, day: '2-digit', month: '2-digit', year: 'numeric' });
const hora = (d: Date) => formatoHora.format(d);
const minutoDelDia = (d: Date) => {
  const [h, m] = hora(d).split(':').map(Number);
  return h * 60 + m;
};
const fechaHora = (d: Date) => `${formatoFecha.format(d).replace(/\//g, '-')} ${hora(d)}`;
const texto = (v: unknown, largo: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, largo) : null);

/**
 * Soporte del Asistente NEXARA (Adam, 16-12-2026, tarjeta «Avisarme y mi Claude corrige»): cuando alguien dice que
 * algo le falló, se comprueba contra lo que el servidor guardó de ESA persona ESE día, se le contesta con eso y el
 * caso queda en la bandeja de quien administra la plataforma. Si es o puede ser una falla real, además se le avisa.
 * Las sugerencias se guardan igual; las que piden quitar un control se contestan con su porqué y no se pasan.
 * Ninguna IA participa ni se cambia código desde aquí. Toda consulta lleva la empresa y la persona de la sesión.
 */
@Injectable()
export class SoporteService {
  private readonly logger = new Logger('AsistenteSoporte');

  constructor(
    private readonly prisma: PrismaService,
    private readonly avisos: NotificationsService,
  ) {}

  // ─────────────────────────── reporte de falla ───────────────────────────

  async reporte(quien: Quien, companyId: number, pregunta: string, reporte: ReporteDetectado, ahora = new Date()): Promise<RespuestaSoporte> {
    const dia = addDaysToKey(workDateKey(ahora), -reporte.diasAtras);
    const rastro = await this.rastro(quien, companyId, reporte, dia, ahora);
    const dictamen = dictaminar(reporte, rastro, hora, minutoDelDia);
    const evidencia = this.evidencia(dia, rastro);
    const datos = { tema: reporte.tema, veredicto: dictamen.veredicto, texto: pregunta.slice(0, 4000), respuesta: dictamen.texto, resumen: dictamen.resumen.slice(0, 500), evidencia };

    const previo = await this.prisma.soporteCaso.findFirst({
      where: { companyId, userId: quien.id, tipo: 'falla', tema: reporte.tema, veredicto: dictamen.veredicto, estado: 'nuevo', createdAt: { gte: new Date(ahora.getTime() - MINUTOS_MISMO_CASO * 60_000) } },
      orderBy: { id: 'desc' },
      select: { id: true, avisado: true },
    });
    const yaAvisado = Boolean(previo?.avisado);
    const caso = previo
      ? await this.prisma.soporteCaso.update({ where: { id: previo.id }, data: datos, select: { id: true } })
      : await this.prisma.soporteCaso.create({ data: { companyId, userId: quien.id, tipo: 'falla', ...datos, avisado: false }, select: { id: true } });
    const casoId = previo?.id ?? caso.id;

    let avisado = yaAvisado;
    if (dictamen.avisar && !yaAvisado) {
      avisado = await this.avisar(quien, companyId, casoId, `Falla en ${PARTE[reporte.tema]}`, dictamen.resumen);
      if (avisado) await this.prisma.soporteCaso.update({ where: { id: casoId }, data: { avisado: true }, select: { id: true } });
    }
    return { texto: dictamen.texto, veredicto: dictamen.veredicto, casoId, avisado };
  }

  /** Lo que el servidor guardó de esa persona ese día en esa parte de la plataforma. */
  private async rastro(quien: Quien, companyId: number, reporte: ReporteDetectado, dia: string, ahora: Date): Promise<Rastro> {
    const rango = { gte: parseWorkDate(dia), lte: parseWorkDateEnd(dia) };
    const tipos = TIPOS_DE_BITACORA[reporte.tema];
    // La bitácora de peticiones (POST_OK, POST_FAIL…) se guarda sin empresa, así que el filtro automático por empresa
    // la escondería y un rechazo del servidor saldría como «no llegó ningún intento». Se lee sin ese filtro y se acota
    // aquí: lo de esta persona, y de los demás solo quien pertenece a esta empresa.
    const deEstaEmpresa = [{ companyId }, { companyId: null }];
    const [bitacora, deTodos] = await withTenantBypassAsync(async () => {
      return await Promise.all([
        this.prisma.auditLog.findMany({
          // Sin parte concreta («la app se trabó») solo interesa lo que el servidor rechazó.
          where: { userId: quien.id, OR: deEstaEmpresa, createdAt: rango, action: { in: tipos ? [...ACEPTADAS, ...RECHAZADAS] : RECHAZADAS }, ...(tipos ? { entityType: { in: tipos } } : {}) },
          orderBy: { createdAt: 'asc' },
          take: 200,
          select: { createdAt: true, action: true, changes: true },
        }),
        this.prisma.auditLog.findMany({
          where: {
            userId: { not: quien.id },
            user: { companyMemberships: { some: { companyId } } },
            OR: deEstaEmpresa,
            createdAt: rango,
            action: { in: RECHAZADAS },
            ...(tipos ? { entityType: { in: tipos } } : {}),
          },
          orderBy: { createdAt: 'desc' },
          take: 500,
          select: { userId: true, changes: true },
        }),
      ]);
    });
    const [registros, rechazos, otros] = await Promise.all([
      this.registros(quien, companyId, reporte, dia, rango),
      reporte.tema === 'asistencia'
        ? this.prisma.attendanceRejection.findMany({
            where: { companyId, userId: quien.id, at: rango, ...(reporte.marca ? { type: reporte.marca } : {}) },
            orderBy: { at: 'asc' },
            take: 20,
            select: { at: true, motivo: true, detalle: true },
          })
        : Promise.resolve([]),
      this.prisma.soporteCaso.findMany({
        where: { companyId, tipo: 'falla', tema: reporte.tema, userId: { not: quien.id }, veredicto: { not: 'rechazado' }, createdAt: { gte: new Date(ahora.getTime() - 24 * 3_600_000) } },
        distinct: ['userId'],
        take: 50,
        select: { userId: true },
      }),
    ]);

    const deLaParte = (ruta: string) => (reporte.tema === 'evidencia' ? /evidenc/i.test(ruta) : reporte.tema === 'actividad' ? !/evidenc/i.test(ruta) : true);
    const intentos: Intento[] = [];
    for (const fila of bitacora) {
      const c = (fila.changes ?? {}) as Record<string, unknown>;
      const ruta = texto(c.path, 200) ?? '';
      if (!ruta || !deLaParte(ruta)) continue;
      intentos.push({
        at: fila.createdAt,
        ruta,
        metodo: texto(c.method, 10) ?? fila.action.split('_')[0],
        ok: ACEPTADAS.includes(fila.action),
        httpStatus: Number.isFinite(Number(c.httpStatus)) && Number(c.httpStatus) > 0 ? Number(c.httpStatus) : null,
        codigo: texto(c.codigo, 60),
        mensaje: texto(c.error, 300),
        interno: texto(c.interno, 300),
      });
    }

    // Donde no hay tabla propia que consultar, lo que el servidor aceptó es el registro.
    const propios =
      reporte.tema === 'asistencia' || reporte.tema === 'evidencia'
        ? registros
        : intentos
            .filter((i) => i.ok)
            .map<Registro>((i) => ({ at: i.at, texto: `${GUARDADO[i.metodo ?? ''] ?? 'Guardado'} en ${PARTE[reporte.tema]} (${i.ruta.replace(/^\/api\//, '')})`, liga: LIGA[reporte.tema] ?? null }));

    const errores = deTodos.filter((f) => {
      const c = (f.changes ?? {}) as Record<string, unknown>;
      return Number(c.httpStatus) >= 500 && deLaParte(texto(c.path, 200) ?? '');
    });
    return {
      registros: propios,
      intentos,
      rechazos: rechazos as Rechazo[],
      general: { errores: errores.length, personas: new Set(errores.map((f) => f.userId)).size },
      otrosReportes: otros.length,
    };
  }

  private async registros(quien: Quien, companyId: number, reporte: ReporteDetectado, dia: string, rango: { gte: Date; lte: Date }): Promise<Registro[]> {
    if (reporte.tema === 'asistencia') {
      const filas = await this.prisma.attendance.findMany({
        where: {
          companyId,
          userId: quien.id,
          ...(reporte.marca ? { type: reporte.marca } : {}),
          // `workDate` es una columna de fecha (medianoche UTC del día); las checadas sin ella se buscan por su hora.
          OR: [{ workDate: new Date(`${dia}T00:00:00.000Z`) }, { timestamp: rango }],
        },
        orderBy: { timestamp: 'asc' },
        take: 10,
        select: { type: true, timestamp: true, origen: true, offline: true, validacion: true, motivoValidacion: true, cierreAutomatico: true, registradaPorId: true },
      });
      return filas.map((f) => {
        const notas = [
          f.cierreAutomatico ? 'La puso el cierre automático del día.' : null,
          f.registradaPorId ? 'La registró alguien más por ti.' : null,
          f.offline ? 'Se envió después, cuando el teléfono tuvo conexión.' : null,
          f.validacion && f.validacion !== 'OK' ? `Está en revisión${f.motivoValidacion ? `: ${f.motivoValidacion}` : ''}.` : null,
        ].filter(Boolean);
        return {
          at: f.timestamp,
          texto: `${f.type === 'salida' ? 'Salida' : 'Entrada'} desde ${ORIGEN[String(f.origen ?? '').toUpperCase()] ?? 'la plataforma'}.`,
          nota: notas.length ? notas.join(' ') : null,
          liga: LIGA.asistencia,
        };
      });
    }
    if (reporte.tema === 'evidencia') {
      const filas = await this.prisma.activityEvidence.findMany({
        where: { companyId, userId: quien.id, updatedAt: rango },
        orderBy: { updatedAt: 'asc' },
        take: 10,
        select: {
          activityId: true,
          entryPhotoUploadedAt: true,
          evidencePhotos: true,
          evidencePhotosUploadedAt: true,
          serviceSheetUploadedAt: true,
          exitPhotoUploadedAt: true,
          reviewStatus: true,
          activity: { select: { titulo: true } },
        },
      });
      const enElDia = (d: Date | null) => Boolean(d && d >= rango.gte && d <= rango.lte);
      return filas.flatMap((f) => {
        const de = f.activity?.titulo ? ` de «${f.activity.titulo}»` : '';
        const nota = f.reviewStatus === 'REJECTED' ? 'Tu revisor la rechazó: revisa el motivo en la actividad.' : f.reviewStatus === 'APPROVED' ? 'Ya está aprobada.' : null;
        const pasos: Array<[Date | null, string]> = [
          [f.entryPhotoUploadedAt, `Foto de entrada${de}.`],
          [f.evidencePhotosUploadedAt, `${f.evidencePhotos?.length ?? 0} fotos de evidencia${de}.`],
          [f.serviceSheetUploadedAt, `Hoja de servicio${de}.`],
          [f.exitPhotoUploadedAt, `Foto de salida${de}.`],
        ];
        return pasos.filter(([d]) => enElDia(d)).map<Registro>(([d, t]) => ({ at: d as Date, texto: t, nota, liga: `/erp/actividades/${f.activityId}` }));
      });
    }
    return [];
  }

  /** Lo que se guarda del rastro: horas, rutas, estados y códigos. Nunca el cuerpo de una petición. */
  private evidencia(dia: string, r: Rastro): EvidenciaCaso {
    return {
      dia,
      registros: r.registros.slice(0, 20).map((x) => ({ hora: hora(x.at), texto: x.texto, nota: x.nota ?? null })),
      intentos: r.intentos.slice(-30).map((i) => ({ hora: hora(i.at), ruta: i.ruta, metodo: i.metodo ?? '', ok: i.ok, httpStatus: i.httpStatus, codigo: i.codigo, mensaje: i.mensaje, ...(i.interno ? { interno: i.interno } : {}) })),
      rechazos: r.rechazos.slice(-20).map((x) => ({ hora: hora(x.at), motivo: x.motivo, detalle: x.detalle })),
      general: r.general,
      otrosReportes: r.otrosReportes,
    };
  }

  // ─────────────────────────── seguimiento ───────────────────────────

  /**
   * La persona contesta «dime a qué hora y desde qué teléfono» (o insiste) sobre un reporte de hace minutos al que
   * el servidor no le halló rastro o que rechazó: se anota lo que agrega y entonces sí se avisa, para que alguien
   * revise su teléfono. `null` si no viene al caso.
   */
  async seguimiento(quien: Quien, companyId: number, pregunta: string, ahora = new Date()): Promise<RespuestaSoporte | null> {
    if (!esSeguimiento(pregunta)) return null;
    const caso = await this.prisma.soporteCaso.findFirst({
      where: { companyId, userId: quien.id, tipo: 'falla', estado: 'nuevo', veredicto: { in: ['sin-rastro', 'rechazado'] }, createdAt: { gte: new Date(ahora.getTime() - MINUTOS_SEGUIMIENTO * 60_000) } },
      orderBy: { id: 'desc' },
      select: { id: true, tema: true, veredicto: true, resumen: true, detalle: true, avisado: true },
    });
    if (!caso) return null;
    const detalle = [caso.detalle, pregunta.trim()].filter(Boolean).join('\n').slice(0, 2000);
    const minuto = minutoDicho(pregunta);
    const avisado = caso.avisado || (await this.avisar(quien, companyId, caso.id, `Insiste: ${PARTE[caso.tema as TemaSoporte] ?? 'la plataforma'}`, `${caso.resumen} La persona agregó: «${pregunta.trim().slice(0, 200)}»`));
    await this.prisma.soporteCaso.update({ where: { id: caso.id }, data: { insistio: true, detalle, avisado }, select: { id: true } });
    const dato = minuto != null ? `Anotado: dices que fue a las ${aHora(minuto)}.` : 'Anotado.';
    const conTuJefe = caso.tema === 'asistencia' ? ' o pide a tu jefe la corrección de asistencia' : '';
    const captura = 'Si tienes una captura de pantalla, guárdala: ayuda a encontrar la causa.';
    return {
      veredicto: caso.veredicto,
      casoId: caso.id,
      avisado,
      texto:
        caso.veredicto === 'rechazado'
          ? // El servidor sí lo recibió: lo que se revisa es la regla, no si llegó.
            `${dato} Dejé tu reporte con ese dato para que quien administra la plataforma revise si la regla se aplicó bien en tu caso.\n\nMientras lo revisan, corrige lo que te pidió el mensaje y vuelve a intentarlo${conTuJefe} para que no te afecte. ${captura}`
          : `${dato} Dejé tu reporte con ese dato para que quien administra la plataforma revise tu teléfono y el servidor.\n\nLos registros del servidor siguen sin mostrar ese intento, así que mientras lo revisan hazlo de nuevo${conTuJefe} para que no te afecte. ${captura}`,
    };
  }

  // ─────────────────────────── sugerencias ───────────────────────────

  async sugerencia(quien: Quien, companyId: number, pregunta: string, control: ControlProtegido | null): Promise<RespuestaSoporte> {
    const respuesta = control
      ? `Esa no la paso como mejora, y te digo por qué.\n\n${control.porque}\n\nSi lo que te estorba es otra cosa (que tarda, que falla en un sitio sin señal, que te pide algo dos veces), cuéntame qué pasa exactamente y eso sí lo reporto para que lo mejoren.`
      : 'Gracias, quedó anotada tu sugerencia tal como la escribiste, para quien administra la plataforma. Se revisa junto con las demás; si se aplica, lo vas a ver en la plataforma.\n\nSi tienes un ejemplo de cuándo te hizo falta, escríbemelo: ayuda a decidir.';
    const caso = await this.prisma.soporteCaso.create({
      data: {
        companyId,
        userId: quien.id,
        tipo: 'sugerencia',
        tema: 'otro',
        veredicto: control ? 'quita-control' : 'mejora',
        texto: pregunta.slice(0, 4000),
        respuesta,
        resumen: control ? `Pide quitar ${control.nombre}. Se le explicó por qué existe; no se pasa como mejora.` : 'Sugerencia del personal para valorar.',
        // Lo que pide quitar un control queda a la vista pero ya contestado: no es pendiente de nadie.
        estado: control ? 'descartado' : 'nuevo',
        avisado: false,
      },
      select: { id: true },
    });
    return { texto: respuesta, veredicto: control ? 'quita-control' : 'mejora', casoId: caso.id, avisado: false };
  }

  // ─────────────────────────── aviso ───────────────────────────

  /** Avisa a la cuenta de desarrollo. Si no existe o el aviso falla, el caso de todos modos queda en la bandeja. */
  private async avisar(quien: Quien, companyId: number, casoId: number, titulo: string, resumen: string): Promise<boolean> {
    try {
      const [desarrollo, nombre] = await Promise.all([
        this.prisma.user.findFirst({ where: { email: PLATFORM_DEVELOPER_EMAIL, isActive: true }, select: { id: true } }),
        this.nombreDe(quien),
      ]);
      if (!desarrollo) {
        this.logger.warn(`Sin cuenta activa ${PLATFORM_DEVELOPER_EMAIL}: el caso ${casoId} queda en la bandeja sin aviso`);
        return false;
      }
      await this.avisos.createNotification({
        userId: desarrollo.id,
        type: 'SOPORTE_CASO',
        category: 'soporte',
        title: titulo,
        message: `${nombre}: ${resumen}`.slice(0, 400),
        triggerUserId: quien.id,
        relatedEntityId: casoId,
        entityType: 'soporte_caso',
        relatedUrl: `/erp/chat/asistente?caso=${casoId}`,
        priority: 'high',
        companyId,
        dedupeSeconds: 0,
      });
      return true;
    } catch (e) {
      this.logger.warn(`No se pudo avisar del caso ${casoId}: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
      return false;
    }
  }

  /** La sesión no trae el nombre de la persona: se lee de su cuenta. */
  private async nombreDe(quien: Quien): Promise<string> {
    const dicho = quien.nombre?.trim();
    if (dicho) return dicho;
    const persona = await this.prisma.user.findUnique({ where: { id: quien.id }, select: { nombre: true } }).catch(() => null);
    return persona?.nombre?.trim() || 'Alguien del equipo';
  }

  // ─────────────────────────── bandeja ───────────────────────────

  /** Dirección y desarrollo: los casos llevan nombres y lo que cada quien reportó. */
  puedeVerBandeja(quien: Quien): boolean {
    const rol = String(quien.roleKey ?? '');
    return Boolean(quien.isSuperAdmin) || isDeveloperSuperAdminEmail(quien.email) || isChainTopAuthority(quien) || ([ROLES.CEO, ROLES.SUPER_ADMIN] as string[]).includes(rol);
  }

  private exigirBandeja(quien: Quien) {
    if (!this.puedeVerBandeja(quien)) throw new ForbiddenException('Los casos de soporte los ve dirección y quien administra la plataforma.');
  }

  /** Casos nuevos que esperan a alguien (para el contador de la pantalla). */
  nuevos(companyId: number): Promise<number> {
    return this.prisma.soporteCaso.count({ where: { companyId, estado: 'nuevo' } });
  }

  async bandeja(quien: Quien, companyId: number, filtros: { estado?: unknown; tipo?: unknown }) {
    this.exigirBandeja(quien);
    const estado = (ESTADOS as readonly string[]).includes(String(filtros.estado)) ? String(filtros.estado) : null;
    const tipo = filtros.tipo === 'falla' || filtros.tipo === 'sugerencia' ? filtros.tipo : null;
    const [filas, nuevos] = await Promise.all([
      this.prisma.soporteCaso.findMany({
        where: { companyId, ...(estado ? { estado } : {}), ...(tipo ? { tipo } : {}) },
        orderBy: [{ avisado: 'desc' }, { id: 'desc' }],
        take: 100,
        select: {
          id: true, tipo: true, tema: true, veredicto: true, texto: true, respuesta: true, resumen: true, evidencia: true, detalle: true,
          insistio: true, avisado: true, estado: true, nota: true, createdAt: true, atendidoAt: true,
          user: { select: { id: true, nombre: true, puesto: true } },
        },
      }),
      this.nuevos(companyId),
    ]);
    const casos = filas.map((f) => {
      const persona = { id: f.user?.id ?? 0, nombre: f.user?.nombre ?? 'Sin nombre', puesto: f.user?.puesto ?? null };
      const evidencia = (f.evidencia ?? null) as EvidenciaCaso | null;
      return {
        id: f.id, tipo: f.tipo, tema: f.tema, veredicto: f.veredicto, texto: f.texto, respuesta: f.respuesta, resumen: f.resumen, evidencia,
        detalle: f.detalle, insistio: f.insistio, avisado: f.avisado, estado: f.estado, nota: f.nota, createdAt: f.createdAt, atendidoAt: f.atendidoAt,
        persona,
        /** Lo que copia el botón «Copiar para Claude». */
        paraClaude: casoParaClaude({
          id: f.id, tipo: f.tipo === 'sugerencia' ? 'sugerencia' : 'falla', tema: f.tema, veredicto: f.veredicto, texto: f.texto, resumen: f.resumen,
          detalle: f.detalle, insistio: f.insistio, creado: fechaHora(f.createdAt), persona, evidencia,
        }),
      };
    });
    return { casos, nuevos };
  }

  async marcar(quien: Quien, companyId: number, id: number, body: { estado?: unknown; nota?: unknown }) {
    this.exigirBandeja(quien);
    const estado = String(body?.estado ?? '');
    if (!(ESTADOS as readonly string[]).includes(estado)) throw new BadRequestException('Estado no válido: usa nuevo, atendido o descartado.');
    const caso = await this.prisma.soporteCaso.findFirst({ where: { id, companyId }, select: { id: true } });
    if (!caso) throw new NotFoundException('Ese caso no existe.');
    const nota = texto(body?.nota, 1000);
    return this.prisma.soporteCaso.update({
      where: { id: caso.id },
      data: { estado, ...(body?.nota !== undefined ? { nota } : {}), atendidoPorId: estado === 'nuevo' ? null : quien.id, atendidoAt: estado === 'nuevo' ? null : new Date() },
      select: { id: true, estado: true, nota: true, atendidoAt: true },
    });
  }
}
