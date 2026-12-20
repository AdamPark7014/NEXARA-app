import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { UsersService } from '../../users/users.service.js';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { ClaudeService, type UsoClaude } from '../claude/claude.service.js';
import { ComplejidadService } from '../complejidad/complejidad.service.js';
import { ParametrosService } from '../../parametros/parametros.service.js';
import { TRAMO_MAX_FABRICA_M } from './elementos.js';
import {
  CONFIG_ASISTENTE,
  construirPropuestas,
  peticionAsistente,
  planDeSalida,
  tiposQueCrea,
  tiposQueRecibe,
  type CatalogosNexara,
  type PropuestaActividad,
  type SalidaIA,
} from './asistente-actividades.js';
import { nombresPropiosDe } from './nombres.js';
import { alcanceDeAsignarConIa, type AlcanceAsignarConIa } from './quien-asigna.js';
import { accionesParaMi, soloParaQuienEscribe, tiposParaMi } from './para-mi.js';
import { horarioDePersona } from '../../me/kpis-equipo.js';
import { resolveAccessScheduleKey } from '../../integra/access-schedule-defaults.js';
import { ESTATUS_CERRADOS } from '../../activities/rellenar-tiempos.js';
import { fechaLocalISO } from './asistente-actividades.js';
import type { Ausencia, CargaDia } from './disponibilidad.js';
import { ENTIDAD_PROPUESTA_IA, bloqueLecciones, correcciones, guardable, reporteAprendizaje, type ActividadCreada, type PropuestaGuardada, type ReporteAprendizaje } from './aprendizaje.js';

/** Las lecciones se recalculan a lo más cada 6 h por empresa: el bloque queda igual entre llamadas y la caché sirve. */
const VIGENCIA_LECCIONES_MS = 6 * 60 * 60_000;
const DIAS_LECCIONES = 60;

/** Actividades recientes de las que se toman los nombres ya usados («Toks») y quién hace qué. */
const ACTIVIDADES_PARA_NOMBRES = 400;

/** Días hacia adelante de los que se leen permisos y carga. */
const VENTANA_DIAS = 21;

/** Lo que lee quien ya puede usar «Asignar con IA» cuando la IA no está: qué hacer en su lugar. */
export const MENSAJE_ASIGNAR_SIN_IA = '«Asignar con IA» no está disponible por ahora: usa «＋ Asignar» en Mi equipo.';

export type RespuestaAsistente = {
  propuestas: PropuestaActividad[];
  aclaracion: string | null;
  uso: UsoClaude;
  /** Solo cuando la propuesta es para quien escribe (fila 3.17): quién es y a qué hora entra, para la tarjeta. */
  yo?: { id: number; nombre: string; email: string | null; horaEntrada: string | null };
  /**
   * Clientes y proyectos activos para que la tarjeta pueda cambiar el tipo (un servicio pide
   * cliente; una obra, proyecto) sin otra llamada. No van a la IA: no cuestan tokens.
   */
  opciones: {
    clientes: Array<{ id: number; nombre: string }>;
    proyectos: Array<{ id: number; nombre: string; clientId: number }>;
    /** Sucursales activas: el lugar de la tarjeta se elige de aquí o se escribe. */
    sucursales: Array<{
      id: number;
      nombre: string;
      clientId: number;
      branchNumber: string | null;
      city: string | null;
      state: string | null;
      address: string | null;
    }>;
  };
};

/** Interpreta instrucciones en lenguaje natural y propone actividades (no crea nada). */
@Injectable()
export class AsistenteActividadesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly claude: ClaudeService,
    private readonly complejidad: ComplejidadService,
    @Optional() private readonly parametros?: ParametrosService,
  ) {}

  private readonly leccionesPorEmpresa = new Map<number, { hasta: number; texto: string }>();

  /** Lo que la empresa corrigió a las propuestas en los últimos 60 días, listo para el prompt. Nunca tumba la llamada. */
  private async lecciones(tenantId: number): Promise<string> {
    const guardado = this.leccionesPorEmpresa.get(tenantId);
    if (guardado && guardado.hasta > Date.now()) return guardado.texto;
    let texto = '';
    try {
      const { lotes, porUsuario } = await this.propuestasYCreadas(tenantId, DIAS_LECCIONES);
      const lista = correcciones(lotes, porUsuario);
      const ids = [...new Set(lista.map((c) => c.creada.responsableId).filter((x): x is number => x != null))];
      const personas = ids.length
        ? await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true } })
        : [];
      texto = bloqueLecciones(lista, new Map(personas.map((p) => [p.id, p.nombre ?? ''] as [number, string]).filter(([, n]) => n)));
    } catch {
      texto = guardado?.texto ?? '';
    }
    this.leccionesPorEmpresa.set(tenantId, { hasta: Date.now() + VIGENCIA_LECCIONES_MS, texto });
    return texto;
  }

  /** Para su equipo, solo para sí (quien no tiene gente a cargo; fila 3.17) o nada (`quien-asigna.ts`). */
  alcance(user: Parameters<typeof alcanceDeAsignarConIa>[1]): Promise<AlcanceAsignarConIa> {
    return alcanceDeAsignarConIa(this.prisma, user);
  }

  /**
   * ¿Hay IA ahora? Si no, trae el motivo y una frase para la pantalla: la web ya no esconde el panel en silencio. Los
   * campos `motivo` y `mensaje` son nuevos y opcionales (una web vieja solo lee `disponible`).
   */
  estado(): { disponible: boolean; modelo: string; motivo?: 'ia_no_disponible'; mensaje?: string } {
    const disponible = this.claude.disponible();
    return {
      disponible,
      modelo: process.env.ANTHROPIC_ASSISTANT_MODEL || CONFIG_ASISTENTE.modelo,
      ...(disponible ? {} : { motivo: 'ia_no_disponible' as const, mensaje: MENSAJE_ASIGNAR_SIN_IA }),
    };
  }

  /**
   * `soloParaMi`: quien no tiene gente a cargo se autoasigna. La única persona del catálogo es quien escribe y toda
   * propuesta sale a su nombre (`para-mi.ts`); el prompt y la interpretación son los mismos.
   */
  async interpretar(texto: string, user: any, companyId: number | null, opciones: { soloParaMi?: boolean } = {}): Promise<RespuestaAsistente> {
    const tenantId = requireCompanyId(companyId);
    const instruccion = (texto || '').trim();
    if (!instruccion) throw new BadRequestException('Escribe qué necesitas.');

    const soloParaMi = Boolean(opciones.soloParaMi);
    const catalogos = await this.catalogos(user, tenantId, soloParaMi);
    const yo = soloParaMi ? catalogos.personas[0] : null;
    const ahora = new Date();
    const lecciones = await this.lecciones(tenantId);
    const peticion = peticionAsistente(instruccion, catalogos, ahora, user?.nombre ?? null, lecciones);
    const { datos: salida, uso } = await this.claude.json<SalidaIA>({
      ...peticion,
      proceso: 'asistente-actividades',
      companyId: tenantId,
      modelo: process.env.ANTHROPIC_ASSISTANT_MODEL || peticion.modelo,
    });

    const datos = planDeSalida(salida);
    // Sin las medianas la tabla sigue dando un tiempo: no vale la pena fallar por eso.
    const medianas = await this.complejidad.medianas(tenantId).catch(() => new Map<string, number>());
    // El tramo de cable y tubería es regla de la empresa (Parámetros › Evidencias); si no se puede leer, el de fábrica.
    const tramoMaxM = this.parametros
      ? await this.parametros.numero('evidencias.tramo_max_m', tenantId).catch(() => TRAMO_MAX_FABRICA_M)
      : TRAMO_MAX_FABRICA_M;
    const crea = tiposQueCrea(user?.email, user?.roleKey);
    const armadas = construirPropuestas(yo ? accionesParaMi(datos.acciones, yo) : datos.acciones, catalogos, {
      creadoPorId: Number(user.id),
      ahora,
      instruccion,
      medianas,
      tramoMaxM,
      tiposPermitidos: yo ? tiposParaMi(crea, yo.recibe ?? crea) : crea,
    });
    const propuestas = yo ? soloParaQuienEscribe(armadas, yo) : armadas;
    // Se guarda lo propuesto para comparar con lo que de verdad se crea (`aprendizaje.ts`). Si falla no estorba.
    void this.registrarPropuestas(propuestas, Number(user?.id) || null, tenantId).catch(() => undefined);
    return {
      propuestas,
      aclaracion: datos?.aclaracion ?? (propuestas.length ? null : 'No encontré ninguna actividad en el texto: ¿qué hay que hacer y quién?'),
      uso,
      ...(yo ? { yo: { id: yo.id, nombre: yo.nombre, email: yo.email ?? null, horaEntrada: yo.horaEntrada ?? null } } : {}),
      opciones: {
        clientes: catalogos.clientes
          .map((c) => ({ id: c.id, nombre: c.name }))
          .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
        // Con el nombre del cliente: «Gestión de vigilancia» sola no dice de quién es (Adam, 18-12-2026).
        proyectos: catalogos.proyectos.map((p) => ({ id: p.id, nombre: p.title, clientId: p.clientId, clienteNombre: p.clientName || null })),
        sucursales: catalogos.sucursales.map((s) => ({
          id: s.id,
          nombre: s.name,
          clientId: s.clientId,
          branchNumber: s.branchNumber ?? null,
          city: s.city ?? null,
          state: s.state ?? null,
          address: s.address ?? null,
        })),
      },
    };
  }

  private async registrarPropuestas(propuestas: PropuestaActividad[], userId: number | null, companyId: number) {
    if (!propuestas.length) return;
    await this.prisma.auditLog.create({
      data: {
        entityType: ENTIDAD_PROPUESTA_IA,
        entityId: 0,
        action: 'PROPUESTA',
        source: 'ia',
        userId,
        companyId,
        changes: { propuestas: propuestas.map((p) => guardable(p.payload, p.responsableOrigen)) } as any,
      },
    });
  }

  /**
   * Qué tanto se corrige lo que propone el asistente, campo por campo, en los últimos `dias`. Solo lectura.
   * Empata cada propuesta con la actividad que la misma persona creó minutos después.
   */
  async aprendizaje(companyId: number | null, dias = 30): Promise<ReporteAprendizaje & { dias: number }> {
    const tenantId = requireCompanyId(companyId);
    const d = Math.min(180, Math.max(1, Math.round(dias) || 30));
    const { lotes, porUsuario } = await this.propuestasYCreadas(tenantId, d);
    const r = reporteAprendizaje(lotes, porUsuario);
    return { ...r, dias: d };
  }

  /** Propuestas guardadas y actividades creadas por las mismas personas en los últimos `dias` (para empatarlas). */
  private async propuestasYCreadas(tenantId: number, dias: number) {
    const desde = new Date(Date.now() - dias * 86_400_000);
    const lotes = await this.prisma.auditLog.findMany({
      where: { companyId: tenantId, entityType: ENTIDAD_PROPUESTA_IA, createdAt: { gte: desde } },
      select: { createdAt: true, userId: true, changes: true },
      orderBy: { createdAt: 'asc' },
      take: 5000,
    });
    const usuarios = [...new Set(lotes.map((l) => l.userId).filter((u): u is number => u != null))];
    const filas = usuarios.length
      ? await this.prisma.activity.findMany({
          where: { companyId: tenantId, creadoPorId: { in: usuarios }, fechaAsignacion: { gte: desde }, deletedAt: null },
          select: {
            id: true, fechaAsignacion: true, creadoPorId: true, titulo: true, coreKind: true, ticketType: true, ticketTypeCustom: true,
            responsableId: true, clientId: true, projectId: true, fechaInicio: true, tiempoEstimadoMin: true, prioridad: true,
          },
          take: 20000,
        })
      : [];
    const porUsuario = new Map<number, ActividadCreada[]>();
    for (const f of filas) {
      if (f.creadoPorId == null) continue;
      const lista = porUsuario.get(f.creadoPorId) ?? [];
      lista.push({ ...guardable(f as unknown as Record<string, unknown>), id: f.id, creadaEn: f.fechaAsignacion });
      porUsuario.set(f.creadoPorId, lista);
    }
    return {
      porUsuario,
      lotes: lotes.map((l) => ({
        en: l.createdAt,
        userId: l.userId,
        propuestas: ((l.changes as { propuestas?: PropuestaGuardada[] } | null)?.propuestas ?? []).filter((p) => p && typeof p.titulo === 'string'),
      })),
    };
  }

  /** Quien escribe, con la forma de una persona asignable (su horario decide la hora de inicio y el final del día). */
  private async yoComoPersona(user: any, conRol: any): Promise<Record<string, unknown>> {
    const id = Number(user.id);
    const propio = await Promise.resolve()
      .then(() => this.prisma.user.findUnique({ where: { id }, select: { horario: { select: { horaEntrada: true, horaSalida: true, dias: true, graciaMin: true, jornadaOrdinariaMin: true } } } }))
      .catch(() => null);
    const horario = horarioDePersona(
      resolveAccessScheduleKey({ isActive: true, roleKey: conRol?.roleKey ?? user?.roleKey ?? null, orgRoleKey: conRol?.role?.orgRoleKey ?? null, tipoContrato: conRol?.tipoContrato ?? null }),
      propio?.horario ?? null,
    );
    return {
      id,
      nombre: conRol?.nombre ?? user?.nombre ?? 'Yo',
      puesto: conRol?.puesto ?? null,
      email: conRol?.email ?? user?.email ?? null,
      horaEntrada: horario.entrada,
      horaSalida: horario.salida,
    };
  }

  private async catalogos(user: any, companyId: number, soloParaMi = false): Promise<CatalogosNexara> {
    const conRol = await this.users.findOne(user.id, companyId);
    const [personas, clientes, sucursales, proyectos, recientes, comerciales] = await Promise.all([
      soloParaMi ? this.yoComoPersona(user, conRol).then((yo) => [yo]) : this.users.findAssignableUsers({ ...user, role: conRol?.role }, companyId),
      this.prisma.serviceClient.findMany({
        where: { companyId, isActive: true },
        select: { id: true, name: true },
      }),
      this.prisma.serviceClientBranch.findMany({
        where: { companyId, isActive: true },
        select: {
          id: true,
          clientId: true,
          name: true,
          branchNumber: true,
          address: true,
          city: true,
          state: true,
          client: { select: { name: true } },
        },
      }),
      this.prisma.operationalProject.findMany({
        where: { companyId, deletedAt: null, status: { in: ['ACTIVE', 'PLANNED', 'ON_HOLD'] } },
        select: { id: true, title: true, clientId: true, client: { select: { name: true } } },
      }),
      this.prisma.activity.findMany({
        where: { companyId, deletedAt: null },
        orderBy: { id: 'desc' },
        take: ACTIVIDADES_PARA_NOMBRES,
        select: { titulo: true, branchName: true, responsableId: true, coreKind: true, ticketType: true, ticketTypeCustom: true, clientId: true, projectId: true },
      }),
      // Clientes comerciales (Operativo › Clientes): si falla, el asistente sigue con los de servicio.
      Promise.resolve()
        .then(() => this.prisma.clienteFinal.findMany({ where: { companyId, archivadoAt: null }, select: { id: true, nombre: true }, take: 2000 }))
        .catch(() => [] as Array<{ id: number; nombre: string }>),
    ]);
    return {
      personas: (personas as any[]).map((p) => ({
        id: p.id,
        nombre: p.nombre,
        puesto: p.puesto ?? null,
        email: p.email,
        horaEntrada: p.horaEntrada ?? null,
        horaSalida: p.horaSalida ?? null,
        recibe: tiposQueRecibe(p.email, user?.roleKey),
      })),
      ...(await this.disponibilidad(companyId, (personas as any[]).map((p) => Number(p.id)))),
      clientes,
      clientesComerciales: comerciales.map((c) => ({ id: c.id, name: c.nombre })),
      sucursales: sucursales.map(({ client, ...s }) => ({ ...s, clientName: client?.name ?? '' })),
      proyectos: proyectos.map(({ client, ...p }) => ({ ...p, clientName: client?.name ?? '' })),
      nombresUsados: nombresPropiosDe(recientes.map((a) => ({ titulo: a.titulo, lugar: a.branchName }))),
      actividades: recientes.map((a) => ({
        responsableId: a.responsableId,
        coreKind: a.coreKind,
        ticketType: a.ticketType,
        ticketTypeCustom: a.ticketTypeCustom,
        clientId: a.clientId,
        // Sin esto «el último proyecto en que se trabajó con el cliente» nunca se encontraba en producción.
        projectId: a.projectId,
        titulo: a.titulo,
      })),
    };
  }

  /**
   * Quién falta y cuánto trae cada quien en las próximas 3 semanas (lo que la tarjeta necesita para
   * no sugerir a alguien de vacaciones ni llenarle el día). Si falla, se asigna como antes.
   */
  private async disponibilidad(companyId: number, ids: number[]): Promise<{ ausencias: Ausencia[]; cargas: CargaDia[] }> {
    if (!ids.length) return { ausencias: [], cargas: [] };
    const desde = new Date(`${fechaLocalISO(new Date())}T00:00:00-06:00`);
    const hasta = new Date(desde.getTime() + VENTANA_DIAS * 86_400_000);
    try {
      const [permisos, abiertas] = await Promise.all([
        this.prisma.leaveRequest.findMany({
          where: { companyId, userId: { in: ids }, status: 'APPROVED', endDate: { gte: desde }, startDate: { lte: hasta } },
          select: { userId: true, startDate: true, endDate: true, type: true },
        }),
        this.prisma.activity.findMany({
          where: {
            companyId,
            deletedAt: null,
            responsableId: { in: ids },
            estatus: { notIn: ESTATUS_CERRADOS },
            fechaInicio: { gte: desde, lt: hasta },
          },
          select: { responsableId: true, fechaInicio: true, tiempoEstimadoMin: true },
          take: 3000,
        }),
      ]);
      const ausencias = permisos.map((p) => ({
        userId: p.userId,
        desde: p.startDate.toISOString().slice(0, 10),
        hasta: p.endDate.toISOString().slice(0, 10),
        tipo: p.type,
      }));
      const porDia = new Map<string, CargaDia>();
      for (const a of abiertas) {
        if (!a.fechaInicio) continue;
        const dia = fechaLocalISO(a.fechaInicio);
        const clave = `${a.responsableId}|${dia}`;
        const c = porDia.get(clave) ?? { userId: a.responsableId, dia, minutos: 0, actividades: 0 };
        c.minutos += a.tiempoEstimadoMin ?? 60;
        c.actividades += 1;
        porDia.set(clave, c);
      }
      return { ausencias, cargas: [...porDia.values()] };
    } catch {
      return { ausencias: [], cargas: [] };
    }
  }
}
