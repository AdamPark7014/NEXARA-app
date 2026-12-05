import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AuthService } from '../auth/auth.service.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { addDaysToKey, workDateColumn, workDateKey } from '../common/time/workday.js';
import { isCeoEquivalentEmail, isSuperAdminEmail } from '../common/platform-accounts.js';
import { checkUrlAccess } from '../common/rbac/url-matrix.js';
import { esAprobadorDeRespaldo } from './aprobador-respaldo.js';
import {
  PERMISOS_DECIDIR_FLUJO,
  RUTA_DECIDIR_FLUJO,
  estadoDelegacion,
  seTraslapan,
  validarDelegacion,
  type EstadoDelegacion,
  type PersonaAprobadora,
} from './delegacion-aprobaciones.js';

const URL_APROBACIONES = '/erp/approvals';
/** Cuánto historial devuelve `mias?historial=1`. */
const HISTORIAL_DIAS = 90;

export type DelegacionDto = {
  id: number;
  delegador: { id: number; nombre: string | null };
  delegado: { id: number; nombre: string | null };
  desde: string;
  hasta: string;
  motivo: string;
  estado: EstadoDelegacion;
  canceladaAt: string | null;
  canceladaPorId: number | null;
  creadaAt: string;
};

export type Delegante = {
  delegacionId: number;
  desde: string;
  hasta: string;
  persona: PersonaAprobadora & { nombre: string | null };
};

type Fila = {
  id: number;
  delegadorId: number;
  delegadoId: number;
  desde: Date;
  hasta: Date;
  motivo: string;
  canceladaAt: Date | null;
  canceladaPorId: number | null;
  createdAt: Date;
};

const clave = (d: Date): string => d.toISOString().slice(0, 10);
const comoColumna = (dia: string): Date => new Date(`${dia}T00:00:00.000Z`);
/** `2026-12-04` → `04-12-2026`, como se lee en México. */
const dmy = (dia: string): string => dia.split('-').reverse().join('-');

/**
 * «Cuando no esté»: delegación de aprobaciones del flujo (`workflow`). Reglas puras en `delegacion-aprobaciones.ts`;
 * aquí solo viven la base, los avisos y la comprobación de que cada persona puede aprobar de verdad.
 * `WorkflowService` la consulta (`delegantesVigentes`) para la bandeja y para decidir «en nombre de».
 */
@Injectable()
export class DelegacionAprobacionesService {
  private readonly logger = new Logger(DelegacionAprobacionesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly auth: AuthService,
  ) {}

  /**
   * ¿Esta persona puede decidir un paso del flujo? Es exactamente lo que le pide `RbacGuard` a
   * `POST workflow/approvals/:id/decide`: la matriz de URL de su rol y alguno de los permisos del flujo. Así una
   * delegación nunca llega a alguien a quien el servidor le contestaría 403.
   */
  private async capacidad(userId: number, companyId: number): Promise<{ encontrada: boolean; puede: boolean; nombre: string | null }> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, isActive: true, companyMemberships: { some: { companyId } } },
      include: { role: true },
    });
    if (!user) return { encontrada: false, puede: false, nombre: null };
    return { encontrada: true, puede: this.puedeDecidir(user), nombre: user.nombre ?? null };
  }

  /** La misma prueba de `capacidad` sobre una persona ya leída (con su rol). */
  private puedeDecidir(user: any): boolean {
    const email = user.email ?? '';
    const esSuper = isSuperAdminEmail(email) || isCeoEquivalentEmail(email);
    const roleKey = this.auth.resolveEffectiveRoleKey(user);
    const permisos = this.auth.resolveUserPermissions(user, esSuper);
    const conPermiso = PERMISOS_DECIDIR_FLUJO.some((p) => permisos.includes(p));
    const conMatriz = roleKey == null || checkUrlAccess(roleKey, RUTA_DECIDIR_FLUJO, 'POST').allowed;
    return esSuper || (conPermiso && conMatriz);
  }

  /**
   * A quién puedo delegar: las personas activas de la empresa que el servidor dejaría decidir aprobaciones (la misma
   * prueba que `crear`), sin mí, ordenadas por nombre. Así la app no ofrece a nadie que después daría 422.
   */
  async candidatos(actor: { id: number }, companyId: number | null | undefined): Promise<Array<{ id: number; nombre: string | null }>> {
    const tenantId = requireCompanyId(companyId);
    const usuarios = await this.prisma.user.findMany({
      where: { isActive: true, id: { not: actor.id }, companyMemberships: { some: { companyId: tenantId } } },
      include: { role: true },
      orderBy: { nombre: 'asc' },
      take: 500,
    });
    return usuarios.filter((u) => this.puedeDecidir(u)).map((u) => ({ id: u.id, nombre: u.nombre ?? null }));
  }

  private async nombres(ids: number[]): Promise<Map<number, string | null>> {
    const unicos = [...new Set(ids)];
    if (!unicos.length) return new Map();
    const filas = await this.prisma.user.findMany({ where: { id: { in: unicos } }, select: { id: true, nombre: true } });
    return new Map(filas.map((u) => [u.id, u.nombre ?? null]));
  }

  private aDto(f: Fila, hoy: string, nombres: Map<number, string | null>): DelegacionDto {
    const desde = clave(f.desde);
    const hasta = clave(f.hasta);
    return {
      id: f.id,
      delegador: { id: f.delegadorId, nombre: nombres.get(f.delegadorId) ?? null },
      delegado: { id: f.delegadoId, nombre: nombres.get(f.delegadoId) ?? null },
      desde,
      hasta,
      motivo: f.motivo,
      estado: estadoDelegacion({ desde, hasta, canceladaAt: f.canceladaAt }, hoy),
      canceladaAt: f.canceladaAt ? f.canceladaAt.toISOString() : null,
      canceladaPorId: f.canceladaPorId,
      creadaAt: f.createdAt.toISOString(),
    };
  }

  private async dtoDe(f: Fila, hoy: string): Promise<DelegacionDto> {
    return this.aDto(f, hoy, await this.nombres([f.delegadorId, f.delegadoId, ...(f.canceladaPorId ? [f.canceladaPorId] : [])]));
  }

  /** Quien delega es siempre la persona de la sesión. */
  async crear(
    actor: { id: number },
    body: { delegadoId?: unknown; desde?: unknown; hasta?: unknown; motivo?: unknown } | null | undefined,
    companyId: number | null | undefined,
    ahora: Date = new Date(),
  ): Promise<DelegacionDto> {
    const tenantId = requireCompanyId(companyId);
    const hoy = workDateKey(ahora);
    const v = validarDelegacion(body, { delegadorId: actor.id, hoy });
    if (!v.ok) throw new BadRequestException(v.error);
    const { delegadoId, desde, hasta, motivo } = v.valor;

    const [delegador, delegado] = await Promise.all([this.capacidad(actor.id, tenantId), this.capacidad(delegadoId, tenantId)]);
    if (!delegador.encontrada || !delegador.puede) {
      throw new ForbiddenException('Solo quien aprueba puede delegar sus aprobaciones.');
    }
    if (!delegado.encontrada) throw new BadRequestException('Esa persona no está activa en la empresa.');
    if (!delegado.puede) {
      throw new UnprocessableEntityException(
        `${delegado.nombre ?? 'Esa persona'} no tiene permiso para aprobar; elige a alguien que sí pueda decidir aprobaciones.`,
      );
    }

    const fila = await this.prisma.$transaction(async (tx) => {
      await this.bloquear(tx, tenantId);

      const cercanas = (await tx.delegacionAprobacion.findMany({
        where: {
          companyId: tenantId,
          canceladaAt: null,
          desde: { lte: comoColumna(hasta) },
          hasta: { gte: comoColumna(desde) },
          OR: [{ delegadorId: actor.id }, { delegadoId: actor.id }, { delegadorId: delegadoId }],
        },
        take: 50,
      })) as Fila[];
      const rango = { desde, hasta };
      const traslapadas = cercanas.filter((f) => seTraslapan(rango, { desde: clave(f.desde), hasta: clave(f.hasta) }));

      const propias = traslapadas.filter((f) => f.delegadorId === actor.id);
      // Doble toque o reintento: la misma delegación otra vez devuelve la que ya existe.
      const igual = propias.find((f) => f.delegadoId === delegadoId && clave(f.desde) === desde && clave(f.hasta) === hasta);
      if (igual) return { fila: igual, nueva: false };
      if (propias.length) {
        const p = propias[0];
        throw new ConflictException(
          `Ya tienes una delegación del ${dmy(clave(p.desde))} al ${dmy(clave(p.hasta))}. Cancélala o elige otras fechas.`,
        );
      }
      if (traslapadas.some((f) => f.delegadoId === actor.id)) {
        throw new ConflictException('En esas fechas tú estás cubriendo a otra persona; cancela esa delegación primero.');
      }
      if (traslapadas.some((f) => f.delegadorId === delegadoId)) {
        throw new ConflictException(
          `${delegado.nombre ?? 'Esa persona'} estará ausente en esas fechas (ya delegó sus aprobaciones); elige a otra persona.`,
        );
      }

      const creada = (await tx.delegacionAprobacion.create({
        data: { companyId: tenantId, delegadorId: actor.id, delegadoId, desde: comoColumna(desde), hasta: comoColumna(hasta), motivo },
      })) as Fila;
      return { fila: creada, nueva: true };
    });

    if (fila.nueva) {
      await this.avisar(
        delegadoId,
        actor.id,
        '🛡️ Te delegaron aprobaciones',
        `${delegador.nombre ?? 'Alguien'} te delegó sus aprobaciones del ${dmy(desde)} al ${dmy(hasta)}. Motivo: ${motivo}`,
        'WORKFLOW_PENDING',
        tenantId,
      );
    }
    return this.dtoDe(fila.fila, hoy);
  }

  /** Lo que delegué (`dadas`) y lo que me delegaron (`recibidas`). Por omisión solo lo programado o vigente. */
  async mias(
    actor: { id: number },
    companyId: number | null | undefined,
    opciones: { historial?: boolean } = {},
    ahora: Date = new Date(),
  ): Promise<{ hoy: string; dadas: DelegacionDto[]; recibidas: DelegacionDto[] }> {
    const tenantId = requireCompanyId(companyId);
    const hoy = workDateKey(ahora);
    const filtro = opciones.historial
      ? { hasta: { gte: comoColumna(addDaysToKey(hoy, -HISTORIAL_DIAS)) } }
      : { canceladaAt: null, hasta: { gte: comoColumna(hoy) } };
    const filas = (await this.prisma.delegacionAprobacion.findMany({
      where: { companyId: tenantId, ...filtro, OR: [{ delegadorId: actor.id }, { delegadoId: actor.id }] },
      orderBy: [{ desde: 'asc' }, { id: 'asc' }],
      take: 200,
    })) as Fila[];
    const nombres = await this.nombres(filas.flatMap((f) => [f.delegadorId, f.delegadoId]));
    const dtos = filas.map((f) => this.aDto(f, hoy, nombres));
    return {
      hoy,
      dadas: dtos.filter((d) => d.delegador.id === actor.id),
      recibidas: dtos.filter((d) => d.delegado.id === actor.id),
    };
  }

  /**
   * Cancela una delegación (programada o vigente). Pueden quien delegó, quien la recibió y la dirección. Lo ya
   * decidido por el delegado no se toca. Cancelar dos veces devuelve la misma delegación.
   */
  async cancelar(
    actor: { id: number },
    id: number,
    companyId: number | null | undefined,
    ahora: Date = new Date(),
  ): Promise<DelegacionDto> {
    const tenantId = requireCompanyId(companyId);
    const hoy = workDateKey(ahora);
    const fila = (await this.prisma.delegacionAprobacion.findFirst({ where: { id, companyId: tenantId } })) as Fila | null;
    if (!fila) throw new NotFoundException('Delegación no encontrada');

    const esParte = fila.delegadorId === actor.id || fila.delegadoId === actor.id;
    if (!esParte) {
      const yo = await this.prisma.user.findUnique({
        where: { id: actor.id },
        select: { roleKey: true, role: { select: { nombre: true, accesoConsoleAdmin: true } } },
      });
      if (!esAprobadorDeRespaldo(yo)) {
        throw new ForbiddenException('Solo quien delegó, quien recibió la delegación o la dirección puede cancelarla.');
      }
    }

    const estado = estadoDelegacion({ desde: clave(fila.desde), hasta: clave(fila.hasta), canceladaAt: fila.canceladaAt }, hoy);
    if (estado === 'cancelada') return this.dtoDe(fila, hoy);
    if (estado === 'vencida') throw new BadRequestException('Esa delegación ya terminó.');

    // Con el mismo candado que usa `conDelegacionVigente`: o se cancela antes de que el delegado decida, o la decisión
    // ya cuenta; nunca queda una decisión «en nombre de» con la delegación cancelada.
    const r = await this.prisma.$transaction(async (tx) => {
      await this.bloquear(tx, tenantId);
      return tx.delegacionAprobacion.updateMany({
        where: { id, companyId: tenantId, canceladaAt: null },
        data: { canceladaAt: ahora, canceladaPorId: actor.id },
      });
    });
    const actual = (r.count === 0
      ? await this.prisma.delegacionAprobacion.findFirst({ where: { id, companyId: tenantId } })
      : { ...fila, canceladaAt: ahora, canceladaPorId: actor.id }) as Fila | null;
    if (!actual) throw new NotFoundException('Delegación no encontrada');

    if (r.count > 0) {
      const quien = (await this.nombres([actor.id])).get(actor.id) ?? 'Alguien';
      const aviso = `${quien} canceló la delegación de aprobaciones del ${dmy(clave(fila.desde))} al ${dmy(clave(fila.hasta))}.`;
      for (const destino of new Set([fila.delegadorId, fila.delegadoId])) {
        if (destino !== actor.id) await this.avisar(destino, actor.id, 'Delegación cancelada', aviso, 'WORKFLOW_PENDING', tenantId);
      }
    }
    return this.dtoDe(actual, hoy);
  }

  /**
   * Candado de la empresa para todo lo que cambia o depende de que una delegación siga vigente (crear, cancelar y
   * decidir «en nombre de»): se toma dentro de la transacción y se suelta al terminar.
   */
  private async bloquear(tx: { $executeRaw: PrismaService['$executeRaw'] }, companyId: number): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`delegaciones-aprobacion:${companyId}`}))`;
  }

  /**
   * Corre `escribir` (la decisión) solo si la delegación SIGUE vigente en ese instante: dentro de la transacción y
   * con el candado de la empresa, vuelve a leerla (de ese delegado, sin cancelar y con hoy dentro de sus fechas).
   * Si ya no lo está, 403 y no se escribe nada.
   */
  async conDelegacionVigente<T>(
    delegacionId: number,
    delegadoId: number,
    companyId: number,
    escribir: (tx: any) => Promise<T>,
    ahora: Date = new Date(),
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await this.bloquear(tx, companyId);
      const dia = workDateColumn(ahora);
      const vigente = await tx.delegacionAprobacion.findFirst({
        where: { id: delegacionId, companyId, delegadoId, canceladaAt: null, desde: { lte: dia }, hasta: { gte: dia } },
        select: { id: true },
      });
      if (!vigente) throw new ForbiddenException('La delegación ya no está vigente.');
      return escribir(tx);
    });
  }

  /**
   * A quién cubre hoy esta persona: delegaciones vigentes (hoy de México dentro de `[desde, hasta]`, sin cancelar)
   * cuyo delegador sigue activo en la empresa. Lo usan la bandeja y `decide` de `WorkflowService`.
   */
  async delegantesVigentes(delegadoId: number, companyId: number, ahora: Date = new Date()): Promise<Delegante[]> {
    const dia = workDateColumn(ahora);
    const filas = (await this.prisma.delegacionAprobacion.findMany({
      where: { companyId, delegadoId, canceladaAt: null, desde: { lte: dia }, hasta: { gte: dia } },
      orderBy: { id: 'asc' },
      take: 50,
    })) as Fila[];
    if (!filas.length) return [];
    const personas = await this.prisma.user.findMany({
      where: { id: { in: filas.map((f) => f.delegadorId) }, isActive: true, companyMemberships: { some: { companyId } } },
      select: { id: true, nombre: true, roleId: true, roleKey: true, role: { select: { nombre: true, accesoConsoleAdmin: true } } },
    });
    const porId = new Map(personas.map((p) => [p.id, p]));
    const salida: Delegante[] = [];
    for (const f of filas) {
      const p = porId.get(f.delegadorId);
      if (!p) continue;
      salida.push({
        delegacionId: f.id,
        desde: clave(f.desde),
        hasta: clave(f.hasta),
        persona: { id: p.id, nombre: p.nombre ?? null, roleId: p.roleId, roleKey: p.roleKey, role: p.role },
      });
    }
    return salida;
  }

  /** Quiénes cubren hoy a esta persona (para avisarles también cuando le llega una aprobación). */
  async delegadosVigentesDe(delegadorId: number, companyId: number, ahora: Date = new Date()): Promise<number[]> {
    const dia = workDateColumn(ahora);
    const filas = await this.prisma.delegacionAprobacion.findMany({
      where: { companyId, delegadorId, canceladaAt: null, desde: { lte: dia }, hasta: { gte: dia } },
      select: { delegadoId: true },
      take: 50,
    });
    return [...new Set(filas.map((f) => f.delegadoId))];
  }

  /** Aviso a una persona. Un aviso que no sale no tumba la operación, pero queda en el log. */
  private async avisar(
    userId: number,
    triggerUserId: number,
    title: string,
    message: string,
    type: 'WORKFLOW_PENDING' | 'WORKFLOW_APPROVED',
    companyId: number,
  ): Promise<void> {
    try {
      await this.notifications.createNotification({
        userId,
        type,
        category: 'workflow',
        channel: 'approvals',
        title,
        message,
        entityType: 'DELEGACION_APROBACION',
        relatedUrl: URL_APROBACIONES,
        triggerUserId,
        priority: 'high',
        companyId,
        dedupeSeconds: 0,
      } as any);
    } catch (error) {
      this.logger.warn(`No se pudo avisar de una delegación a ${userId}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
