import 'reflect-metadata';
import { Prisma } from '@prisma/client';
import { BadRequestException, ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import { reiniciarCachePiloto } from '../common/piloto/interruptor-piloto';
import { ExpedienteService } from '../common/expediente/expediente.service';
import { ExpensesController } from './expenses.controller';
import { ExpensesService } from './expenses.service';

/**
 * Quien pidió un gasto lo corrige o lo cancela él mismo, solo mientras siga pendiente y nadie lo haya tocado. La
 * cancelación es un borrado lógico (`deletedAt` + estado «Cancelado»): la fila queda, con su historial y su auditoría.
 */
const EMPRESA = 7;
const DUENO = 3;
const OTRA_PERSONA = 4;

const GASTO = {
  id: 8,
  actividadId: null,
  usuarioId: DUENO,
  companyId: EMPRESA,
  createdById: DUENO,
  isAdministrative: true,
  concepto: 'Papelería',
  razonGasto: 'Papelería',
  categoria: 'Renta',
  esRecurrente: false,
  montoSolicitado: new Prisma.Decimal(800),
  estatusPago: 'Pendiente',
  contabilidadRef: null,
  journalEntryId: null,
  fechaGasto: new Date('2026-12-18T18:00:00Z'),
  fechaSolicitud: new Date('2026-12-18T18:00:00Z'),
  ticketEvidenciaUrl: null,
  deletedAt: null,
};

const vaciar = () => new Promise<void>((resolver) => setImmediate(resolver));

function armar(inicial: Record<string, unknown> = {}, opciones: { decisiones?: number } = {}) {
  const fila: Record<string, unknown> = { ...GASTO, ...inicial };
  const copia = () => ({ ...fila, usuario: { id: DUENO, nombre: 'Ana' } });
  const expense = {
    findFirst: jest.fn(async () => (fila['deletedAt'] ? null : copia())),
    update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
      for (const [k, v] of Object.entries(data)) if (v !== undefined) fila[k] = k === 'montoSolicitado' ? new Prisma.Decimal(v as number) : v;
      return copia();
    }),
    // Como la base: la escritura solo entra si el gasto sigue como lo pide el `where` (estado, borrado, monto leído).
    updateMany: jest.fn(
      async ({ where, data }: { where?: { estatusPago?: string; deletedAt?: null; montoSolicitado?: unknown }; data: Record<string, unknown> }) => {
        if (where?.estatusPago !== undefined && where.estatusPago !== fila['estatusPago']) return { count: 0 };
        if (where?.deletedAt === null && fila['deletedAt']) return { count: 0 };
        if (where?.montoSolicitado !== undefined && String(where.montoSolicitado) !== String(fila['montoSolicitado'])) return { count: 0 };
        for (const [k, v] of Object.entries(data)) if (v !== undefined) fila[k] = v;
        return { count: 1 };
      },
    ),
  };
  const auditLog = {
    create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 900, createdAt: new Date(), ...data, user: null })),
  };
  const workflowApproval = {
    count: jest.fn(async () => opciones.decisiones ?? 0),
    updateMany: jest.fn(async () => ({ count: 1 })),
  };
  const workflowInstance = { updateMany: jest.fn(async () => ({ count: 1 })) };
  const prisma: any = { expense, auditLog, workflowApproval, workflowInstance, systemSetting: { findFirst: jest.fn(async () => null) } };
  const audit = { log: jest.fn().mockResolvedValue(undefined) };
  const expediente = new ExpedienteService(prisma as never);
  const svc = new ExpensesService(prisma, { publishEntityLifecycle: jest.fn() } as never, {} as never, audit as never, expediente);
  return { svc, prisma, expense, audit, auditLog, workflowApproval, workflowInstance, fila };
}

beforeEach(() => {
  reiniciarCachePiloto();
  delete process.env['EXPEDIENTE'];
});

describe('gastos · cancelar el propio', () => {
  it('el dueño lo cancela: borrado lógico con estado «Cancelado», sin borrar la fila, con auditoría', async () => {
    const { svc, expense, audit, fila } = armar();
    const r = await svc.cancelarPropio(8, DUENO, EMPRESA, 'Ya no hizo falta');

    expect(r).toEqual({ ok: true, id: 8, estatusPago: 'Cancelado', cancelado: true });
    expect(fila['estatusPago']).toBe('Cancelado');
    expect(fila['deletedAt']).toBeInstanceOf(Date);
    // Nunca un borrado físico.
    expect((expense as Record<string, unknown>)['delete']).toBeUndefined();
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: 'Expense', entityId: 8, action: 'CANCEL', changes: expect.objectContaining({ motivo: 'Ya no hizo falta' }) }),
      DUENO,
    );
  });

  it('el reclamo va condicionado a «Pendiente» y a la empresa, para no pisar a contabilidad', async () => {
    const { svc, expense } = armar();
    await svc.cancelarPropio(8, DUENO, EMPRESA);
    expect(expense.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: 8, estatusPago: 'Pendiente', deletedAt: null, companyId: EMPRESA }) }),
    );
  });

  it('queda en el historial del gasto como «Cancelado» con su autor', async () => {
    const { svc, auditLog } = armar();
    await svc.cancelarPropio(8, DUENO, EMPRESA);
    await vaciar();
    expect(auditLog.create).toHaveBeenCalledTimes(1);
    const fila = (auditLog.create.mock.calls[0]![0] as { data: Record<string, any> }).data;
    expect(fila).toMatchObject({ entityType: 'Expense', entityId: 8, companyId: EMPRESA, userId: DUENO });
    expect(fila.changes.campos).toEqual({ estatusPago: { antes: 'Pendiente', despues: 'Cancelado' } });
  });

  it('también vale si él lo registró (createdById) a nombre de otra persona', async () => {
    const { svc, fila } = armar({ usuarioId: OTRA_PERSONA, createdById: DUENO });
    await svc.cancelarPropio(8, DUENO, EMPRESA);
    expect(fila['estatusPago']).toBe('Cancelado');
  });

  it('si solo se le cargó a él pero lo registró otra persona, no es suyo: 403 y no se escribe nada', async () => {
    const { svc, expense, audit } = armar({ usuarioId: DUENO, createdById: OTRA_PERSONA });
    await expect(svc.cancelarPropio(8, DUENO, EMPRESA)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.updatePropio(8, { monto: 1 }, DUENO, EMPRESA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(expense.updateMany).not.toHaveBeenCalled();
    expect(expense.update).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('quien lo registró es quien lo cancela, aunque se le cargue a otra persona (la persona cargada no puede)', async () => {
    const { svc, fila } = armar({ usuarioId: OTRA_PERSONA, createdById: DUENO });
    await expect(svc.cancelarPropio(8, OTRA_PERSONA, EMPRESA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(fila['estatusPago']).toBe('Pendiente');
  });

  it('un gasto de más de $5,000 con flujo abierto: se cierra el flujo y se retira de la bandeja de quien iba a decidir', async () => {
    const { svc, workflowApproval, workflowInstance } = armar({ montoSolicitado: new Prisma.Decimal(9000) });
    await svc.cancelarPropio(8, DUENO, EMPRESA);
    expect(workflowApproval.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: 'PENDING', instance: expect.objectContaining({ entityType: 'EXPENSE', entityId: 8, companyId: EMPRESA }) }),
        data: expect.objectContaining({ status: 'REJECTED', comments: 'Cancelado por quien lo pidió' }),
      }),
    );
    expect(workflowInstance.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ isComplete: true, isCancelled: true }) }),
    );
  });

  it('si cerrar el flujo falla, el gasto ya quedó cancelado y el error se registra en el log (no se traga)', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      const { svc, workflowApproval, fila } = armar({ montoSolicitado: new Prisma.Decimal(9000) });
      workflowApproval.updateMany.mockRejectedValueOnce(new Error('conexión perdida'));
      await expect(svc.cancelarPropio(8, DUENO, EMPRESA)).resolves.toMatchObject({ ok: true, cancelado: true });
      expect(fila['estatusPago']).toBe('Cancelado');
      expect(error).toHaveBeenCalledTimes(1);
      expect(String(error.mock.calls[0]![0])).toContain('Gasto 8 cancelado, pero no se pudo cerrar su flujo');
      expect(String(error.mock.calls[0]![0])).toContain('conexión perdida');
    } finally {
      error.mockRestore();
    }
  });

  it('otra persona no lo cancela (403), aunque tenga acceso al módulo', async () => {
    const { svc, expense, audit } = armar();
    await expect(svc.cancelarPropio(8, OTRA_PERSONA, EMPRESA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(expense.updateMany).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it.each(['Aprobado', 'Pagado', 'Rechazado'])('si ya está «%s», ya no se cancela desde aquí (400)', async (estatusPago) => {
    const { svc, expense } = armar({ estatusPago });
    await expect(svc.cancelarPropio(8, DUENO, EMPRESA)).rejects.toBeInstanceOf(BadRequestException);
    expect(expense.updateMany).not.toHaveBeenCalled();
  });

  it('si un paso del flujo ya decidió algo, nadie «no lo había tocado»: 400', async () => {
    const { svc, expense } = armar({}, { decisiones: 1 });
    await expect(svc.cancelarPropio(8, DUENO, EMPRESA)).rejects.toThrow('ya no está pendiente');
    expect(expense.updateMany).not.toHaveBeenCalled();
  });

  it('si contabilidad lo autoriza justo en ese instante, el reclamo no pisa nada (400)', async () => {
    const { svc, expense, audit } = armar();
    // El reclamo ve otro estado: como si entre leer y escribir lo hubieran autorizado.
    expense.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(svc.cancelarPropio(8, DUENO, EMPRESA)).rejects.toThrow('ya fue actualizado');
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('uno de otra empresa o ya cancelado no existe (404)', async () => {
    const otra = armar();
    await expect(otra.svc.cancelarPropio(8, DUENO, 99)).rejects.toBeInstanceOf(NotFoundException);
    const { svc } = armar();
    await svc.cancelarPropio(8, DUENO, EMPRESA);
    await expect(svc.cancelarPropio(8, DUENO, EMPRESA)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('sin empresa no hay nada que cancelar', async () => {
    const { svc, expense } = armar();
    await expect(svc.cancelarPropio(8, DUENO, null)).rejects.toThrow();
    expect(expense.findFirst).not.toHaveBeenCalled();
  });
});

describe('gastos · corregir el propio', () => {
  it('el dueño corrige monto, concepto y categoría mientras siga pendiente, y queda en el historial', async () => {
    const { svc, expense, auditLog } = armar();
    await svc.updatePropio(8, { monto: 950, concepto: 'Papelería y tinta', categoria: 'Servicios' }, DUENO, EMPRESA);
    await vaciar();
    expect(expense.updateMany).toHaveBeenCalledTimes(1);
    expect(auditLog.create).toHaveBeenCalledTimes(1);
    expect((auditLog.create.mock.calls[0]![0] as { data: Record<string, any> }).data.changes.campos).toEqual({
      montoSolicitado: { antes: '800', despues: '950' },
      categoria: { antes: 'Renta', despues: 'Servicios' },
    });
  });

  it('la escritura es UNA operación condicionada a «Pendiente», sin borrar, administrativo y de la empresa', async () => {
    const { svc, expense } = armar();
    await svc.updatePropio(8, { monto: 950 }, DUENO, EMPRESA);
    expect(expense.update).not.toHaveBeenCalled();
    expect(expense.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 8, estatusPago: 'Pendiente', deletedAt: null, isAdministrative: true, companyId: EMPRESA }),
      }),
    );
  });

  it('si contabilidad lo autoriza entre la revisión y la escritura, el monto NO cambia (400)', async () => {
    const { svc, expense, workflowApproval, fila } = armar();
    // El gasto pasa a «Aprobado» justo después de que el servicio lo vio pendiente y sin decisiones.
    workflowApproval.count.mockImplementationOnce(async () => {
      fila['estatusPago'] = 'Aprobado';
      return 0;
    });
    await expect(svc.updatePropio(8, { monto: 99999 }, DUENO, EMPRESA)).rejects.toThrow('ya no está pendiente');
    expect(Number(fila['montoSolicitado'])).toBe(800);
    expect(expense.updateMany).toHaveBeenCalledTimes(1);
    expect(expense.update).not.toHaveBeenCalled();
  });

  it('si lo cancelan (o lo borran) entre la revisión y la escritura, tampoco revive ni se edita (400)', async () => {
    const { svc, workflowApproval, fila } = armar();
    workflowApproval.count.mockImplementationOnce(async () => {
      fila['deletedAt'] = new Date();
      return 0;
    });
    await expect(svc.updatePropio(8, { concepto: 'Otro' }, DUENO, EMPRESA)).rejects.toBeInstanceOf(BadRequestException);
    expect(fila['concepto']).toBe('Papelería');
  });

  it('al autorizar se compara contra el monto que vio quien decide: si el dueño lo cambió en ese instante, no se autoriza', async () => {
    const { svc, expense, fila, audit } = armar();
    expense.findFirst.mockImplementationOnce(async () => {
      const visto = { ...fila, usuario: { id: DUENO, nombre: 'Ana' } };
      // El dueño corrige el monto después de que quien autoriza lo leyó y antes de que escriba.
      fila['montoSolicitado'] = new Prisma.Decimal(99999);
      return visto;
    });
    await expect(svc.approveOrReject(8, 'approve', undefined, 12, EMPRESA)).rejects.toThrow('ya fue actualizado');
    expect(fila['estatusPago']).toBe('Pendiente');
    expect(audit.log).not.toHaveBeenCalled();
    // La condición lleva el monto visto (800), no el nuevo.
    expect(String(expense.updateMany.mock.calls[0]![0].where.montoSolicitado)).toBe('800');
  });

  it('autorizar con el monto que se vio sigue funcionando', async () => {
    const { svc, fila } = armar();
    await svc.approveOrReject(8, 'approve', undefined, 12, EMPRESA);
    expect(fila['estatusPago']).toBe('Aprobado');
  });

  it('otra persona no lo corrige (403) y no se escribe nada', async () => {
    const { svc, expense } = armar();
    await expect(svc.updatePropio(8, { monto: 1 }, OTRA_PERSONA, EMPRESA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(expense.updateMany).not.toHaveBeenCalled();
    expect(expense.update).not.toHaveBeenCalled();
  });

  it.each(['Aprobado', 'Pagado', 'Rechazado'])('si ya está «%s», el dueño ya no lo corrige', async (estatusPago) => {
    const { svc, expense } = armar({ estatusPago });
    await expect(svc.updatePropio(8, { monto: 1000 }, DUENO, EMPRESA)).rejects.toBeInstanceOf(BadRequestException);
    expect(expense.updateMany).not.toHaveBeenCalled();
  });

  it('con una decisión del flujo ya tomada, tampoco', async () => {
    const { svc, expense } = armar({}, { decisiones: 1 });
    await expect(svc.updatePropio(8, { monto: 1000 }, DUENO, EMPRESA)).rejects.toThrow('ya no está pendiente');
    expect(expense.updateMany).not.toHaveBeenCalled();
  });

  it('un monto inválido sigue rechazándose', async () => {
    const { svc, expense } = armar();
    await expect(svc.updatePropio(8, { monto: -5 }, DUENO, EMPRESA)).rejects.toThrow('Monto inválido');
    expect(expense.updateMany).not.toHaveBeenCalled();
  });

  it('contabilidad sigue corrigiendo cualquier gasto pendiente sin ser el dueño (camino de siempre)', async () => {
    const { svc, expense } = armar();
    await svc.updateAdministrative(8, { monto: 900 }, EMPRESA, 99);
    expect(expense.update).toHaveBeenCalledTimes(1);
  });
});

describe('gastos · el comprobante que corrige el dueño', () => {
  it.each([
    ['un archivo de la subida de gastos', '/uploads/expenses/9f2c41ab77d0'],
    ['con extensión', '/uploads/expenses/ticket-2026_12.pdf'],
  ])('acepta %s', async (_n, url) => {
    const { svc, fila } = armar();
    await svc.updatePropio(8, { ticketEvidenciaUrl: url }, DUENO, EMPRESA);
    expect(fila['ticketEvidenciaUrl']).toBe(url);
  });

  it.each([
    ['un sitio de afuera', 'https://sitio-malo.example/ticket.pdf'],
    ['una carpeta de otro módulo', '/uploads/chat/9f2c41ab77d0'],
    ['una ruta que sube de carpeta', '/uploads/expenses/../../etc/passwd'],
    ['un subdirectorio', '/uploads/expenses/otra-empresa/ticket.pdf'],
    ['un esquema peligroso', 'javascript:alert(1)'],
    ['vacío', ''],
  ])('rechaza %s (400) y no escribe nada', async (_n, url) => {
    const { svc, expense, fila } = armar();
    await expect(svc.updatePropio(8, { ticketEvidenciaUrl: url }, DUENO, EMPRESA)).rejects.toThrow('El comprobante debe ser un archivo subido');
    expect(expense.updateMany).not.toHaveBeenCalled();
    expect(fila['ticketEvidenciaUrl']).toBeNull();
  });

  it('dejar el comprobante que ya tenía no se revalida (gastos viejos con otro formato)', async () => {
    const { svc, fila } = armar({ ticketEvidenciaUrl: 'https://almacen-viejo.example/t.pdf' });
    await svc.updatePropio(8, { ticketEvidenciaUrl: 'https://almacen-viejo.example/t.pdf', monto: 810 }, DUENO, EMPRESA);
    expect(Number(fila['montoSolicitado'])).toBe(810);
  });

  it('contabilidad conserva su camino (no pasa por esta validación)', async () => {
    const { svc, fila } = armar();
    await svc.updateAdministrative(8, { ticketEvidenciaUrl: 'https://drive.example/t.pdf' }, EMPRESA, 99);
    expect(fila['ticketEvidenciaUrl']).toBe('https://drive.example/t.pdf');
  });
});

describe('gastos · controlador: quién va por qué camino', () => {
  const armarControlador = () => {
    const servicio = {
      updateAdministrative: jest.fn().mockResolvedValue({}),
      updatePropio: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
      cancelarPropio: jest.fn().mockResolvedValue({ ok: true }),
    };
    return { servicio, controlador: new ExpensesController(servicio as never) };
  };

  it('quien no administra va por `updatePropio` (con su id) y nunca por el camino de contabilidad', () => {
    const { servicio, controlador } = armarControlador();
    controlador.update({ id: DUENO, permissions: ['contabilidad.view'] }, '8', EMPRESA, { monto: 950, fecha: '2026-12-19' } as never, undefined);
    expect(servicio.updatePropio).toHaveBeenCalledWith(8, expect.objectContaining({ monto: 950, fecha: '2026-12-19' }), DUENO, EMPRESA);
    expect(servicio.updateAdministrative).not.toHaveBeenCalled();
    expect(servicio.update).not.toHaveBeenCalled();
  });

  it('quien no administra y no manda nada que corregir recibe 400, no el camino general', () => {
    const { servicio, controlador } = armarControlador();
    expect(() => controlador.update({ id: DUENO, permissions: ['contabilidad.view'] }, '8', EMPRESA, { estatusPago: 'Aprobado' } as never, undefined)).toThrow(BadRequestException);
    expect(servicio.update).not.toHaveBeenCalled();
    expect(servicio.updatePropio).not.toHaveBeenCalled();
  });

  it('quien administra (o el superadmin) conserva sus dos caminos de siempre', () => {
    const { servicio, controlador } = armarControlador();
    const gestor = { id: 44, permissions: ['contabilidad.manage'] };
    controlador.update(gestor, '8', EMPRESA, { monto: 1 } as never, undefined);
    expect(servicio.updateAdministrative).toHaveBeenCalledTimes(1);
    controlador.update(gestor, '8', EMPRESA, { estatusPago: 'Aprobado', usuarioId: 5, observaciones: 'x' } as never, undefined);
    // El camino general no deja cambiar estado ni persona.
    expect(servicio.update).toHaveBeenCalledWith(8, { observaciones: 'x' }, EMPRESA, 44);
    expect(servicio.updatePropio).not.toHaveBeenCalled();
  });

  it('POST :id/cancelar pasa la persona de la sesión, la empresa y el motivo', () => {
    const { servicio, controlador } = armarControlador();
    controlador.cancelar({ id: DUENO }, '8', EMPRESA, { motivo: 'Me equivoqué' });
    expect(servicio.cancelarPropio).toHaveBeenCalledWith(8, DUENO, EMPRESA, 'Me equivoqué');
  });
});
