import 'reflect-metadata';
import { Prisma } from '@prisma/client';
import { reiniciarCachePiloto } from '../common/piloto/interruptor-piloto';
import { ExpedienteService } from '../common/expediente/expediente.service';
import { ExpensesController } from './expenses.controller';
import { ExpensesService } from './expenses.service';

/**
 * El historial del gasto: al editarlo, autorizarlo, rechazarlo o pagarlo queda su estado de pago, su monto, su
 * categoría y la persona, con el antes y el después. El historial es un testigo: sin él, o si falla, el gasto se
 * trata exactamente igual.
 */
const EMPRESA = 7;

const GASTO = {
  id: 8,
  actividadId: 2,
  usuarioId: 3,
  companyId: EMPRESA,
  createdById: 3,
  isAdministrative: true,
  concepto: 'Renta de la bodega',
  razonGasto: 'Renta de la bodega',
  categoria: 'Renta',
  esRecurrente: true,
  montoSolicitado: new Prisma.Decimal(5000),
  estatusPago: 'Pendiente',
  contabilidadRef: null,
  journalEntryId: null,
  fechaGasto: new Date('2026-11-20T18:00:00Z'),
  fechaSolicitud: new Date('2026-11-20T18:00:00Z'),
  ticketEvidenciaUrl: '/uploads/expenses/renta.pdf',
  deletedAt: null,
};

const vaciar = () => new Promise<void>((resolver) => setImmediate(resolver));

/** Una base de mentira que recuerda lo que se le guarda; el historial es el de verdad, sobre un `audit_logs` de mentira. */
function armarBase(
  inicial: Record<string, unknown> = {},
  opciones: {
    modo?: string | null;
    /** El último paso aprobado del flujo de este gasto, como lo lee el servicio (`null`: el flujo no aprobó nada). */
    aprobacionDelFlujo?: Record<string, unknown> | null;
  } = {},
) {
  const fila: Record<string, unknown> = { ...GASTO, ...inicial };
  const copia = () => ({ ...fila, usuario: { id: 3, nombre: 'Alejandro' } });
  const expense = {
    findFirst: jest.fn(async () => copia()),
    update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
      // Como la base: el monto vuelve como decimal, venga como número o como decimal.
      for (const [k, v] of Object.entries(data)) if (v !== undefined) fila[k] = k === 'montoSolicitado' ? new Prisma.Decimal(v as number) : v;
      return copia();
    }),
    // Como la base: el reclamo solo escribe si el gasto sigue en el estado de pago que se leyó.
    updateMany: jest.fn(async ({ where, data }: { where?: { estatusPago?: string }; data: Record<string, unknown> }) => {
      if (where?.estatusPago !== undefined && where.estatusPago !== fila['estatusPago']) return { count: 0 };
      for (const [k, v] of Object.entries(data)) if (v !== undefined) fila[k] = v;
      return { count: 1 };
    }),
  };
  const auditLog = {
    // Quién autorizó o rechazó: lo lee la respuesta a una decisión repetida.
    findFirst: jest.fn(async () => ({ user: { id: 12, nombre: 'Luis' } })),
    create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 900, createdAt: new Date('2026-11-29T20:00:00Z'), ...data, user: null })),
  };
  const systemSetting = { findFirst: jest.fn(async () => (opciones.modo == null ? null : { value: opciones.modo })) };
  const workflowApproval = { findFirst: jest.fn(async () => opciones.aprobacionDelFlujo ?? null) };
  const prisma: any = { expense, auditLog, systemSetting, workflowApproval };
  // reverseJournalEntry: la póliza de un pago que perdió la carrera se revierte (20-12-2026).
  const contabilidad = {
    postOperationalDisbursement: jest.fn().mockResolvedValue({ id: 9, entryNumber: 'POL-0009' }),
    reverseJournalEntry: jest.fn().mockResolvedValue({ id: 10 }),
  };
  const bitacora = { log: jest.fn().mockResolvedValue(undefined) };
  const eventos = { publishEntityLifecycle: jest.fn(), requestAutoApproval: jest.fn() };
  const expediente = new ExpedienteService(prisma as never);
  const crear = (testigo?: unknown) => new ExpensesService(prisma, eventos as never, contabilidad as never, bitacora as never, testigo as never);
  return { prisma, expense, auditLog, workflowApproval, contabilidad, bitacora, expediente, fila, conHistorial: crear(expediente), sinHistorial: crear() };
}

const camposGuardados = (auditLog: { create: jest.Mock }) =>
  auditLog.create.mock.calls.map(([a]) => (a as { data: { changes: { campos?: unknown } } }).data.changes.campos);
const filaGuardada = (auditLog: { create: jest.Mock }, n = 0) => (auditLog.create.mock.calls[n]![0] as { data: Record<string, any> }).data;

beforeEach(() => {
  reiniciarCachePiloto();
  delete process.env['EXPEDIENTE'];
});

describe('gastos · editar', () => {
  it('administrativo: queda el monto que cambió, con su autor y su empresa; el concepto no se sigue', async () => {
    const { conHistorial, auditLog } = armarBase();
    await conHistorial.updateAdministrative(8, { monto: 5200, concepto: 'Renta de la bodega y la oficina' }, EMPRESA, 44);
    await vaciar();
    expect(auditLog.create).toHaveBeenCalledTimes(1);
    expect(filaGuardada(auditLog)).toMatchObject({ entityType: 'Expense', entityId: 8, action: 'EXP', source: 'expediente', companyId: EMPRESA, userId: 44 });
    expect(camposGuardados(auditLog)).toEqual([{ montoSolicitado: { antes: '5000', despues: '5200' } }]);
  });

  it('administrativo: la categoría también', async () => {
    const { conHistorial, auditLog } = armarBase();
    await conHistorial.updateAdministrative(8, { categoria: 'Servicios' }, EMPRESA, 44);
    await vaciar();
    expect(camposGuardados(auditLog)).toEqual([{ categoria: { antes: 'Renta', despues: 'Servicios' } }]);
  });

  it('no registra nada si nada cambió: mismo monto (aunque venga con otros decimales), mismo texto, o solo lo que no se sigue', async () => {
    const { conHistorial, auditLog } = armarBase();
    await conHistorial.updateAdministrative(8, { monto: 5000 }, EMPRESA, 44);
    await conHistorial.updateAdministrative(8, { monto: 5000.0, categoria: 'Renta' }, EMPRESA, 44);
    await conHistorial.updateAdministrative(8, { concepto: 'Otro texto', esRecurrente: false, fecha: '2026-11-25' }, EMPRESA, 44);
    await conHistorial.updateAdministrative(8, {}, EMPRESA, 44);
    await conHistorial.update(8, {} as never, EMPRESA, 44);
    await vaciar();
    expect(auditLog.create).not.toHaveBeenCalled();
  });

  it('la edición general (PATCH sin campos administrativos) registra la categoría y el monto', async () => {
    const { conHistorial, auditLog } = armarBase();
    await conHistorial.update(8, { categoria: 'Otro', montoSolicitado: 5100 } as never, EMPRESA, 44);
    await vaciar();
    expect(camposGuardados(auditLog)).toEqual([{ montoSolicitado: { antes: '5000', despues: '5100' }, categoria: { antes: 'Renta', despues: 'Otro' } }]);
  });

  it('sin actor se anota sin autor', async () => {
    const { conHistorial, auditLog } = armarBase();
    await conHistorial.updateAdministrative(8, { monto: 5200 }, EMPRESA);
    await vaciar();
    expect(filaGuardada(auditLog)['userId']).toBeNull();
  });

  it('un gasto pagado no se edita y no se anota; uno de otra empresa tampoco', async () => {
    const { conHistorial, auditLog, expense } = armarBase({ estatusPago: 'Pagado' });
    await expect(conHistorial.updateAdministrative(8, { monto: 6000 }, EMPRESA, 44)).rejects.toThrow('ya pagado');
    const otra = armarBase();
    await expect(otra.conHistorial.updateAdministrative(8, { monto: 6000 }, 99, 44)).rejects.toThrow('Gasto no encontrado');
    await vaciar();
    expect(expense.update).not.toHaveBeenCalled();
    expect(auditLog.create).not.toHaveBeenCalled();
    expect(otra.auditLog.create).not.toHaveBeenCalled();
  });

  it('el controlador pasa quién es el usuario de la sesión en las dos formas de editar', () => {
    const updateAdministrative = jest.fn().mockReturnValue({});
    const update = jest.fn().mockReturnValue({});
    const controlador = new ExpensesController({ updateAdministrative, update } as never);
    // Contabilidad (`contabilidad.manage`) conserva su camino de siempre; quien solo pidió el gasto va por `updatePropio`.
    const gestor = { id: 44, permissions: ['contabilidad.manage'] };
    controlador.update(gestor, '8', EMPRESA, { monto: 5200 } as never, undefined);
    expect(updateAdministrative).toHaveBeenCalledWith(8, expect.objectContaining({ monto: 5200 }), EMPRESA, 44);
    controlador.update(gestor, '8', EMPRESA, { montoSolicitado: 5100 } as never, undefined);
    expect(update).toHaveBeenCalledWith(8, { montoSolicitado: 5100 }, EMPRESA, 44);
    controlador.update({ isSuperAdmin: true }, '8', EMPRESA, { monto: 5200 } as never, undefined);
    expect(updateAdministrative).toHaveBeenLastCalledWith(8, expect.anything(), EMPRESA, null);
  });
});

describe('gastos · autorizar, rechazar y pagar', () => {
  it('autorizar: queda «Aprobado»', async () => {
    const { conHistorial, auditLog } = armarBase();
    await conHistorial.approveOrReject(8, 'approve', undefined, 12, EMPRESA);
    await vaciar();
    expect(camposGuardados(auditLog)).toEqual([{ estatusPago: { antes: 'Pendiente', despues: 'Aprobado' } }]);
    expect(filaGuardada(auditLog)['userId']).toBe(12);
  });

  it('rechazar: queda «Rechazado»', async () => {
    const { conHistorial, auditLog } = armarBase();
    await conHistorial.approveOrReject(8, 'reject', 'No era de la empresa', 12, EMPRESA);
    await vaciar();
    expect(camposGuardados(auditLog)).toEqual([{ estatusPago: { antes: 'Pendiente', despues: 'Rechazado' } }]);
  });

  it('pagar: queda «Pagado»', async () => {
    const { conHistorial, auditLog } = armarBase({ estatusPago: 'Aprobado' });
    await conHistorial.markPagado(8, 12, EMPRESA);
    await vaciar();
    expect(camposGuardados(auditLog)).toEqual([{ estatusPago: { antes: 'Aprobado', despues: 'Pagado' } }]);
  });

  it('una decisión repetida que quedó igual no es un error: lo dice, y no autoriza ni anota otra vez', async () => {
    const { conHistorial, auditLog, bitacora, expense } = armarBase({ estatusPago: 'Aprobado' });
    await expect(conHistorial.approveOrReject(8, 'approve', undefined, 12, EMPRESA)).resolves.toMatchObject({ id: 8, estatusPago: 'Aprobado', avisoDecision: 'Ya estaba autorizado.' });
    await expect(conHistorial.approveOrReject(8, 'approve', undefined, 44, EMPRESA)).resolves.toMatchObject({ avisoDecision: 'Ya lo había autorizado Luis.' });
    await expect(conHistorial.approveOrReject(8, 'reject', 'No procede', 44, EMPRESA)).rejects.toThrow('Ya lo había autorizado Luis.');
    await vaciar();
    expect(expense.updateMany).not.toHaveBeenCalled();
    expect(auditLog.create).not.toHaveBeenCalled();
    expect(bitacora.log).not.toHaveBeenCalled();
  });

  it('lo que no se puede hacer no se anota: autorizar uno que ya no está pendiente, pagar uno sin autorizar', async () => {
    const { conHistorial, auditLog } = armarBase({ estatusPago: 'Cancelado' });
    await expect(conHistorial.approveOrReject(8, 'approve', undefined, 12, EMPRESA)).rejects.toThrow('pendientes');
    const sinAutorizar = armarBase();
    await expect(sinAutorizar.conHistorial.markPagado(8, 12, EMPRESA)).rejects.toThrow('aprobado');
    await vaciar();
    expect(auditLog.create).not.toHaveBeenCalled();
    expect(sinAutorizar.auditLog.create).not.toHaveBeenCalled();
  });
});

/** El último paso aprobado del flujo, como lo guarda `WorkflowService` cuando aprueba solo (`systemAdvanceApproval`). */
const APROBACION_AUTOMATICA = {
  comments: '[AUTO] amount <= 5000',
  decidedById: 3,
  step: { autoApproveCondition: 'amount <= 5000' },
  instance: { startedById: 3 },
};
/** Y cuando lo aprueba una persona (`decide`): su comentario, y ella como quien decidió. */
const APROBACION_DE_PERSONA = {
  comments: 'Va, adelante.',
  decidedById: 12,
  step: { autoApproveCondition: null },
  instance: { startedById: 3 },
};

describe('gastos · aprobado por el flujo de aprobación', () => {
  it('si el flujo lo aprobó solo, el cambio se anota sin autor, con origen «sistema» y su nota, aunque llegue el nombre de quien lo pidió', async () => {
    const { conHistorial, auditLog, workflowApproval } = armarBase({}, { aprobacionDelFlujo: APROBACION_AUTOMATICA });
    // El flujo publica el evento con quien pidió el gasto (id 3, el dueño) como «actor».
    await conHistorial.onWorkflowApproved(8, EMPRESA, 3);
    await vaciar();
    expect(workflowApproval.findFirst).toHaveBeenCalledTimes(1);
    expect(auditLog.create).toHaveBeenCalledTimes(1);
    const datos = filaGuardada(auditLog);
    expect(datos['userId']).toBeNull();
    expect(datos['changes']).toMatchObject({
      origen: 'sistema',
      nota: 'El flujo de aprobación lo aprobó solo.',
      campos: { estatusPago: { antes: 'Pendiente', despues: 'Aprobado' } },
    });
  });

  it('si lo aprobó una persona en el flujo, queda con ella como autora y sin nota', async () => {
    const { conHistorial, auditLog } = armarBase({}, { aprobacionDelFlujo: APROBACION_DE_PERSONA });
    await conHistorial.onWorkflowApproved(8, EMPRESA, 12);
    await vaciar();
    const datos = filaGuardada(auditLog);
    expect(datos['userId']).toBe(12);
    expect(datos['changes']).not.toHaveProperty('nota');
    expect(datos['changes']).toMatchObject({ origen: 'web' });
  });

  it('una aprobación que no es del flujo (autorizar a mano) sigue con su autor, sin que se consulte el flujo', async () => {
    const { conHistorial, auditLog, workflowApproval } = armarBase({}, { aprobacionDelFlujo: APROBACION_AUTOMATICA });
    await conHistorial.approveOrReject(8, 'approve', undefined, 12, EMPRESA);
    await vaciar();
    expect(workflowApproval.findFirst).not.toHaveBeenCalled();
    expect(filaGuardada(auditLog)['userId']).toBe(12);
  });

  it('si no se puede saber (no hay aprobación, la base falla o no existe la tabla), se anota como siempre, con el actor', async () => {
    const sinFila = armarBase({}, { aprobacionDelFlujo: null });
    await sinFila.conHistorial.onWorkflowApproved(8, EMPRESA, 12);
    const caida = armarBase();
    caida.workflowApproval.findFirst.mockRejectedValue(new Error('base caída'));
    await caida.conHistorial.onWorkflowApproved(8, EMPRESA, 12);
    const sinTabla = armarBase();
    delete sinTabla.prisma.workflowApproval;
    await sinTabla.conHistorial.onWorkflowApproved(8, EMPRESA, 12);
    await vaciar();
    for (const caso of [sinFila, caida, sinTabla]) {
      expect(caso.auditLog.create).toHaveBeenCalledTimes(1);
      expect(filaGuardada(caso.auditLog)['userId']).toBe(12);
      expect(caso.fila['estatusPago']).toBe('Aprobado');
    }
  });

  it('el gasto queda aprobado y auditado igual con o sin el historial, y con el flujo solo o con una persona', async () => {
    for (const aprobacion of [APROBACION_AUTOMATICA, APROBACION_DE_PERSONA]) {
      const con = armarBase({}, { aprobacionDelFlujo: aprobacion });
      const sin = armarBase({}, { aprobacionDelFlujo: aprobacion });
      await con.conHistorial.onWorkflowApproved(8, EMPRESA, 3);
      await sin.sinHistorial.onWorkflowApproved(8, EMPRESA, 3);
      expect(con.expense.updateMany.mock.calls).toEqual(sin.expense.updateMany.mock.calls);
      expect(con.bitacora.log.mock.calls).toEqual(sin.bitacora.log.mock.calls);
      expect(con.fila).toEqual(sin.fila);
    }
  });

  it('un rechazo en el flujo siempre es de una persona: queda con quien lo rechazó', async () => {
    const { conHistorial, auditLog } = armarBase({}, { aprobacionDelFlujo: APROBACION_AUTOMATICA });
    await conHistorial.onWorkflowRejected(8, EMPRESA, 12, 'No procede');
    await vaciar();
    expect(filaGuardada(auditLog)['userId']).toBe(12);
    expect(camposGuardados(auditLog)).toEqual([{ estatusPago: { antes: 'Pendiente', despues: 'Rechazado' } }]);
  });
});

describe('gastos · dos toques a la vez', () => {
  it('dos autorizaciones a la vez: una autoriza y anota; la otra recibe «ya fue actualizado» y no deja un segundo «lo aprobó»', async () => {
    const { conHistorial, auditLog, bitacora, fila } = armarBase();
    const resultados = await Promise.allSettled([
      conHistorial.approveOrReject(8, 'approve', undefined, 12, EMPRESA),
      conHistorial.approveOrReject(8, 'approve', undefined, 12, EMPRESA),
    ]);
    await vaciar();
    expect(resultados.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    const perdio = resultados.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(String(perdio.reason?.message)).toContain('ya fue actualizado');
    expect(fila['estatusPago']).toBe('Aprobado');
    expect(camposGuardados(auditLog)).toEqual([{ estatusPago: { antes: 'Pendiente', despues: 'Aprobado' } }]);
    expect(bitacora.log).toHaveBeenCalledTimes(1);
  });

  it('un rechazo y una autorización a la vez: gana el primero y el otro no pisa ni anota nada', async () => {
    const { conHistorial, auditLog, fila } = armarBase();
    const resultados = await Promise.allSettled([
      conHistorial.approveOrReject(8, 'reject', 'No procede', 12, EMPRESA),
      conHistorial.approveOrReject(8, 'approve', undefined, 13, EMPRESA),
    ]);
    await vaciar();
    expect(resultados.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    expect(fila['estatusPago']).toBe('Rechazado');
    expect(camposGuardados(auditLog)).toEqual([{ estatusPago: { antes: 'Pendiente', despues: 'Rechazado' } }]);
    expect(filaGuardada(auditLog)['userId']).toBe(12);
  });

  it('dos pagos a la vez: los dos reciben el gasto pagado, el pago se anota una sola vez y la bitácora no se repite', async () => {
    const { conHistorial, auditLog, bitacora, fila } = armarBase({ estatusPago: 'Aprobado' });
    const resultados = await Promise.all([conHistorial.markPagado(8, 12, EMPRESA), conHistorial.markPagado(8, 12, EMPRESA)]);
    await vaciar();
    expect(resultados.map((r) => r?.estatusPago)).toEqual(['Pagado', 'Pagado']);
    expect(fila['estatusPago']).toBe('Pagado');
    expect(camposGuardados(auditLog)).toEqual([{ estatusPago: { antes: 'Aprobado', despues: 'Pagado' } }]);
    expect(bitacora.log).toHaveBeenCalledTimes(1);
  });

  it('pagar uno que otra petición dejó en un estado que no es «Pagado» dice «ya fue actualizado» y no anota', async () => {
    const { conHistorial, auditLog, expense, fila } = armarBase({ estatusPago: 'Aprobado' });
    // Entre la lectura y el reclamo, otra petición lo movió a otro estado.
    expense.updateMany.mockImplementationOnce(async () => {
      fila['estatusPago'] = 'Rechazado';
      return { count: 0 };
    });
    await expect(conHistorial.markPagado(8, 12, EMPRESA)).rejects.toThrow('ya fue actualizado');
    await vaciar();
    expect(auditLog.create).not.toHaveBeenCalled();
  });

  it('un solo cambio escribe lo mismo que antes: estado, referencia y relaciones; y el pagado repetido sigue siendo pagado', async () => {
    const autorizar = armarBase();
    const autorizado = await autorizar.conHistorial.approveOrReject(8, 'approve', undefined, 12, EMPRESA);
    expect(autorizar.expense.updateMany.mock.calls[0]![0]).toMatchObject({
      where: { id: 8, estatusPago: 'Pendiente', companyId: EMPRESA },
      data: { estatusPago: 'Aprobado', contabilidadRef: expect.stringMatching(/^GAS-8-\d{4}-\d{2}-\d{2}$/) },
    });
    expect(autorizar.expense.findFirst).toHaveBeenLastCalledWith({
      where: { id: 8, companyId: EMPRESA },
      include: { usuario: true, actividad: true, createdBy: true },
    });
    expect(autorizado).toMatchObject({ id: 8, estatusPago: 'Aprobado', usuario: { id: 3 } });

    // Pagar uno que ya está pagado no es un error ni un nuevo cambio.
    const repetido = armarBase({ estatusPago: 'Pagado', journalEntryId: 9, contabilidadRef: 'POL-0009' });
    await expect(repetido.conHistorial.markPagado(8, 12, EMPRESA)).resolves.toMatchObject({ estatusPago: 'Pagado' });
    await vaciar();
    expect(repetido.auditLog.create).not.toHaveBeenCalled();
  });
});

describe('gastos · el historial nunca estorba', () => {
  it('sin el servicio del historial, cada edición devuelve y escribe lo mismo que con él', async () => {
    const con = armarBase();
    const sin = armarBase();
    const dto = { monto: 5200, categoria: 'Servicios' };
    expect(await con.conHistorial.updateAdministrative(8, dto, EMPRESA, 44)).toEqual(await sin.sinHistorial.updateAdministrative(8, dto, EMPRESA, 44));
    expect(con.expense.update.mock.calls).toEqual(sin.expense.update.mock.calls);

    const conA = armarBase();
    const sinA = armarBase();
    expect(await conA.conHistorial.approveOrReject(8, 'approve', undefined, 12, EMPRESA)).toEqual(await sinA.sinHistorial.approveOrReject(8, 'approve', undefined, 12, EMPRESA));
    expect(conA.bitacora.log.mock.calls).toEqual(sinA.bitacora.log.mock.calls);

    const conP = armarBase({ estatusPago: 'Aprobado' });
    const sinP = armarBase({ estatusPago: 'Aprobado' });
    expect(await conP.conHistorial.markPagado(8, 12, EMPRESA)).toEqual(await sinP.sinHistorial.markPagado(8, 12, EMPRESA));
    expect(conP.contabilidad.postOperationalDisbursement.mock.calls).toEqual(sinP.contabilidad.postOperationalDisbursement.mock.calls);

    await vaciar();
    expect(sin.auditLog.create).not.toHaveBeenCalled();
    expect(sinA.auditLog.create).not.toHaveBeenCalled();
    expect(sinP.auditLog.create).not.toHaveBeenCalled();
  });

  it('si la base del historial falla, el gasto se edita, se autoriza y se paga igual, y no queda ningún error suelto', async () => {
    const sinManejar: unknown[] = [];
    const escucha = (e: unknown) => sinManejar.push(e);
    process.on('unhandledRejection', escucha);
    try {
      const { conHistorial, auditLog } = armarBase();
      auditLog.create.mockRejectedValue(new Error('base caída'));
      await expect(conHistorial.updateAdministrative(8, { monto: 5200 }, EMPRESA, 44)).resolves.toMatchObject({ id: 8 });
      await expect(conHistorial.approveOrReject(8, 'approve', undefined, 12, EMPRESA)).resolves.toMatchObject({ estatusPago: 'Aprobado' });
      await expect(conHistorial.markPagado(8, 12, EMPRESA)).resolves.toMatchObject({ estatusPago: 'Pagado' });
      await vaciar();
      await vaciar();
      expect(sinManejar).toEqual([]);
    } finally {
      process.off('unhandledRejection', escucha);
    }
  });

  it('si el servicio del historial lanza (síncrono) o rechaza, el gasto se trata igual', async () => {
    const sinManejar: unknown[] = [];
    const escucha = (e: unknown) => sinManejar.push(e);
    process.on('unhandledRejection', escucha);
    try {
      for (const roto of [
        { registrar: () => { throw new Error('revienta de golpe'); } },
        { registrar: jest.fn().mockRejectedValue(new Error('revienta después')) },
      ]) {
        const base = armarBase();
        const servicio = new ExpensesService(base.prisma, {} as never, base.contabilidad as never, base.bitacora as never, roto as never);
        await expect(servicio.approveOrReject(8, 'approve', undefined, 12, EMPRESA)).resolves.toMatchObject({ estatusPago: 'Aprobado' });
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
      await expect(conHistorial.updateAdministrative(8, { monto: 5200 }, EMPRESA, 44)).resolves.toMatchObject({ id: 8 });
      await vaciar();
      expect(auditLog.create).not.toHaveBeenCalled();
    }
  });
});
