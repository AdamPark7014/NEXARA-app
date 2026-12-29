import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { IncidenciaPersonal, Prisma } from '@prisma/client';
import { AttendanceJustificationsService, JUSTIFICATION_MOTIVO_MINIMO, canJustifyAbsence } from '../../attendance/attendance-justifications.service.js';
import { SolicitudAprobacionService } from '../../common/aprobaciones/solicitud-aprobacion.service.js';
import { PLATFORM_OWNER_EMAIL, isNonEmployeeEmail, noSeMide } from '../../common/platform-accounts.js';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { addDaysToKey, workDateKey } from '../../common/time/workday.js';
import { conceptoFalta, sueldoDiario } from '../../employee-payments/control-nomina.js';
import { roundMoney } from '../../employee-payments/prenomina-amount.js';
import { TeamBoardService } from '../../me/team-board.service.js';
import { NotificationHierarchyService } from '../../notifications/notification-hierarchy.service.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { minimoDiarioDe, topeSemanalArt110 } from '../cargos-perdida/cargos-perdida.helpers.js';
import { esDireccion } from '../../users/user-creation-policy.js';
import { MedidasDisciplinariasService } from '../medidas-disciplinarias/medidas-disciplinarias.service.js';
import { IncidenciasHechosService } from './incidencias-hechos.service.js';
import { descontar, semanaParaDescontar } from './incidencias-nomina.js';
import {
  APLICABLES_A_NOMINA,
  LEVES,
  enNombreDe,
  faltantesDelExpediente,
  limpiarVersion,
  PRIVADAS,
  papelEnIncidencias,
  porQueNoSeDescuenta,
  situacionDe,
  sePuedeEscribirVersion,
  type Decision,
  type Papel,
} from './incidencias-reglas.js';
import { RUTA_INCIDENCIAS } from './incidencias-solas.service.js';

export type Sesion = {
  id?: number | string | null;
  email?: string | null;
  roleKey?: string | null;
  isSuperAdmin?: boolean;
  isClient?: boolean;
  isBranchUser?: boolean;
};

const ENTIDAD = 'IncidenciaPersonal';
export const RUTA_MIS_INCIDENCIAS = '/erp/mis-incidencias';
const PERSONA = { select: { id: true, nombre: true, avatarUrl: true, puesto: true, isActive: true, manager: { select: { id: true, nombre: true } } } } as const;
const INCLUYE = { user: PERSONA, creadoPor: { select: { id: true, nombre: true } } } as const;
type Fila = Prisma.IncidenciaPersonalGetPayload<{ include: typeof INCLUYE }>;
type Cargo = { id: number; estado: string; incidenciaId: number | null };
type Quien = { id: number; nombre: string; email: string | null; roleKey: string | null; papel: Papel };

const dia = (d: Date) => d.toISOString().slice(0, 10);
const iso = (d: Date | null) => d?.toISOString() ?? null;
const pesos = (n: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(n);
const nota = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, 500) : '');

/**
 * Incidencias y sanciones (maqueta aprobada el 24-12-2026): la lista, lo que quedó registrado de cada una y qué procede.
 * RH decide; un descuento solo lo autoriza dirección; la persona ve las suyas y escribe su versión; su jefe las consulta.
 */
@Injectable()
export class IncidenciasTableroService {
  private readonly logger = new Logger(IncidenciasTableroService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly hechos: IncidenciasHechosService,
    private readonly pizarra: TeamBoardService,
    private readonly medidas: MedidasDisciplinariasService,
    private readonly justificaciones: AttendanceJustificationsService,
    private readonly aprobaciones: SolicitudAprobacionService,
    private readonly avisos: NotificationsService,
    private readonly jerarquia: NotificationHierarchyService,
  ) {}

  // ─────────────────────────────────────────────────────────── quién

  private async quien(sesion: Sesion, companyId: number): Promise<Quien> {
    if (sesion?.isClient || sesion?.isBranchUser) throw new ForbiddenException('Solo el personal interno puede ver incidencias.');
    const id = Number(sesion?.id);
    const u = Number.isSafeInteger(id) && id > 0
      ? await this.prisma.user.findFirst({ where: { id, isActive: true, companyMemberships: { some: { companyId } } }, select: { id: true, nombre: true, email: true, roleKey: true } })
      : null;
    if (!u) throw new ForbiddenException('Tu usuario no está activo en esta empresa.');
    return { ...u, papel: papelEnIncidencias({ ...u, isSuperAdmin: Boolean(sesion.isSuperAdmin) }) };
  }

  private exigirGestion(q: Quien) {
    if (!q.papel) throw new ForbiddenException('Las incidencias las deciden Recursos Humanos y Dirección.');
  }

  private ajena(q: Quien, f: { userId: number }) {
    if (q.id === f.userId) throw new ForbiddenException('Una incidencia tuya la decide otra persona.');
  }

  private async buscar(companyId: number, id: number): Promise<Fila> {
    const f = await this.prisma.incidenciaPersonal.findFirst({ where: { id, companyId }, include: INCLUYE });
    if (!f) throw new NotFoundException('No encontré esa incidencia.');
    return f;
  }

  private async cargosDe(companyId: number, ids: number[]): Promise<Map<number, Cargo>> {
    if (!ids.length) return new Map();
    const filas = await this.prisma.cargoPorPerdida.findMany({
      where: { companyId, incidenciaId: { in: ids } },
      orderBy: { id: 'asc' },
      select: { id: true, estado: true, incidenciaId: true },
    });
    return new Map(filas.map((c) => [c.incidenciaId as number, c]));
  }

  // ─────────────────────────────────────────────────────────── lectura

  private aFila(f: Fila, cargo: Cargo | undefined, conMontos: boolean) {
    const monto = f.monto == null ? null : Number(f.monto);
    return {
      id: f.id,
      titulo: f.concepto,
      fecha: dia(f.fecha),
      tipo: f.tipo,
      asunto: f.asunto,
      origen: f.origen,
      levanto: enNombreDe(f.origen, f.creadoPor?.nombre),
      cantidad: f.cantidad == null ? null : Number(f.cantidad),
      monto: conMontos ? monto : null,
      persona: { id: f.user.id, nombre: f.user.nombre, avatarUrl: f.user.avatarUrl, puesto: f.user.puesto, jefe: f.user.manager?.nombre ?? null },
      situacion: situacionDe({ ...f, monto, cargo: cargo?.estado ?? null, conDescuento: f.nominaDescuentoId != null }),
      versionPedida: Boolean(f.versionPedidaAt),
      conVersion: Boolean(f.version),
    };
  }

  /** Las del mes y, sin importar cuándo pasaron, las que siguen esperando respuesta. */
  async tablero(sesion: Sesion, companyIdRaw: number | null, mesRaw?: string) {
    const companyId = requireCompanyId(companyIdRaw);
    const q = await this.quien(sesion, companyId);
    this.exigirGestion(q);
    const mes = this.mes(mesRaw);
    const [filas, personas] = await Promise.all([this.delMes(companyId, mes, {}), this.plantilla(companyId)]);
    const cargos = await this.cargosDe(companyId, filas.map((f) => f.id));
    const incidencias = filas.map((f) => this.aFila(f, cargos.get(f.id), true));
    const activas = new Set(personas.map((p) => p.id));
    return {
      mes,
      acceso: {
        decide: true,
        autoriza: q.papel === 'DIRECCION',
        yo: q.id,
        // Lo mismo que revisa `BajasService`: una dirección administrativa no lleva bajas.
        bajas: q.papel === 'RH' ? 'PIDE' : esDireccion(q, PLATFORM_OWNER_EMAIL) ? 'AUTORIZA' : null,
      },
      cifras: {
        delMes: incidencias.filter((i) => i.fecha.startsWith(mes)).length,
        conDireccion: incidencias.filter((i) => i.situacion.clave === 'CON_DIRECCION').length,
        personas: activas.size,
        expedientesIncompletos: personas.filter((p) => p.falta.length).length,
      },
      incidencias,
    };
  }

  /** «Personal»: quién tiene el expediente incompleto y cuántas incidencias lleva en 90 días. */
  async personal(sesion: Sesion, companyIdRaw: number | null) {
    const companyId = requireCompanyId(companyIdRaw);
    this.exigirGestion(await this.quien(sesion, companyId));
    const hoy = workDateKey(new Date());
    const [personas, cuentas] = await Promise.all([
      this.plantilla(companyId),
      this.prisma.incidenciaPersonal.groupBy({
        by: ['userId'],
        where: { companyId, fecha: { gte: new Date(`${addDaysToKey(hoy, -90)}T00:00:00.000Z`) }, estado: { not: 'CANCELADA' }, OR: [{ decision: null }, { decision: { not: 'JUSTIFICADA' } }] },
        _count: { _all: true },
      }),
    ]);
    const n = new Map(cuentas.map((c) => [c.userId, c._count._all]));
    return { personas: personas.map((p) => ({ ...p, incidencias90: n.get(p.id) ?? 0 })) };
  }

  /** Las propias y, para quien tiene gente a cargo, las de su gente (solo consulta, sin montos). */
  async mias(sesion: Sesion, companyIdRaw: number | null, mesRaw?: string) {
    const companyId = requireCompanyId(companyIdRaw);
    const q = await this.quien(sesion, companyId);
    const mes = this.mes(mesRaw);
    const gente = await this.genteDe(q, companyId);
    const [propias, suyas] = await Promise.all([
      this.prisma.incidenciaPersonal.findMany({ where: { companyId, userId: q.id }, include: INCLUYE, orderBy: [{ fecha: 'desc' }, { id: 'desc' }], take: 100 }),
      gente.length ? this.delMes(companyId, mes, { userId: { in: gente }, tipo: { notIn: [...PRIVADAS] } }) : Promise.resolve([] as Fila[]),
    ]);
    const cargos = await this.cargosDe(companyId, [...propias, ...suyas].map((f) => f.id));
    return {
      mes,
      tieneGente: gente.length > 0,
      // Quien las decide lo hace desde su módulo.
      gestiona: Boolean(q.papel),
      mias: propias.map((f) => this.aFila(f, cargos.get(f.id), true)),
      equipo: suyas.map((f) => this.aFila(f, cargos.get(f.id), false)),
    };
  }

  async detalle(sesion: Sesion, companyIdRaw: number | null, id: number) {
    const companyId = requireCompanyId(companyIdRaw);
    const q = await this.quien(sesion, companyId);
    const f = await this.buscar(companyId, id);
    const esMia = f.userId === q.id;
    if (!q.papel && !esMia && (PRIVADAS.has(f.tipo) || !(await this.genteDe(q, companyId)).includes(f.userId))) throw new NotFoundException('No encontré esa incidencia.');
    return this.armarDetalle(q, companyId, f);
  }

  private async armarDetalle(q: Quien, companyId: number, f: Fila) {
    const esMia = f.userId === q.id;
    const conMontos = Boolean(q.papel) || esMia;
    const desde = new Date(`${addDaysToKey(dia(f.fecha), -90)}T00:00:00.000Z`);
    const cuenta: Prisma.IncidenciaPersonalWhereInput = {
      companyId,
      userId: f.userId,
      fecha: { gte: desde, lte: f.fecha },
      estado: { not: 'CANCELADA' },
      OR: [{ decision: null }, { decision: { not: 'JUSTIFICADA' } }],
    };
    const [hechos, en90, mismoTipo, cargos, medida, gente, laVen] = await Promise.all([
      this.hechos.de(f),
      this.prisma.incidenciaPersonal.count({ where: cuenta }),
      this.prisma.incidenciaPersonal.count({ where: { ...cuenta, ...(f.asunto ? { asunto: f.asunto } : { tipo: f.tipo }) } }),
      this.cargosDe(companyId, [f.id]),
      f.medidaId ? this.prisma.medidaDisciplinaria.findFirst({ where: { id: f.medidaId, companyId }, select: { id: true, estado: true, pdfUrl: true } }) : null,
      this.prisma.user.findMany({ where: { id: { in: [f.decididaPorId, f.direccionPorId].filter((x): x is number => x != null) } }, select: { id: true, nombre: true } }),
      this.quienesLaVen(q, companyId, f),
    ]);
    const nombre = new Map(gente.map((g) => [g.id, g.nombre]));
    const cargo = cargos.get(f.id);
    const fila = this.aFila(f, cargo, conMontos);
    return {
      ...fila,
      hechos,
      en90Dias: en90,
      delMismoTipo: mismoTipo,
      version: { pedidaAt: iso(f.versionPedidaAt), texto: f.version, at: iso(f.versionAt) },
      decision: f.decision
        ? {
            clave: f.decision,
            nota: f.decisionNota,
            por: f.decididaPorId ? nombre.get(f.decididaPorId) ?? null : null,
            at: iso(f.decididaAt),
            causa: f.causaDescuento,
            montoPropuesto: conMontos && f.montoPropuesto != null ? Number(f.montoPropuesto) : null,
            direccion: f.direccion ? { estado: f.direccion, por: f.direccionPorId ? nombre.get(f.direccionPorId) ?? null : null, at: iso(f.direccionAt) } : null,
          }
        : null,
      // La nota de dirección cuando no autorizó y la regresó.
      notaAnterior: !f.decision ? f.decisionNota : null,
      // Puede ser un papel médico: su jefe no lo abre.
      justificanteUrl: conMontos ? f.justificanteUrl : null,
      medida: medida ? { id: medida.id, estado: medida.estado, pdfUrl: medida.pdfUrl } : null,
      cargo: cargo ? { id: cargo.id, estado: cargo.estado } : null,
      laVen,
      puede: this.puede(q, f, cargo, medida),
      /** Lo que ella decide ya queda autorizado. */
      autoriza: q.papel === 'DIRECCION',
      opciones: this.opciones(q, f),
    };
  }

  /** Lo que esta persona puede hacer con esta incidencia; la pantalla no lo adivina. */
  private puede(q: Quien, f: Fila, cargo: Cargo | undefined, medida: { estado: string } | null) {
    const { clave } = situacionDe({ ...f, monto: f.monto == null ? null : Number(f.monto), cargo: cargo?.estado ?? null, conDescuento: f.nominaDescuentoId != null });
    const gestiona = Boolean(q.papel) && q.id !== f.userId;
    const conCargo = Boolean(cargo && cargo.estado !== 'RECHAZADO');
    // Lo leve que el sistema dejó como registro lo puede cambiar RH sin «reabrir» nada.
    const leveSinTocar = f.decision === 'SOLO_REGISTRO' && f.decididaPorId == null && LEVES.has(String(f.asunto));
    const porDecidir = !conCargo && (clave === 'POR_DECIDIR' || leveSinTocar);
    return {
      decidir: gestiona && porDecidir,
      pedirVersion: gestiona && porDecidir && f.user.isActive !== false && !f.version,
      autorizar: q.papel === 'DIRECCION' && q.id !== f.userId && this.esperaDireccion(f),
      reabrir: gestiona && !conCargo && !leveSinTocar && this.porQueNoSeReabre(q, f, medida) === null,
      cargoPorPerdida: gestiona && porDecidir && f.asunto === 'HERRAMIENTA_TARDE',
      editar: gestiona && !conCargo && f.origen === 'RH' && f.estado === 'REGISTRADA' && (f.decision == null || f.decision === 'SOLO_REGISTRO'),
      escribirVersion: q.id === f.userId && sePuedeEscribirVersion(f),
    };
  }

  private esperaDireccion(f: IncidenciaPersonal): boolean {
    if (f.estado !== 'REGISTRADA') return false;
    if (f.decision === 'DESCUENTO') return f.direccion === 'PENDIENTE';
    return f.decision === 'SOLO_REGISTRO' && APLICABLES_A_NOMINA.has(f.tipo) && Number(f.monto) > 0;
  }

  private opciones(q: Quien, f: Fila) {
    const falta = f.asunto === 'SIN_CHECADA' || f.tipo === 'FALTA_INJUSTIFICADA';
    const descuento = porQueNoSeDescuenta({ asunto: f.asunto, tipo: f.tipo, causa: falta ? 'DIA_NO_TRABAJADO' : 'ADEUDO' });
    const direccion = q.papel === 'DIRECCION';
    return [
      { clave: 'SOLO_REGISTRO' as const, titulo: falta ? 'Falta injustificada' : 'Solo registro', texto: falta ? 'Queda así en su expediente, sin descuento' : 'Queda en su expediente', noProcede: null },
      { clave: 'LLAMADA_ATENCION' as const, titulo: 'Llamada de atención', texto: 'Por escrito; la firma de enterado', noProcede: null },
      { clave: 'DESCUENTO' as const, titulo: 'Descuento', texto: direccion ? (falta ? 'El día que no trabajó' : 'Por un adeudo') : 'Lo decide Dirección', noProcede: descuento, causa: falta ? 'DIA_NO_TRABAJADO' : 'ADEUDO' },
      ...(f.asunto === 'SIN_CHECADA'
        ? [{ clave: 'JUSTIFICADA' as const, titulo: 'Falta justificada', texto: 'No le afecta en su nómina', noProcede: canJustifyAbsence(q) ? null : 'La justifican Recursos Humanos o Dirección General.' }]
        : []),
    ];
  }

  private async quienesLaVen(q: Quien, companyId: number, f: Fila): Promise<string[]> {
    const [general, rh] = await Promise.all([this.aprobaciones.supervisorGeneral(companyId), this.aprobaciones.idsRh(companyId)]);
    const gente = rh.length ? await this.prisma.user.findMany({ where: { id: { in: rh } }, select: { id: true, nombre: true } }) : [];
    const lista = [{ id: f.user.id, nombre: f.user.nombre }, f.user.manager, general, ...gente].filter((x): x is { id: number; nombre: string } => Boolean(x));
    const vistos = new Set<number>();
    const nombres = lista.filter((x) => !vistos.has(x.id) && vistos.add(x.id)).filter((x) => x.id !== q.id).map((x) => x.nombre);
    return [...nombres, ...(vistos.has(q.id) || q.papel ? ['tú'] : []), ...(q.papel === 'DIRECCION' ? [] : ['Dirección'])];
  }

  private mes(raw?: string): string {
    const m = String(raw ?? '').trim();
    if (!m) return workDateKey(new Date()).slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) throw new BadRequestException('Mes inválido.');
    return m;
  }

  private delMes(companyId: number, mes: string, extra: Prisma.IncidenciaPersonalWhereInput): Promise<Fila[]> {
    const [a, m] = mes.split('-').map(Number) as [number, number];
    return this.prisma.incidenciaPersonal.findMany({
      where: {
        companyId,
        ...extra,
        OR: [
          { fecha: { gte: new Date(Date.UTC(a, m - 1, 1)), lt: new Date(Date.UTC(a, m, 1)) } },
          { estado: 'REGISTRADA', decision: null },
          { estado: 'REGISTRADA', decision: 'DESCUENTO', direccion: 'PENDIENTE' },
        ],
      },
      include: INCLUYE,
      orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
      take: 1000,
    });
  }

  private async plantilla(companyId: number) {
    const gente = await this.prisma.user.findMany({
      where: { isActive: true, companyMemberships: { some: { companyId } } },
      orderBy: { nombre: 'asc' },
      select: {
        id: true, nombre: true, email: true, avatarUrl: true, puesto: true, employeeNumber: true, managerId: true, roleKey: true,
        perfil: { select: { curp: true, rfc: true, nss: true, contactoEmergenciaTelefono: true } },
      },
    });
    return gente
      .filter((u) => !isNonEmployeeEmail(u.email))
      .map((u) => ({ id: u.id, nombre: u.nombre, avatarUrl: u.avatarUrl, puesto: u.puesto, falta: faltantesDelExpediente(u) }));
  }

  /** A quién ve como jefe: la misma gente que en la pizarra, sin él. */
  private async genteDe(q: Quien, companyId: number): Promise<number[]> {
    const { scoped } = await this.pizarra.resolveScope({ id: q.id, email: q.email, roleKey: q.roleKey, isSuperAdmin: false }, companyId, true);
    return scoped.filter((u) => u.id !== q.id && !noSeMide(u)).map((u) => u.id);
  }

  // ─────────────────────────────────────────────────────────── decidir

  async decidir(sesion: Sesion, companyIdRaw: number | null, id: number, body: { medida?: unknown; nota?: unknown; monto?: unknown; causa?: unknown }) {
    const companyId = requireCompanyId(companyIdRaw);
    const q = await this.quien(sesion, companyId);
    this.exigirGestion(q);
    const f = await this.buscar(companyId, id);
    this.ajena(q, f);
    const cargo = (await this.cargosDe(companyId, [id])).get(id);
    if (!this.puede(q, f, cargo, null).decidir) throw new ConflictException(cargo && cargo.estado !== 'RECHAZADO' ? 'Ya tiene un cargo por pérdida en curso.' : 'Esta incidencia ya se decidió. Ábrela de nuevo si hay que cambiarla.');
    const texto = nota(body?.nota);
    const medida = String(body?.medida ?? '').trim().toUpperCase() as Decision;
    const base = { decision: medida, decisionNota: texto || null, decididaPorId: q.id, decididaAt: new Date() };

    switch (medida) {
      case 'SOLO_REGISTRO':
        await this.guardar(f, { ...base, ...(f.asunto === 'SIN_CHECADA' ? { tipo: 'FALTA_INJUSTIFICADA' } : {}) });
        break;
      case 'SIN_EFECTO':
        if (texto.length < 3) throw new BadRequestException('Cuenta por qué queda sin efecto.');
        await this.guardar(f, { ...base, estado: 'CANCELADA' });
        break;
      case 'JUSTIFICADA':
        if (f.asunto !== 'SIN_CHECADA') throw new BadRequestException('Solo se justifica una falta.');
        if (texto.length < JUSTIFICATION_MOTIVO_MINIMO) throw new BadRequestException(`Escribe el motivo de la falta justificada (mínimo ${JUSTIFICATION_MOTIVO_MINIMO} letras).`);
        await this.justificaciones
          .justify({ id: q.id, email: q.email, roleKey: q.roleKey }, { userId: f.userId, fecha: dia(f.fecha), motivo: texto }, companyId)
          // Alguien la justificó en Asistencia hace un momento: es lo mismo que se pide aquí.
          .catch((e) => { if (!(e instanceof ConflictException)) throw e; });
        await this.guardar(f, { ...base, tipo: 'FALTA_JUSTIFICADA' });
        break;
      case 'LLAMADA_ATENCION': {
        await this.guardar(f, base);
        const hechos = `${f.concepto} (${dia(f.fecha).split('-').reverse().join('/')}).${texto ? ` ${texto}` : ''}`;
        try {
          const m = await this.medidas.crear({ id: q.id, roleKey: q.roleKey }, companyId, { userId: f.userId, tipo: 'AMONESTACION_ESCRITA', hechos, descargo: f.version ?? undefined });
          await this.prisma.incidenciaPersonal.update({ where: { id, companyId }, data: { medidaId: m.id } });
        } catch (e) {
          // Sin la hoja no hay llamada de atención: vuelve a quedar como estaba.
          await this.prisma.incidenciaPersonal.update({ where: { id, companyId }, data: { decision: f.decision, decisionNota: f.decisionNota, decididaPorId: f.decididaPorId, decididaAt: f.decididaAt } });
          throw e;
        }
        break;
      }
      case 'DESCUENTO': {
        const causa = String(body?.causa ?? '').trim().toUpperCase();
        const no = porQueNoSeDescuenta({ asunto: f.asunto, tipo: f.tipo, causa });
        if (no) throw new BadRequestException(no);
        const monto = causa === 'ADEUDO' ? this.importe(body?.monto) : null;
        if (causa === 'ADEUDO' && texto.length < 5) throw new BadRequestException('Explica de qué es el adeudo.');
        await this.guardar(f, { ...base, causaDescuento: causa, montoPropuesto: monto, direccion: 'PENDIENTE' });
        if (q.papel === 'DIRECCION') {
          try {
            return await this.autorizar(q, companyId, await this.buscar(companyId, id));
          } catch (e) {
            await this.prisma.incidenciaPersonal.updateMany({ where: { id, companyId, estado: 'REGISTRADA', direccion: 'PENDIENTE' }, data: SIN_DECIDIR });
            throw e;
          }
        }
        await this.jerarquia.pedirDecisionADireccion(companyId, q.id, {
          title: 'Descuento por autorizar',
          message: `${f.user.nombre}: ${f.concepto}. ${causa === 'ADEUDO' ? `${pesos(monto!)}. ` : 'El día que no trabajó. '}${texto}`.trim().slice(0, 300),
          category: 'hr',
          entityType: ENTIDAD,
          relatedEntityId: id,
          relatedUrl: `${RUTA_INCIDENCIAS}?id=${id}`,
          triggerUserId: q.id,
        });
        break;
      }
      default:
        throw new BadRequestException('Elige qué procede.');
    }

    if (medida === 'LLAMADA_ATENCION') await this.avisarPersona(q, companyId, f, 'Llamada de atención', `${f.concepto}. Te van a dar la hoja para que la firmes de enterado.`);
    else if ((f.versionPedidaAt || f.version) && medida === 'SOLO_REGISTRO') await this.avisarPersona(q, companyId, f, 'Tu incidencia ya se revisó', `${f.concepto}: queda solo como registro.`);
    else if ((f.versionPedidaAt || f.version) && medida === 'SIN_EFECTO') await this.avisarPersona(q, companyId, f, 'Tu incidencia quedó sin efecto', `${f.concepto}: ya no cuenta.`);
    return this.armarDetalle(q, companyId, await this.buscar(companyId, id));
  }

  private importe(v: unknown): number {
    const n = Number(v);
    if (v == null || v === '' || !Number.isFinite(n) || n <= 0) throw new BadRequestException('Escribe de cuánto es el descuento.');
    return roundMoney(n);
  }

  /** Solo escribe si nadie la movió mientras tanto. */
  private async guardar(f: Fila, data: Prisma.IncidenciaPersonalUncheckedUpdateManyInput) {
    const { count } = await this.prisma.incidenciaPersonal.updateMany({ where: { id: f.id, companyId: f.companyId, updatedAt: f.updatedAt, estado: 'REGISTRADA' }, data });
    if (count !== 1) throw new ConflictException('Alguien más acaba de cambiar esta incidencia. Revísala otra vez.');
  }

  /** Dirección autoriza el descuento (entra a la nómina en ese momento) o lo regresa con su motivo. */
  async decideDireccion(sesion: Sesion, companyIdRaw: number | null, id: number, body: { accion?: unknown; motivo?: unknown }) {
    const companyId = requireCompanyId(companyIdRaw);
    const q = await this.quien(sesion, companyId);
    if (q.papel !== 'DIRECCION') throw new ForbiddenException('Un descuento solo lo autoriza Dirección.');
    const f = await this.buscar(companyId, id);
    this.ajena(q, f);
    if (!this.esperaDireccion(f)) throw new ConflictException('Este descuento ya se decidió.');
    if (body?.accion === 'autorizar') return this.autorizar(q, companyId, f);
    if (body?.accion !== 'rechazar') throw new BadRequestException('Elige autorizar o no autorizar.');
    const motivo = nota(body?.motivo);
    if (motivo.length < 3) throw new BadRequestException('Escribe por qué no se autoriza.');
    await this.guardar(f, { ...SIN_DECIDIR, decisionNota: `Dirección no autorizó el descuento: ${motivo}`.slice(0, 500), direccionPorId: q.id, direccionAt: new Date() });
    void this.jerarquia.decisionTomada(ENTIDAD, id, companyId);
    if (f.decididaPorId && f.decididaPorId !== q.id) {
      await this.avisar(f.decididaPorId, q, companyId, f, 'Dirección no autorizó el descuento', `${f.user.nombre}: ${f.concepto}. ${motivo}`, `${RUTA_INCIDENCIAS}?id=${id}`);
    }
    return this.armarDetalle(q, companyId, await this.buscar(companyId, id));
  }

  private async autorizar(q: Quien, companyId: number, f: Fila) {
    const fecha = dia(f.fecha);
    const hoy = workDateKey(new Date());
    const esFalta = f.causaDescuento === 'DIA_NO_TRABAJADO' || (!f.causaDescuento && f.tipo === 'FALTA_INJUSTIFICADA');
    const sueldo = Number((await this.prisma.userProfile.findUnique({ where: { userId: f.userId }, select: { sueldoSemanal: true } }))?.sueldoSemanal ?? 0) || null;
    let monto = Number(f.montoPropuesto ?? f.monto ?? 0);
    if (f.causaDescuento === 'DIA_NO_TRABAJADO') {
      const diario = sueldoDiario(sueldo);
      if (diario == null) throw new BadRequestException('Falta su sueldo semanal en Nómina para calcular el día.');
      monto = roundMoney(diario);
    } else if (f.causaDescuento === 'ADEUDO' && sueldo) {
      const tope = topeSemanalArt110(sueldo, minimoDiarioDe(Number(hoy.slice(0, 4))) ?? undefined);
      if (monto > tope) throw new BadRequestException(`Pasa de lo que la ley deja descontar por semana (${pesos(tope)}, art. 110 LFT). Repártelo en cuotas desde «Cargos por pérdida».`);
    }
    if (!(monto > 0)) throw new BadRequestException('El descuento no tiene monto.');
    const falta = f.asunto === 'SIN_CHECADA' || f.tipo === 'FALTA_INJUSTIFICADA';
    await this.prisma.$transaction(async (tx) => {
      const semana = await semanaParaDescontar(tx, companyId, falta ? fecha : f.semanaNomina && !f.causaDescuento ? f.semanaNomina : hoy, hoy);
      const { count } = await tx.incidenciaPersonal.updateMany({ where: { id: f.id, companyId, estado: 'REGISTRADA', nominaDescuentoId: null, updatedAt: f.updatedAt }, data: { estado: 'APLICADA' } });
      if (count !== 1) throw new ConflictException('Alguien más acaba de cambiar esta incidencia. Revísala otra vez.');
      const nominaDescuentoId = await descontar(tx, {
        companyId, semanaId: semana.id, userId: f.userId, dia: fecha, esFalta, concepto: esFalta ? conceptoFalta(fecha) : f.concepto, monto, actorId: q.id,
      });
      await tx.incidenciaPersonal.update({
        where: { id: f.id, companyId },
        data: {
          nominaDescuentoId, monto, semanaNomina: semana.lunes, decision: 'DESCUENTO', direccion: 'AUTORIZADO', direccionPorId: q.id, direccionAt: new Date(),
          ...(f.asunto === 'SIN_CHECADA' ? { tipo: 'FALTA_INJUSTIFICADA' as const } : {}),
        },
      });
    });
    void this.jerarquia.decisionTomada(ENTIDAD, f.id, companyId);
    await this.avisarPersona(q, companyId, f, 'Descuento autorizado', `${f.concepto}: ${pesos(monto)} en tu nómina.`);
    if (f.decididaPorId && f.decididaPorId !== q.id) {
      await this.avisar(f.decididaPorId, q, companyId, f, 'Dirección autorizó el descuento', `${f.user.nombre}: ${f.concepto}.`, `${RUTA_INCIDENCIAS}?id=${f.id}`);
    }
    return this.armarDetalle(q, companyId, await this.buscar(companyId, f.id));
  }

  // ─────────────────────────────────────────────────────────── deshacer

  private porQueNoSeReabre(q: Quien, f: Fila, medida: { estado: string } | null): string | null {
    if (f.decision == null && f.estado === 'REGISTRADA') return 'Todavía no se decide.';
    if (f.estado === 'APLICADA') return q.papel === 'DIRECCION' ? null : 'Ya está en la nómina: solo Dirección la abre de nuevo.';
    if (f.decididaPorId == null && f.decision === 'SIN_EFECTO') return 'Se cerró sola porque se corrigió en su módulo.';
    if (f.decision === 'JUSTIFICADA' && !canJustifyAbsence(q)) return 'La quitan Recursos Humanos o Dirección General.';
    if (f.decision === 'LLAMADA_ATENCION' && medida && !['BORRADOR', 'ANULADA'].includes(medida.estado)) return 'Ya se le notificó la llamada de atención. Anúlala primero en «Medidas».';
    return null;
  }

  /** «Abrir de nuevo»: deshace la medida (anula la hoja en borrador, quita el descuento o la justificación). */
  async reabrir(sesion: Sesion, companyIdRaw: number | null, id: number) {
    const companyId = requireCompanyId(companyIdRaw);
    const q = await this.quien(sesion, companyId);
    this.exigirGestion(q);
    const f = await this.buscar(companyId, id);
    this.ajena(q, f);
    const cargo = (await this.cargosDe(companyId, [id])).get(id);
    if (cargo && cargo.estado !== 'RECHAZADO') throw new ConflictException('Tiene un cargo por pérdida en curso: se deshace en «Cargos por pérdida».');
    const medida = f.medidaId ? await this.prisma.medidaDisciplinaria.findFirst({ where: { id: f.medidaId, companyId }, select: { id: true, estado: true } }) : null;
    const no = this.porQueNoSeReabre(q, f, medida);
    if (no) throw new ConflictException(no);

    if (medida?.estado === 'BORRADOR') await this.medidas.actualizarEstado({ id: q.id, roleKey: q.roleKey }, companyId, medida.id, 'ANULADA');
    if (f.decision === 'JUSTIFICADA') {
      const j = await this.prisma.attendanceJustification.findFirst({ where: { companyId, userId: f.userId, date: new Date(`${dia(f.fecha)}T00:00:00.000Z`) }, select: { id: true } });
      if (j) await this.justificaciones.remove({ id: q.id, email: q.email, roleKey: q.roleKey }, j.id, companyId);
    }
    await this.prisma.$transaction(async (tx) => {
      if (f.estado === 'APLICADA' && f.nominaDescuentoId) {
        const d = await tx.nominaDescuento.findFirst({ where: { id: f.nominaDescuentoId, companyId }, select: { id: true, semana: { select: { estado: true } } } });
        if (d?.semana.estado === 'CERRADA') throw new ConflictException('Esa semana de nómina ya se cerró: el descuento se corrige en Nómina.');
        if (d) await tx.nominaDescuento.deleteMany({ where: { id: d.id, companyId } });
      }
      const { count } = await tx.incidenciaPersonal.updateMany({
        where: { id, companyId, updatedAt: f.updatedAt },
        data: {
          ...SIN_DECIDIR,
          estado: 'REGISTRADA',
          nominaDescuentoId: null,
          ...(f.causaDescuento ? { monto: null } : {}),
          ...(f.asunto === 'SIN_CHECADA' ? { tipo: 'OTRO' as const } : {}),
        },
      });
      if (count !== 1) throw new ConflictException('Alguien más acaba de cambiar esta incidencia. Revísala otra vez.');
    });
    void this.jerarquia.decisionTomada(ENTIDAD, id, companyId);
    if (f.decision === 'LLAMADA_ATENCION' || f.estado === 'APLICADA') await this.avisarPersona(q, companyId, f, 'Tu incidencia se abrió de nuevo', `${f.concepto}: lo decidido ya no cuenta; la están revisando otra vez.`);
    return this.armarDetalle(q, companyId, await this.buscar(companyId, id));
  }

  // ─────────────────────────────────────────────────────────── su versión

  async pedirVersion(sesion: Sesion, companyIdRaw: number | null, id: number) {
    const companyId = requireCompanyId(companyIdRaw);
    const q = await this.quien(sesion, companyId);
    this.exigirGestion(q);
    const f = await this.buscar(companyId, id);
    this.ajena(q, f);
    if (f.version) throw new ConflictException('Ya escribió su versión.');
    if (f.user.isActive === false) throw new BadRequestException('Su cuenta está desactivada: no la va a ver.');
    if (!this.puede(q, f, undefined, null).decidir) throw new ConflictException('Esta incidencia ya se decidió.');
    await this.prisma.incidenciaPersonal.update({ where: { id, companyId }, data: { versionPedidaAt: new Date() } });
    await this.notificar({
      userId: f.userId,
      type: 'INCIDENCIA_VERSION_PEDIDA',
      category: 'hr',
      title: 'Cuéntanos qué pasó',
      message: `${f.concepto}. Escribe tu versión antes de que se decida.`,
      relatedEntityId: id,
      entityType: ENTIDAD,
      relatedUrl: `${RUTA_MIS_INCIDENCIAS}?id=${id}`,
      priority: 'high',
      triggerUserId: q.id,
      companyId,
      dedupeSeconds: 600,
    });
    return this.armarDetalle(q, companyId, await this.buscar(companyId, id));
  }

  async escribirVersion(sesion: Sesion, companyIdRaw: number | null, id: number, body: { texto?: unknown }) {
    const companyId = requireCompanyId(companyIdRaw);
    const q = await this.quien(sesion, companyId);
    const f = await this.buscar(companyId, id);
    if (f.userId !== q.id) throw new NotFoundException('No encontré esa incidencia.');
    if (!sePuedeEscribirVersion(f)) throw new ConflictException('Esta incidencia ya se decidió. Si algo está mal, habla con Recursos Humanos.');
    const v = limpiarVersion(body?.texto);
    if ('error' in v) throw new BadRequestException(v.error);
    await this.prisma.incidenciaPersonal.update({ where: { id, companyId }, data: { version: v.texto, versionAt: new Date() } });
    const rh = await this.aprobaciones.idsRh(companyId, q.id);
    const destino = rh.length ? rh : await this.aprobaciones.idsDireccion(companyId, q.id);
    for (const userId of destino) {
      await this.notificar({
        userId,
        type: 'INCIDENCIA_VERSION_RECIBIDA',
        category: 'hr',
        title: `${q.nombre} escribió su versión`,
        message: `${f.concepto}: ${v.texto}`.slice(0, 300),
        relatedEntityId: id,
        entityType: ENTIDAD,
        relatedUrl: `${RUTA_INCIDENCIAS}?id=${id}`,
        triggerUserId: q.id,
        companyId,
        dedupeSeconds: 600,
      });
    }
    return this.armarDetalle(q, companyId, await this.buscar(companyId, id));
  }

  // ─────────────────────────────────────────────────────────── avisos

  private avisarPersona(q: Quien, companyId: number, f: Fila, title: string, message: string) {
    return this.avisar(f.userId, q, companyId, f, title, message, `${RUTA_MIS_INCIDENCIAS}?id=${f.id}`);
  }

  private async avisar(userId: number, q: Quien, companyId: number, f: Fila, title: string, message: string, relatedUrl: string) {
    await this.notificar({
      userId, type: 'INCIDENCIA_RESUELTA', category: 'hr', title, message: message.slice(0, 300), relatedEntityId: f.id, entityType: ENTIDAD, relatedUrl, triggerUserId: q.id, companyId, dedupeSeconds: 0,
    });
  }

  /** Que un aviso no salga no deshace lo que ya se decidió. */
  private async notificar(aviso: Parameters<NotificationsService['createNotification']>[0]) {
    await this.avisos.createNotification(aviso).catch((e) => this.logger.warn(`Aviso de incidencia ${aviso.relatedEntityId}: ${e instanceof Error ? e.message : e}`));
  }
}

const SIN_DECIDIR = {
  decision: null,
  decisionNota: null,
  decididaPorId: null,
  decididaAt: null,
  medidaId: null,
  montoPropuesto: null,
  causaDescuento: null,
  direccion: null,
  direccionPorId: null,
  direccionAt: null,
} as const;
