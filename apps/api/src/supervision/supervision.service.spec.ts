import { ForbiddenException } from '@nestjs/common';
import { ROLES } from '../common/rbac/roles.v2.js';
import { SupervisionService, yaDebiaLlegar } from './supervision.service.js';

const COMPANY = 7;
const FECHA = '2026-11-17';
const FECHA_COL = new Date(Date.UTC(2026, 10, 17));

function usersOrg() {
  return [
    {
      id: 7,
      nombre: 'Luis',
      email: 'direccion.operaciones@nexara.com.mx',
      roleKey: ROLES.DIR_OPERACIONES,
      managerId: 1,
      puesto: 'Supervisor General',
      isActive: true,
      tipoContrato: 'Planta',
      role: { orgRoleKey: null },
      horario: { horaEntrada: '10:00', horaSalida: '18:00', dias: [1, 2, 3, 4, 5], graciaMin: 10 },
      companyMemberships: [{ companyId: COMPANY, isDefault: true }],
    },
    {
      id: 20,
      nombre: 'David',
      email: 'operaciones@nexara.com.mx',
      roleKey: ROLES.COORD_OPERACIONES,
      managerId: 7,
      puesto: 'Coordinador',
      isActive: true,
      tipoContrato: 'Planta',
      role: { orgRoleKey: null },
      horario: { horaEntrada: '10:00', horaSalida: '18:00', dias: [1, 2, 3, 4, 5], graciaMin: 10 },
      companyMemberships: [{ companyId: COMPANY, isDefault: true }],
    },
    {
      id: 30,
      nombre: 'Técnico',
      email: 'campo@nexara.com.mx',
      roleKey: 'ing_campo',
      managerId: 20,
      puesto: 'Campo',
      isActive: true,
      tipoContrato: 'Planta',
      role: { orgRoleKey: null },
      horario: { horaEntrada: '10:00', horaSalida: '18:00', dias: [1, 2, 3, 4, 5], graciaMin: 10 },
      companyMemberships: [{ companyId: COMPANY, isDefault: true }],
    },
    {
      id: 1,
      nombre: 'Christian',
      email: 'gerencia@nexara.com.mx',
      roleKey: ROLES.CEO,
      managerId: null,
      puesto: 'Dirección',
      isActive: true,
      tipoContrato: 'Planta',
      role: { orgRoleKey: null },
      horario: null,
      companyMemberships: [{ companyId: COMPANY, isDefault: true }],
    },
    {
      id: 99,
      nombre: 'Demo',
      email: 'play.review@nexara.com.mx',
      roleKey: ROLES.CEO,
      managerId: null,
      puesto: 'Tester',
      isActive: true,
      tipoContrato: 'Planta',
      role: { orgRoleKey: null },
      horario: null,
      companyMemberships: [{ companyId: COMPANY, isDefault: true }],
    },
    {
      id: 98,
      nombre: 'Fake',
      email: 'ceo@demo.invalid',
      roleKey: ROLES.CEO,
      managerId: null,
      puesto: 'CEO',
      isActive: true,
      tipoContrato: 'Planta',
      role: { orgRoleKey: null },
      horario: null,
      companyMemberships: [{ companyId: COMPANY, isDefault: true }],
    },
    {
      id: 97,
      nombre: 'Dev',
      email: 'developer@nexara.com.mx',
      roleKey: ROLES.CEO,
      managerId: null,
      puesto: 'Dev',
      isActive: true,
      tipoContrato: 'Planta',
      role: { orgRoleKey: null },
      horario: null,
      companyMemberships: [{ companyId: COMPANY, isDefault: true }],
    },
  ];
}

function armar() {
  const org = usersOrg();
  const planStore: any[] = [];
  const cierreStore: any[] = [];
  const actividades: any[] = [];
  const canceladas = new Set<number>();
  const avisosPrevios: any[] = [];
  // El 2 lo lleva David (20) y el 3, la arquitecta (40).
  const proyectos = [
    { id: 2, title: 'Bodega Cuautitlán', responsableId: 20, clientId: 1, client: { name: 'Bodega' } },
    { id: 3, title: 'Biblioteca Tlaxcala', responsableId: 40, clientId: 5, client: { name: 'Biblioteca' } },
    { id: 4, title: 'IPADE', responsableId: 7, clientId: 6, client: { name: 'IPADE' } },
  ];
  const planDiario = {
    upsert: jest.fn(async ({ where, create, update }: any) => {
      const autorId = where?.autorId_fecha?.autorId ?? create.autorId;
      const fecha = where?.autorId_fecha?.fecha ?? create.fecha;
      const prev = planStore.find((p) => p.autorId === autorId && +p.fecha === +fecha);
      if (prev && where?.companyId != null && where.companyId !== prev.companyId) throw new Error("Conflicto de empresa");
      if (prev && where.estado?.not === prev.estado) throw new Error('El plan ya fue programado');
      if (prev) {
        Object.assign(prev, update, { updatedAt: new Date() });
        return prev;
      }
      const row = { id: planStore.length + 1, ...create, createdAt: new Date(), updatedAt: new Date() };
      planStore.push(row);
      return row;
    }),
    findMany: jest.fn(async ({ where }: any) => {
      let rows = [...planStore];
      if (where?.supervisorId != null) rows = rows.filter((p) => p.supervisorId === where.supervisorId);
      if (where?.companyId != null) rows = rows.filter((p) => p.companyId === where.companyId);
      if (typeof where?.autorId === "number") rows = rows.filter((p) => p.autorId === where.autorId);
      if (where?.fecha) rows = rows.filter((p) => +p.fecha === +where.fecha);
      if (where?.autorId?.in) rows = rows.filter((p) => where.autorId.in.includes(p.autorId));
      return rows.map((p) => ({
        ...p,
        autor: org.find((u) => u.id === p.autorId),
        supervisor: org.find((u) => u.id === p.supervisorId),
      }));
    }),
    findFirst: jest.fn(async ({ where }: any) => planStore.find((p) =>
      (where.id == null || p.id === where.id) && p.companyId === where.companyId &&
      (where.autorId == null || p.autorId === where.autorId) &&
      (where.fecha == null || +p.fecha === +where.fecha)) ?? null),
    updateMany: jest.fn(async ({where, data}: any) => {
      const row=planStore.find(p=>p.id===where.id && p.companyId===where.companyId && (where.supervisorId==null || p.supervisorId===where.supervisorId) && p.estado!==where.estado?.not);
      if(!row) return {count:0}; Object.assign(row,data); return {count:1};
    }),
    update: jest.fn(async ({ where, data }: any) => {
      const row = planStore.find((p) => p.id === where.id);
      Object.assign(row, data);
      return row;
    }),
  };
  const cierreDiario = {
    findFirst: jest.fn(async ({ where }: any) =>
      cierreStore.find(
        (c) =>
          c.supervisorId === where.supervisorId &&
          +c.fecha === +where.fecha &&
          c.companyId === where.companyId,
      ) ?? null,
    ),
    findMany: jest.fn(async () => cierreStore),
    upsert: jest.fn(async ({ where, create, update }: any) => {
      const prev = cierreStore.find(
        (c) => c.supervisorId === create.supervisorId && +c.fecha === +create.fecha,
      );
      if (prev) {
        Object.assign(prev, update);
        return prev;
      }
      const row = { id: cierreStore.length + 10, ...create };
      cierreStore.push(row);
      return row;
    }),
  };
  const prisma: any = {
    user: {
      findFirst: jest.fn(async ({ where }: any) => {
        if (where?.id != null) return org.find((u) => u.id === where.id && (!where.companyMemberships || u.companyMemberships.some((m) => m.companyId === where.companyMemberships.some.companyId))) ?? null;
        if (where?.roleKey === ROLES.DIR_OPERACIONES) return org.find((u) => u.roleKey === ROLES.DIR_OPERACIONES) ?? null;
        return null;
      }),
      findMany: jest.fn(async ({ where }: any) => {
        if (where?.roleKey === ROLES.CEO) return org.filter((u) => u.roleKey === ROLES.CEO);
        if (where?.roleKey === ROLES.DIR_OPERACIONES) return org.filter((u) => u.roleKey === ROLES.DIR_OPERACIONES);
        return org.filter((u) => u.isActive);
      }),
    },
    // `actividades` es lo que ya hay ese día; preguntar por id contesta las que siguen vivas (creadas aquí y sin cancelar).
    activity: {
      findMany: jest.fn(async ({ where }: any) =>
        where?.id?.in ? where.id.in.filter((id: number) => id >= 9001 && !canceladas.has(id)).map((id: number) => ({ id })) : actividades,
      ),
    },
    operationalProject: {
      findMany: jest.fn(async ({ where }: any) => proyectos.filter((x) => !where.id || where.id.in.includes(x.id))),
      findFirst: jest.fn(async ({ where }: any) => proyectos.find((x) => x.id === where.id) ?? null),
    },
    serviceClient: { findMany: jest.fn(async () => []), findFirst: jest.fn(async () => null) },
    notification: { findMany: jest.fn(async () => avisosPrevios) },
    attendance: { findMany: jest.fn(async () => []) },
    planDiario,
    cierreDiario,
  };
  const notifications = { createNotification: jest.fn().mockResolvedValue({ id: 1 }) };
  let cola=Promise.resolve();
  prisma.$transaction=jest.fn((fn: any) => {
    const p=cola.then(()=>fn(prisma)); cola=p.catch(()=>undefined); return p;
  });
  let siguiente = 9000;
  const activities = { create: jest.fn(async () => ({ id: ++siguiente })), publicarActividadCreada: jest.fn().mockResolvedValue(undefined) };
  const service = new SupervisionService(prisma, notifications as never, activities as never);
  return { service, prisma, notifications, planStore, cierreStore, org, activities, actividades, canceladas, avisosPrevios };
}

/** Una arquitecta que lleva su propio proyecto y su técnico: el caso de «ya está en otro proyecto». */
function conObra() {
  const base = armar();
  base.org.push(
    { ...base.org[1]!, id: 40, nombre: 'Arquitecta', email: 'obra@nexara.com.mx', roleKey: ROLES.ARQUITECTO, puesto: 'Obra' },
    { ...base.org[2]!, id: 41, nombre: 'Instalador', email: 'obra2@nexara.com.mx', managerId: 40 },
  );
  // El técnico de David ya tiene ese día una actividad en el proyecto de la arquitecta.
  base.actividades.push({ id: 500, titulo: 'Canalizar', projectId: 3, responsableId: 30, periodoInicio: FECHA_COL, periodoFin: FECHA_COL, assignees: [] });
  const avisados = () => base.notifications.createNotification.mock.calls.map((c: any[]) => c[0]);
  return { ...base, avisados };
}

describe('SupervisionService', () => {
  it('plan único por día: el segundo envío actualiza el mismo registro', async () => {
    const { service, prisma } = armar();
    const a = await service.enviarPlan({ id: 20 }, COMPANY, { fecha: FECHA, texto: 'Instalar cámaras en IPADE' });
    const b = await service.enviarPlan({ id: 20 }, COMPANY, { fecha: FECHA, texto: 'Instalar cámaras y cableado' });
    expect(a.id).toBe(b.id);
    expect(b.texto).toBe('Instalar cámaras y cableado');
    expect(b.estado).toBe('ENVIADO');
    expect(prisma.planDiario.upsert).toHaveBeenCalled();
  });

  it('faltantes: el supervisor ve quién de sus coordinadores no ha mandado', async () => {
    const { service } = armar();
    await service.enviarPlan({ id: 20 }, COMPANY, { fecha: FECHA, texto: 'Plan de operaciones listo' });
    // otro encargado esperado sin plan: ninguno más en fixture; añadimos uno vía gente a cargo
    const r = await service.listarPlanes({ id: 7 }, COMPANY, FECHA);
    expect(r.rol).toBe('supervisor');
    expect(r.planes).toHaveLength(1);
    expect(r.faltantes).toEqual([]);
  });

  it('devolver avisa al autor', async () => {
    const { service, notifications } = armar();
    const plan = await service.enviarPlan({ id: 20 }, COMPANY, { fecha: FECHA, texto: 'Plan incompleto de prueba' });
    notifications.createNotification.mockClear();
    await service.devolverPlan({ id: 7 }, COMPANY, plan.id, 'Falta el detalle por persona');
    expect(notifications.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 20,
        title: 'Plan de mañana devuelto',
        message: expect.stringContaining('Falta el detalle por persona'),
      }),
    );
  });

  it('cierre arma conteos correctos con datos simulados', async () => {
    const { service, prisma } = armar();
    prisma.activity.findMany.mockResolvedValue([
      {
        id: 1,
        estatus: 'Finalizada',
        responsableId: 30,
        periodoInicio: FECHA_COL,
        periodoFin: FECHA_COL,
        fechaInicio: null,
        fechaMaxima: null,
        fechaAsignacion: null,
      },
      {
        id: 2,
        estatus: 'Por Validar',
        responsableId: 30,
        periodoInicio: FECHA_COL,
        periodoFin: FECHA_COL,
        fechaInicio: null,
        fechaMaxima: null,
        fechaAsignacion: null,
      },
      {
        id: 3,
        estatus: 'No cumplida',
        responsableId: 20,
        periodoInicio: FECHA_COL,
        periodoFin: FECHA_COL,
        fechaInicio: null,
        fechaMaxima: null,
        fechaAsignacion: null,
      },
      {
        id: 4,
        estatus: 'Pendiente',
        responsableId: 20,
        periodoInicio: FECHA_COL,
        periodoFin: FECHA_COL,
        fechaInicio: null,
        fechaMaxima: null,
        fechaAsignacion: null,
      },
    ]);
    prisma.attendance.findMany.mockResolvedValue([
      { userId: 30, timestamp: new Date('2026-11-17T16:05:00.000Z') },
    ]);
    const r = await service.resumenCierre({ id: 7 }, COMPANY, FECHA);
    expect(r.rol).toBe('supervisor');
    if (r.rol !== 'supervisor') return;
    expect(r.totales.programadas).toBe(4);
    expect(r.totales.terminadas).toBe(1);
    expect(r.totales.en_revision).toBe(1);
    expect(r.totales.no_cumplidas).toBe(1);
    expect(r.totales.sin_empezar).toBe(1);
    expect(r.totales.checadas).toBe(1);
  });

  it('avisos de cierre sin cuentas demo', async () => {
    const { service, notifications } = armar();
    await service.entregarCierre({ id: 7 }, COMPANY, { fecha: FECHA, comentario: 'Día cerrado' });
    const ids = notifications.createNotification.mock.calls.map((c: any[]) => c[0].userId);
    expect(ids).toContain(1);
    expect(ids).not.toContain(99);
    expect(ids).not.toContain(98);
    expect(ids).not.toContain(97);
  });

  it('quien no es jefe ni encargado no puede mandar plan', async () => {
    const { service } = armar();
    await expect(
      service.enviarPlan({ id: 30 }, COMPANY, { fecha: FECHA, texto: 'No debería poder' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('regresiones de integración', () => {
  it('RH sigue en personal pero no es asignable en planes ni mediante una petición directa', async () => {
    const { service, org } = armar();
    org.push({ ...org[1], id: 69, nombre: 'Tere', email: 'tere.garcia@nexara.com.mx', roleKey: ROLES.RH, managerId: 20 });
    const { equipo } = await service.equipoParaPlan({ id: 20 }, COMPANY);
    expect(org.some((u) => u.id === 69)).toBe(true);
    expect(equipo.map((u) => u.id)).not.toContain(69);
    expect(equipo.map((u) => u.id)).toContain(20);
    await expect(service.enviarPlan({ id: 20 }, COMPANY, {
      fecha: FECHA, renglones: [{ id: 'rh', personaId: 69, actividad: 'Revisar expediente' }],
    })).rejects.toThrow('equipo');
  });
  it('lo ya entregado no cuenta como trabajo de ese día', async () => {
    const { service, prisma } = armar() as any;
    prisma.activity.findMany.mockClear();
    await service.equipoParaPlan({ id: 20 }, COMPANY, FECHA);
    const pedido = prisma.activity.findMany.mock.calls.map((c: any[]) => c[0]).find((q: any) => q.where?.estatus?.notIn);
    expect(pedido.where.estatus.notIn).toEqual(['Cancelada', 'Por Validar', 'Finalizada']);
  });
  it('ignora actividadCreadaId enviado por el autor y valida el equipo', async () => {
    const {service}=armar();
    const p=await service.enviarPlan({id:20},COMPANY,{fecha:FECHA,renglones:[{id:'r1',personaId:30,actividad:'Revisar equipo',actividadCreadaId:777}]});
    expect(p.renglones[0].actividadCreadaId).toBeNull();
    await expect(service.enviarPlan({id:20},COMPANY,{fecha:FECHA,renglones:[{personaId:1,actividad:'Revisar equipo'}]})).rejects.toThrow('equipo');
  });
  it('programación simultánea crea una actividad y conserva el vínculo al reenviar', async () => {
    const {service,activities}=armar();
    const p=await service.enviarPlan({id:20},COMPANY,{fecha:FECHA,renglones:[{id:'r1',personaId:30,actividad:'Revisar equipo'}]});
    const r=await Promise.all([service.programarRenglon({id:7},COMPANY,p.id,'r1'),service.programarRenglon({id:7},COMPANY,p.id,'r1')]);
    expect(r.map(x=>x.actividadId)).toEqual([9001,9001]);
    expect(activities.create).toHaveBeenCalledTimes(1);
    expect(activities.publicarActividadCreada).toHaveBeenCalledTimes(1);
    expect(activities.create).toHaveBeenCalledWith(expect.objectContaining({periodoInicio:FECHA,periodoFin:FECHA,fechaInicio:`${FECHA}T09:00:00-06:00`}),COMPANY,expect.objectContaining({tx:expect.anything()}));
    await expect(service.enviarPlan({id:20},COMPANY,{fecha:FECHA,texto:'Intento de sustituir'})).rejects.toThrow('programación');
    await expect(service.devolverPlan({id:7},COMPANY,p.id,'Cambiar')).rejects.toThrow('actividades programadas');
  });
  it('solo el supervisor programa y un plan devuelto no se programa', async () => {
    const {service,activities}=armar();
    const p=await service.enviarPlan({id:20},COMPANY,{fecha:FECHA,renglones:[{id:'r1',personaId:30,actividad:'Revisar equipo'}]});
    await expect(service.programarRenglon({id:20},COMPANY,p.id,'r1')).rejects.toThrow('No puedes');
    await service.devolverPlan({id:7},COMPANY,p.id,'Faltan detalles');
    await expect(service.programarRenglon({id:7},COMPANY,p.id,'r1')).rejects.toThrow('devuelto');
    expect(activities.create).not.toHaveBeenCalled();
  });
  it('conserva la fecha civil exacta en Prisma', async () => {
    const { service, prisma } = armar();
    await service.enviarPlan({ id: 20 }, COMPANY, { fecha: FECHA, texto: 'Plan de mañana' });
    expect(prisma.planDiario.upsert.mock.calls[0][0].create.fecha).toEqual(FECHA_COL);
  });
  it('no permite decidir sobre un plan de otra empresa aunque tenga el mismo supervisor', async () => {
    const { service, planStore } = armar();
    planStore.push({ id: 55, companyId: 8, supervisorId: 7 });
    await expect(service.programarPlan({ id: 7 }, COMPANY, 55)).rejects.toThrow('No encontré');
  });
  it('solo el destinatario del plan decide', async () => {
    const { service } = armar();
    const plan = await service.enviarPlan({ id: 20 }, COMPANY, { fecha: FECHA, texto: 'Plan de mañana' });
    await expect(service.programarPlan({ id: 20 }, COMPANY, plan.id)).rejects.toThrow('Solo el supervisor');
    // Dirección sí decide: con el supervisor de vacaciones nadie podía programar.
    await expect(service.programarPlan({ id: 1 }, COMPANY, plan.id)).rejects.toThrow('Programar todo');
  });
  it('dirección lee el cierre guardado y un coordinador no lo entrega', async () => {
    const { service } = armar();
    await expect(service.entregarCierre({ id: 20 }, COMPANY, { fecha: FECHA })).rejects.toThrow('Solo el supervisor');
    await service.entregarCierre({ id: 7 }, COMPANY, { fecha: FECHA });
    const r = await service.resumenCierre({ id: 1 }, COMPANY, FECHA);
    expect(r.rol).toBe('direccion');
    if(r.rol === 'direccion') expect(r.cierres).toHaveLength(1);
  });
  it('el árbol cíclico termina y no incluye al supervisor', async () => {
    const { service, org } = armar();
    org.find((u) => u.id === 7)!.managerId = 30;
    const r = await service.resumenCierre({ id: 7 }, COMPANY, FECHA);
    if(r.rol !== 'supervisor') throw Error('rol');
    expect(r.personas.map((p) => p.userId)).toEqual(expect.arrayContaining([20,30]));
    expect(r.personas.map((p) => p.userId)).not.toContain(7);
  });
  it('no envía recordatorios en sábado de México aunque UTC ya sea domingo', async () => {
    const { service, notifications } = armar();
    expect(await service.recordarPlanesManana(new Date('2026-11-22T01:00:00Z'))).toBe(0);
    expect(await service.recordarCierreDia(new Date('2026-11-22T01:00:00Z'))).toBe(0);
    expect(notifications.createNotification).not.toHaveBeenCalled();
  });
  it('recuerda el cierre al propio supervisor y respeta empresa y demos', async () => {
    const { service, notifications } = armar();
    await service.recordarCierreDia(new Date('2026-11-17T23:00:00Z'));
    expect(notifications.createNotification).toHaveBeenCalledWith(expect.objectContaining({userId:7,excludeActor:false,companyId:COMPANY}));
  });
  describe('la hora de los recordatorios la pone la empresa (Parámetros › Avisos)', () => {
    // 17-11-2026 es martes. México va 6 horas detrás de UTC.
    const aLas = (hhmm: string) => new Date(`2026-11-17T${hhmm}:00-06:00`);
    const conParametros = (horas: Record<string, string>) => {
      const base = armar();
      const parametros = { texto: jest.fn(async (clave: string) => horas[clave] ?? (clave === 'avisos.plan_hora' ? '17:00' : '18:30')) };
      const service = new SupervisionService(base.prisma, base.notifications as never, base.activities as never, parametros as never);
      return { ...base, service, parametros };
    };

    it('de fábrica: el plan se recuerda a las 17:00 y el cierre a las 18:30, una sola vuelta cada uno', async () => {
      const { service } = armar();
      expect(await service.recordarPlanesManana(aLas('16:55'), { soloALaHora: true })).toBe(0);
      expect(await service.recordarPlanesManana(aLas('17:00'), { soloALaHora: true })).toBeGreaterThan(0);
      expect(await service.recordarPlanesManana(aLas('17:05'), { soloALaHora: true })).toBe(0);
      expect(await service.recordarCierreDia(aLas('18:25'), { soloALaHora: true })).toBe(0);
      expect(await service.recordarCierreDia(aLas('18:30'), { soloALaHora: true })).toBe(1);
      expect(await service.recordarCierreDia(aLas('18:35'), { soloALaHora: true })).toBe(0);
    });

    it('la empresa que mueve el plan a las 16:00 lo recibe a las 16:00 y ya no a las 17:00', async () => {
      const { service, parametros } = conParametros({ 'avisos.plan_hora': '16:00' });
      expect(await service.recordarPlanesManana(aLas('16:00'), { soloALaHora: true })).toBeGreaterThan(0);
      expect(parametros.texto).toHaveBeenCalledWith('avisos.plan_hora', COMPANY);
      expect(await service.recordarPlanesManana(aLas('17:00'), { soloALaHora: true })).toBe(0);
    });

    it('la empresa que mueve el cierre a las 19:10 lo recibe en la vuelta de las 19:10', async () => {
      const { service } = conParametros({ 'avisos.cierre_hora': '19:10' });
      expect(await service.recordarCierreDia(aLas('18:30'), { soloALaHora: true })).toBe(0);
      expect(await service.recordarCierreDia(aLas('19:10'), { soloALaHora: true })).toBe(1);
    });

    it('si Parámetros falla, rigen las horas de fábrica', async () => {
      const base = armar();
      const parametros = { texto: jest.fn(async () => { throw new Error('sin base'); }) };
      const service = new SupervisionService(base.prisma, base.notifications as never, base.activities as never, parametros as never);
      expect(await service.recordarCierreDia(aLas('18:30'), { soloALaHora: true })).toBe(1);
    });

    it('las tareas programadas dan vuelta cada 5 minutos y solo avisan a la hora de cada empresa', async () => {
      const { service } = armar();
      const planes = jest.spyOn(service, 'recordarPlanesManana').mockResolvedValue(0);
      const cierre = jest.spyOn(service, 'recordarCierreDia').mockResolvedValue(0);
      await service.cronRecordarPlanes();
      await service.cronRecordarCierre();
      expect(planes).toHaveBeenCalledWith(expect.any(Date), { soloALaHora: true });
      expect(cierre).toHaveBeenCalledWith(expect.any(Date), { soloALaHora: true });
    });
  });

  it('un usuario fuera de empresa y las cuentas externas no entran', async () => {
    const { service } = armar();
    await expect(service.listarPlanes({id:20}, 999, FECHA)).rejects.toThrow();
    await expect(service.listarPlanes({id:20,isClient:true}, COMPANY, FECHA)).rejects.toThrow();
  });
});

describe('alguien que ya está en otro proyecto ese día', () => {
  const renglon = { id: 'r1', personaId: 30, personaNombre: 'Técnico', actividad: 'Revisión de NVR', proyectoId: 4, proyectoNombre: 'IPADE' };

  it('lo dice y les avisa a los dos responsables', async () => {
    const { service, avisados } = conObra();
    // David lo planea en IPADE, que lleva el supervisor; ya estaba en el de la arquitecta. Él no lleva ninguno.
    const plan = await service.enviarPlan({ id: 20 }, COMPANY, { fecha: FECHA, renglones: [renglon] });
    const a = avisados().filter((n) => /Decide/.test(n.title));
    expect(a.map((n) => n.userId).sort()).toEqual([40, 7].sort());
    expect(a[0].message).toContain('Biblioteca Tlaxcala');
    const vista = await service.listarPlanes({ id: 7 }, COMPANY, FECHA);
    expect(vista.planes[0]!.renglones[0]!.choque).toMatchObject({ proyecto: 'Biblioteca Tlaxcala', resuelto: false, puedoDecidir: true });
    expect(plan.renglones[0]!.mover).toBeNull();
  });

  it('si quien hizo el plan lleva uno de los dos, ya lo decidió; al otro responsable se le avisa al programar', async () => {
    const { service, avisados } = conObra();
    const p = await service.enviarPlan({ id: 20 }, COMPANY, { fecha: FECHA, renglones: [{ ...renglon, proyectoId: 2 }] });
    expect(avisados().some((n) => /Decide/.test(n.title))).toBe(false);
    await service.programarRenglon({ id: 7 }, COMPANY, p.id, 'r1');
    expect(avisados()).toContainEqual(expect.objectContaining({ userId: 40, relatedUrl: '/erp/actividades/500', title: 'Técnico también va a otro proyecto' }));
  });

  it('sin decisión no se programa; la decide su responsable, y puede decir que no', async () => {
    const { service, org, avisados } = conObra();
    // Otro coordinador, que no lleva ningún proyecto, planea a alguien suyo en el de la arquitecta.
    org.push({ ...org[1]!, id: 50, nombre: 'Coordinador B', email: 'b@nexara.com.mx' }, { ...org[2]!, id: 51, nombre: 'Ayudante', email: 'c@nexara.com.mx', managerId: 50 });
    const conOtro = { ...renglon, personaId: 51, personaNombre: 'Ayudante', proyectoId: 2 };
    (await service['prisma'].activity.findMany({} as any)).push({ id: 501, titulo: 'Tubería', projectId: 3, responsableId: 51, periodoInicio: FECHA_COL, periodoFin: FECHA_COL, assignees: [] } as any);
    const p = await service.enviarPlan({ id: 50 }, COMPANY, { fecha: FECHA, renglones: [conOtro] });
    await expect(service.programarRenglon({ id: 7 }, COMPANY, p.id, 'r1')).rejects.toThrow('Solo lo pueden mover David y Arquitecta');
    // Quien no lleva ninguno de los dos no decide.
    await expect(service.decidirMover({ id: 50 }, COMPANY, p.id, 'r1', true)).rejects.toThrow('Solo lo deciden');
    // A la arquitecta le sale por decidir aunque el plan no sea suyo.
    const suya = await service.listarPlanes({ id: 40 }, COMPANY, FECHA);
    expect(suya.porDecidir.map((x) => x.renglon.id)).toEqual(['r1']);
    await service.decidirMover({ id: 40 }, COMPANY, p.id, 'r1', false);
    await expect(service.programarRenglon({ id: 7 }, COMPANY, p.id, 'r1')).rejects.toThrow('se queda en «Biblioteca Tlaxcala»');
    expect(avisados()).toContainEqual(expect.objectContaining({ userId: 50, title: 'Ayudante no se mueve' }));
    // Se equivocó: mientras no se programe lo puede cambiar.
    await service.decidirMover({ id: 40 }, COMPANY, p.id, 'r1', true);
    await expect(service.programarRenglon({ id: 7 }, COMPANY, p.id, 'r1')).resolves.toMatchObject({ yaExistia: false });
  });

  it('cambiar de persona borra la decisión; volver a mandar el mismo renglón la conserva', async () => {
    const { service, planStore } = conObra();
    const p = await service.enviarPlan({ id: 20 }, COMPANY, { fecha: FECHA, renglones: [renglon] });
    await service.decidirMover({ id: 7 }, COMPANY, p.id, 'r1', true);
    // Lo que mande el autor en `mover` no cuenta: lo pone el servidor.
    await service.enviarPlan({ id: 20 }, COMPANY, { fecha: FECHA, renglones: [{ ...renglon, mover: { si: false, porId: 20, por: 'David', en: '' } }] });
    expect(planStore[0].renglonesJson[0].mover).toMatchObject({ si: true, porId: 7 });
    await service.guardarRenglon({ id: 20 }, COMPANY, p.id, { ...renglon, personaId: 20, personaNombre: 'David' });
    expect(planStore[0].renglonesJson[0].mover).toBeNull();
  });

  it('un renglón sin proyecto no choca', async () => {
    const { service } = conObra();
    await service.enviarPlan({ id: 20 }, COMPANY, { fecha: FECHA, renglones: [{ ...renglon, proyectoId: null }] });
    const r = await service.listarPlanes({ id: 7 }, COMPANY, FECHA);
    expect(r.planes[0]!.renglones[0]!.choque).toBeNull();
  });
});

describe('equivocarse tiene remedio', () => {
  const dos = [
    { id: 'r1', personaId: 30, actividad: 'Instalar cámaras', horarioEstimado: '8:30', horarioFin: '15:00' },
    { id: 'r2', personaId: 30, actividad: 'Recoger material' },
  ];

  it('programar un solo renglón no da el plan por programado, y usa la hora del renglón', async () => {
    const { service, activities, planStore } = armar();
    const p = await service.enviarPlan({ id: 20 }, COMPANY, { fecha: FECHA, renglones: dos });
    await service.programarRenglon({ id: 7 }, COMPANY, p.id, 'r1');
    expect(planStore[0].estado).toBe('ENVIADO');
    expect(activities.create).toHaveBeenCalledWith(expect.objectContaining({ fechaInicio: `${FECHA}T08:30:00-06:00`, tiempoEstimadoMin: 390 }), COMPANY, expect.anything());
    await service.programarRenglon({ id: 7 }, COMPANY, p.id, 'r2');
    expect(planStore[0].estado).toBe('PROGRAMADO');
  });

  it('si se cancela la actividad, el renglón se puede volver a programar', async () => {
    const { service, canceladas, activities } = armar();
    const p = await service.enviarPlan({ id: 20 }, COMPANY, { fecha: FECHA, renglones: dos.slice(0, 1) });
    const { actividadId } = await service.programarRenglon({ id: 7 }, COMPANY, p.id, 'r1');
    canceladas.add(actividadId);
    const r = await service.listarPlanes({ id: 7 }, COMPANY, FECHA);
    expect(r.planes[0]).toMatchObject({ estado: 'ENVIADO', acceso: { programar: true } });
    expect(r.planes[0]!.renglones[0]).toMatchObject({ actividadCreadaId: null, seCancelo: true });
    await expect(service.programarRenglon({ id: 7 }, COMPANY, p.id, 'r1')).resolves.toMatchObject({ yaExistia: false });
    expect(activities.create).toHaveBeenCalledTimes(2);
  });

  it('un plan devuelto por error se retoma como llegó', async () => {
    const { service, planStore } = armar();
    const p = await service.enviarPlan({ id: 20 }, COMPANY, { fecha: FECHA, renglones: dos });
    await expect(service.retomarPlan({ id: 7 }, COMPANY, p.id)).rejects.toThrow('no está devuelto');
    await service.devolverPlan({ id: 7 }, COMPANY, p.id, 'Falta la hora');
    await expect(service.retomarPlan({ id: 20 }, COMPANY, p.id)).rejects.toThrow('Solo el supervisor');
    await service.retomarPlan({ id: 7 }, COMPANY, p.id);
    expect(planStore[0]).toMatchObject({ estado: 'ENVIADO', notaSupervisor: null });
    expect(planStore[0].renglonesJson).toHaveLength(2);
  });

  it('agregar, corregir y quitar renglones: quien lo mandó o quien lo programa; lo programado no se toca', async () => {
    const { service, planStore, notifications } = armar();
    const p = await service.enviarPlan({ id: 20 }, COMPANY, { fecha: FECHA, renglones: dos });
    await service.programarRenglon({ id: 7 }, COMPANY, p.id, 'r1');
    await expect(service.guardarRenglon({ id: 20 }, COMPANY, p.id, { ...dos[0], actividad: 'Otra cosa' })).rejects.toThrow('ya está programado');
    await expect(service.guardarRenglon({ id: 30 }, COMPANY, p.id, { actividad: 'No debería' })).rejects.toThrow('Solo quien mandó');
    notifications.createNotification.mockClear();
    await service.guardarRenglon({ id: 20 }, COMPANY, p.id, { id: 'r3', personaId: 30, actividad: 'Cerrar la bodega' });
    expect(notifications.createNotification).toHaveBeenCalledWith(expect.objectContaining({ userId: 7, title: 'Cambió un plan' }));
    await expect(service.quitarRenglon({ id: 7 }, COMPANY, p.id, 'r1')).rejects.toThrow('cancela su actividad');
    await service.quitarRenglon({ id: 7 }, COMPANY, p.id, 'r2');
    expect(planStore[0].renglonesJson.map((r: any) => r.id)).toEqual(['r1', 'r3']);
  });

  it('el cierre entregado se puede corregir y dirección lo sabe', async () => {
    const { service, notifications, cierreStore } = armar();
    await service.entregarCierre({ id: 7 }, COMPANY, { fecha: FECHA, comentario: 'Todo bien' });
    const r = await service.resumenCierre({ id: 7 }, COMPANY, FECHA);
    expect(r).toMatchObject({ puedeEntregar: false, puedeCorregir: true });
    await service.entregarCierre({ id: 7 }, COMPANY, { fecha: FECHA, comentario: 'Faltó un andén' });
    expect(cierreStore).toHaveLength(1);
    expect(notifications.createNotification).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Cierre del día corregido' }));
  });
});

describe('quién ve y hace qué', () => {
  it('dirección ve los planes de todos, los que faltan y puede programar', async () => {
    const { service } = armar();
    const antes = await service.listarPlanes({ id: 1 }, COMPANY, FECHA);
    expect(antes).toMatchObject({ rol: 'supervisor', direccion: true, puedeEnviar: false, seEspera: false });
    expect(antes.faltantes.map((f) => f.id)).toEqual([20]);
    // El que sale en «faltan» es el mismo al que se le reclama.
    expect(await service.listarPlanes({ id: 20 }, COMPANY, FECHA)).toMatchObject({ puedeEnviar: true, seEspera: true });
    const p = await service.enviarPlan({ id: 20 }, COMPANY, { fecha: FECHA, renglones: [{ id: 'r1', personaId: 30, actividad: 'Revisar equipo' }] });
    await expect(service.programarRenglon({ id: 1 }, COMPANY, p.id, 'r1')).resolves.toMatchObject({ yaExistia: false });
  });

  it('un encargado ve cómo cerró su gente, sin entregar; un técnico no', async () => {
    const { service } = armar();
    expect(await service.resumenCierre({ id: 20 }, COMPANY, FECHA)).toMatchObject({ rol: 'supervisor', soloLectura: true, puedeEntregar: false, personas: [{ userId: 30 }] });
    await expect(service.resumenCierre({ id: 30 }, COMPANY, FECHA)).rejects.toThrow('gente a cargo');
  });

  it('dirección ve cómo va el día aunque el cierre no se haya entregado', async () => {
    const { service } = armar();
    const r = await service.resumenCierre({ id: 1 }, COMPANY, FECHA);
    if (r.rol !== 'direccion') throw Error('rol');
    expect(r.pendientes.map((x) => x.supervisor.id)).toEqual([7]);
    await service.entregarCierre({ id: 7 }, COMPANY, { fecha: FECHA });
    const luego = await service.resumenCierre({ id: 1 }, COMPANY, FECHA);
    if (luego.rol !== 'direccion') throw Error('rol');
    expect(luego.pendientes).toEqual([]);
  });

  it('el supervisor anota el plan que le llegó por WhatsApp a nombre de su coordinador, y de nadie más', async () => {
    const { service, planStore, notifications } = armar();
    await service.enviarPlan({ id: 7 }, COMPANY, { fecha: FECHA, autorId: 20, renglones: [{ personaId: 30, actividad: 'Revisar equipo' }] });
    expect(planStore[0]).toMatchObject({ autorId: 20, supervisorId: 7 });
    expect(notifications.createNotification).toHaveBeenCalledWith(expect.objectContaining({ userId: 20, title: 'Anotaron tu plan' }));
    await expect(service.enviarPlan({ id: 20 }, COMPANY, { fecha: FECHA, autorId: 7, texto: 'Plan ajeno' })).rejects.toThrow('quien te lo manda a ti');
  });

  it('recordar: solo a quien le manda el plan, y sin repetir en diez minutos', async () => {
    const { service, avisosPrevios, notifications } = armar();
    await expect(service.recordarPlan({ id: 20 }, COMPANY, { autorId: 7, fecha: FECHA })).rejects.toThrow('Solo puedes');
    expect(await service.recordarPlan({ id: 7 }, COMPANY, { autorId: 20, fecha: FECHA })).toMatchObject({ yaEstaba: false });
    expect(notifications.createNotification).toHaveBeenCalledTimes(1);
    avisosPrevios.push({ userId: 20, createdAt: new Date() });
    expect(await service.recordarPlan({ id: 7 }, COMPANY, { autorId: 20, fecha: FECHA })).toMatchObject({ yaEstaba: true });
    expect(notifications.createNotification).toHaveBeenCalledTimes(1);
    const r = await service.listarPlanes({ id: 7 }, COMPANY, FECHA);
    expect(r.coordinadores).toEqual([expect.objectContaining({ id: 20, estado: 'FALTA', recordadoAt: expect.any(Date) })]);
  });

  it('si el recordatorio no sale, lo dice en vez de darlo por avisado', async () => {
    const { service, notifications } = armar();
    notifications.createNotification.mockRejectedValueOnce(new Error('sin servicio'));
    await expect(service.recordarPlan({ id: 7 }, COMPANY, { autorId: 20, fecha: FECHA })).rejects.toThrow('No le pudimos avisar');
  });

  it('separar en renglones sin IA: una línea, un renglón, con la persona si es una sola', async () => {
    const { service } = armar();
    const r = await service.separarTexto({ id: 7 }, COMPANY, { texto: 'David: revisar NVR en IPADE 9:00\nmañana desde 8:30 recoger material' });
    expect(r.conIa).toBe(false);
    expect(r.renglones).toEqual([
      expect.objectContaining({ personaId: 20, proyectoId: 4, horarioEstimado: '09:00' }),
      expect.objectContaining({ personaId: null, actividad: 'Recoger material', horarioEstimado: '08:30' }),
    ]);
    await expect(service.separarTexto({ id: 30 }, COMPANY, { texto: 'No debería' })).rejects.toThrow('gente a cargo');
  });
});

describe('el supervisor general y RH', () => {
  it('el supervisor general planea a su gente directa y él mismo lo programa, sin mandárselo a dirección', async () => {
    const { service, planStore, notifications } = armar();
    const p = await service.enviarPlan({ id: 7 }, COMPANY, { fecha: FECHA, renglones: [{ id: 'r1', personaId: 20, actividad: 'Visita al sitio' }] });
    expect(planStore[0].supervisorId).toBe(7);
    expect(notifications.createNotification).not.toHaveBeenCalled();
    const r = await service.listarPlanes({ id: 7 }, COMPANY, FECHA);
    expect(r.propios).toEqual([]);
    expect(r.planes[0]).toMatchObject({ id: p.id, acceso: { programar: true, devolver: false } });
    await expect(service.programarRenglon({ id: 7 }, COMPANY, p.id, 'r1')).resolves.toMatchObject({ yaExistia: false });
  });

  it('RH ve los planes y los cierres de todos y programa, pero no saca a nadie de un proyecto', async () => {
    const { service, org } = conObra();
    org.push({ ...org[1]!, id: 60, nombre: 'Personal', email: 'rh@nexara.com.mx', roleKey: ROLES.RH, managerId: 1 });
    const p = await service.enviarPlan({ id: 20 }, COMPANY, { fecha: FECHA, renglones: [{ id: 'r1', personaId: 30, actividad: 'Revisión de NVR', proyectoId: 4 }, { id: 'r2', personaId: 20, actividad: 'Junta de obra' }] });
    const r = await service.listarPlanes({ id: 60 }, COMPANY, FECHA);
    expect(r.planes[0]).toMatchObject({ acceso: { programar: true } });
    expect(r.planes[0]!.renglones[0]!.choque).toMatchObject({ puedoDecidir: false });
    await expect(service.programarRenglon({ id: 60 }, COMPANY, p.id, 'r1')).rejects.toThrow('Solo lo pueden mover');
    await expect(service.programarRenglon({ id: 60 }, COMPANY, p.id, 'r2')).resolves.toMatchObject({ yaExistia: false });
    expect(await service.resumenCierre({ id: 60 }, COMPANY, FECHA)).toMatchObject({ rol: 'direccion' });
    await expect(service.entregarCierre({ id: 60 }, COMPANY, { fecha: FECHA })).rejects.toThrow();
  });
});

describe('cuándo cuenta la falta', () => {
  const horario = { entrada: '09:00', graciaMin: 15 };
  // 24-12-2026 en México (UTC-6).
  const alas = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 24, h + 6, m));

  it('hoy, hasta que pasa la hora de entrada con su tolerancia', () => {
    expect(yaDebiaLlegar('2026-12-24', horario, alas(4, 31))).toBe(false);
    expect(yaDebiaLlegar('2026-12-24', horario, alas(9, 15))).toBe(false);
    expect(yaDebiaLlegar('2026-12-24', horario, alas(9, 16))).toBe(true);
  });

  it('un día que ya pasó sí; uno que no llega, no', () => {
    expect(yaDebiaLlegar('2026-12-23', horario, alas(4))).toBe(true);
    expect(yaDebiaLlegar('2026-12-25', horario, alas(20))).toBe(false);
  });
});
