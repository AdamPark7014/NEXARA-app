/**
 * De dónde sale lo que espera un sí: la lectura de cada módulo a la forma común `Pendiente`.
 *
 * SOLO LEE. Nunca escribe, nunca aprueba, nunca rechaza. Cada fuente va en su propio `try/catch`: si una falla, las
 * demás se leen igual y la que falló sale como `sinDato` en el resumen (no se supone cero).
 *
 * Ojo con el filtro de empresa de Prisma: quien llama debe correr esto DENTRO de `withTenantBypassAsync(async () => {
 * return await … })` (una promesa de Prisma corre al esperarla, no al crearla). Todas las lecturas de aquí se esperan
 * con `await` dentro de funciones async, así que el contexto de quien llama las cubre.
 *
 * Qué aprobaciones existen hoy y quién decide cada una (medido en producción el 29-11):
 *   evidencia    la revisa el jefe de quien la envió (o su revisor por encargo)          5 esperando, la más vieja de hace 6 días
 *   viatico      cadena por rol: project manager → dirección                               0
 *   flujo        firmas del motor de flujos (órdenes de compra, cotizaciones por monto)   0; sus 16 pasos no tienen
 *                aprobador por persona ni por rol, y ningún rol tiene acceso de administración: el respaldo sale vacío
 *   rh           cambios de puesto, jefe, sueldo, vacaciones y permisos                    0
 *   herramienta  préstamos de herramienta: dirección general y almacén                     0
 *   baja         bajas de personal: dirección                                              0
 *   gasto, horas_extra, multa, pago   dinero y nómina: SOLO se cuentan                     1 gasto de hace 54 días, el resto 0
 */
import { appUrls } from '../app-urls.js';
import { esDestinatarioFinanzas } from '../finance-notification-recipient.js';
import { direccionReal, personasPorRol } from '../piloto/destinatarios.js';
import { buildApprovalChain } from '../rbac/hierarchical-approval.js';
import { cadenaDesdeReglas, type FilaRegla } from '../../parametros/reglas-aprobacion.js';
import { filtroDeRespaldo } from '../../workflow/aprobador-respaldo.js';
import { conArquitecto, pasoVigente } from '../../viaticos/autorizan-viaticos.js';
import { arquitectoDelProyecto, type MemoriaDeFirmas } from '../../viaticos/firma-viatico.js';
import { ROLES } from '../rbac/roles.v2.js';
import { workDateKey } from '../time/workday.js';
import { leerFestivos } from '../../festivos/festivos-datos.js';
import {
  actividadCerradaParaRevision,
  conRevisores,
  esperaRevision,
  leerRevisores,
} from '../../me/revision-evidencias.js';
import { TOOLS_MANAGE_EMAILS } from '../../tool-requests/tools-access.js';
import {
  armarOrganigrama,
  MAX_DIAS_RECORRIDOS,
  type FuenteEscalacion,
  type Organigrama,
  type Pendiente,
  type PersonaOrg,
} from './escalacion.js';

/** Lo mínimo de Prisma que se usa. `PrismaService` lo cumple tal cual; en pruebas basta un objeto con esos modelos. */
export type LectorEscalacion = Record<string, any>;

/** Cuántas cosas se leen por fuente. Una más para saber si hay más. */
export const TOPE_POR_FUENTE = 500;

export type LecturaEscalacion = {
  pendientes: Pendiente[];
  org: Organigrama;
  /** Ids de la dirección real de cada empresa. */
  direccion: Map<number, number[]>;
  /** Días festivos que no se laboran, por empresa (`AAAA-MM-DD`). */
  noHabiles: Map<number, Set<string>>;
  /** Quiénes son de cada empresa (`companyId` → ids de persona). */
  miembros: Map<number, Set<number>>;
  sinDato: FuenteEscalacion[];
  truncadas: FuenteEscalacion[];
};

const fechaValida = (v: unknown): Date | null => {
  if (v == null) return null;
  const d = v instanceof Date ? v : new Date(v as string);
  return Number.isNaN(d.getTime()) ? null : d;
};

const entero = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : null);

/** Desde cuándo espera un viático a quien decide hoy: la última aprobación del recorrido, o la solicitud. */
export function desdeDelViatico(fila: { fechaSolicitud: unknown; approvalStep?: number | null; approvalTrail?: unknown }): Date | null {
  const solicitado = fechaValida(fila.fechaSolicitud);
  if (!solicitado) return null;
  if (!(Number(fila.approvalStep) > 0) || !Array.isArray(fila.approvalTrail)) return solicitado;
  let ultima: Date | null = null;
  for (const paso of fila.approvalTrail as Array<{ action?: unknown; at?: unknown }>) {
    if (paso?.action !== 'approve') continue;
    const at = fechaValida(paso.at);
    if (at && (!ultima || at > ultima)) ultima = at;
  }
  return ultima && ultima >= solicitado ? ultima : solicitado;
}

/**
 * Qué niveles de una firma de flujo ya avisa su propio motor (`workflow-timeout.cron.ts`). Ese motor, al vencer el plazo
 * del paso, avisa a `step.approverUserId ?? inst.startedById`: solo llega a QUIEN DECIDE cuando el paso tiene un
 * aprobador por persona, y esa persona sigue activa. Si el paso se asigna por rol o no tiene aprobador (los 16 pasos de
 * producción son así), su aviso viejo va a quien pidió la firma, que no decide nada: aquí no se da por cubierta.
 */
export function nivelesPropiosDeFirma(
  step: { approverUserId?: number | null; timeoutHours?: number | null } | null | undefined,
  org: Organigrama,
): 0 | 1 {
  const aprobador = entero(step?.approverUserId);
  if (aprobador == null || !(Number(step?.timeoutHours) > 0)) return 0;
  return org.get(aprobador)?.isActive === true ? 1 : 0;
}

const ENTIDADES: Record<string, string> = {
  COTIZACION: 'cotización',
  COTIZACION_MONTO: 'cotización',
  PURCHASE_ORDER: 'orden de compra',
  EXPENSE: 'gasto',
  VIATICO: 'viático',
  CONTRATACION: 'contratación',
};

/** `PURCHASE_ORDER` → «orden de compra». Lo que no se conoce queda en minúsculas y sin guiones bajos. */
export function etiquetaDeEntidad(entityType: string): string {
  const clave = String(entityType ?? '').trim().toUpperCase();
  return ENTIDADES[clave] ?? (clave.toLowerCase().replace(/_/g, ' ') || 'solicitud');
}

type Memoria = {
  porRol: Map<string, number[]>;
  porRolId: Map<string, number[]>;
  respaldo: Map<number, number[]>;
  almacen: Map<number, number[]>;
};

async function ids(promesa: Promise<Array<{ id: number }>>): Promise<number[]> {
  return (await promesa).map((u) => u.id);
}

/**
 * Lee todo lo que espera un sí, el organigrama, la dirección de cada empresa y los días festivos. Lanza solo si no se
 * puede leer el organigrama (sin él no hay a quién avisar); una fuente que falla queda en `sinDato`.
 */
export async function leerEscalacion(prisma: LectorEscalacion, ahora: Date = new Date()): Promise<LecturaEscalacion> {
  const personas = (await prisma.user.findMany({ select: { id: true, managerId: true, isActive: true } })) as PersonaOrg[];
  const org = armarOrganigrama(personas);
  const miembros = new Map<number, Set<number>>();
  for (const m of (await prisma.userCompany.findMany({ select: { userId: true, companyId: true } })) as Array<{ userId: number; companyId: number }>) {
    const de = miembros.get(m.companyId) ?? new Set<number>();
    de.add(m.userId);
    miembros.set(m.companyId, de);
  }
  const sinDato: FuenteEscalacion[] = [];
  const truncadas: FuenteEscalacion[] = [];
  const memoria: Memoria = { porRol: new Map(), porRolId: new Map(), respaldo: new Map(), almacen: new Map() };

  const porRol = async (companyId: number, rol: string): Promise<number[]> => {
    const clave = `${companyId}:${rol}`;
    if (!memoria.porRol.has(clave)) {
      memoria.porRol.set(clave, (await personasPorRol(prisma as never, companyId, [rol])).map((u) => u.id));
    }
    return memoria.porRol.get(clave)!;
  };
  const porRolId = async (companyId: number, roleId: number): Promise<number[]> => {
    const clave = `${companyId}:${roleId}`;
    if (!memoria.porRolId.has(clave)) {
      const filas = (await prisma.user.findMany({
        where: { isActive: true, roleId, companyMemberships: { some: { companyId } } },
        select: { id: true, email: true, puesto: true },
      })) as Array<{ id: number; email: string; puesto: string | null }>;
      memoria.porRolId.set(clave, filas.filter(esDestinatarioFinanzas).map((u) => u.id));
    }
    return memoria.porRolId.get(clave)!;
  };
  /** Quienes pueden decidir cualquier paso de un flujo: los roles con acceso de administración (`esAprobadorDeRespaldo`). */
  const respaldo = async (companyId: number): Promise<number[]> => {
    if (!memoria.respaldo.has(companyId)) {
      const filas = (await prisma.user.findMany({
        where: { isActive: true, ...filtroDeRespaldo(), companyMemberships: { some: { companyId } } },
        select: { id: true, email: true, puesto: true },
      })) as Array<{ id: number; email: string; puesto: string | null }>;
      memoria.respaldo.set(companyId, filas.filter(esDestinatarioFinanzas).map((u) => u.id));
    }
    return memoria.respaldo.get(companyId)!;
  };
  const almacen = async (companyId: number): Promise<number[]> => {
    if (!memoria.almacen.has(companyId)) {
      memoria.almacen.set(
        companyId,
        await ids(
          prisma.user.findMany({
            where: {
              isActive: true,
              email: { in: [...TOOLS_MANAGE_EMAILS], mode: 'insensitive' },
              companyMemberships: { some: { companyId } },
            },
            select: { id: true },
          }),
        ),
      );
    }
    return memoria.almacen.get(companyId)!;
  };

  /** Lee una fuente con su tope; si falla, la marca y sigue. */
  const leer = async (fuente: FuenteEscalacion, trabajo: () => Promise<Pendiente[]>): Promise<Pendiente[]> => {
    try {
      const filas = await trabajo();
      if (filas.length > TOPE_POR_FUENTE) {
        truncadas.push(fuente);
        return filas.slice(0, TOPE_POR_FUENTE);
      }
      return filas;
    } catch {
      sinDato.push(fuente);
      return [];
    }
  };
  const tope = TOPE_POR_FUENTE + 1;
  const salida: Pendiente[] = [];

  // ── Evidencias en revisión: las revisa el jefe de quien las envió (o su revisor por encargo).
  salida.push(
    ...(await leer('evidencia', async () => {
      const filas = (await prisma.activityEvidence.findMany({
        where: {
          status: 'COMPLETED',
          reviewStatus: { notIn: ['APPROVED', 'REJECTED'] },
          activity: { deletedAt: null },
        },
        select: {
          id: true,
          userId: true,
          companyId: true,
          activityId: true,
          status: true,
          reviewStatus: true,
          completedAt: true,
          correctionSubmittedAt: true,
          activity: { select: { estatus: true } },
        },
        orderBy: { completedAt: 'asc' },
        take: tope,
      })) as any[];
      const revisores = (
        await Promise.all([...new Set(filas.map((f) => f.companyId as number))].map((c) => leerRevisores(prisma as never, c)))
      ).flat();
      const jefeDe = new Map(conRevisores(personas, revisores).map((u) => [u.id, u.managerId]));
      const lista: Pendiente[] = [];
      for (const f of filas) {
        if (!esperaRevision(f) || actividadCerradaParaRevision(f.activity?.estatus)) continue;
        const desde = fechaValida(f.correctionSubmittedAt ?? f.completedAt);
        if (!desde) continue;
        const jefe = jefeDe.get(f.userId) ?? null;
        lista.push({
          fuente: 'evidencia',
          id: f.id,
          companyId: f.companyId,
          desde,
          aprobadores: jefe != null ? [jefe] : [],
          duenoId: f.userId,
          titulo: `Evidencia de la actividad #${f.activityId}`,
          ruta: '/erp/pizarra?vista=revision',
          // Su propio aviso diario (`evidencias:escaladas`) ya llega a quien revisa y a su jefe.
          nivelesPropios: 2,
        });
      }
      return lista;
    })),
  );

  // ── Viáticos: la cadena sale por rol y por monto (`reglas_aprobacion` o `buildApprovalChain`).
  salida.push(
    ...(await leer('viatico', async () => {
      const filas = (await prisma.viatico.findMany({
        where: { estatus: 'Pendiente', deletedAt: null },
        select: { id: true, usuarioId: true, companyId: true, fechaSolicitud: true, approvalStep: true, approvalTrail: true, montoSolicitado: true, origen: true, asignadoPorId: true, destino: true, proyectoId: true, actividadId: true },
        orderBy: { fechaSolicitud: 'asc' },
        take: tope,
      })) as any[];
      // Quién firma sale de `reglas_aprobacion` cuando dirección la cambió (con las reglas vigentes en
      // la fecha de cada viático); si la tabla no está o no tiene filas, la cadena de fábrica.
      const reglas: FilaRegla[] = await ((prisma as any).reglaAprobacion?.findMany?.({
        where: { flujo: 'viaticos', companyId: { in: [...new Set(filas.map((x) => Number(x.companyId)).filter((x) => x > 0))] } },
        select: { id: true, companyId: true, flujo: true, paso: true, etiqueta: true, tipoAprobador: true, rolKey: true, montoDesde: true, vigenteDesde: true, vigenteHasta: true },
      }) ?? Promise.resolve([])).catch(() => []);
      const lista: Pendiente[] = [];
      const firmas: MemoriaDeFirmas = new Map();
      for (const f of filas) {
        const desde = desdeDelViatico(f);
        if (!desde) continue;
        const monto = Number(f.montoSolicitado) || 0;
        const propias = reglas.filter((r: any) => r.companyId === f.companyId);
        const fecha = f.fechaSolicitud instanceof Date ? f.fechaSolicitud : new Date(String(f.fechaSolicitud));
        const reglasDelPaso = propias.length && !Number.isNaN(fecha.getTime())
          ? cadenaDesdeReglas(propias, 'viaticos', monto, fecha).chain
          : buildApprovalChain('viaticos', monto);
        const chain = conArquitecto(reglasDelPaso, f, await arquitectoDelProyecto(prisma, f, f.companyId, firmas), ahora);
        const paso = chain[pasoVigente(chain, Number(f.approvalStep) || 0)];
        // El arquitecto que lleva el proyecto y, si ya tardó, también el project manager que lo puede cubrir.
        const aprobadores = !paso
          ? []
          : paso.personaId
            ? [paso.personaId, ...(paso.cubre ? await porRol(f.companyId, paso.cubre) : [])]
            : await porRol(f.companyId, paso.role);
        lista.push({
          fuente: 'viatico',
          id: f.id,
          companyId: f.companyId,
          desde,
          aprobadores,
          duenoId: f.usuarioId,
          titulo: `Viático #${f.id}`,
          ruta: appUrls.erpFinanceViatics(f.id),
          nivelesPropios: 0,
        });
      }
      return lista;
    })),
  );

  // ── Firmas del motor de flujos: cada fila PENDING es el paso en curso.
  salida.push(
    ...(await leer('flujo', async () => {
      const filas = (await prisma.workflowApproval.findMany({
        where: { status: 'PENDING', instance: { isComplete: false, isCancelled: false } },
        select: {
          id: true,
          createdAt: true,
          step: { select: { stepNumber: true, approverUserId: true, approverRoleId: true, timeoutHours: true } },
          instance: { select: { id: true, entityType: true, entityId: true, companyId: true, startedById: true, currentStep: true } },
        },
        orderBy: { createdAt: 'asc' },
        take: tope,
      })) as any[];
      const lista: Pendiente[] = [];
      for (const f of filas) {
        if (f.step?.stepNumber !== f.instance?.currentStep) continue;
        const desde = fechaValida(f.createdAt);
        if (!desde) continue;
        const companyId = f.instance.companyId as number;
        const aprobadores =
          f.step.approverUserId != null
            ? [f.step.approverUserId as number]
            : f.step.approverRoleId != null
              ? await porRolId(companyId, f.step.approverRoleId)
              : await respaldo(companyId);
        lista.push({
          fuente: 'flujo',
          id: f.id,
          companyId,
          desde,
          aprobadores,
          duenoId: entero(f.instance.startedById),
          titulo: `Firma de ${etiquetaDeEntidad(f.instance.entityType)} #${f.instance.entityId}`,
          ruta: appUrls.erpApprovals(f.instance.id),
          nivelesPropios: nivelesPropiosDeFirma(f.step, org),
        });
      }
      return lista;
    })),
  );

  // ── Cambios de personal, vacaciones y permisos.
  salida.push(
    ...(await leer('rh', async () => {
      const filas = (await prisma.solicitudAprobacionRh.findMany({
        where: { estado: 'PENDIENTE' },
        select: { id: true, companyId: true, tipo: true, userId: true, aprobadorActualId: true, createdAt: true, escaladoAt: true },
        orderBy: { createdAt: 'asc' },
        take: tope,
      })) as any[];
      const lista: Pendiente[] = [];
      for (const f of filas) {
        const desde = fechaValida(f.escaladoAt) ?? fechaValida(f.createdAt);
        if (!desde) continue;
        lista.push({
          fuente: 'rh',
          id: f.id,
          companyId: f.companyId,
          desde,
          aprobadores: f.aprobadorActualId != null ? [f.aprobadorActualId] : await porRol(f.companyId, ROLES.CEO),
          duenoId: f.userId,
          titulo: `Solicitud de personal #${f.id}`,
          ruta: '/erp/approvals#personal',
          // Vacaciones y permisos ya suben solos de nivel a las 24 h (`rh-escalar-solicitudes-24h`).
          nivelesPropios: f.tipo === 'VACACIONES' || f.tipo === 'PERMISO' ? 2 : 0,
        });
      }
      return lista;
    })),
  );

  // ── Préstamos de herramienta.
  salida.push(
    ...(await leer('herramienta', async () => {
      const filas = (await prisma.toolRequest.findMany({
        where: { status: 'PENDING' },
        select: { id: true, usuarioId: true, companyId: true, requestDate: true },
        orderBy: { requestDate: 'asc' },
        take: tope,
      })) as any[];
      const lista: Pendiente[] = [];
      for (const f of filas) {
        const desde = fechaValida(f.requestDate);
        if (!desde) continue;
        lista.push({
          fuente: 'herramienta',
          id: f.id,
          companyId: f.companyId,
          desde,
          aprobadores: await almacen(f.companyId),
          duenoId: f.usuarioId,
          titulo: `Solicitud de herramienta #${f.id}`,
          ruta: appUrls.erpHerramientas(f.id, 'requests'),
          nivelesPropios: 0,
        });
      }
      return lista;
    })),
  );

  // ── Bajas: solo dirección las decide; la persona de la baja nunca recibe el aviso.
  salida.push(
    ...(await leer('baja', async () => {
      const filas = (await prisma.userDeactivationRequest.findMany({
        where: { estado: 'PENDIENTE' },
        select: { id: true, companyId: true, userId: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
        take: tope,
      })) as any[];
      const lista: Pendiente[] = [];
      for (const f of filas) {
        const desde = fechaValida(f.createdAt);
        if (!desde) continue;
        lista.push({
          fuente: 'baja',
          id: f.id,
          companyId: f.companyId,
          desde,
          aprobadores: (await direccionReal(prisma as never, f.companyId)).map((u) => u.id),
          duenoId: f.userId,
          titulo: `Baja por aprobar #${f.id}`,
          ruta: '/erp/approvals',
          nivelesPropios: 0,
        });
      }
      return lista;
    })),
  );

  // ── Dinero y nómina: SOLO se cuentan (sin aprobadores ni avisos).
  const soloCuenta = (
    fuente: FuenteEscalacion,
    titulo: string,
    filas: any[],
    campoFecha: string,
    ruta: string,
  ): Pendiente[] =>
    filas.flatMap((f) => {
      const desde = fechaValida(f[campoFecha]);
      return desde
        ? [{ fuente, id: f.id, companyId: f.companyId, desde, aprobadores: [], duenoId: null, titulo: `${titulo} #${f.id}`, ruta, nivelesPropios: 0 as const }]
        : [];
    });
  salida.push(
    ...(await leer('gasto', async () =>
      soloCuenta(
        'gasto',
        'Gasto',
        await prisma.expense.findMany({
          where: { estatusPago: 'Pendiente', deletedAt: null },
          select: { id: true, companyId: true, fechaSolicitud: true },
          orderBy: { fechaSolicitud: 'asc' },
          take: tope,
        }),
        'fechaSolicitud',
        appUrls.erpExpenses(),
      ),
    )),
    ...(await leer('horas_extra', async () =>
      soloCuenta(
        'horas_extra',
        'Horas extra',
        await prisma.overtimeApproval.findMany({
          where: { estado: 'PENDIENTE' },
          select: { id: true, companyId: true, at: true },
          orderBy: { at: 'asc' },
          take: tope,
        }),
        'at',
        '/erp/finance/employee-payments?tab=control',
      ),
    )),
    ...(await leer('multa', async () =>
      soloCuenta(
        'multa',
        'Multa',
        await prisma.fine.findMany({
          where: { estatusAprobacion: 'Pendiente' },
          select: { id: true, companyId: true, fechaCreacion: true },
          orderBy: { fechaCreacion: 'asc' },
          take: tope,
        }),
        'fechaCreacion',
        appUrls.erpFines(),
      ),
    )),
    ...(await leer('pago', async () =>
      soloCuenta(
        'pago',
        'Pago',
        await prisma.employeePayment.findMany({
          where: { status: 'Borrador', deletedAt: null },
          select: { id: true, companyId: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
          take: tope,
        }),
        'createdAt',
        '/erp/finance/employee-payments',
      ),
    )),
  );

  // ── Dirección real y días festivos de cada empresa que tiene algo esperando.
  const empresas = [...new Set(salida.map((p) => p.companyId))];
  const direccion = new Map<number, number[]>();
  const noHabiles = new Map<number, Set<string>>();
  const hoy = workDateKey(ahora);
  const tiempoMasViejo = salida.reduce((m, p) => Math.min(m, p.desde.getTime()), ahora.getTime());
  const desdeFestivos = workDateKey(new Date(Math.max(tiempoMasViejo, ahora.getTime() - MAX_DIAS_RECORRIDOS * 86_400_000) - 86_400_000));
  for (const companyId of empresas) {
    try {
      direccion.set(companyId, (await direccionReal(prisma as never, companyId)).map((u) => u.id));
    } catch {
      direccion.set(companyId, []);
    }
    try {
      const dias = await leerFestivos(prisma as never, companyId, desdeFestivos, hoy);
      noHabiles.set(companyId, new Set(dias.filter((d) => d.modo === 'NO_SE_LABORA').map((d) => d.fecha)));
    } catch {
      noHabiles.set(companyId, new Set());
    }
  }

  return { pendientes: salida, org, direccion, noHabiles, miembros, sinDato, truncadas };
}
