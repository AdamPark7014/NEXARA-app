import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ActivityTeamService } from './activity-team.service.js';
import { REASSIGN_FORBIDDEN } from './activity-superiors.js';

/** Responsable (3) la ejecuta; la creó 6. Organigrama: 1 Christian → 4 jefe → 3; 5 compañero de 3. */
const ACTIVITY = {
  id: 10,
  companyId: 7,
  responsableId: 3,
  creadoPorId: 6,
  anNumber: 'A-010',
  titulo: 'Mantenimiento de CCTV',
  estatus: 'En Proceso',
  assignmentCharge: 'ejecucion',
  assignees: [{ userId: 3, rol: 'LEAD', asignadoAt: new Date('2026-09-17T15:00:00Z') }],
};
const USERS = [
  { id: 1, managerId: null, nombre: 'Christian' },
  { id: 3, managerId: 4, nombre: 'Alejandro' },
  { id: 4, managerId: 1, nombre: 'Antonio' },
  { id: 5, managerId: 4, nombre: 'Carolina' },
  { id: 6, managerId: 1, nombre: 'David' },
  { id: 9, managerId: 4, nombre: 'Roberto' },
];
/** Jefe directo de quien la ejecuta. */
const JEFE = { id: 4, email: 'jose.ramirez@nexara.com.mx' };
const MOTIVO = 'Se enfermó y no puede seguir';

function build(over: Record<string, any> = {}) {
  const tx = {
    activity: { update: jest.fn().mockResolvedValue({}) },
    activityReassignment: { create: jest.fn().mockResolvedValue({ id: 1 }) },
    activityAssignee: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 2 }),
      update: jest.fn().mockResolvedValue({ id: 2 }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    activityEvidence: { upsert: jest.fn().mockResolvedValue({ id: 3 }) },
    ...over.tx,
  };

  const prisma = {
    activity: { findFirst: jest.fn().mockResolvedValue(ACTIVITY) },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 9 }), findMany: jest.fn().mockResolvedValue(USERS) },
    activityAssignee: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: 2 }),
      update: jest.fn().mockResolvedValue({ id: 2 }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    activityReassignment: { findMany: jest.fn().mockResolvedValue([]) },
    activityEvidence: { upsert: jest.fn().mockResolvedValue({ id: 1 }) },
    stockMovement: { findMany: jest.fn().mockResolvedValue([]) },
    $transaction: jest.fn(async (fn: any) => fn(tx)),
    ...over.prisma,
  };

  return { service: new ActivityTeamService(prisma as any), prisma, tx };
}

describe('equipo de la actividad', () => {
  it('añade a alguien como técnico por defecto', async () => {
    const { service, prisma } = build();
    await service.addMember(10, { userId: 9 }, 7);

    const args = (prisma.activityAssignee.create as jest.Mock).mock.calls[0][0];
    expect(args.data.rol).toBe('TECNICO');
    expect(args.data.companyId).toBe(7);
  });

  it('reincorporar reactiva la fila en vez de duplicarla', async () => {
    // Si se creara otra, las horas de esa persona quedarian fragmentadas.
    const { service, prisma } = build({
      prisma: {
        activityAssignee: {
          findFirst: jest.fn().mockResolvedValue({ id: 5, rol: 'APOYO', horasPlan: null }),
          findMany: jest.fn(),
          create: jest.fn(),
          update: jest.fn().mockResolvedValue({ id: 5 }),
          updateMany: jest.fn(),
        },
      },
    });

    await service.addMember(10, { userId: 9 }, 7);

    expect(prisma.activityAssignee.create).not.toHaveBeenCalled();
    const args = (prisma.activityAssignee.update as jest.Mock).mock.calls[0][0];
    expect(args.data.retiradoAt).toBeNull();
  });

  it('rechaza un usuario inexistente o inactivo', async () => {
    const { service } = build({ prisma: { user: { findFirst: jest.fn().mockResolvedValue(null) } } });
    await expect(service.addMember(10, { userId: 99 }, 7)).rejects.toThrow(NotFoundException);
  });

  it('sacar del equipo marca la salida, no borra', async () => {
    // Las horas dedicadas y los viaticos solicitados siguen siendo suyos.
    const { service, prisma } = build();
    await service.removeMember(10, 9, 7);

    const args = (prisma.activityAssignee.updateMany as jest.Mock).mock.calls[0][0];
    expect(args.data.retiradoAt).toBeInstanceOf(Date);
    expect(args.where.retiradoAt).toBeNull();
  });

  it('rechaza horas negativas', async () => {
    const { service } = build();
    await expect(service.setActualHours(10, 9, -3, 7)).rejects.toThrow(BadRequestException);
  });
});

describe('reasignación («Pasar a otro compañero»)', () => {
  it('deja constancia de quién la tenía, quién la movió y por qué', async () => {
    const { service, tx } = build();
    await service.reassign(10, { aUsuarioId: 9, motivo: MOTIVO }, JEFE, 7);

    const args = tx.activityReassignment.create.mock.calls[0][0];
    expect(args.data.deUsuarioId).toBe(3);
    expect(args.data.aUsuarioId).toBe(9);
    expect(args.data.movidaPorId).toBe(4);
    expect(args.data.motivo).toBe(MOTIVO);
  });

  it('reinicia la fecha de asignación para que el SLA mida desde el nuevo responsable', async () => {
    const { service, tx } = build();
    await service.reassign(10, { aUsuarioId: 9, motivo: MOTIVO }, JEFE, 7);

    const args = tx.activity.update.mock.calls[0][0];
    expect(args.data.responsableId).toBe(9);
    expect(args.data.fechaAsignacion).toBeInstanceOf(Date);
  });

  it('el nuevo responsable entra como líder y con su propia evidencia desde la foto de entrada', async () => {
    const { service, tx } = build();
    await service.reassign(10, { aUsuarioId: 9, motivo: MOTIVO }, JEFE, 7);

    const creado = tx.activityAssignee.create.mock.calls.find((c: any) => c[0].data.userId === 9);
    expect(creado[0].data.rol).toBe('LEAD');
    const ev = tx.activityEvidence.upsert.mock.calls[0][0];
    expect(ev.where.activityId_userId).toEqual({ activityId: 10, userId: 9 });
    expect(ev.create.status).toBe('ENTRY_PHOTO');
  });

  it('por omisión retira al anterior (su avance parcial se conserva, no se borra evidencia)', async () => {
    const { service, tx } = build();
    await service.reassign(10, { aUsuarioId: 9, motivo: MOTIVO }, JEFE, 7);

    const retirado = tx.activityAssignee.create.mock.calls.find((c: any) => c[0].data.userId === 3);
    expect(retirado[0].data.retiradoAt).toBeInstanceOf(Date);
    expect((tx.activityEvidence as any).delete).toBeUndefined();
  });

  it('con retirarAnterior: false lo conserva como apoyo (centro de despacho)', async () => {
    const { service, tx } = build();
    await service.reassign(10, { aUsuarioId: 9, motivo: MOTIVO, retirarAnterior: false }, JEFE, 7);

    const anterior = tx.activityAssignee.create.mock.calls.find((c: any) => c[0].data.userId === 3);
    expect(anterior[0].data.rol).toBe('APOYO');
  });

  it('quien entra hereda el lugar de un técnico del equipo sin tocar al responsable', async () => {
    const lead = { userId: 3, rol: 'LEAD', asignadoAt: new Date('2026-09-17T15:00:00Z') };
    const tecnico = { userId: 5, rol: 'TECNICO', asignadoAt: new Date('2026-09-17T15:10:00Z') };
    const { service, tx } = build({
      prisma: {
        activity: {
          findFirst: jest.fn().mockResolvedValue({ ...ACTIVITY, assignees: [lead, tecnico] }),
        },
      },
      tx: {
        activityAssignee: {
          findFirst: jest.fn().mockImplementation(({ where }: any) =>
            Promise.resolve(where.userId === 5 ? { id: 55, ...tecnico, indicaciones: 'Llevar escalera' } : null),
          ),
          create: jest.fn().mockResolvedValue({ id: 2 }),
          update: jest.fn().mockResolvedValue({ id: 2 }),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
      },
    });
    await service.reassign(10, { aUsuarioId: 9, deUsuarioId: 5, motivo: MOTIVO }, JEFE, 7);

    expect(tx.activity.update).not.toHaveBeenCalled();
    const creado = tx.activityAssignee.create.mock.calls[0][0].data;
    expect(creado).toMatchObject({ userId: 9, rol: 'TECNICO', indicaciones: 'Llevar escalera', asignadoPorId: 4 });
    expect(creado.asignadoAt).toEqual(tecnico.asignadoAt);
    expect(tx.activityAssignee.updateMany.mock.calls[0][0].where.userId).toBe(5);
  });

  it('el motivo es obligatorio (mínimo 10 caracteres)', async () => {
    const { service, prisma } = build();
    await expect(service.reassign(10, { aUsuarioId: 9, motivo: 'porque sí' }, JEFE, 7)).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('solo superiores: quien la ejecuta o un compañero reciben 403', async () => {
    const { service, prisma } = build();
    await expect(service.reassign(10, { aUsuarioId: 9, motivo: MOTIVO }, { id: 3 }, 7)).rejects.toThrow(
      new ForbiddenException(REASSIGN_FORBIDDEN),
    );
    await expect(service.reassign(10, { aUsuarioId: 9, motivo: MOTIVO }, { id: 5 }, 7)).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('Christian puede pasarla aunque no esté en la cadena', async () => {
    const { service, prisma } = build();
    await service.reassign(10, { aUsuarioId: 9, motivo: MOTIVO }, { id: 1, email: 'gerencia@nexara.com.mx' }, 7);
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  it('rechaza pasarla a quien ya la tiene o está en el equipo', async () => {
    const { service } = build();
    await expect(service.reassign(10, { aUsuarioId: 3, motivo: MOTIVO }, JEFE, 7)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('una actividad cerrada no se pasa a nadie', async () => {
    const { service } = build({
      prisma: { activity: { findFirst: jest.fn().mockResolvedValue({ ...ACTIVITY, estatus: 'Cancelada' }) } },
    });
    await expect(service.reassign(10, { aUsuarioId: 9, motivo: MOTIVO }, JEFE, 7)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('expone a quién puede reemplazar cada superior', async () => {
    const { service } = build();
    const jefe = await service.superiorActions(10, JEFE, 7);
    expect(jefe.puedeCancelar).toBe(true);
    expect(jefe.personas.map((p) => p.userId)).toEqual([3]);

    const ejecutor = await service.superiorActions(10, { id: 3 }, 7);
    expect(ejecutor.puedeCancelar).toBe(false);
    expect(ejecutor.puedePasar).toBe(false);
  });

  it('todo ocurre en una transacción', async () => {
    // Si fallara a medias quedaria la actividad movida sin rastro de por que.
    const { service, prisma } = build();
    await service.reassign(10, { aUsuarioId: 9, motivo: MOTIVO }, JEFE, 7);
    expect(prisma.$transaction).toHaveBeenCalled();
  });
});

describe('material consumido', () => {
  it('suma el costo de los movimientos de la actividad', async () => {
    const { service } = build({
      prisma: {
        stockMovement: {
          findMany: jest.fn().mockResolvedValue([{ totalCost: 150.5 }, { totalCost: 49.5 }]),
        },
      },
    });

    const result = await service.listMaterials(10, 7);
    expect(result.costoTotal).toBe(200);
  });

  it('tolera movimientos sin costo', async () => {
    const { service } = build({
      prisma: {
        stockMovement: { findMany: jest.fn().mockResolvedValue([{ totalCost: null }, {}]) },
      },
    });
    expect((await service.listMaterials(10, 7)).costoTotal).toBe(0);
  });
});

describe('ligar la actividad a un proyecto, servicio o ninguno (Adam, 17-12-2026)', () => {
  const conLugar = (over: Record<string, any> = {}) => {
    const actividad = { ...ACTIVITY, titulo: 'Cotización de 50 cámaras', coreKind: 'tarea', cotizacionId: null, cctvDisenoId: null, projectId: null, clientId: null };
    return build({
      prisma: {
        activity: {
          findFirst: jest.fn().mockResolvedValue(actividad),
          update: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 10, ...data })),
        },
        operationalProject: { findFirst: jest.fn().mockResolvedValue({ id: 50, clientId: 40 }) },
        serviceClient: { findFirst: jest.fn().mockResolvedValue({ id: 40 }) },
        clienteFinal: { findFirst: jest.fn().mockResolvedValue({ id: 8 }) },
        ...over,
      },
    });
  };

  it('quien la tiene la liga a un proyecto de su empresa y queda de campo', async () => {
    const { service, prisma } = conLugar();
    await service.ligar(10, { destino: 'PROYECTO', projectId: 50, clase: 'campo' }, { id: 3 }, 7);
    const buscado = (prisma.operationalProject.findFirst as jest.Mock).mock.calls[0][0];
    expect(buscado.where).toMatchObject({ id: 50, companyId: 7, deletedAt: null });
    const { data, where } = (prisma.activity.update as jest.Mock).mock.calls[0][0];
    expect(where).toEqual({ id: 10 });
    expect(data).toEqual({ projectId: 50, clientId: 40, clienteFinalId: null, coreKind: 'proyecto', tipoClave: expect.stringMatching(/^proyectos\./) });
  });

  it('un proyecto de otra empresa se contesta como si no existiera', async () => {
    const { service, prisma } = conLugar({ operationalProject: { findFirst: jest.fn().mockResolvedValue(null) } });
    await expect(service.ligar(10, { destino: 'PROYECTO', projectId: 50 }, { id: 3 }, 7)).rejects.toThrow(BadRequestException);
    expect(prisma.activity.update).not.toHaveBeenCalled();
  });

  it('un cliente comercial archivado o de otra empresa no se puede elegir', async () => {
    const { service, prisma } = conLugar({ clienteFinal: { findFirst: jest.fn().mockResolvedValue(null) } });
    await expect(service.ligar(10, { destino: 'COMERCIAL', clienteFinalId: 8 }, { id: 3 }, 7)).rejects.toThrow(BadRequestException);
    const buscado = (prisma.clienteFinal.findFirst as jest.Mock).mock.calls[0][0];
    expect(buscado.where).toEqual({ id: 8, companyId: 7, archivadoAt: null });
  });

  it('un cliente que no está en Servicios no se liga como servicio, y dice dónde está (22-12-2026)', async () => {
    const cliente = (servicioCliente: unknown) => ({ id: 40, name: 'Escuela Alameda', servicioCliente, salesClients: [], operationalProjects: [{ id: 50, status: 'ACTIVE' }] });
    const deProyecto = conLugar({ serviceClient: { findFirst: jest.fn().mockResolvedValue(cliente(null)) } });
    await expect(deProyecto.service.ligar(10, { destino: 'SERVICIO', clientId: 40 }, { id: 3 }, 7)).rejects.toThrow('«Escuela Alameda» no está en Servicios: es cliente de Proyectos.');
    expect(deProyecto.prisma.activity.update).not.toHaveBeenCalled();
    // El que está en las dos secciones a propósito sí va.
    const enAmbas = conLugar({ serviceClient: { findFirst: jest.fn().mockResolvedValue(cliente({ archivadoEn: null })) } });
    await enAmbas.service.ligar(10, { destino: 'SERVICIO', clientId: 40 }, { id: 3 }, 7);
    expect((enAmbas.prisma.activity.update as jest.Mock).mock.calls[0][0].data).toMatchObject({ clientId: 40, projectId: null });
  });

  it('alguien que no está en la actividad ni es su jefe no la puede ligar', async () => {
    const { service, prisma } = conLugar();
    await expect(service.ligar(10, { destino: 'NINGUNO' }, { id: 9 }, 7)).rejects.toThrow(ForbiddenException);
    expect(prisma.activity.update).not.toHaveBeenCalled();
  });
});

describe('ligar a un cliente comercial del padrón y el project manager (Adam, 17-12-2026)', () => {
  const actividad = { ...ACTIVITY, titulo: 'Cotización de 50 cámaras', coreKind: 'tarea', cotizacionId: null, cctvDisenoId: null, projectId: null, clientId: null };
  const armar = (over: Record<string, any> = {}, enActividad: Record<string, any> = {}) =>
    build({
      prisma: {
        activity: {
          findFirst: jest.fn().mockResolvedValue({ ...actividad, ...enActividad }),
          update: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 10, ...data })),
        },
        operationalProject: { findFirst: jest.fn().mockResolvedValue({ id: 50, clientId: 40, responsableId: 6 }) },
        serviceClient: { findFirst: jest.fn().mockResolvedValue({ id: 40 }) },
        salesClient: {
          findFirst: jest.fn().mockResolvedValue({ id: 70, name: 'Hotel Sur', tipo: 'COMERCIAL', ownerId: 3, companyId: 7, sectors: [] }),
        },
        clienteFinal: {
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({ id: 81 }),
        },
        ...over,
      },
    });

  it('un comercial del padrón sin cliente final se crea la primera vez y ahí se liga', async () => {
    const { service, prisma } = armar();
    await service.ligar(10, { destino: 'COMERCIAL', salesClientId: 70 } as any, { id: 3 }, 7);
    expect((prisma.salesClient.findFirst as jest.Mock).mock.calls[0][0].where).toMatchObject({ id: 70, companyId: 7 });
    expect(prisma.clienteFinal.create).toHaveBeenCalledWith({
      data: { companyId: 7, nombre: 'Hotel Sur', origenSalesClientId: 70, createdById: 3 },
      select: { id: true },
    });
    expect((prisma.activity.update as jest.Mock).mock.calls[0][0].data).toMatchObject({ clienteFinalId: 81, coreKind: 'comercial' });
  });

  it('un mantenimiento no se pasa a Comercial, que es solo suministro (Adam, 24-12-2026)', async () => {
    const { service, prisma } = armar({}, { titulo: 'Mantenimiento de CCTV' });
    await expect(service.ligar(10, { destino: 'COMERCIAL', salesClientId: 70 } as any, { id: 3 }, 7)).rejects.toThrow('Comercial es solo suministro');
    expect(prisma.activity.update).not.toHaveBeenCalled();
    expect(prisma.clienteFinal.create).not.toHaveBeenCalled();
  });

  it('si ya tiene su cliente final, se reutiliza', async () => {
    const { service, prisma } = armar({
      clienteFinal: { findFirst: jest.fn().mockResolvedValue({ id: 8 }), create: jest.fn() },
    });
    await service.ligar(10, { destino: 'COMERCIAL', salesClientId: 70 } as any, { id: 3 }, 7);
    expect((prisma.clienteFinal.findFirst as jest.Mock).mock.calls[0][0].where).toEqual({ companyId: 7, origenSalesClientId: 70, archivadoAt: null });
    expect(prisma.clienteFinal.create).not.toHaveBeenCalled();
    expect((prisma.activity.update as jest.Mock).mock.calls[0][0].data).toMatchObject({ clienteFinalId: 8 });
  });

  it('un cliente del padrón que no es comercial, o que no ve, no se puede elegir', async () => {
    const deProyecto = armar({
      salesClient: { findFirst: jest.fn().mockResolvedValue({ id: 70, name: 'IPADE', tipo: 'PROYECTO', ownerId: 3, companyId: 7, sectors: [] }) },
    });
    await expect(deProyecto.service.ligar(10, { destino: 'COMERCIAL', salesClientId: 70 } as any, { id: 3 }, 7)).rejects.toThrow(BadRequestException);
    const ajeno = armar({
      salesClient: { findFirst: jest.fn().mockResolvedValue({ id: 70, name: 'Ajeno', tipo: 'COMERCIAL', ownerId: 99, companyId: 7, sectors: [] }) },
    });
    await expect(
      ajeno.service.ligar(10, { destino: 'COMERCIAL', salesClientId: 70 } as any, { id: 3, roleKey: 'ing_soporte' } as any, 7),
    ).rejects.toThrow(BadRequestException);
    expect(ajeno.prisma.clienteFinal.create).not.toHaveBeenCalled();
  });

  it('el responsable de un proyecto jala a su proyecto la actividad de otra persona', async () => {
    const { service, prisma } = armar({
      operationalProject: { findFirst: jest.fn().mockResolvedValue({ id: 50, clientId: 40, responsableId: 9 }) },
    });
    await service.ligar(10, { destino: 'PROYECTO', projectId: 50 }, { id: 9 }, 7);
    expect((prisma.activity.update as jest.Mock).mock.calls[0][0].data).toMatchObject({ projectId: 50 });
  });

  it('a un proyecto que no lleva, no', async () => {
    const { service, prisma } = armar();
    await expect(service.ligar(10, { destino: 'PROYECTO', projectId: 50 }, { id: 9 }, 7)).rejects.toThrow(ForbiddenException);
    expect(prisma.activity.update).not.toHaveBeenCalled();
  });

  it('la saca de su proyecto si estaba mal, pero no la manda a otro cliente', async () => {
    const proyectoDe9 = { findFirst: jest.fn().mockResolvedValue({ id: 50, clientId: 40, responsableId: 9 }) };
    const sacar = armar({ operationalProject: proyectoDe9 }, { projectId: 50, clientId: 40 });
    await sacar.service.ligar(10, { destino: 'INTERNO' }, { id: 9 }, 7);
    expect((sacar.prisma.activity.update as jest.Mock).mock.calls[0][0].data).toMatchObject({ projectId: null, clientId: null });
    const otro = armar({ operationalProject: proyectoDe9 }, { projectId: 50, clientId: 40 });
    await expect(otro.service.ligar(10, { destino: 'SERVICIO', clientId: 40 }, { id: 9 }, 7)).rejects.toThrow(ForbiddenException);
  });
});

describe('opciones para ligar (Adam, 17-12-2026)', () => {
  it('trae proyectos vigentes, clientes de servicio y comerciales de la empresa, y dónde está hoy', async () => {
    const { service, prisma } = build({
      prisma: {
        activity: {
          findFirst: jest.fn().mockResolvedValue({
            ...ACTIVITY, coreKind: 'tarea', cotizacionId: null, cctvDisenoId: null, projectId: null, clientId: null, clienteFinalId: null,
          }),
        },
        operationalProject: {
          findMany: jest.fn().mockResolvedValue([{ id: 50, title: 'Planta', status: 'ACTIVE', client: { id: 40, name: 'ANFORA' } }]),
        },
        serviceClient: { findMany: jest.fn().mockResolvedValue([{ id: 41, name: 'TaskUs' }]) },
        clienteFinal: { findMany: jest.fn().mockResolvedValue([{ id: 8, nombre: 'Hotel Centro' }]) },
        salesClient: { findMany: jest.fn().mockResolvedValue([]) },
      },
    });
    const r = await service.opcionesParaLigar(10, { id: 3 }, 7);
    expect(r.actual).toEqual({ destino: 'INTERNO', projectId: null, clientId: null, clienteFinalId: null, clase: 'administrativa' });
    expect(r.proyectos).toEqual([{ id: 50, nombre: 'Planta', cliente: 'ANFORA', estado: 'ACTIVE' }]);
    expect(r.clientesServicio).toEqual([{ id: 41, nombre: 'TaskUs' }]);
    expect(r.clientesComerciales).toEqual([{ id: 8, nombre: 'Hotel Centro' }]);
    expect((prisma.operationalProject.findMany as jest.Mock).mock.calls[0][0].where).toMatchObject({ companyId: 7, deletedAt: null });
    expect((prisma.clienteFinal.findMany as jest.Mock).mock.calls[0][0].where).toEqual({ companyId: 7, archivadoAt: null });
    expect(r.clientesDelPadron).toEqual([]);
    expect(r.soloProyectosPropios).toBe(false);
  });

  it('suma los comerciales del padrón que esa persona ve y que aún no tienen cliente final', async () => {
    const { service } = build({
      prisma: {
        activity: {
          findFirst: jest.fn().mockResolvedValue({
            ...ACTIVITY, coreKind: 'tarea', cotizacionId: null, cctvDisenoId: null, projectId: null, clientId: null, clienteFinalId: null,
          }),
        },
        operationalProject: { findMany: jest.fn().mockResolvedValue([]) },
        serviceClient: { findMany: jest.fn().mockResolvedValue([]) },
        clienteFinal: { findMany: jest.fn().mockResolvedValue([{ id: 8, nombre: 'Hotel Centro', origenSalesClientId: 72 }]) },
        salesClient: {
          findMany: jest.fn().mockResolvedValue([
            { id: 70, name: 'Hotel Sur', tipo: 'COMERCIAL', ownerId: 3, sectors: [] },
            { id: 71, name: 'Ajeno', tipo: 'COMERCIAL', ownerId: 99, sectors: [] },
            { id: 72, name: 'Hotel Centro', tipo: 'COMERCIAL', ownerId: 3, sectors: [] },
          ]),
        },
      },
    });
    const r = await service.opcionesParaLigar(10, { id: 3, roleKey: 'ing_soporte' } as any, 7);
    expect(r.clientesComerciales).toEqual([{ id: 8, nombre: 'Hotel Centro' }]);
    expect(r.clientesDelPadron).toEqual([{ salesClientId: 70, nombre: 'Hotel Sur' }]);
  });

  it('al project manager que no está en la actividad solo le ofrece sus proyectos', async () => {
    const { service, prisma } = build({
      prisma: {
        activity: {
          findFirst: jest.fn().mockResolvedValue({
            ...ACTIVITY, coreKind: 'tarea', cotizacionId: null, cctvDisenoId: null, projectId: null, clientId: null, clienteFinalId: null,
          }),
        },
        operationalProject: {
          findFirst: jest.fn().mockResolvedValue(null),
          findMany: jest.fn().mockResolvedValue([{ id: 51, title: 'Biblioteca', status: 'ACTIVE', client: { id: 41, name: 'Biblioteca Tlaxcala' } }]),
        },
        serviceClient: { findMany: jest.fn() },
        clienteFinal: { findMany: jest.fn() },
        salesClient: { findMany: jest.fn() },
      },
    });
    const r = await service.opcionesParaLigar(10, { id: 9 }, 7);
    expect(r.soloProyectosPropios).toBe(true);
    expect(r.proyectos).toEqual([{ id: 51, nombre: 'Biblioteca', cliente: 'Biblioteca Tlaxcala', estado: 'ACTIVE' }]);
    expect(r.clientesServicio).toEqual([]);
    expect(r.clientesDelPadron).toEqual([]);
    expect((prisma.operationalProject.findMany as jest.Mock).mock.calls[0][0].where).toMatchObject({ responsableId: 9 });
    expect(prisma.serviceClient.findMany).not.toHaveBeenCalled();
  });

  it('a quien no la puede ligar no le enseña nada', async () => {
    const { service } = build({ prisma: { operationalProject: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn() } } });
    await expect(service.opcionesParaLigar(10, { id: 9 }, 7)).rejects.toThrow(ForbiddenException);
  });
});
