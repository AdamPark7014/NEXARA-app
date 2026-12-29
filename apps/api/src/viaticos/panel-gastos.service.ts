/**
 * Panel de viáticos y gastos operativos (el de Liz). Adam, 13-12-2026: «que tenga su panel que solamente sea de temas
 * de gastos… asignar viáticos o percibir… le cargan su ticket y le ponen de qué proyecto, de qué servicio… o por qué
 * razón». Una sola lectura resumida: lo que espera a Liz, por destino, y la lista para trabajar.
 */
import { sinViaticosAjenos, viaticosQueVeElArquitecto } from '../common/rbac/solo-lo-suyo.js';
import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { ReglasAprobacionService } from '../parametros/reglas-aprobacion.service.js';
import { firmaPosible, montoQueVa } from './autorizan-viaticos.js';
import { CAMPOS_PAPEL } from '../gestion-viaticos/mismo-gasto.js';
import { fotoSinRegistrar, resumenLiquidacion } from './viatico-reparto.js';
import { pagadoPorNomina, porDepositar, sumaPorNomina } from './pagado-por-nomina.js';
import { pesos as enPesos } from '../gestion-viaticos/comprobacion-tickets.js';
import { aQuienEspera, firmasDeViatico, type MemoriaDeFirmas } from './firma-viatico.js';
import {
  ETIQUETA_DESTINO,
  RUBROS_GASTO,
  esDestino,
  etapaDe,
  pagadosSinCubrir,
  saldoDelPersonal,
  type DestinoGasto,
  type EtapaViatico,
} from './destino-gasto.js';

export type FilaPanel = {
  id: number;
  persona: { id: number; nombre: string };
  destino: DestinoGasto | null;
  destinoNombre: string;
  rubro: string;
  motivo: string | null;
  monto: number;
  comprobado: number | null;
  etapa: EtapaViatico;
  origen: 'SOLICITUD' | 'ASIGNACION';
  /** Quién lo asignó: esa persona no lo aprueba, lo autoriza dirección (Adam, 18-12-2026). */
  asignadoPorId: number | null;
  foraneo: boolean;
  fecha: string;
  ticketUrl: string | null;
  comprobantePagoUrl: string | null;
  /** Tickets subidos que esperan que administración los apruebe o rechace. */
  ticketsPorRevisar: number;
  /** Cuántos tickets ha subido en total (sin los que retiró). 0 y sin foto: no ha llegado nada. */
  ticketsSubidos: number;
  /** Cuánto va aprobado de lo entregado, en revisión y cuánto falta. Solo con el dinero ya entregado. */
  desglose: string | null;
  /** Por pagar: lo que la nómina ya le devolvió. `monto` sigue siendo lo autorizado y `porDepositar`, lo que falta. */
  pagadoPorNomina?: number;
  porDepositar?: number;
  /** Trae la foto suelta de antes y nadie la ha registrado: quien revisa escribe su total. */
  fotoPorRegistrar: boolean;
  /** Solo en lo que falta aprobar: si quien mira lo puede firmar ahora y, si no, a quién espera (21-12-2026). */
  puedeDecidir?: { aprobar: boolean; rechazar: boolean };
  espera?: string;
};

export type PanelGastos = {
  resumen: { porAprobar: number; porPagar: number; porComprobar: number; montoPorPagar: number; ticketsPorRevisar: number };
  porDestino: Array<{ destino: DestinoGasto; monto: number; abiertos: number }>;
  filas: FilaPanel[];
};

const ETIQUETA_RUBRO = new Map(RUBROS_GASTO.map((r) => [r.clave, r.etiqueta]));

function num(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

/** Destino de un viático viejo (sin columna `destino`): por su proyecto o su actividad; si no, operativo. */
export function destinoDeFila(v: {
  destino?: string | null;
  proyecto?: { title: string } | null;
  project?: { name: string } | null;
  servicioCliente?: { nombre: string } | null;
  Activity?: { project?: { title: string } | null } | null;
}): { destino: DestinoGasto; nombre: string } {
  if (esDestino(v.destino)) {
    if (v.destino === 'PROYECTO') return { destino: 'PROYECTO', nombre: v.proyecto?.title ?? 'Proyecto' };
    if (v.destino === 'SERVICIO') return { destino: 'SERVICIO', nombre: v.servicioCliente?.nombre ?? 'Servicio' };
    return { destino: 'OPERATIVO', nombre: 'Operativo' };
  }
  const titulo = v.proyecto?.title ?? v.Activity?.project?.title ?? v.project?.name ?? null;
  if (titulo) return { destino: 'PROYECTO', nombre: titulo };
  return { destino: 'OPERATIVO', nombre: 'Operativo' };
}

@Injectable()
export class PanelGastosService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly reglasAprobacion?: ReglasAprobacionService,
  ) {}

  /** Lo que falta aprobar, con la misma regla que decide: a quien no le toca no se le enseñan los botones. */
  private async conFirma(rows: any[], filas: FilaPanel[], actor: any, companyId: number): Promise<FilaPanel[]> {
    const memoria: MemoriaDeFirmas = new Map();
    return Promise.all(
      filas.map(async (f, i) => {
        if (f.etapa !== 'POR_APROBAR' || !actor?.id) return f;
        const v = { ...rows[i], companyId };
        const { chain, personas } = await firmasDeViatico(this.prisma, this.reglasAprobacion, v, companyId, memoria);
        const { aprobar, rechazar } = firmaPosible(chain, v, actor, personas);
        const espera = aQuienEspera(chain, v, personas);
        return { ...f, monto: num(montoQueVa(num(v.montoSolicitado), v.approvalTrail)), puedeDecidir: { aprobar, rechazar }, espera };
      }),
    );
  }

  /** A lo que falta pagar se le descuenta lo que la nómina ya devolvió, para que nadie deposite dos veces. */
  private async conNomina(filas: FilaPanel[], companyId: number): Promise<FilaPanel[]> {
    const nomina = await pagadoPorNomina(this.prisma, companyId, filas.filter((f) => f.etapa === 'POR_PAGAR').map((f) => f.id));
    return filas.map((f) => {
      const ya = sumaPorNomina(nomina.get(f.id));
      if (ya <= 0) return f;
      const resta = porDepositar(f.monto, ya);
      return {
        ...f,
        pagadoPorNomina: ya,
        porDepositar: resta,
        desglose: `Por nómina ya se le pagaron ${enPesos(ya)}${resta > 0 ? ` · Deposita ${enPesos(resta)}` : ' · No hay que depositar nada'}`,
      };
    });
  }

  private seleccion() {
    return {
      id: true,
      estatus: true,
      usuarioId: true,
      approvalStep: true,
      approvalTrail: true,
      destino: true,
      proyectoId: true,
      actividadId: true,
      categoria: true,
      motivo: true,
      origen: true,
      asignadoPorId: true,
      foraneo: true,
      montoSolicitado: true,
      montoAprobado: true,
      montoComprobado: true,
      fechaSolicitud: true,
      ticketEvidenciaUrl: true,
      comprobantePagoUrl: true,
      User: { select: { id: true, nombre: true } },
      proyecto: { select: { title: true } },
      project: { select: { name: true } },
      servicioCliente: { select: { nombre: true } },
      Activity: { select: { project: { select: { title: true } } } },
      tickets: { where: { estado: { not: 'RETIRADO' } }, select: { ...CAMPOS_PAPEL, fotoUrl: true } },
    } as const;
  }

  private fila(v: any): FilaPanel {
    const d = destinoDeFila(v);
    return {
      id: v.id,
      persona: { id: v.User?.id ?? 0, nombre: v.User?.nombre ?? '—' },
      destino: d.destino,
      destinoNombre: d.nombre,
      rubro: ETIQUETA_RUBRO.get(String(v.categoria ?? 'OTROS')) ?? 'Otros',
      motivo: v.motivo ?? null,
      monto: num(v.montoAprobado ?? v.montoSolicitado),
      comprobado: v.montoComprobado == null ? null : num(v.montoComprobado),
      etapa: etapaDe(v),
      origen: v.origen === 'ASIGNACION' ? 'ASIGNACION' : 'SOLICITUD',
      asignadoPorId: v.asignadoPorId ?? null,
      foraneo: Boolean(v.foraneo),
      fecha: new Date(v.fechaSolicitud).toISOString(),
      ticketUrl: v.ticketEvidenciaUrl ?? null,
      comprobantePagoUrl: v.comprobantePagoUrl ?? null,
      ticketsPorRevisar: (v.tickets ?? []).filter((t: { estado: string }) => t.estado === 'PENDIENTE').length,
      ticketsSubidos: (v.tickets ?? []).length,
      desglose: v.estatus === 'Pagado' ? resumenLiquidacion(v).desglose : null,
      fotoPorRegistrar: etapaDe(v) === 'POR_COMPROBAR' && fotoSinRegistrar(v, v.tickets),
    };
  }

  /**
   * Lo abierto (por aprobar, por pagar, por comprobar) completo, y lo cerrado de los últimos 60 días.
   * Una consulta con tope: el panel no espera a cálculos de toda la historia.
   */
  async panel(companyId: number | null, filtro: { destino?: string; etapa?: string }, actor?: any): Promise<PanelGastos> {
    const cid = requireCompanyId(companyId);
    const hace60 = new Date(Date.now() - 60 * 86_400_000);
    const sinCubrir = await pagadosSinCubrir(this.prisma, cid);
    const rows = await this.prisma.viatico.findMany({
      where: {
        companyId: cid,
        deletedAt: null,
        ...(sinViaticosAjenos(actor) ? { AND: [viaticosQueVeElArquitecto(Number(actor.id))] } : {}),
        OR: [
          { estatus: { in: ['Pendiente', 'Aprobado'] } },
          { id: { in: sinCubrir } },
          { fechaSolicitud: { gte: hace60 } },
        ],
      },
      select: this.seleccion(),
      orderBy: { fechaSolicitud: 'desc' },
    });
    const todas = await this.conNomina(await this.conFirma(rows, rows.map((r) => this.fila(r)), actor, cid), cid);
    const resumen = { porAprobar: 0, porPagar: 0, porComprobar: 0, montoPorPagar: 0, ticketsPorRevisar: 0 };
    const acumulado = new Map<DestinoGasto, { monto: number; abiertos: number }>(
      (['PROYECTO', 'SERVICIO', 'OPERATIVO'] as const).map((d) => [d, { monto: 0, abiertos: 0 }]),
    );
    for (const f of todas) {
      if (f.etapa === 'POR_APROBAR') resumen.porAprobar++;
      if (f.etapa === 'POR_PAGAR') {
        resumen.porPagar++;
        resumen.montoPorPagar = num(resumen.montoPorPagar + (f.porDepositar ?? f.monto));
      }
      if (f.etapa === 'POR_COMPROBAR') resumen.porComprobar++;
      resumen.ticketsPorRevisar += f.ticketsPorRevisar;
      const a = acumulado.get(f.destino ?? 'OPERATIVO')!;
      if (f.etapa !== 'RECHAZADO') a.monto = num(a.monto + f.monto);
      if (f.etapa === 'POR_APROBAR' || f.etapa === 'POR_PAGAR' || f.etapa === 'POR_COMPROBAR') a.abiertos++;
    }
    const destino = filtro.destino && esDestino(filtro.destino.toUpperCase()) ? filtro.destino.toUpperCase() : null;
    const etapa = filtro.etapa ? filtro.etapa.toUpperCase() : null;
    const filas = todas.filter((f) => (!destino || f.destino === destino) && (!etapa || f.etapa === etapa));
    return {
      resumen,
      porDestino: [...acumulado].map(([d, a]) => ({ destino: d, ...a })),
      filas,
    };
  }

  /** Lo del personal: sus viáticos abiertos, el saldo por comprobar y el vehículo que tiene prestado. */
  async mio(companyId: number | null, usuarioId: number) {
    const cid = requireCompanyId(companyId);
    const hace60 = new Date(Date.now() - 60 * 86_400_000);
    const sinCubrir = await pagadosSinCubrir(this.prisma, cid, usuarioId);
    const [rows, prestamo] = await Promise.all([
      this.prisma.viatico.findMany({
        where: {
          companyId: cid,
          usuarioId,
          deletedAt: null,
          OR: [{ estatus: { in: ['Pendiente', 'Aprobado'] } }, { id: { in: sinCubrir } }, { fechaSolicitud: { gte: hace60 } }],
        },
        select: this.seleccion(),
        orderBy: { fechaSolicitud: 'desc' },
      }),
      this.prisma.vehicleControl.findFirst({
        where: { companyId: cid, solicitanteId: usuarioId, entregaEstatus: { in: ['Pendiente', 'En uso'] }, estatusAprobacion: { notIn: ['Rechazado', 'Cancelado'] } },
        orderBy: { fechaSolicitud: 'desc' },
        select: { id: true, vehicleId: true, nombreVehiculo: true, placasVehiculo: true, estatusAprobacion: true, entregaEstatus: true, fechaFinAprobada: true },
      }),
    ]);
    const filas = rows.map((r) => this.fila(r));
    const porComprobar = filas
      .filter((f) => f.etapa === 'POR_COMPROBAR')
      .reduce((s, f) => num(s + Math.max(0, f.monto - (f.comprobado ?? 0))), 0);
    return { porComprobar, saldo: saldoDelPersonal(filas), filas, vehiculo: prestamo ?? null };
  }

  /** Proyectos activos para elegir el destino. Los servicios vienen de `GET /servicios/opciones`. */
  async destinos(companyId: number | null) {
    const cid = requireCompanyId(companyId);
    const [proyectos, personas] = await Promise.all([
      this.prisma.operationalProject.findMany({
        where: { companyId: cid, status: { in: ['ACTIVE', 'PLANNED'] } },
        select: { id: true, title: true },
        orderBy: { title: 'asc' },
      }),
      // NEXARA es una sola empresa (29-11): la plantilla activa es la gente a quien se le asigna.
      this.prisma.user.findMany({
        where: { isActive: true },
        select: { id: true, nombre: true },
        orderBy: { nombre: 'asc' },
      }),
    ]);
    return {
      destinos: (['PROYECTO', 'SERVICIO', 'OPERATIVO'] as const).map((d) => ({ clave: d, etiqueta: ETIQUETA_DESTINO[d] })),
      proyectos,
      personas,
    };
  }
}
