import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ActivityEvidenceService } from '../../activities/evidence/activity-evidence.service.js';
import { ActivityNonComplianceService } from '../../activities/activity-non-compliance.service.js';
import { ACTIVITY_STATUS, normalizeActivityStatus } from '../../activities/activity-status.js';
import { canCancelActivity, chainExecutorIds, chainPeopleIds, loadActivityChain } from '../../activities/activity-superiors.js';
import { fechaNueva } from '../../activities/reprogramar-lote.js';
import { MyActivitiesService } from '../../me/my-activities.service.js';
import { puedeRegresarEvidencia, revisaTodo } from '../../me/revision-evidencias.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { workDateColumn, workDateKey } from '../../common/time/workday.js';
import {
  dentroDeLaVentana,
  esDeHoy,
  esReciente,
  type ActorCorreccion,
  type AplicarCorreccion,
  type CampoCorreccion,
  type DatosCorreccion,
  type ModuloCorregible,
  type OpcionInterna,
} from '../correcciones-reglas.js';
import { PersonasCorreccionService } from '../personas.service.js';

const REGRESAR = 'regresar-evidencia:';

/**
 * Una actividad (`registro` = su id). Quien la entregó por error retira su entrega el mismo día, mientras no la hayan
 * revisado. Una cancelada o una «No cumplida» por error la arregla un superior; quien la ejecuta se lo pide.
 */
@Injectable()
export class ActividadCorregible implements ModuloCorregible {
  readonly modulo = 'actividad';

  constructor(
    private readonly prisma: PrismaService,
    private readonly evidencia: ActivityEvidenceService,
    private readonly noCumplidas: ActivityNonComplianceService,
    private readonly revisiones: MyActivitiesService,
    private readonly personas: PersonasCorreccionService,
  ) {}

  private id(registro: string): number {
    const id = Number(registro);
    if (!Number.isInteger(id) || id <= 0) throw new NotFoundException('Actividad no encontrada');
    return id;
  }

  async leer(registro: string, actor: ActorCorreccion, companyId: number) {
    const id = this.id(registro);
    const ahora = new Date();
    const chain = await loadActivityChain(this.prisma, id, companyId);
    const [gente, actividad, evidencias] = await Promise.all([
      this.personas.activas(companyId),
      this.prisma.activity.findFirst({ where: { id, companyId }, select: { fechaInicio: true, cancelledAt: true, cancelledById: true } }),
      this.prisma.activityEvidence.findMany({
        where: { activityId: id, companyId },
        select: { userId: true, status: true, reviewStatus: true, reviewedAt: true, reviewedById: true, exitPhotoUploadedAt: true, completedAt: true },
      }),
    ]);
    const estatus = normalizeActivityStatus(chain.estatus);
    const manda = canCancelActivity(actor, chain);
    const ejecuta = chainExecutorIds(chain).includes(actor.id);
    const suya = chainPeopleIds(chain).includes(actor.id);
    const opciones: OpcionInterna[] = [];

    // 1. Retirar lo que entregué por error.
    const mia = evidencias.find((e) => e.userId === actor.id);
    const entregadaAt = mia?.exitPhotoUploadedAt ?? mia?.completedAt ?? null;
    if (
      mia?.status === 'COMPLETED' &&
      mia.reviewStatus === 'PENDING' &&
      esDeHoy(entregadaAt, ahora) &&
      (estatus === ACTIVITY_STATUS.POR_VALIDAR || estatus === ACTIVITY_STATUS.EN_PROCESO) &&
      // Con la jornada cerrada, la abierta se cerraría como «No cumplida»: primero se reabre la jornada.
      !(await this.yaSalioHoy(actor.id, companyId, ahora))
    ) {
      opciones.push(
        this.personas.directa({
          clave: 'retirar-entrega',
          titulo: 'La entregué por error',
          detalle: 'Se quita tu foto de salida, conservas las demás y sigues donde ibas.',
          boton: 'Seguir trabajando',
          pideMotivo: !dentroDeLaVentana(entregadaAt, ahora),
        }),
      );
    }

    const hoy = workDateKey(ahora);
    const original = actividad?.fechaInicio ? workDateKey(actividad.fechaInicio) : null;
    const fecha: CampoCorreccion = {
      clave: 'fecha',
      tipo: 'fecha',
      etiqueta: 'Día en que se hará',
      obligatorio: true,
      valor: original && original > hoy ? original : hoy,
    };
    const superiores = (extra?: number | null) => {
      const jefes = gente.filter((g) => g.id !== actor.id && canCancelActivity(g, chain));
      const directo = this.personas.jefeDe(actor.id, gente).filter((j) => jefes.some((x) => x.id === j));
      const quien = extra && jefes.some((x) => x.id === extra) ? [extra] : [];
      const ids = [...new Set([...quien, ...directo])];
      return ids.length ? ids : this.personas.direccion(gente).filter((d) => d !== actor.id);
    };

    // 2. Cancelada por error.
    if (estatus === ACTIVITY_STATUS.CANCELADA) {
      const base = { clave: 'reactivar', titulo: 'Se canceló por error', detalle: 'Vuelve a quedar abierta para el día que elijas.', campos: [fecha] };
      if (manda) opciones.push(this.personas.directa({ ...base, boton: 'Reactivar' }));
      else if (suya && esReciente(actividad?.cancelledAt, ahora)) {
        opciones.push(
          this.personas.pedida({ ...base, tituloParaQuienDecide: `Reactivar «${chain.titulo}»`, decidenIds: superiores(actividad?.cancelledById) }, gente),
        );
      }
    }

    // 3. «No cumplida» por error: a diferencia de reprogramar, deja de contar en su desempeño.
    if (estatus === ACTIVITY_STATUS.NO_CUMPLIDA) {
      const ultimo = await this.prisma.activityNonCompliance.findFirst({
        where: { activityId: id, companyId, reprogramadaAt: null },
        orderBy: { registradoAt: 'desc' },
        select: { registradoAt: true, registradoPorId: true, estatusPrevio: true },
      });
      const entregada = normalizeActivityStatus(ultimo?.estatusPrevio) === ACTIVITY_STATUS.POR_VALIDAR;
      const base = {
        clave: 'quitar-no-cumplida',
        titulo: 'No debió quedar como no cumplida',
        detalle: entregada ? 'Vuelve a «Por validar» y no cuenta en el desempeño.' : 'Se reabre para el día que elijas y no cuenta en el desempeño.',
        campos: entregada ? [] : [fecha],
      };
      if (manda) opciones.push(this.personas.directa({ ...base, boton: 'Corregir' }));
      else if (ejecuta && esReciente(ultimo?.registradoAt, ahora)) {
        opciones.push(
          this.personas.pedida(
            { ...base, tituloParaQuienDecide: `Quitar «No cumplida» de «${chain.titulo}»`, decidenIds: superiores(ultimo?.registradoPorId) },
            gente,
          ),
        );
      }
    }

    // 4. Aprobé una evidencia por error (quien la aprobó en 24 h; dirección, siempre).
    for (const e of evidencias) {
      if (e.reviewStatus !== 'APPROVED' || !e.reviewedAt || e.userId === actor.id) continue;
      const permiso = puedeRegresarEvidencia({
        direccion: revisaTodo({ ...actor, permissions: actor.permissions ?? null }),
        aproboEl: e.reviewedById === actor.id,
        aprobadaAt: e.reviewedAt,
        ahora,
      });
      if (!permiso.ok) continue;
      const nombre = chain.nombres.get(e.userId) || gente.find((g) => g.id === e.userId)?.nombre || 'esta persona';
      opciones.push(
        this.personas.directa({
          clave: `${REGRESAR}${e.userId}`,
          titulo: evidencias.length > 1 ? `Regresar a revisión la evidencia de ${nombre}` : 'Se aprobó por error',
          detalle: 'La evidencia vuelve a «Por revisar».',
          boton: 'Regresar a revisión',
        }),
      );
    }
    return { titulo: chain.titulo, personaId: chain.responsableId, opciones };
  }

  private async yaSalioHoy(userId: number, companyId: number, ahora: Date): Promise<boolean> {
    return (await this.prisma.attendance.count({ where: { userId, companyId, type: 'salida', workDate: workDateColumn(ahora) } })) > 0;
  }

  /** El día elegido a la hora que tenía la actividad. */
  private async fecha(id: number, companyId: number, datos: DatosCorreccion): Promise<string | undefined> {
    if (!datos.fecha) return undefined;
    const a = await this.prisma.activity.findFirst({ where: { id, companyId }, select: { fechaInicio: true, fechaMaxima: true } });
    return fechaNueva(datos.fecha, a?.fechaInicio ?? a?.fechaMaxima, new Date())?.toISOString();
  }

  async validar(p: { datos: DatosCorreccion }) {
    if (p.datos.fecha && p.datos.fecha < workDateKey(new Date())) throw new BadRequestException('Elige hoy o un día que venga');
  }

  async aplicar({ registro, clave, datos, actor, companyId }: AplicarCorreccion): Promise<string> {
    const id = this.id(registro);
    const quien = { id: actor.id, email: actor.email, roleKey: actor.roleKey };
    if (clave === 'retirar-entrega') {
      const ev = await this.prisma.activityEvidence.findFirst({
        where: { activityId: id, userId: actor.id, companyId },
        select: { exitPhotoUploadedAt: true, completedAt: true },
      });
      const reciente = dentroDeLaVentana(ev?.exitPhotoUploadedAt ?? ev?.completedAt, new Date());
      const r = await this.evidencia.retirarEntrega({
        activityId: id,
        userId: actor.id,
        motivo: datos.motivo || 'La retiró la propia persona',
        reabrirReloj: reciente,
        companyId,
      });
      return r.message;
    }
    if (clave === 'reactivar') {
      await this.noCumplidas.reactivarCancelada(id, { fecha: await this.fecha(id, companyId, datos), motivo: datos.motivo }, quien, companyId);
      return 'Actividad reactivada';
    }
    if (clave === 'quitar-no-cumplida') {
      await this.noCumplidas.quitarPorError(id, { fecha: await this.fecha(id, companyId, datos), motivo: datos.motivo }, quien, companyId);
      return 'Ya no cuenta como no cumplida';
    }
    if (clave.startsWith(REGRESAR)) {
      const r = await this.revisiones.regresarEvidencia(
        { ...quien, isSuperAdmin: actor.isSuperAdmin, permissions: actor.permissions ?? null },
        companyId,
        id,
        Number(clave.slice(REGRESAR.length)),
        { motivo: datos.motivo },
      );
      return r.message;
    }
    throw new BadRequestException('Esa corrección no existe');
  }
}
