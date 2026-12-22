import 'reflect-metadata';
import { BadRequestException, ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import { reiniciarCachePiloto } from '../common/piloto/interruptor-piloto';
import { ExpedienteService } from '../common/expediente/expediente.service';
import { ViaticosController } from './viaticos.controller';
import { ViaticosService } from './viaticos.service';

/**
 * Quien pidió un viático lo corrige o lo cancela él mismo, solo mientras siga pendiente, en el primer paso y sin
 * una sola firma. Cancelar es un borrado lógico (`deletedAt` + estado «Cancelado»): la fila queda con su historial
 * y su auditoría. Un viático que le asignaron otra persona no es «suyo» para esto.
 */
const EMPRESA = 7;
const DUENO = 3;
const OTRA_PERSONA = 4;

const VIATICO = {
  id: 50,
  usuarioId: DUENO,
  companyId: EMPRESA,
  actividadId: 11,
  projectId: null,
  vehicleId: null,
  categoria: 'COMBUSTIBLE',
  motivo: 'Visita a Tlaxcala',
  origen: 'SOLICITUD',
  ticketEvidenciaUrl: null,
  estatus: 'Pendiente',
  approvalStep: 0,
  approvalTrail: [] as unknown[],
  contabilidadRef: null,
  journalEntryId: null,
  montoSolicitado: 1200,
  montoAprobado: null,
  montoComprobado: null,
  fechaSolicitud: new Date('2026-12-18T15:00:00Z'),
  deletedAt: null,
};

const vaciar = () => new Promise<void>((resolver) => setImmediate(resolver));

function armar(inicial: Record<string, unknown> = {}) {
  const fila: Record<string, unknown> = { ...VIATICO, ...inicial };
  const copia = () => ({ ...fila, User: { id: DUENO, nombre: 'Alejandro' } });
  const viatico = {
    findFirst: jest.fn(async () => (fila['deletedAt'] ? null : copia())),
    update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
      for (const [k, v] of Object.entries(data)) if (v !== undefined) fila[k] = v;
      return copia();
    }),
    // Como la base: la escritura solo entra si el viático sigue como lo pide el `where` (estado, paso, borrado, póliza, monto).
    updateMany: jest.fn(
      async ({
        where,
        data,
      }: {
        where?: { estatus?: string; approvalStep?: number; deletedAt?: null; journalEntryId?: null; montoSolicitado?: unknown };
        data: Record<string, unknown>;
      }) => {
        if (where?.estatus !== undefined && where.estatus !== fila['estatus']) return { count: 0 };
        if (where?.approvalStep !== undefined && where.approvalStep !== fila['approvalStep']) return { count: 0 };
        if (where?.deletedAt === null && fila['deletedAt']) return { count: 0 };
        if (where?.journalEntryId === null && fila['journalEntryId']) return { count: 0 };
        if (where?.montoSolicitado !== undefined && String(where.montoSolicitado) !== String(fila['montoSolicitado'])) return { count: 0 };
        for (const [k, v] of Object.entries(data)) if (v !== undefined) fila[k] = v;
        return { count: 1 };
      },
    ),
  };
  const workflowApproval = { updateMany: jest.fn(async () => ({ count: 1 })) };
  const workflowInstance = { updateMany: jest.fn(async () => ({ count: 1 })) };
  const auditLog = {
    create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 900, createdAt: new Date(), ...data, user: null })),
  };
  const prisma: any = {
    viatico,
    auditLog,
    workflowApproval,
    workflowInstance,
    systemSetting: { findFirst: jest.fn(async () => null) },
    viaticoReparto: { findMany: jest.fn(async () => []) },
  };
  const audit = { log: jest.fn().mockResolvedValue(undefined) };
  const expediente = new ExpedienteService(prisma as never);
  const svc = new ViaticosService(
    prisma,
    { notifyViaticReview: jest.fn(), notifyViaticRequested: jest.fn() } as never,
    { publishEntityLifecycle: jest.fn() } as never,
    {} as never,
    audit as never,
    expediente,
  );
  return { svc, prisma, viatico, audit, auditLog, workflowApproval, workflowInstance, fila };
}

/** Lo mismo que `armar`, con lo que necesita autorizar (la cadena de aprobación y los avisos). */
function armarAprobacion() {
  const base = armar();
  const avisos = { notifyViaticReview: jest.fn().mockResolvedValue(undefined), notifyViaticNextApprover: jest.fn().mockResolvedValue(undefined) };
  const svc = new ViaticosService(
    base.prisma,
    avisos as never,
    { publishEntityLifecycle: jest.fn(), requestAutoApproval: jest.fn() } as never,
    { postOperationalDisbursement: jest.fn() } as never,
    base.audit as never,
    new ExpedienteService(base.prisma as never),
  );
  return { ...base, svc, avisos };
}

beforeEach(() => {
  reiniciarCachePiloto();
  delete process.env['EXPEDIENTE'];
});

describe('viáticos · cancelar el propio', () => {
  it('quien lo pidió lo cancela: borrado lógico con estado «Cancelado», nunca físico, con auditoría', async () => {
    const { svc, viatico, audit, fila } = armar();
    const r = await svc.cancelarPropio(50, DUENO, EMPRESA, 'Se canceló el viaje');

    expect(r).toEqual({ ok: true, id: 50, estatus: 'Cancelado', cancelado: true });
    expect(fila['estatus']).toBe('Cancelado');
    expect(fila['deletedAt']).toBeInstanceOf(Date);
    expect((viatico as Record<string, unknown>)['delete']).toBeUndefined();
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: 'Viatico', entityId: 50, action: 'CANCEL', changes: expect.objectContaining({ motivo: 'Se canceló el viaje' }) }),
      DUENO,
    );
  });

  it('el reclamo va condicionado a «Pendiente», paso 0 y la empresa: no pisa a quien lo autorice en ese instante', async () => {
    const { svc, viatico } = armar();
    await svc.cancelarPropio(50, DUENO, EMPRESA);
    expect(viatico.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: 50, estatus: 'Pendiente', approvalStep: 0, deletedAt: null, companyId: EMPRESA }) }),
    );
  });

  it('queda en el historial del viático como «Cancelado», con su autor y su empresa', async () => {
    const { svc, auditLog } = armar();
    await svc.cancelarPropio(50, DUENO, EMPRESA);
    await vaciar();
    expect(auditLog.create).toHaveBeenCalledTimes(1);
    const fila = (auditLog.create.mock.calls[0]![0] as { data: Record<string, any> }).data;
    expect(fila).toMatchObject({ entityType: 'Viatico', entityId: 50, companyId: EMPRESA, userId: DUENO });
    expect(fila.changes.campos).toEqual({ estatus: { antes: 'Pendiente', despues: 'Cancelado' } });
  });

  it('si un flujo de aprobación lo tenía abierto, se cierra: sale de la bandeja de quien iba a decidir', async () => {
    const { svc, workflowApproval, workflowInstance } = armar();
    await svc.cancelarPropio(50, DUENO, EMPRESA);
    expect(workflowApproval.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: 'PENDING', instance: expect.objectContaining({ entityType: 'VIATIC', entityId: 50, isComplete: false, isCancelled: false, companyId: EMPRESA }) }),
        data: expect.objectContaining({ status: 'REJECTED', comments: 'Cancelado por quien lo pidió' }),
      }),
    );
    expect(workflowInstance.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ entityType: 'VIATIC', entityId: 50, companyId: EMPRESA }),
        data: expect.objectContaining({ isComplete: true, isCancelled: true }),
      }),
    );
  });

  it('si cerrar el flujo falla, el viático ya quedó cancelado y el error va al log (no se traga)', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      const { svc, workflowInstance, fila } = armar();
      workflowInstance.updateMany.mockRejectedValueOnce(new Error('conexión perdida'));
      await expect(svc.cancelarPropio(50, DUENO, EMPRESA)).resolves.toMatchObject({ ok: true, cancelado: true });
      expect(fila['estatus']).toBe('Cancelado');
      expect(error).toHaveBeenCalledTimes(1);
      expect(String(error.mock.calls[0]![0])).toContain('Viático 50 cancelado, pero no se pudo cerrar su flujo');
      expect(String(error.mock.calls[0]![0])).toContain('conexión perdida');
    } finally {
      error.mockRestore();
    }
  });

  it('un viático que el reclamo no pudo cancelar no toca el flujo', async () => {
    const { svc, viatico, workflowApproval, workflowInstance } = armar();
    viatico.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(svc.cancelarPropio(50, DUENO, EMPRESA)).rejects.toThrow('ya avanzó');
    expect(workflowApproval.updateMany).not.toHaveBeenCalled();
    expect(workflowInstance.updateMany).not.toHaveBeenCalled();
  });

  it('otra persona no lo cancela (403)', async () => {
    const { svc, viatico, audit } = armar();
    await expect(svc.cancelarPropio(50, OTRA_PERSONA, EMPRESA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(viatico.updateMany).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('un viático asignado por otra persona no es «suyo» para cancelar: 400', async () => {
    const { svc, viatico } = armar({ origen: 'ASIGNACION' });
    await expect(svc.cancelarPropio(50, DUENO, EMPRESA)).rejects.toThrow('te lo asignaron');
    expect(viatico.updateMany).not.toHaveBeenCalled();
  });

  it.each([
    ['Aprobado', { estatus: 'Aprobado', approvalStep: 2 }],
    ['Pagado', { estatus: 'Pagado', approvalStep: 2 }],
    ['Rechazado', { estatus: 'Rechazado' }],
    ['en el segundo paso', { approvalStep: 1 }],
    ['con una firma en el rastro', { approvalTrail: [{ role: 'coord_operaciones', userId: 9, action: 'approve', at: '2026-12-19T10:00:00Z' }] }],
    ['ya asentado en contabilidad', { journalEntryId: 5 }],
  ])('si ya avanzó (%s), ya no se cancela desde aquí (400)', async (_nombre, cambio) => {
    const { svc, viatico } = armar(cambio as Record<string, unknown>);
    await expect(svc.cancelarPropio(50, DUENO, EMPRESA)).rejects.toBeInstanceOf(BadRequestException);
    expect(viatico.updateMany).not.toHaveBeenCalled();
  });

  it('si lo autorizan justo entre leer y escribir, el reclamo no pisa nada (400) y no queda ni auditoría', async () => {
    const { svc, viatico, audit } = armar();
    viatico.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(svc.cancelarPropio(50, DUENO, EMPRESA)).rejects.toThrow('ya avanzó');
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('uno de otra empresa, o ya cancelado, no existe (404)', async () => {
    const otra = armar();
    await expect(otra.svc.cancelarPropio(50, DUENO, 99)).rejects.toBeInstanceOf(NotFoundException);
    const { svc } = armar();
    await svc.cancelarPropio(50, DUENO, EMPRESA);
    await expect(svc.cancelarPropio(50, DUENO, EMPRESA)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('viáticos · corregir el propio', () => {
  it('quien lo pidió corrige el monto mientras nadie lo toque, y queda en el historial', async () => {
    const { svc, viatico, auditLog } = armar();
    await svc.updatePropio(50, { montoSolicitado: 1500, motivo: 'Visita a Apizaco' }, DUENO, EMPRESA);
    await vaciar();
    expect(viatico.update).not.toHaveBeenCalled();
    expect(viatico.updateMany).toHaveBeenCalledTimes(1);
    expect(viatico.updateMany.mock.calls[0]![0].data).toEqual({ montoSolicitado: 1500, motivo: 'Visita a Apizaco' });
    expect((auditLog.create.mock.calls[0]![0] as { data: Record<string, any> }).data.changes.campos).toEqual({
      montoSolicitado: { antes: 1200, despues: 1500 },
    });
  });

  it('la escritura va condicionada a «Pendiente», paso 0, sin póliza, sin borrar y de la empresa', async () => {
    const { svc, viatico } = armar();
    await svc.updatePropio(50, { montoSolicitado: 1500 }, DUENO, EMPRESA);
    expect(viatico.updateMany.mock.calls[0]![0].where).toEqual({
      id: 50,
      deletedAt: null,
      estatus: 'Pendiente',
      approvalStep: 0,
      journalEntryId: null,
      companyId: EMPRESA,
    });
  });

  it('si alguien firma el primer paso (0→1) entre la revisión y el guardado, el monto NO cambia (400)', async () => {
    const { svc, prisma, fila } = armar();
    // La firma entra después de que el servicio lo vio intacto (mientras revisa el reparto) y antes de escribir.
    prisma.viaticoReparto.findMany.mockImplementationOnce(async () => {
      fila['approvalStep'] = 1;
      fila['approvalTrail'] = [{ role: 'coord_operaciones', userId: 9, action: 'approve', at: 'z' }];
      return [];
    });
    await expect(svc.updatePropio(50, { montoSolicitado: 99999 }, DUENO, EMPRESA)).rejects.toThrow('ya avanzó');
    expect(Number(fila['montoSolicitado'])).toBe(1200);
  });

  it('si lo autorizan del todo (o lo cancelan) entre la revisión y el guardado, tampoco se pisa (400)', async () => {
    for (const cambio of [{ estatus: 'Aprobado', approvalStep: 2 }, { estatus: 'Cancelado', deletedAt: new Date() }]) {
      const { svc, prisma, fila } = armar();
      prisma.viaticoReparto.findMany.mockImplementationOnce(async () => {
        Object.assign(fila, cambio);
        return [];
      });
      await expect(svc.updatePropio(50, { montoSolicitado: 99999 }, DUENO, EMPRESA)).rejects.toBeInstanceOf(BadRequestException);
      expect(Number(fila['montoSolicitado'])).toBe(1200);
    }
  });

  it('al autorizar se compara contra el monto que vio quien decide: si lo cambiaron en ese instante, no se autoriza', async () => {
    const { svc, viatico, fila, avisos } = armarAprobacion();
    viatico.findFirst.mockImplementationOnce(async () => {
      const visto = { ...fila, User: { id: DUENO, nombre: 'Alejandro' }, repartos: [] };
      fila['montoSolicitado'] = 99999;
      return visto;
    });
    await expect(svc.approveOrReject(50, { id: 2, nombre: 'Project manager', roleKey: 'coord_operaciones' }, 'approve', undefined, EMPRESA)).rejects.toThrow('ya fue actualizado');
    expect(fila['estatus']).toBe('Pendiente');
    expect(String(viatico.updateMany.mock.calls[0]![0].where.montoSolicitado)).toBe('1200');
    expect(avisos.notifyViaticReview).not.toHaveBeenCalled();
  });

  it('no puede cambiar a qué actividad, proyecto o vehículo se liga: eso queda para quien administra', async () => {
    const { svc, viatico } = armar();
    await svc.updatePropio(50, { montoSolicitado: 1300, actividadId: 99, projectId: 5, vehicleId: 2, estatus: 'Aprobado' }, DUENO, EMPRESA);
    expect(viatico.updateMany.mock.calls[0]![0].data).toEqual({ montoSolicitado: 1300 });
  });

  it('sin nada que corregir: 400 y no se escribe', async () => {
    const { svc, viatico } = armar();
    await expect(svc.updatePropio(50, { actividadId: 99 }, DUENO, EMPRESA)).rejects.toBeInstanceOf(BadRequestException);
    expect(viatico.updateMany).not.toHaveBeenCalled();
  });

  it('otra persona no lo corrige (403)', async () => {
    const { svc, viatico } = armar();
    await expect(svc.updatePropio(50, { montoSolicitado: 1 }, OTRA_PERSONA, EMPRESA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(viatico.updateMany).not.toHaveBeenCalled();
  });

  it.each([
    ['aprobado', { estatus: 'Aprobado', approvalStep: 2 }],
    ['en el segundo paso', { approvalStep: 1 }],
    ['con una firma en el rastro', { approvalTrail: [{ role: 'x', userId: 9, action: 'approve', at: 'z' }] }],
    ['asignado por otra persona', { origen: 'ASIGNACION' }],
  ])('si está %s, el dueño ya no lo corrige', async (_nombre, cambio) => {
    const { svc, viatico } = armar(cambio as Record<string, unknown>);
    await expect(svc.updatePropio(50, { montoSolicitado: 1500 }, DUENO, EMPRESA)).rejects.toBeInstanceOf(BadRequestException);
    expect(viatico.updateMany).not.toHaveBeenCalled();
  });

  it('administración sigue corrigiendo el de cualquiera por `update` (camino de siempre), sin pasar por «lo suyo»', async () => {
    const { svc, viatico } = armar();
    await svc.update(50, { montoSolicitado: 1500 }, EMPRESA, 99);
    expect(viatico.update).toHaveBeenCalledTimes(1);
    expect(viatico.updateMany).not.toHaveBeenCalled();
  });
});

describe('viáticos · el comprobante que corrige quien lo pidió', () => {
  it.each([
    ['un archivo de la subida de viáticos', '/uploads/viatics/9f2c41ab77d0'],
    ['con extensión', '/uploads/viatics/ticket-2026_12.jpg'],
  ])('acepta %s', async (_n, url) => {
    const { svc, fila } = armar();
    await svc.updatePropio(50, { ticketEvidenciaUrl: url }, DUENO, EMPRESA);
    expect(fila['ticketEvidenciaUrl']).toBe(url);
  });

  it.each([
    ['un sitio de afuera', 'https://sitio-malo.example/ticket.pdf'],
    ['la carpeta de gastos', '/uploads/expenses/9f2c41ab77d0'],
    ['una ruta que sube de carpeta', '/uploads/viatics/../../etc/passwd'],
    ['un subdirectorio', '/uploads/viatics/otra-empresa/ticket.jpg'],
    ['un esquema peligroso', 'javascript:alert(1)'],
  ])('rechaza %s (400) y no escribe nada', async (_n, url) => {
    const { svc, viatico, fila } = armar();
    await expect(svc.updatePropio(50, { ticketEvidenciaUrl: url }, DUENO, EMPRESA)).rejects.toThrow('El comprobante debe ser un archivo subido');
    expect(viatico.updateMany).not.toHaveBeenCalled();
    expect(fila['ticketEvidenciaUrl']).toBeNull();
  });

  it('dejar el comprobante que ya tenía no se revalida (viáticos viejos con otro formato)', async () => {
    const { svc, fila } = armar({ ticketEvidenciaUrl: 'https://almacen-viejo.example/t.jpg' });
    await svc.updatePropio(50, { ticketEvidenciaUrl: 'https://almacen-viejo.example/t.jpg', montoSolicitado: 1250 }, DUENO, EMPRESA);
    expect(fila['montoSolicitado']).toBe(1250);
  });
});

describe('viáticos · controlador: quién va por qué camino', () => {
  const armarControlador = () => {
    const servicio = {
      update: jest.fn().mockResolvedValue({}),
      updatePropio: jest.fn().mockResolvedValue({}),
      cancelarPropio: jest.fn().mockResolvedValue({ ok: true }),
    };
    return { servicio, controlador: new ViaticosController(servicio as never, {} as never) };
  };

  it('quien solo tiene `viatics.create` va por `updatePropio` con su id, nunca por el camino de administración', async () => {
    const { servicio, controlador } = armarControlador();
    await controlador.update('50', EMPRESA, { montoSolicitado: 1500 } as never, undefined, { id: DUENO, permissions: ['viatics.create'] });
    expect(servicio.updatePropio).toHaveBeenCalledWith(50, { montoSolicitado: 1500 }, DUENO, EMPRESA);
    expect(servicio.update).not.toHaveBeenCalled();
  });

  it('quien administra (`viatics.manage`) o el superadmin conserva el camino de siempre', async () => {
    const { servicio, controlador } = armarControlador();
    await controlador.update('50', EMPRESA, { montoSolicitado: 1500 } as never, undefined, { id: 44, permissions: ['viatics.manage'] });
    expect(servicio.update).toHaveBeenCalledWith(50, { montoSolicitado: 1500 }, EMPRESA, 44);
    await controlador.update('50', EMPRESA, { categoria: 'CASETA' } as never, undefined, { id: 1, isSuperAdmin: true });
    expect(servicio.update).toHaveBeenLastCalledWith(50, { categoria: 'CASETA' }, EMPRESA, 1);
    expect(servicio.updatePropio).not.toHaveBeenCalled();
  });

  it('POST :id/cancelar pasa la persona de la sesión, la empresa y el motivo', async () => {
    const { servicio, controlador } = armarControlador();
    await controlador.cancelar('50', EMPRESA, { id: DUENO }, { motivo: 'Ya no voy' });
    expect(servicio.cancelarPropio).toHaveBeenCalledWith(50, DUENO, EMPRESA, 'Ya no voy');
  });
});
