import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { WorkflowService } from './workflow.service.js';
import type { Delegante } from './delegacion-aprobaciones.service.js';

const EMPRESA = 7;

const DIRECCION = { roleId: 1, roleKey: 'ceo', role: { nombre: 'Dirección', accesoConsoleAdmin: true } };
const COORD = { roleId: 4, roleKey: 'coord_admin', role: { nombre: 'Coord. Admin', accesoConsoleAdmin: false } };

/** Luis (dirección, id 1) delegó en Tere (id 3, coord. admin) hasta el 10-12. */
const LUIS: Delegante = {
  delegacionId: 55,
  desde: '2026-12-04',
  hasta: '2026-12-10',
  persona: { id: 1, nombre: 'Luis', roleId: 1, roleKey: 'ceo', role: DIRECCION.role },
};
/** Sofía (id 2, coord. admin) delegó en Tere. Su paso es el de su rol (4), igual que Tere, así que no hay delegación que valga. */
const PASO_DE_LUIS = { approverUserId: 1, approverRoleId: null };
const PASO_SIN_APROBADOR = { approverUserId: null, approverRoleId: null };
const PASO_DE_OTRA = { approverUserId: 9, approverRoleId: null };

type Opciones = {
  actor?: any;
  paso?: { approverUserId: number | null; approverRoleId: number | null };
  startedById?: number;
  entityType?: string;
  delegantes?: Delegante[];
  duenosDelGasto?: { usuarioId: number; createdById: number | null } | null;
  falloDuenos?: boolean;
  conteoGuardado?: number;
  delegacionYaNoVigente?: boolean;
};

function crear(o: Opciones = {}) {
  const paso = { id: 11, stepNumber: 1, ...(o.paso ?? PASO_DE_LUIS) };
  const approval: any = {
    id: 500,
    instanceId: 80,
    stepId: 11,
    status: 'PENDING',
    step: paso,
    instance: {
      id: 80,
      companyId: EMPRESA,
      entityType: o.entityType ?? 'EXPENSE',
      entityId: 42,
      startedById: o.startedById ?? 20,
      workflow: { name: 'Gasto mayor', steps: [paso] },
    },
  };
  const expenseFindMany = jest.fn(async () => {
    if (o.falloDuenos) throw new Error('base caída');
    return o.duenosDelGasto === null ? [] : [{ id: 42, ...(o.duenosDelGasto ?? { usuarioId: 20, createdById: 20 }) }];
  });
  const prisma: any = {
    workflowApproval: {
      findFirst: jest.fn(async () => approval),
      updateMany: jest.fn(async () => ({ count: o.conteoGuardado ?? 1 })),
    },
    workflowInstance: { update: jest.fn(async () => ({})), findUnique: jest.fn(async () => ({ startedById: o.startedById ?? 20 })) },
    user: {
      findUnique: jest.fn(async ({ where }: any) =>
        where.id === 3 ? { id: 3, nombre: 'Tere', ...(o.actor ?? COORD) } : { id: where.id, nombre: `Persona ${where.id}` },
      ),
      findMany: jest.fn(async ({ where }: any) => (where.id?.in ?? []).map((id: number) => ({ id, nombre: id === 1 ? 'Luis' : `Persona ${id}` }))),
    },
    expense: { findFirst: jest.fn(async () => null), findMany: expenseFindMany },
    viatico: { findFirst: jest.fn(async () => null), findMany: jest.fn(async () => []) },
  };
  const createNotification = jest.fn(async () => ({}));
  const publishEntityLifecycle = jest.fn();
  const delegaciones = {
    delegantesVigentes: jest.fn(async () => o.delegantes ?? []),
    delegadosVigentesDe: jest.fn(async () => []),
    // Como el servicio real: la decisión se escribe dentro de la comprobación de vigencia (aquí, o se cancela o pasa).
    conDelegacionVigente: jest.fn(async (_id: number, _uid: number, _cid: number, escribir: (tx: any) => Promise<unknown>) => {
      if (o.delegacionYaNoVigente) throw new ForbiddenException('La delegación ya no está vigente.');
      return escribir(prisma);
    }),
  };
  const servicio = new WorkflowService(prisma, { createNotification } as any, { publishEntityLifecycle } as any, delegaciones as any);
  return { servicio, prisma, approval, createNotification, publishEntityLifecycle, delegaciones, expenseFindMany };
}

const datosGuardados = (prisma: any) => (prisma.workflowApproval.updateMany.mock.calls[0] as any[])[0].data;

describe('WorkflowService.decide · sin delegación (todo como antes)', () => {
  it('el aprobador del paso decide por sí mismo: no se consulta ninguna delegación ni queda «en nombre de»', async () => {
    const { servicio, prisma, delegaciones } = crear({ actor: COORD, paso: { approverUserId: 3, approverRoleId: null } });
    const r = await servicio.decide(500, 3, 'APPROVED', ' ok ', EMPRESA);
    expect(r).toEqual({ decided: true, complete: true });
    expect(delegaciones.delegantesVigentes).not.toHaveBeenCalled();
    const data = datosGuardados(prisma);
    expect(data).toMatchObject({ status: 'APPROVED', comments: 'ok', decidedById: 3 });
    expect(data).not.toHaveProperty('enNombreDeId');
    expect(data).not.toHaveProperty('delegacionId');
  });

  it('la dirección decide cualquier paso, como siempre', async () => {
    const { servicio } = crear({ actor: DIRECCION, paso: PASO_DE_OTRA });
    await expect(servicio.decide(500, 3, 'APPROVED', undefined, EMPRESA)).resolves.toMatchObject({ decided: true });
  });

  it('quien no es aprobador y no cubre a nadie recibe 403 y no se guarda nada', async () => {
    const { servicio, prisma } = crear({ actor: COORD, paso: PASO_DE_OTRA, delegantes: [] });
    await expect(servicio.decide(500, 3, 'APPROVED', undefined, EMPRESA)).rejects.toThrow('No eres el aprobador de este paso');
    expect(prisma.workflowApproval.updateMany).not.toHaveBeenCalled();
  });

  it('se decide una sola vez: si otra persona se adelantó, ya no aplica y no hay efectos', async () => {
    const { servicio, publishEntityLifecycle, createNotification, prisma } = crear({
      actor: COORD,
      paso: { approverUserId: 3, approverRoleId: null },
      conteoGuardado: 0,
    });
    await expect(servicio.decide(500, 3, 'REJECTED', undefined, EMPRESA)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.workflowInstance.update).not.toHaveBeenCalled();
    expect(publishEntityLifecycle).not.toHaveBeenCalled();
    expect(createNotification).not.toHaveBeenCalled();
  });
});

describe('WorkflowService.decide · nadie aprueba lo suyo (auditoría 19-12)', () => {
  it('el aprobador del paso que pidió el gasto no lo aprueba, y no se guarda nada', async () => {
    const { servicio, prisma } = crear({ actor: COORD, paso: { approverUserId: 3, approverRoleId: null }, startedById: 3 });
    await expect(servicio.decide(500, 3, 'APPROVED', undefined, EMPRESA)).rejects.toThrow('No puedes aprobar lo que tú mismo solicitaste');
    expect(prisma.workflowApproval.updateMany).not.toHaveBeenCalled();
  });

  it('tampoco si el gasto es suyo aunque lo haya iniciado otra persona', async () => {
    const { servicio } = crear({ actor: COORD, paso: { approverUserId: 3, approverRoleId: null }, duenosDelGasto: { usuarioId: 3, createdById: 20 } });
    await expect(servicio.decide(500, 3, 'APPROVED', undefined, EMPRESA)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('el respaldo con acceso de consola que no es dirección tampoco aprueba lo suyo', async () => {
    const admin = { roleId: 5, roleKey: 'admin', role: { nombre: 'Admin', accesoConsoleAdmin: true } };
    const { servicio } = crear({ actor: admin, paso: PASO_DE_OTRA, startedById: 3 });
    await expect(servicio.decide(500, 3, 'APPROVED', undefined, EMPRESA)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('sí puede rechazar (retirar) lo suyo, y dirección sí aprueba lo suyo', async () => {
    const a = crear({ actor: COORD, paso: { approverUserId: 3, approverRoleId: null }, startedById: 3 });
    await expect(a.servicio.decide(500, 3, 'REJECTED', undefined, EMPRESA)).resolves.toMatchObject({ decided: true });
    const b = crear({ actor: DIRECCION, paso: PASO_DE_OTRA, startedById: 3 });
    await expect(b.servicio.decide(500, 3, 'APPROVED', undefined, EMPRESA)).resolves.toMatchObject({ decided: true });
  });
});

describe('WorkflowService.decide · «cuando no esté»', () => {
  it('Tere aprueba el paso de Luis: decide ella, queda «en nombre de Luis» y Luis se entera', async () => {
    const { servicio, prisma, createNotification } = crear({ delegantes: [LUIS] });
    const r = await servicio.decide(500, 3, 'APPROVED', 'va', EMPRESA);
    expect(r).toEqual({ decided: true, complete: true, enNombreDe: { id: 1, nombre: 'Luis' } });
    expect(datosGuardados(prisma)).toMatchObject({
      status: 'APPROVED',
      decidedById: 3,
      enNombreDeId: 1,
      delegacionId: 55,
      comments: 'va',
    });
    const aviso = (createNotification.mock.calls as any[]).map((c) => c[0]).find((a) => a.userId === 1);
    expect(aviso).toMatchObject({ type: 'WORKFLOW_APPROVED', triggerUserId: 3, companyId: EMPRESA });
    expect(aviso.message).toMatch(/Tere aprobó en tu nombre "Gasto mayor"/);
  });

  it('la dirección delegada decide lo que nadie tiene asignado (lo mismo que vería en su bandeja)', async () => {
    const { servicio, prisma } = crear({ delegantes: [LUIS], paso: PASO_SIN_APROBADOR });
    await servicio.decide(500, 3, 'APPROVED', undefined, EMPRESA);
    expect(datosGuardados(prisma)).toMatchObject({ enNombreDeId: 1, delegacionId: 55 });
  });

  it('pero no lo asignado a otra persona o a otro rol, aunque la dirección pudiera decidirlo por ser respaldo', async () => {
    for (const paso of [PASO_DE_OTRA, { approverUserId: null, approverRoleId: 9 }]) {
      const { servicio, prisma } = crear({ delegantes: [LUIS], paso });
      await expect(servicio.decide(500, 3, 'APPROVED', undefined, EMPRESA)).rejects.toThrow('No eres el aprobador de este paso');
      expect(prisma.workflowApproval.updateMany).not.toHaveBeenCalled();
    }
  });

  it('si la delegación se cancela justo antes de escribir, no se decide nada ni se avisa a nadie', async () => {
    const { servicio, prisma, createNotification, publishEntityLifecycle } = crear({ delegantes: [LUIS], delegacionYaNoVigente: true });
    await expect(servicio.decide(500, 3, 'APPROVED', undefined, EMPRESA)).rejects.toThrow('La delegación ya no está vigente.');
    expect(prisma.workflowApproval.updateMany).not.toHaveBeenCalled();
    expect(createNotification).not.toHaveBeenCalled();
    expect(publishEntityLifecycle).not.toHaveBeenCalled();
  });

  it('sin saber de quién es la solicitud (se borró o el tipo no se conoce) no se aprueba por delegación', async () => {
    const borrada = crear({ delegantes: [LUIS], duenosDelGasto: null });
    await expect(borrada.servicio.decide(500, 3, 'APPROVED', undefined, EMPRESA)).rejects.toThrow(/solicitante no se conoce/);
    expect(borrada.prisma.workflowApproval.updateMany).not.toHaveBeenCalled();

    const raro = crear({ delegantes: [LUIS], entityType: 'TIPO_NUEVO' });
    await expect(raro.servicio.decide(500, 3, 'APPROVED', undefined, EMPRESA)).rejects.toThrow(/solicitante no se conoce/);
    expect(raro.prisma.workflowApproval.updateMany).not.toHaveBeenCalled();
  });

  it('rechazar por delegación cierra la solicitud, queda «en nombre de» y avisa como rechazo', async () => {
    const { servicio, prisma, createNotification, publishEntityLifecycle } = crear({ delegantes: [LUIS] });
    const r = await servicio.decide(500, 3, 'REJECTED', 'no procede', EMPRESA);
    expect(r).toEqual({ decided: true, complete: true, cancelled: true, enNombreDe: { id: 1, nombre: 'Luis' } });
    expect(datosGuardados(prisma)).toMatchObject({ status: 'REJECTED', decidedById: 3, enNombreDeId: 1 });
    expect(prisma.workflowInstance.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ isCancelled: true }) }));
    expect(publishEntityLifecycle).toHaveBeenCalled();
    const tipos = (createNotification.mock.calls as any[]).map((c) => [c[0].userId, c[0].type]);
    expect(tipos).toContainEqual([1, 'WORKFLOW_REJECTED']);
  });

  it('si Luis no decidiría ese paso (no es dirección ni es suyo), la delegación no sirve: 403', async () => {
    const luisSinPoder: Delegante = {
      ...LUIS,
      persona: { id: 1, nombre: 'Luis', roleId: 9, roleKey: 'coord_admin', role: { nombre: 'Coord', accesoConsoleAdmin: false } },
    };
    const { servicio, prisma } = crear({ delegantes: [luisSinPoder], paso: PASO_DE_OTRA });
    await expect(servicio.decide(500, 3, 'APPROVED', undefined, EMPRESA)).rejects.toThrow('No eres el aprobador de este paso');
    expect(prisma.workflowApproval.updateMany).not.toHaveBeenCalled();
  });

  it('nadie aprueba lo suyo: lo que Tere misma pidió no pasa por delegación', async () => {
    const { servicio, prisma } = crear({ delegantes: [LUIS], startedById: 3 });
    await expect(servicio.decide(500, 3, 'APPROVED', undefined, EMPRESA)).rejects.toThrow('No puedes aprobar lo que tú mismo solicitaste.');
    expect(prisma.workflowApproval.updateMany).not.toHaveBeenCalled();
  });

  it('nadie aprueba lo suyo: un gasto de Tere (dueña) aunque lo haya iniciado otra persona', async () => {
    const { servicio, prisma } = crear({ delegantes: [LUIS], startedById: 20, duenosDelGasto: { usuarioId: 3, createdById: 20 } });
    await expect(servicio.decide(500, 3, 'APPROVED', undefined, EMPRESA)).rejects.toThrow('No puedes aprobar lo que tú mismo solicitaste.');
    expect(prisma.workflowApproval.updateMany).not.toHaveBeenCalled();
  });

  it('tampoco lo que pidió Luis: no se aprueba en su nombre algo suyo', async () => {
    const { servicio } = crear({ delegantes: [LUIS], startedById: 1 });
    await expect(servicio.decide(500, 3, 'APPROVED', undefined, EMPRESA)).rejects.toThrow(
      'No puedes aprobar en nombre de Luis algo que Luis mismo solicitó.',
    );
  });

  it('si no se puede saber quién pidió el gasto, no se aprueba (se cierra, no se abre)', async () => {
    const { servicio, prisma } = crear({ delegantes: [LUIS], falloDuenos: true });
    await expect(servicio.decide(500, 3, 'APPROVED', undefined, EMPRESA)).rejects.toThrow('base caída');
    expect(prisma.workflowApproval.updateMany).not.toHaveBeenCalled();
  });

  it('la primera delegación sin choque es la que vale cuando cubre a dos personas', async () => {
    const sofia: Delegante = {
      delegacionId: 56,
      desde: '2026-12-04',
      hasta: '2026-12-10',
      persona: { id: 2, nombre: 'Sofía', roleId: 1, roleKey: 'ceo', role: DIRECCION.role },
    };
    // Luis pidió el gasto: con Luis choca, con Sofía no.
    const { servicio, prisma } = crear({ delegantes: [LUIS, sofia], startedById: 1, paso: PASO_SIN_APROBADOR });
    await servicio.decide(500, 3, 'APPROVED', undefined, EMPRESA);
    expect(datosGuardados(prisma)).toMatchObject({ enNombreDeId: 2, delegacionId: 56 });
  });

  it('si el delegador y el delegado se pisan al decidir, solo cuenta la primera decisión', async () => {
    const { servicio, createNotification, publishEntityLifecycle } = crear({ delegantes: [LUIS], conteoGuardado: 0 });
    await expect(servicio.decide(500, 3, 'APPROVED', undefined, EMPRESA)).rejects.toThrow('Esta aprobación ya fue decidida');
    expect(createNotification).not.toHaveBeenCalled();
    expect(publishEntityLifecycle).not.toHaveBeenCalled();
  });

  it('un aviso caído al delegador no tumba la decisión', async () => {
    const { servicio, createNotification } = crear({ delegantes: [LUIS] });
    createNotification.mockRejectedValueOnce(new Error('push caído'));
    await expect(servicio.decide(500, 3, 'APPROVED', undefined, EMPRESA)).resolves.toMatchObject({ decided: true, enNombreDe: { id: 1 } });
  });
});

describe('WorkflowService.listMyPending · delegaciones', () => {
  function filaPendiente(id: number, paso: any, startedById: number, entityId: number, extra: any = {}) {
    return {
      id,
      status: 'PENDING',
      stepId: id,
      step: { id, ...paso },
      instance: {
        id: id + 1000,
        entityType: 'EXPENSE',
        entityId,
        startedById,
        approvals: [
          { id: 1, status: 'APPROVED', enNombreDeId: 1, decidedBy: { id: 3, nombre: 'Tere' } },
          { id: 2, status: 'PENDING', enNombreDeId: null, decidedBy: null },
        ],
        ...extra,
      },
    };
  }
  function crearBandeja(filas: any[], o: Opciones & { gastos?: any[] } = {}) {
    const base = crear({ ...o, actor: COORD });
    base.prisma.workflowApproval.findMany = jest.fn(async () => filas);
    base.prisma.expense.findMany = jest.fn(async (args: any) => {
      if (o.falloDuenos) throw new Error('base caída');
      // `resumirEntidades` y `solicitantesDe` consultan el mismo modelo: los dos reciben los mismos gastos.
      return (o.gastos ?? []).filter((g) => args.where.id.in.includes(g.id));
    });
    return base;
  }
  const GASTOS = [
    { id: 1, usuarioId: 20, createdById: 20, concepto: 'Gasolina', montoSolicitado: 100 },
    { id: 2, usuarioId: 3, createdById: 3, concepto: 'Comida', montoSolicitado: 200 },
    { id: 3, usuarioId: 20, createdById: 20, concepto: 'Hospedaje', montoSolicitado: 300 },
  ];

  it('suma a la bandeja lo de quien me delegó y lo marca con su nombre y delegación', async () => {
    const propia = filaPendiente(1, { approverUserId: null, approverRoleId: 4 }, 20, 1);
    const deLuis = filaPendiente(2, PASO_SIN_APROBADOR, 20, 3);
    const { servicio, prisma } = crearBandeja([propia, deLuis], { delegantes: [LUIS], gastos: GASTOS });
    const r = await servicio.listMyPending(3, EMPRESA);

    const where = (prisma.workflowApproval.findMany.mock.calls[0] as any[])[0].where;
    expect(where.OR).toContainEqual({ step: { approverRoleId: 4 } });
    expect(where.OR).toContainEqual({ step: { approverUserId: null, approverRoleId: null } }); // el de la dirección que cubre
    expect(r.map((x: any) => [x.id, x.delegadoDe])).toEqual([
      [1, null],
      [2, { id: 1, nombre: 'Luis', delegacionId: 55, hasta: '2026-12-10' }],
    ]);
  });

  it('no ofrece lo que pidió el propio delegado, ni lo que pidió Luis, ni un gasto suyo iniciado por otro', async () => {
    const pidioTere = filaPendiente(1, PASO_SIN_APROBADOR, 3, 1);
    const pidioLuis = filaPendiente(2, PASO_SIN_APROBADOR, 1, 3);
    const gastoDeTere = filaPendiente(3, PASO_SIN_APROBADOR, 20, 2);
    const limpia = filaPendiente(4, PASO_SIN_APROBADOR, 20, 3);
    const { servicio } = crearBandeja([pidioTere, pidioLuis, gastoDeTere, limpia], { delegantes: [LUIS], gastos: GASTOS });
    const r = await servicio.listMyPending(3, EMPRESA);
    expect(r.map((x: any) => x.id)).toEqual([4]);
  });

  it('si no se puede saber quién pidió, lo delegado no se ofrece pero lo propio sí', async () => {
    const propia = filaPendiente(1, { approverUserId: null, approverRoleId: 4 }, 20, 1);
    const deLuis = filaPendiente(2, PASO_SIN_APROBADOR, 20, 3);
    const { servicio } = crearBandeja([propia, deLuis], { delegantes: [LUIS], gastos: GASTOS, falloDuenos: true });
    const r = await servicio.listMyPending(3, EMPRESA);
    expect(r.map((x: any) => x.id)).toEqual([1]);
  });

  it('lo que no se sabe de quién es (la fila ya no existe) no se ofrece por delegación', async () => {
    const huerfana = filaPendiente(1, PASO_SIN_APROBADOR, 20, 777);
    const conocida = filaPendiente(2, PASO_SIN_APROBADOR, 20, 3);
    const { servicio } = crearBandeja([huerfana, conocida], { delegantes: [LUIS], gastos: GASTOS });
    const r = await servicio.listMyPending(3, EMPRESA);
    expect(r.map((x: any) => x.id)).toEqual([2]);
  });

  it('sin delegaciones no consulta quién pidió nada y todo viene con delegadoDe nulo', async () => {
    const propia = filaPendiente(1, { approverUserId: null, approverRoleId: 4 }, 20, 1);
    const { servicio, expenseFindMany, prisma } = crearBandeja([propia], { delegantes: [], gastos: GASTOS });
    const r = await servicio.listMyPending(3, EMPRESA);
    expect(r).toHaveLength(1);
    expect((r[0] as any).delegadoDe).toBeNull();
    expect(expenseFindMany).not.toHaveBeenCalled();
    expect((prisma.workflowApproval.findMany.mock.calls[0] as any[])[0].where.OR).toHaveLength(2);
  });

  it('en la cadena de cada solicitud dice «en nombre de» quién se decidió por delegación', async () => {
    const propia = filaPendiente(1, { approverUserId: null, approverRoleId: 4 }, 20, 1);
    const { servicio } = crearBandeja([propia], { gastos: GASTOS });
    const [fila] = (await servicio.listMyPending(3, EMPRESA)) as any[];
    expect(fila.instance.approvals.map((a: any) => a.enNombreDe)).toEqual([{ id: 1, nombre: 'Luis' }, null]);
  });
});

describe('WorkflowService · historial y avisos', () => {
  it('getInstance anota «en nombre de» en cada aprobación', async () => {
    const { servicio, prisma } = crear();
    prisma.workflowInstance.findFirst = jest.fn(async () => ({
      id: 80,
      companyId: EMPRESA,
      approvals: [{ id: 1, enNombreDeId: 1 }, { id: 2, enNombreDeId: null }],
    }));
    const r: any = await servicio.getInstance(80, EMPRESA);
    expect(r.approvals.map((a: any) => a.enNombreDe)).toEqual([{ id: 1, nombre: 'Luis' }, null]);
  });

  it('listInstancesForEntity reparte bien las anotaciones entre varias instancias', async () => {
    const { servicio, prisma } = crear();
    prisma.workflowInstance.findMany = jest.fn(async () => [
      { id: 1, approvals: [{ id: 1, enNombreDeId: 1 }] },
      { id: 2, approvals: [{ id: 2, enNombreDeId: null }, { id: 3, enNombreDeId: 9 }] },
      { id: 3, approvals: [] },
    ]);
    const r: any[] = await servicio.listInstancesForEntity('expense', 42, EMPRESA);
    expect(r.map((i) => i.approvals.map((a: any) => a.enNombreDe?.id ?? null))).toEqual([[1], [null, 9], []]);
  });

  it('un paso por persona avisa también a quien hoy la cubre, salvo que ese delegado haya pedido la solicitud', async () => {
    const { servicio, createNotification, delegaciones, prisma } = crear();
    delegaciones.delegadosVigentesDe.mockResolvedValue([3, 20] as never);
    prisma.workflowInstance.findUnique = jest.fn(async () => ({ startedById: 20 }));
    await (servicio as any).notifyApprover(1, 80, 'Gasto mayor', 'EXPENSE', 42, EMPRESA);
    const destinos = (createNotification.mock.calls as any[]).map((c) => [c[0].userId, c[0].message]);
    expect(destinos.map((d) => d[0])).toEqual([1, 3]);
    expect(destinos[1][1]).toMatch(/^Cubres a Persona 1|^Cubres a Luis/);
  });
});

describe('errores de permisos', () => {
  it('los errores de delegación son 403, no 500', async () => {
    const { servicio } = crear({ delegantes: [LUIS], startedById: 3 });
    await expect(servicio.decide(500, 3, 'APPROVED', undefined, EMPRESA)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
