import { ForbiddenException } from '@nestjs/common';
import { JORNADA_OFICINA } from '../activities/tiempo-entrega.js';
import { FormatosActividadService, type AplicarFormato } from './formatos-actividad.service.js';
import { OLD_SEEDS, formatosIniciales } from './receta-formato.js';

const DAVID = { id: 2, roleKey: 'coord_operaciones', email: 'd@x', departmentId: 1, nombre: 'David', permissions: [] } as any;
const TECNICO = { id: 9, roleKey: 'ing_campo', email: 't@x', departmentId: 1, permissions: [] } as any;

const receta = formatosIniciales()[0].receta;
const formato = { id: 7, companyId: 1, nombre: 'Instalación de cámaras completa', descripcion: 'Del levantamiento a la entrega', version: 3, usos: 2, receta, archivadoAt: null };

function armar(opts: { previa?: { actividades: number[] } | null; falla?: string; filas?: any[]; clienteOk?: boolean; deProyecto?: boolean } = {}) {
  let n = 100;
  // El catálogo de la empresa en la base: `create` agrega y `findMany` respeta `archivadoAt: null`.
  const filas: any[] = opts.filas ?? [formato];
  const prisma: any = {
    formatoActividad: {
      create: jest.fn(async ({ data }: any) => {
        const nueva = { id: 500 + filas.length, usos: 0, version: 1, archivadoAt: null, ...data };
        filas.push(nueva);
        return nueva;
      }),
      findMany: jest.fn(async ({ where }: any = {}) => filas.filter((f) => !('archivadoAt' in (where ?? {})) || f.archivadoAt == null)),
      findFirst: jest.fn(async () => formato),
      update: jest.fn(async ({ data }: any) => ({ ...formato, ...data })),
    },
    formatoAplicacion: {
      findUnique: jest.fn(async () => opts.previa ?? null),
      create: jest.fn(async ({ data }: any) => ({ id: 50, ...data })),
      update: jest.fn(async () => ({})),
    },
    serviceClient: { findFirst: jest.fn(async () => (opts.clienteOk === false ? null : { id: 3, name: 'Hotel Centro', servicioCliente: opts.deProyecto ? null : { archivadoEn: null }, salesClients: [], operationalProjects: opts.deProyecto ? [{ id: 4, status: 'ACTIVE' }] : [] })) },
    operationalProject: { findFirst: jest.fn(async () => ({ clientId: 33 })) },
    user: { count: jest.fn(async ({ where }: any) => where.id.in.length) },
    activity: {
      findMany: jest.fn(async ({ where }: any) => where.id.in.map((id: number) => ({ id, anNumber: `AN-${id}`, titulo: 't' }))),
      findFirst: jest.fn(async () => null),
    },
  };
  const activities = {
    create: jest.fn(async (dto: any) => {
      if (opts.falla && dto.titulo === opts.falla) throw new Error('Falló esa');
      n += 1;
      return { id: n };
    }),
  };
  const team = { addMember: jest.fn(async () => ({})) };
  const campos = { definirCampos: jest.fn(async () => ({})) };
  const herramientas = { definirRequisitos: jest.fn(async () => ({})) };
  const tiempos = { jornada: jest.fn(async () => JORNADA_OFICINA) };
  const notifications = { createNotification: jest.fn(async () => ({})) };
  const users = {
    listAssignmentRoster: jest.fn(async () => [
      { id: 2, email: 'd@x', managerId: null, departmentId: 1, roleKey: 'coord_operaciones' },
      { id: 10, email: 'a@x', managerId: 2, departmentId: 1, roleKey: 'ing_campo' },
      { id: 11, email: 'b@x', managerId: 2, departmentId: 1, roleKey: 'ing_campo' },
    ]),
    findOne: jest.fn(async (id: number) => ({ id, email: `${id}@x`, managerId: 2, departmentId: 1, roleKey: 'ing_campo' })),
  };
  const service = new FormatosActividadService(
    prisma,
    activities as never,
    team as never,
    campos as never,
    herramientas as never,
    tiempos as never,
    notifications as never,
    users as never,
  );
  return { service, prisma, activities, team, campos, herramientas, notifications, users };
}

const aplicar = (extra: Partial<AplicarFormato> = {}): AplicarFormato => ({
  clave: 'abc',
  responsableId: 10,
  equipoIds: [11],
  fecha: '2026-11-10',
  hora: '10:00',
  clientId: 3,
  sucursal: 'Angelópolis',
  renglones: receta.renglones.map((r) => ({ ...r, minutos: r.minutosBase + r.minutosPorUnidad * 4 })),
  ...extra,
});

describe('quién puede', () => {
  it('quien no asigna a otros no entra al catálogo', async () => {
    const { service } = armar();
    await expect(service.listar(TECNICO, 1)).rejects.toThrow(ForbiddenException);
    await expect(service.aplicar(7, aplicar(), TECNICO, 1)).rejects.toThrow(ForbiddenException);
  });
  it('sin empresa, nada', async () => {
    const { service } = armar();
    await expect(service.listar(DAVID, null)).rejects.toThrow(ForbiddenException);
  });
});

describe('catálogo', () => {
  const NOMBRES_NUEVOS = formatosIniciales().map((f) => f.nombre);
  const viejas = () =>
    OLD_SEEDS.map((s, i) => ({
      id: 20 + i,
      companyId: 1,
      nombre: s.nombre,
      descripcion: s.descripcion,
      // Tal como las sembraba la versión anterior: receta cruda.
      receta: JSON.parse(JSON.stringify(s.receta)),
      usos: 0,
      version: 1,
      archivadoAt: null,
    }));

  it('la primera vez deja los cinco atajos nuevos', async () => {
    const { service, prisma } = armar({ filas: [] });
    const lista = await service.listar(DAVID, 1);
    expect(prisma.formatoActividad.create).toHaveBeenCalledTimes(5);
    expect(lista.map((f: any) => f.nombre).sort()).toEqual([...NOMBRES_NUEVOS].sort());
    expect(lista.every((f: any) => f.receta.renglones.length > 0)).toBe(true);
  });
  it('si ya tiene uno suyo, no siembra', async () => {
    const { service, prisma } = armar({ filas: [formato] });
    const lista = await service.listar(DAVID, 1);
    expect(prisma.formatoActividad.create).not.toHaveBeenCalled();
    expect(lista).toHaveLength(1);
  });
  it('las tres semillas de antes, intactas, se esconden y se siembran los cinco nuevos sin borrar nada', async () => {
    const { service, prisma } = armar({ filas: viejas() });
    const lista = await service.listar(DAVID, 1);
    expect(lista.map((f: any) => f.nombre).sort()).toEqual([...NOMBRES_NUEVOS].sort());
    expect(prisma.formatoActividad.create).toHaveBeenCalledTimes(5);
    // Nada se borra ni se edita: las viejas siguen en la base.
    expect(prisma.formatoActividad.update).not.toHaveBeenCalled();
    expect(prisma.formatoActividad.delete).toBeUndefined();
  });
  it('listar dos veces no duplica los nuevos', async () => {
    const { service, prisma } = armar({ filas: viejas() });
    await service.listar(DAVID, 1);
    const otra = await service.listar(DAVID, 1);
    expect(prisma.formatoActividad.create).toHaveBeenCalledTimes(5);
    expect(otra).toHaveLength(5);
  });
  it('una semilla vieja que se usó o se editó sigue a la vista y no se siembra nada', async () => {
    const usada = { ...viejas()[0], usos: 4 };
    const editada = viejas()[1];
    editada.receta.renglones[0].minutosBase += 15;
    const { service, prisma } = armar({ filas: [usada, editada, viejas()[2]] });
    const lista = await service.listar(DAVID, 1);
    expect(lista.map((f: any) => f.nombre).sort()).toEqual(['Instalación CCTV', 'Sucursal de restaurante']);
    expect(prisma.formatoActividad.create).not.toHaveBeenCalled();
  });
  it('si ya existe uno nuevo (aunque esté archivado) no se vuelve a crear por nombre', async () => {
    const archivado = { ...formato, id: 31, nombre: 'Correctivo urgente', archivadoAt: new Date() };
    const { service, prisma } = armar({ filas: [...viejas(), archivado] });
    await service.listar(DAVID, 1);
    const creados = prisma.formatoActividad.create.mock.calls.map((c: any) => c[0].data.nombre);
    expect(creados).toHaveLength(4);
    expect(creados).not.toContain('Correctivo urgente');
  });
  it('lo que se siembra lleva el tipo y el sistema de cada renglón', async () => {
    const { service, prisma } = armar({ filas: [] });
    await service.listar(DAVID, 1);
    const cctv = prisma.formatoActividad.create.mock.calls.map((c: any) => c[0].data).find((d: any) => d.nombre === 'Instalación de cámaras completa');
    expect(cctv.receta.renglones[1]).toMatchObject({ tipoClave: 'proyectos.cableado', sistema: 'Cámaras (CCTV)', tipo: 'Cableado y canalización' });
  });
  it('editar sube la versión', async () => {
    const { service, prisma } = armar();
    await service.editar(7, { nombre: 'Otro', receta }, DAVID, 1);
    expect(prisma.formatoActividad.update.mock.calls[0][0].data).toMatchObject({ nombre: 'Otro', version: { increment: 1 } });
  });
  it('archivar no borra', async () => {
    const { service, prisma } = armar();
    await service.archivar(7, DAVID, 1);
    expect(prisma.formatoActividad.update.mock.calls[0][0].data.archivadoAt).toBeInstanceOf(Date);
  });
});

describe('aplicar', () => {
  it('crea todo el paquete, con cliente y sucursal, sin un aviso por renglón', async () => {
    const { service, activities, team, campos, notifications } = armar();
    const r = await service.aplicar(7, aplicar(), DAVID, 1);
    expect(activities.create).toHaveBeenCalledTimes(6);
    for (const c of activities.create.mock.calls) {
      expect(c[0]).toMatchObject({ clientId: 3, branchName: 'Angelópolis', responsableId: 10, creadoPorId: 2, assignmentCharge: 'ejecucion' });
      expect(c[2]).toEqual({ sinAviso: true });
    }
    expect(team.addMember).toHaveBeenCalledTimes(6);
    expect(campos.definirCampos).toHaveBeenCalledTimes(6);
    expect(notifications.createNotification).toHaveBeenCalledTimes(2);
    expect(notifications.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 10, type: 'ACTIVITY_ASSIGNED', title: 'Te asignaron 6 actividades de «Instalación de cámaras completa»' }),
    );
    expect(r.actividades).toHaveLength(6);
    expect(r.fallidas).toEqual([]);
  });

  it('lleva su estándar para no gastar una lectura de IA por renglón', async () => {
    const { service, activities } = armar();
    await service.aplicar(7, aplicar(), DAVID, 1);
    const dto = activities.create.mock.calls[2][0] as any;
    expect(dto).toMatchObject({ titulo: 'Instalación de cámaras', tiempoEstimadoMin: 210, tiempoEstandarMin: 210, ticketTypeCustom: 'Instalación', coreKind: 'tarea' });
    expect(dto.estandarDesglose[0].concepto).toContain('Instalación de cámaras completa');
    // Una detrás de otra: el levantamiento (30 min) y el cableado caben antes de la comida; la instalación termina a la
    // salida (18:00) y la configuración, que ya no empieza ese día, arranca a la entrada del siguiente.
    expect(dto.fechaInicio).toBe('2026-11-10T19:30:00.000Z');
    expect(dto.fechaEntregaEsperada).toBe('2026-11-11T00:00:00.000Z');
    expect(dto.periodoInicio).toBeUndefined();
    const primera = activities.create.mock.calls[0][0] as any;
    expect(primera.fechaEntregaEsperada).toBe('2026-11-10T16:30:00.000Z');
    expect(primera.periodoFin).toBeUndefined();
    const config = activities.create.mock.calls[3][0] as any;
    expect(config).toMatchObject({ fechaInicio: '2026-11-11T16:00:00.000Z', tiempoEstimadoMin: 55 });
  });

  it('lo editado en pantalla manda sobre la receta', async () => {
    const { service, activities } = armar();
    await service.aplicar(7, aplicar({ renglones: [{ titulo: 'Solo esta', minutos: 90 }] }), DAVID, 1);
    expect(activities.create).toHaveBeenCalledTimes(1);
    expect(activities.create.mock.calls[0][0]).toMatchObject({ titulo: 'Solo esta', tiempoEstimadoMin: 90 });
  });

  it('una tarea sin tipo y un comercial llevan lo mismo que el formulario', async () => {
    const { service, activities } = armar();
    await service.aplicar(
      7,
      aplicar({
        renglones: [
          { titulo: 'Sin tipo', minutos: 30 },
          { titulo: 'Visita', coreKind: 'comercial', minutos: 30 },
          { titulo: 'Soporte', coreKind: 'servicio', minutos: 30 },
        ],
      }),
      DAVID,
      1,
    );
    const [tarea, comercial, servicio] = activities.create.mock.calls.map((c) => c[0] as any);
    expect(tarea).toMatchObject({ ticketType: 'OTRO', ticketTypeCustom: 'Otra tarea', activityType: 'INTERNAL' });
    expect(comercial).toMatchObject({ ticketType: 'OTRO', ticketTypeCustom: 'COMERCIAL' });
    expect(servicio).toMatchObject({ ticketType: 'CORRECTIVO' });
    expect(servicio.ticketTypeCustom).toBeUndefined();
  });

  it('cada actividad nace en su tipo y con su sistema (20-12)', async () => {
    const { service, activities } = armar();
    await service.aplicar(7, aplicar({ clientId: null, projectId: 4 }), DAVID, 1);
    const claves = activities.create.mock.calls.map((c) => (c[0] as any).tipoClave);
    expect(claves).toEqual([
      'proyectos.levantamiento',
      'proyectos.cableado',
      'proyectos.instalacion',
      'proyectos.configuracion',
      'proyectos.pruebas',
      'proyectos.cierre',
    ]);
    for (const c of activities.create.mock.calls) expect((c[0] as any).sistema).toBe('Cámaras (CCTV)');
    expect((activities.create.mock.calls[3][0] as any).ticketTypeCustom).toBe('Configuración y soporte remoto');
  });

  it('un renglón sin tipo ni sistema (formato propio de antes) no manda llaves vacías', async () => {
    const { service, activities } = armar();
    await service.aplicar(7, aplicar({ renglones: [{ titulo: 'Solo esta', minutos: 30 }] }), DAVID, 1);
    const dto = activities.create.mock.calls[0][0] as any;
    expect('tipoClave' in dto).toBe(false);
    expect('sistema' in dto).toBe(false);
  });

  it('un renglón de servicio sale como lo que es: preventivo o emergencia (urgente, prioridad alta)', async () => {
    const { service, activities } = armar();
    const [, , preventivo, correctivo] = formatosIniciales();
    await service.aplicar(
      7,
      aplicar({
        renglones: [
          { ...preventivo.receta.renglones[0], minutos: 110 },
          { ...correctivo.receta.renglones[0], minutos: 120 },
          { titulo: 'Sin tipo', coreKind: 'servicio', minutos: 30 },
        ],
      }),
      DAVID,
      1,
    );
    const [prev, urgente, sinTipo] = activities.create.mock.calls.map((c) => c[0] as any);
    expect(prev).toMatchObject({ ticketType: 'PREVENTIVO', prioridad: 'MEDIA', tipoClave: 'servicios.preventivo' });
    expect(urgente).toMatchObject({ ticketType: 'EMERGENCIA', prioridad: 'ALTA', tipoClave: 'servicios.emergencia' });
    expect(sinTipo).toMatchObject({ ticketType: 'CORRECTIVO', prioridad: 'MEDIA' });
  });

  it('un servicio con el cliente de un proyecto se rechaza antes de crear nada; con su proyecto sí va (22-12-2026)', async () => {
    const [, , preventivo] = formatosIniciales();
    const renglones = [{ titulo: 'Revisar', minutos: 30 }, { ...preventivo.receta.renglones[0], minutos: 110 }];
    const { service, prisma, activities } = armar({ deProyecto: true });
    await expect(service.aplicar(7, aplicar({ renglones }), DAVID, 1)).rejects.toThrow('«Hotel Centro» no está en Servicios: es cliente de Proyectos.');
    expect(prisma.formatoAplicacion.create).not.toHaveBeenCalled();
    expect(activities.create).not.toHaveBeenCalled();
    await service.aplicar(7, aplicar({ renglones, projectId: 4 }), DAVID, 1);
    expect(activities.create).toHaveBeenCalledTimes(2);
  });

  it('con proyecto, el cliente es el del proyecto', async () => {
    const { service, activities } = armar();
    await service.aplicar(7, aplicar({ clientId: null, projectId: 4 }), DAVID, 1);
    expect(activities.create.mock.calls[0][0]).toMatchObject({ projectId: 4, clientId: 33, activityType: 'CLIENT' });
  });

  it('dos toques no crean dos paquetes', async () => {
    const { service, activities } = armar({ previa: { actividades: [101, 102] } });
    const r = await service.aplicar(7, aplicar(), DAVID, 1);
    expect(activities.create).not.toHaveBeenCalled();
    expect(r.actividades.map((a: any) => a.id)).toEqual([101, 102]);
  });

  it('si dos peticiones chocan, la segunda no crea nada', async () => {
    const { service, prisma, activities } = armar();
    prisma.formatoAplicacion.create.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 'P2002' }));
    prisma.formatoAplicacion.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ actividades: [] });
    await service.aplicar(7, aplicar(), DAVID, 1);
    expect(activities.create).not.toHaveBeenCalled();
  });

  it('si una falla, las demás quedan y dice cuál', async () => {
    const { service } = armar({ falla: 'Instalación de cámaras' });
    const r = await service.aplicar(7, aplicar(), DAVID, 1);
    expect(r.actividades).toHaveLength(5);
    expect(r.fallidas).toEqual([{ titulo: 'Instalación de cámaras', motivo: 'Falló esa' }]);
  });

  it('todo se revisa antes de crear la primera', async () => {
    const { service, activities } = armar();
    await expect(service.aplicar(7, aplicar({ clientId: null, renglones: [{ titulo: 'x', coreKind: 'servicio', minutos: 10 }] }), DAVID, 1)).rejects.toThrow('Elige el cliente');
    await expect(service.aplicar(7, aplicar({ fecha: 'mañana' }), DAVID, 1)).rejects.toThrow('Elige el día');
    await expect(service.aplicar(7, aplicar({ renglones: [] }), DAVID, 1)).rejects.toThrow('al menos una actividad');
    expect(activities.create).not.toHaveBeenCalled();
  });

  it('un cliente de otra empresa no pasa', async () => {
    const { service, activities } = armar({ clienteOk: false });
    await expect(service.aplicar(7, aplicar(), DAVID, 1)).rejects.toThrow('no es de esta empresa');
    expect(activities.create).not.toHaveBeenCalled();
  });

  it('no deja asignar a quien no puede: la misma regla del alta', async () => {
    const { service, users, activities } = armar();
    users.findOne.mockResolvedValueOnce({ id: 77, email: 'x@x', managerId: 999, departmentId: 8, roleKey: 'ing_campo' });
    await expect(
      service.aplicar(7, aplicar({ responsableId: 77, equipoIds: [] }), { ...DAVID, roleKey: 'enc_soporte' }, 1),
    ).rejects.toThrow(ForbiddenException);
    expect(activities.create).not.toHaveBeenCalled();
  });
});
