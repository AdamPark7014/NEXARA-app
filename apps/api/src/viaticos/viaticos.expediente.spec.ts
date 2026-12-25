import 'reflect-metadata';
import { reiniciarCachePiloto } from '../common/piloto/interruptor-piloto';
import { ExpedienteService } from '../common/expediente/expediente.service';
import { leerFilaExpediente } from '../common/expediente/expediente';
import { armarEntrada } from '../common/expediente/historial-contrato';
import { buildApprovalChain } from '../common/rbac/hierarchical-approval';
import { ViaticosController } from './viaticos.controller';
import { ViaticosService } from './viaticos.service';

/**
 * El historial del viático: al editarlo, comprobarlo, autorizarlo, rechazarlo o pagarlo queda su estado, su paso de
 * aprobación y sus montos con el antes y el después. El historial es un testigo: sin él, o si falla, el viático se
 * trata exactamente igual.
 */
const EMPRESA = 7;

const VIATICO = {
  id: 50,
  usuarioId: 3,
  companyId: EMPRESA,
  actividadId: 11,
  projectId: null,
  vehicleId: null,
  categoria: 'COMBUSTIBLE',
  motivo: 'Visita a Tlaxcala',
  ticketEvidenciaUrl: null,
  estatus: 'Pendiente',
  approvalStep: 0,
  approvalTrail: [],
  contabilidadRef: null,
  journalEntryId: null,
  montoSolicitado: 1200,
  montoAprobado: null,
  montoComprobado: null,
  fechaSolicitud: new Date('2026-11-27T15:00:00Z'),
  deletedAt: null,
};

const CADENA = buildApprovalChain('viaticos', 1200);
const PM = { id: 2, nombre: 'Project manager', roleKey: 'coord_operaciones', permissions: ['viatics.manage'] };
const SUPER = { id: 1, nombre: 'Dirección', isSuperAdmin: true, permissions: [] as string[] };
const DUENO = { id: 3, nombre: 'Alejandro', permissions: ['viatics.create'] };

const vaciar = () => new Promise<void>((resolver) => setImmediate(resolver));

/** Una base de mentira que recuerda lo que se le guarda; el historial es el de verdad, sobre un `audit_logs` de mentira. */
function armarBase(
  inicial: Record<string, unknown> = {},
  opciones: {
    modo?: string | null;
    /** El último paso aprobado del flujo de este viático, como lo lee el servicio (`null`: el flujo no aprobó nada). */
    aprobacionDelFlujo?: Record<string, unknown> | null;
  } = {},
) {
  const fila: Record<string, unknown> = { ...VIATICO, ...inicial };
  const copia = () => ({ ...fila, User: { id: 3, nombre: 'Alejandro' } });
  const viatico = {
    // Como la base: un `estatus` en el filtro solo encuentra el viático si está en ese estado.
    findFirst: jest.fn(async ({ where }: { where?: { estatus?: string } } = {}) => (where?.estatus && where.estatus !== fila['estatus'] ? null : copia())),
    findUnique: jest.fn(async () => copia()),
    update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
      for (const [k, v] of Object.entries(data)) if (v !== undefined) fila[k] = v;
      return copia();
    }),
    // Como la base: el reclamo solo escribe si el viático sigue en el estado y el paso que se leyeron.
    updateMany: jest.fn(async ({ where, data }: { where?: { estatus?: string; approvalStep?: number }; data: Record<string, unknown> }) => {
      if (where?.estatus !== undefined && where.estatus !== fila['estatus']) return { count: 0 };
      if (where?.approvalStep !== undefined && where.approvalStep !== fila['approvalStep']) return { count: 0 };
      for (const [k, v] of Object.entries(data)) if (v !== undefined) fila[k] = v;
      return { count: 1 };
    }),
  };
  const auditLog = {
    create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 900, createdAt: new Date('2026-11-29T20:00:00Z'), ...data, user: null })),
  };
  const systemSetting = { findFirst: jest.fn(async () => (opciones.modo == null ? null : { value: opciones.modo })) };
  const workflowApproval = { findFirst: jest.fn(async () => opciones.aprobacionDelFlujo ?? null) };
  const prisma: any = { viatico, auditLog, systemSetting, workflowApproval, viaticoTicket: { findMany: jest.fn(async () => []) }, viaticoReparto: { findMany: jest.fn(async () => []) } };
  const avisos = {
    notifyViaticReview: jest.fn().mockResolvedValue(undefined),
    notifyViaticNextApprover: jest.fn().mockResolvedValue(undefined),
    notifyViaticPorPagar: jest.fn().mockResolvedValue(0),
  };
  // reverseJournalEntry: la póliza de un pago que perdió la carrera se revierte (20-12-2026).
  const contabilidad = {
    postOperationalDisbursement: jest.fn().mockResolvedValue({ id: 9, entryNumber: 'POL-0009' }),
    reverseJournalEntry: jest.fn().mockResolvedValue({ id: 10 }),
  };
  const bitacora = { log: jest.fn().mockResolvedValue(undefined) };
  const expediente = new ExpedienteService(prisma as never);
  const crear = (testigo?: unknown) =>
    new ViaticosService(prisma, avisos as never, { publishEntityLifecycle: jest.fn(), requestAutoApproval: jest.fn() } as never, contabilidad as never, bitacora as never, testigo as never);
  return { prisma, viatico, auditLog, workflowApproval, avisos, contabilidad, bitacora, expediente, fila, conHistorial: crear(expediente), sinHistorial: crear() };
}

/** Lo que quedó escrito en el historial, ya en forma de `campos`, de cada fila guardada. */
const camposGuardados = (auditLog: { create: jest.Mock }) =>
  auditLog.create.mock.calls.map(([a]) => (a as { data: { changes: { campos?: unknown } } }).data.changes.campos);
const filaGuardada = (auditLog: { create: jest.Mock }, n = 0) => (auditLog.create.mock.calls[n]![0] as { data: Record<string, any> }).data;

beforeEach(() => {
  reiniciarCachePiloto();
  delete process.env['EXPEDIENTE'];
});

describe('viáticos · editar (PATCH /viatics/:id)', () => {
  it('registra el monto que cambió, con su autor y su empresa', async () => {
    const { conHistorial, auditLog } = armarBase();
    await conHistorial.update(50, { montoSolicitado: 1500 }, EMPRESA, 44);
    await vaciar();
    expect(auditLog.create).toHaveBeenCalledTimes(1);
    expect(filaGuardada(auditLog)).toMatchObject({ entityType: 'Viatico', entityId: 50, action: 'EXP', source: 'expediente', companyId: EMPRESA, userId: 44 });
    expect(camposGuardados(auditLog)).toEqual([{ montoSolicitado: { antes: 1200, despues: 1500 } }]);
  });

  it('no registra nada si lo que cambió no se sigue (motivo, categoría) o si el monto es el mismo', async () => {
    const { conHistorial, auditLog } = armarBase();
    await conHistorial.update(50, { motivo: 'Visita a Apizaco', categoria: 'CASETA' }, EMPRESA, 44);
    await conHistorial.update(50, { montoSolicitado: 1200 }, EMPRESA, 44);
    await conHistorial.update(50, {}, EMPRESA, 44);
    await vaciar();
    expect(auditLog.create).not.toHaveBeenCalled();
  });

  it('sin actor se anota sin autor', async () => {
    const { conHistorial, auditLog } = armarBase();
    await conHistorial.update(50, { montoSolicitado: 1500 }, EMPRESA);
    await vaciar();
    expect(filaGuardada(auditLog)['userId']).toBeNull();
  });

  it('lo que valida el servicio sigue valiendo: si el viático queda sin actividad ni proyecto, no se edita ni se anota', async () => {
    const { conHistorial, auditLog, viatico } = armarBase({ actividadId: null, projectId: null });
    await expect(conHistorial.update(50, { montoSolicitado: 1500 }, EMPRESA, 44)).rejects.toThrow();
    await vaciar();
    expect(viatico.update).not.toHaveBeenCalled();
    expect(auditLog.create).not.toHaveBeenCalled();
  });

  it('el controlador pasa quién es el usuario de la sesión (y null si no hay)', async () => {
    const update = jest.fn().mockResolvedValue({});
    const controlador = new ViaticosController({ update } as never, {} as never);
    // Quien administra (`viatics.manage`) conserva su camino de siempre; quien solo pidió el viático va por `updatePropio`.
    await controlador.update('50', EMPRESA, { montoSolicitado: 1500 } as never, undefined, { id: 44, permissions: ['viatics.manage'] });
    expect(update).toHaveBeenCalledWith(50, { montoSolicitado: 1500 }, EMPRESA, 44);
    await controlador.update('50', EMPRESA, { categoria: 'CASETA' } as never, undefined, { isSuperAdmin: true });
    expect(update).toHaveBeenLastCalledWith(50, { categoria: 'CASETA' }, EMPRESA, null);
  });
});

describe('viáticos · comprobar, autorizar, rechazar y pagar', () => {
  it('comprobar: queda el monto comprobado', async () => {
    const { conHistorial, auditLog } = armarBase({ estatus: 'Aprobado', approvalStep: CADENA.length, montoAprobado: 1200 });
    await conHistorial.comprobar(50, { montoComprobado: 950 }, PM, EMPRESA);
    await vaciar();
    expect(camposGuardados(auditLog)).toEqual([{ montoComprobado: { antes: null, despues: 950 } }]);
    expect(filaGuardada(auditLog)['userId']).toBe(2);
  });

  it('rechazar: queda el estado «Rechazado» con quien lo rechazó', async () => {
    const { conHistorial, auditLog } = armarBase();
    await conHistorial.approveOrReject(50, SUPER, 'reject', 'No procede', EMPRESA);
    await vaciar();
    expect(camposGuardados(auditLog)).toEqual([{ estatus: { antes: 'Pendiente', despues: 'Rechazado' } }]);
    expect(filaGuardada(auditLog)['userId']).toBe(1);
  });

  it('autorizar el último paso: queda el estado, el paso y el monto aprobado', async () => {
    const { conHistorial, auditLog } = armarBase({ approvalStep: CADENA.length - 1 });
    await conHistorial.approveOrReject(50, SUPER, 'approve', undefined, EMPRESA, 1000);
    await vaciar();
    expect(camposGuardados(auditLog)).toEqual([
      {
        estatus: { antes: 'Pendiente', despues: 'Aprobado' },
        approvalStep: { antes: CADENA.length - 1, despues: CADENA.length },
        montoAprobado: { antes: null, despues: 1000 },
      },
    ]);
  });

  it('autorizar un paso intermedio: solo avanza el paso', async () => {
    expect(CADENA.length).toBeGreaterThan(1);
    const { conHistorial, auditLog } = armarBase({ approvalStep: 0 });
    await conHistorial.approveOrReject(50, PM, 'approve', undefined, EMPRESA);
    await vaciar();
    expect(camposGuardados(auditLog)).toEqual([{ approvalStep: { antes: 0, despues: 1 } }]);
  });

  it('pagar: queda el estado «Pagado»', async () => {
    const { conHistorial, auditLog } = armarBase({ estatus: 'Aprobado', approvalStep: CADENA.length, montoAprobado: 1200 });
    await conHistorial.markPagado(50, 8, EMPRESA);
    await vaciar();
    expect(camposGuardados(auditLog)).toEqual([{ estatus: { antes: 'Aprobado', despues: 'Pagado' } }]);
    expect(filaGuardada(auditLog)['userId']).toBe(8);
  });

  it('el flujo de aprobación: aprobado deja estado y monto; rechazado deja el estado', async () => {
    const aprobado = armarBase();
    await aprobado.conHistorial.onWorkflowApproved(50, EMPRESA, 8);
    await vaciar();
    expect(camposGuardados(aprobado.auditLog)).toEqual([
      { estatus: { antes: 'Pendiente', despues: 'Aprobado' }, montoAprobado: { antes: null, despues: 1200 } },
    ]);
    const rechazado = armarBase();
    await rechazado.conHistorial.onWorkflowRejected(50, EMPRESA, 8, 'No procede');
    await vaciar();
    expect(camposGuardados(rechazado.auditLog)).toEqual([{ estatus: { antes: 'Pendiente', despues: 'Rechazado' } }]);
  });

  it('un viático ya cerrado no se vuelve a anotar (el flujo es idempotente)', async () => {
    const { conHistorial, auditLog } = armarBase({ estatus: 'Aprobado' });
    await conHistorial.onWorkflowApproved(50, EMPRESA, 8);
    await conHistorial.onWorkflowRejected(50, EMPRESA, 8);
    await expect(conHistorial.approveOrReject(50, SUPER, 'reject', undefined, EMPRESA)).rejects.toThrow('Ya estaba autorizado.');
    await expect(conHistorial.approveOrReject(50, SUPER, 'approve', undefined, EMPRESA)).resolves.toMatchObject({ avisoDecision: 'Ya estaba autorizado.' });
    await vaciar();
    expect(auditLog.create).not.toHaveBeenCalled();
  });

  it('si otra autorización se adelantó, la que pierde no anota nada', async () => {
    const { conHistorial, auditLog, viatico } = armarBase();
    viatico.updateMany.mockResolvedValue({ count: 0 });
    await expect(conHistorial.approveOrReject(50, SUPER, 'reject', undefined, EMPRESA)).rejects.toThrow('ya fue actualizado');
    await vaciar();
    expect(auditLog.create).not.toHaveBeenCalled();
  });
});

/** El último paso aprobado del flujo, como lo guarda `WorkflowService` cuando aprueba solo (`systemAdvanceApproval`). */
const APROBACION_AUTOMATICA = {
  comments: '[AUTO] amount <= 1500',
  decidedById: 3,
  step: { autoApproveCondition: 'amount <= 1500' },
  instance: { startedById: 3 },
};
/** Y cuando lo aprueba una persona (`decide`): su comentario, y ella como quien decidió. */
const APROBACION_DE_PERSONA = {
  comments: 'Va, adelante.',
  decidedById: 12,
  step: { autoApproveCondition: null },
  instance: { startedById: 3 },
};

describe('viáticos · aprobado por el flujo de aprobación', () => {
  it('si el flujo lo aprobó solo, el cambio se anota sin autor, con origen «sistema» y su nota, aunque llegue el nombre de quien lo pidió', async () => {
    const { conHistorial, auditLog, workflowApproval } = armarBase({}, { aprobacionDelFlujo: APROBACION_AUTOMATICA });
    // El flujo publica el evento con quien pidió el viático (id 3, el dueño) como «actor».
    await conHistorial.onWorkflowApproved(50, EMPRESA, 3);
    await vaciar();
    expect(workflowApproval.findFirst).toHaveBeenCalledTimes(1);
    expect(auditLog.create).toHaveBeenCalledTimes(1);
    const datos = filaGuardada(auditLog);
    expect(datos['userId']).toBeNull();
    expect(datos['changes']).toMatchObject({
      origen: 'sistema',
      nota: 'El flujo de aprobación lo aprobó solo.',
      campos: { estatus: { antes: 'Pendiente', despues: 'Aprobado' }, montoAprobado: { antes: null, despues: 1200 } },
    });
  });

  it('en el historial que ve la gente: sin nombre, «Nexara», y «lo aprobó»', async () => {
    const { conHistorial, auditLog } = armarBase({}, { aprobacionDelFlujo: APROBACION_AUTOMATICA });
    await conHistorial.onWorkflowApproved(50, EMPRESA, 3);
    await vaciar();
    const datos = filaGuardada(auditLog);
    const entrada = leerFilaExpediente({ id: 1, createdAt: new Date('2026-11-29T20:00:00Z'), entityType: datos['entityType'], entityId: datos['entityId'], changes: datos['changes'], user: null })!;
    const armada = armarEntrada(entrada, { tipo: 'Viatico', nombres: { persona: new Map(), proyecto: new Map(), cliente: new Map() }, verMontos: true })!;
    expect(armada).toMatchObject({ autor: null, origen: 'sistema', titulo: 'lo aprobó', nota: 'El flujo de aprobación lo aprobó solo.' });
  });

  it('si lo aprobó una persona en el flujo, queda con ella como autora', async () => {
    const { conHistorial, auditLog } = armarBase({}, { aprobacionDelFlujo: APROBACION_DE_PERSONA });
    await conHistorial.onWorkflowApproved(50, EMPRESA, 12);
    await vaciar();
    const datos = filaGuardada(auditLog);
    expect(datos['userId']).toBe(12);
    expect(datos['changes']).not.toHaveProperty('nota');
    expect(datos['changes']).toMatchObject({ origen: 'web' });
  });

  it('si quien aprobó con su propia mano es quien lo pidió, y su comentario no es del flujo, sigue siendo suyo', async () => {
    // Una dirección que se aprueba su propio viático: decidedById === startedById, pero sin la marca del flujo.
    const { conHistorial, auditLog } = armarBase({}, { aprobacionDelFlujo: { ...APROBACION_DE_PERSONA, decidedById: 3 } });
    await conHistorial.onWorkflowApproved(50, EMPRESA, 3);
    await vaciar();
    expect(filaGuardada(auditLog)['userId']).toBe(3);
  });

  it('si no se puede saber (no hay aprobación, la base falla o no existe la tabla), se anota como siempre, con el actor', async () => {
    const sinFila = armarBase({}, { aprobacionDelFlujo: null });
    await sinFila.conHistorial.onWorkflowApproved(50, EMPRESA, 8);
    const caida = armarBase();
    caida.workflowApproval.findFirst.mockRejectedValue(new Error('base caída'));
    await caida.conHistorial.onWorkflowApproved(50, EMPRESA, 8);
    const sinTabla = armarBase();
    delete sinTabla.prisma.workflowApproval;
    await sinTabla.conHistorial.onWorkflowApproved(50, EMPRESA, 8);
    await vaciar();
    for (const caso of [sinFila, caida, sinTabla]) {
      expect(caso.auditLog.create).toHaveBeenCalledTimes(1);
      expect(filaGuardada(caso.auditLog)['userId']).toBe(8);
      expect(caso.fila['estatus']).toBe('Aprobado');
    }
  });

  it('el viático queda aprobado y avisado igual con o sin el historial, y con el flujo solo o con una persona', async () => {
    for (const aprobacion of [APROBACION_AUTOMATICA, APROBACION_DE_PERSONA]) {
      const con = armarBase({}, { aprobacionDelFlujo: aprobacion });
      const sin = armarBase({}, { aprobacionDelFlujo: aprobacion });
      await con.conHistorial.onWorkflowApproved(50, EMPRESA, 3);
      await sin.sinHistorial.onWorkflowApproved(50, EMPRESA, 3);
      expect(con.viatico.updateMany.mock.calls).toEqual(sin.viatico.updateMany.mock.calls);
      expect(con.avisos.notifyViaticReview.mock.calls).toEqual(sin.avisos.notifyViaticReview.mock.calls);
      expect(con.bitacora.log.mock.calls).toEqual(sin.bitacora.log.mock.calls);
    }
  });

  it('un rechazo en el flujo siempre es de una persona: queda con quien lo rechazó', async () => {
    const { conHistorial, auditLog } = armarBase({}, { aprobacionDelFlujo: APROBACION_AUTOMATICA });
    await conHistorial.onWorkflowRejected(50, EMPRESA, 12, 'No procede');
    await vaciar();
    expect(filaGuardada(auditLog)['userId']).toBe(12);
  });
});

describe('viáticos · el título del historial con el cambio real que arma el servicio', () => {
  const nombres = { persona: new Map<number, string>(), proyecto: new Map<number, string>(), cliente: new Map<number, string>() };
  const tituloDe = (auditLog: { create: jest.Mock }, verMontos: boolean) => {
    const datos = filaGuardada(auditLog);
    const entrada = leerFilaExpediente({ id: 1, createdAt: new Date('2026-11-29T20:00:00Z'), entityType: datos['entityType'], entityId: datos['entityId'], changes: datos['changes'], user: { id: 1, nombre: 'Dirección' } })!;
    return armarEntrada(entrada, { tipo: 'Viatico', nombres, verMontos })!;
  };

  it('autorizar el último paso dice «lo aprobó» a quien ve los montos y a quien no', async () => {
    const { conHistorial, auditLog } = armarBase({ approvalStep: CADENA.length - 1 });
    await conHistorial.approveOrReject(50, SUPER, 'approve', undefined, EMPRESA, 1000);
    await vaciar();
    const conMontos = tituloDe(auditLog, true);
    const sinMontos = tituloDe(auditLog, false);
    expect(conMontos.titulo).toBe('lo aprobó');
    expect(sinMontos.titulo).toBe('lo aprobó');
    expect(conMontos.campos.map((c) => c.campo)).toEqual(['estatus', 'approvalStep', 'montoAprobado']);
    expect(sinMontos.campos.map((c) => c.campo)).toEqual(['estatus', 'approvalStep']);
    expect(JSON.stringify(sinMontos)).not.toMatch(/1,?000|\$/);
  });

  it('rechazar dice «lo rechazó»; pagar, «lo pagó»; un paso intermedio, «cambió el paso de aprobación»', async () => {
    const rechazo = armarBase();
    await rechazo.conHistorial.approveOrReject(50, SUPER, 'reject', 'No procede', EMPRESA);
    const pago = armarBase({ estatus: 'Aprobado', approvalStep: CADENA.length, montoAprobado: 1200 });
    await pago.conHistorial.markPagado(50, 8, EMPRESA);
    const intermedio = armarBase({ approvalStep: 0 });
    await intermedio.conHistorial.approveOrReject(50, PM, 'approve', undefined, EMPRESA);
    await vaciar();
    expect(tituloDe(rechazo.auditLog, false).titulo).toBe('lo rechazó');
    expect(tituloDe(pago.auditLog, false).titulo).toBe('lo pagó');
    expect(tituloDe(intermedio.auditLog, false).titulo).toBe('cambió el paso de aprobación');
  });
});

describe('viáticos · dos toques a la vez', () => {
  it('dos pagos a la vez: uno paga y anota; el otro recibe «ya fue actualizado» y no deja un segundo «lo pagó»', async () => {
    const { conHistorial, auditLog, bitacora, fila } = armarBase({ estatus: 'Aprobado', approvalStep: CADENA.length, montoAprobado: 1200 });
    const resultados = await Promise.allSettled([conHistorial.markPagado(50, 8, EMPRESA), conHistorial.markPagado(50, 8, EMPRESA)]);
    await vaciar();
    expect(resultados.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    const perdio = resultados.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(String(perdio.reason?.message)).toContain('ya fue actualizado');
    expect(fila['estatus']).toBe('Pagado');
    expect(camposGuardados(auditLog)).toEqual([{ estatus: { antes: 'Aprobado', despues: 'Pagado' } }]);
    // Tampoco se repite la bitácora de auditoría del pago.
    expect(bitacora.log).toHaveBeenCalledTimes(1);
  });

  it('un solo pago escribe lo mismo que antes: estado, referencia y póliza, y devuelve el viático con sus relaciones', async () => {
    const { conHistorial, viatico, contabilidad, auditLog } = armarBase({ estatus: 'Aprobado', approvalStep: CADENA.length, montoAprobado: 1200 });
    const pagado = await conHistorial.markPagado(50, 8, EMPRESA);
    await vaciar();
    expect(viatico.updateMany).toHaveBeenCalledTimes(1);
    expect(viatico.updateMany.mock.calls[0]![0]).toMatchObject({
      where: { id: 50, estatus: 'Aprobado' },
      data: { estatus: 'Pagado', journalEntryId: 9, contabilidadRef: 'POL-0009' },
    });
    expect(viatico.findUnique).toHaveBeenCalledWith({ where: { id: 50 }, include: { User: { select: { id: true, nombre: true, avatarUrl: true } }, journalEntry: true } });
    expect(contabilidad.postOperationalDisbursement).toHaveBeenCalledTimes(1);
    expect(pagado).toMatchObject({ estatus: 'Pagado', contabilidadRef: 'POL-0009' });
    expect(auditLog.create).toHaveBeenCalledTimes(1);
  });

  it('pagar uno que ya está pagado lo dice y no anota', async () => {
    const { conHistorial, auditLog } = armarBase({ estatus: 'Pagado' });
    await expect(conHistorial.markPagado(50, 8, EMPRESA)).rejects.toThrow('ya está pagado');
    await vaciar();
    expect(auditLog.create).not.toHaveBeenCalled();
  });
});

describe('viáticos · el historial nunca estorba', () => {
  it('sin el servicio del historial, cada edición devuelve y escribe lo mismo que con él', async () => {
    const con = armarBase();
    const sin = armarBase();
    expect(await con.conHistorial.update(50, { montoSolicitado: 1500 }, EMPRESA, 44)).toEqual(await sin.sinHistorial.update(50, { montoSolicitado: 1500 }, EMPRESA, 44));
    expect(con.viatico.update.mock.calls).toEqual(sin.viatico.update.mock.calls);

    // La bitácora de aprobación lleva la hora del momento: se compara sin ella.
    const sinHora = (valor: unknown) => JSON.parse(JSON.stringify(valor, (clave, v) => (clave === 'at' ? undefined : v)));
    const conR = armarBase();
    const sinR = armarBase();
    expect(sinHora(await conR.conHistorial.approveOrReject(50, SUPER, 'reject', 'x', EMPRESA))).toEqual(
      sinHora(await sinR.sinHistorial.approveOrReject(50, SUPER, 'reject', 'x', EMPRESA)),
    );
    expect(sinHora(conR.viatico.updateMany.mock.calls)).toEqual(sinHora(sinR.viatico.updateMany.mock.calls));
    expect(conR.bitacora.log.mock.calls).toEqual(sinR.bitacora.log.mock.calls);
    expect(conR.avisos.notifyViaticReview.mock.calls).toEqual(sinR.avisos.notifyViaticReview.mock.calls);

    const conP = armarBase({ estatus: 'Aprobado', montoAprobado: 1200 });
    const sinP = armarBase({ estatus: 'Aprobado', montoAprobado: 1200 });
    // `pagadoAt` es la hora del momento: entre una llamada y otra puede pasar un milisegundo. Se compara sin ella.
    const sinPagadoAt = (valor: unknown) => JSON.parse(JSON.stringify(valor, (clave, v) => (clave === 'pagadoAt' ? undefined : v)));
    expect(sinPagadoAt(await conP.conHistorial.markPagado(50, 8, EMPRESA))).toEqual(sinPagadoAt(await sinP.sinHistorial.markPagado(50, 8, EMPRESA)));
    expect(conP.contabilidad.postOperationalDisbursement.mock.calls).toEqual(sinP.contabilidad.postOperationalDisbursement.mock.calls);

    await vaciar();
    expect(sin.auditLog.create).not.toHaveBeenCalled();
    expect(sinR.auditLog.create).not.toHaveBeenCalled();
    expect(sinP.auditLog.create).not.toHaveBeenCalled();
  });

  it('si la base del historial falla, el viático se edita, se autoriza y se paga igual, y no queda ningún error suelto', async () => {
    const sinManejar: unknown[] = [];
    const escucha = (e: unknown) => sinManejar.push(e);
    process.on('unhandledRejection', escucha);
    try {
      // La edición se prueba en Pendiente: lo aprobado ya no se edita (auditoría 29-11-2026, dinero 2).
      const pendiente = armarBase({ estatus: 'Pendiente' });
      pendiente.auditLog.create.mockRejectedValue(new Error('base caída'));
      await expect(pendiente.conHistorial.update(50, { montoSolicitado: 1500 }, EMPRESA, 44)).resolves.toMatchObject({ montoSolicitado: 1500 });
      const { conHistorial, auditLog } = armarBase({ estatus: 'Aprobado', approvalStep: CADENA.length, montoAprobado: 1200 });
      auditLog.create.mockRejectedValue(new Error('base caída'));
      await expect(conHistorial.comprobar(50, { montoComprobado: 900 }, PM, EMPRESA)).resolves.toMatchObject({ montoComprobado: 0.9 * 1000 });
      await expect(conHistorial.markPagado(50, 8, EMPRESA)).resolves.toMatchObject({ estatus: 'Pagado' });
      await vaciar();
      await vaciar();
      expect(sinManejar).toEqual([]);
    } finally {
      process.off('unhandledRejection', escucha);
    }
  });

  it('si el servicio del historial lanza (síncrono) o rechaza, el viático se trata igual', async () => {
    const sinManejar: unknown[] = [];
    const escucha = (e: unknown) => sinManejar.push(e);
    process.on('unhandledRejection', escucha);
    try {
      for (const roto of [
        { registrar: () => { throw new Error('revienta de golpe'); } },
        { registrar: jest.fn().mockRejectedValue(new Error('revienta después')) },
      ]) {
        const base = armarBase();
        const servicio = new ViaticosService(base.prisma, base.avisos as never, { publishEntityLifecycle: jest.fn() } as never, base.contabilidad as never, base.bitacora as never, roto as never);
        await expect(servicio.approveOrReject(50, SUPER, 'reject', undefined, EMPRESA)).resolves.toMatchObject({ estatus: 'Rechazado' });
      }
      await vaciar();
      expect(sinManejar).toEqual([]);
    } finally {
      process.off('unhandledRejection', escucha);
    }
  });

  it('con el historial apagado o en observar no se guarda nada', async () => {
    for (const modo of ['apagado', 'observar']) {
      reiniciarCachePiloto();
      const { conHistorial, auditLog } = armarBase({}, { modo });
      await expect(conHistorial.update(50, { montoSolicitado: 1500 }, EMPRESA, 44)).resolves.toMatchObject({ montoSolicitado: 1500 });
      await vaciar();
      expect(auditLog.create).not.toHaveBeenCalled();
    }
  });
});
