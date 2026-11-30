import { Logger } from '@nestjs/common';
import { ActivitiesService } from '../activities/activities.service';
import { ProyectosProfesionalService } from '../projects/proyectos-profesional.service';
import { VehiclesService } from '../vehicles/vehicles.service';
import { PERMISSIONS } from '../common/permissions';
import { conBaseDesechable } from '../common/piloto/base-desechable';
import { reiniciarCachePiloto } from '../common/piloto/interruptor-piloto';
import { runWithTenantAsync } from '../common/tenant/tenant-context';
import { DESPLAZAMIENTO_ID_TABLA } from '../common/expediente/expediente';
import { ExpedienteService } from '../common/expediente/expediente.service';
import { PrismaService } from '../prisma/prisma.service.js';
import { DeshacerHistorialService, type PeticionDeshacerEntrada } from './deshacer-historial.service';

/**
 * «Deshacer desde el historial» contra Postgres de verdad, por el `PrismaService` de producción (aislamiento por
 * empresa, bitácora y tiempo real activos) y con los servicios REALES de actividad, proyecto y vehículo. Se salta sin
 * `NEXARA_PRUEBAS_URL` (ver `common/piloto/base-desechable.ts`):
 *
 *   NEXARA_PRUEBAS_URL=postgresql://postgres@127.0.0.1:PUERTO/nexara_molde npx jest --runInBand src/deshacer/deshacer-historial.pg
 *
 * La base molde debe tener TODAS las migraciones (incluida `20261129190500_piloto_tablas_bloque_a`).
 */

type Fila = Record<string, any>;

conBaseDesechable('deshacer desde el historial (piloto.historial_deshacer) contra Postgres real', (base) => {
  const abiertos: PrismaService[] = [];
  let urlPrevia: string | undefined;

  beforeEach(() => {
    reiniciarCachePiloto();
    delete process.env['EXPEDIENTE'];
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    urlPrevia = process.env['DATABASE_URL'];
  });
  afterEach(async () => {
    while (abiertos.length) await abiertos.pop()!.onModuleDestroy();
    if (urlPrevia === undefined) delete process.env['DATABASE_URL'];
    else process.env['DATABASE_URL'] = urlPrevia;
    jest.restoreAllMocks();
  });

  /** Un `PrismaService` de producción contra la copia de esta prueba (Prisma lee `DATABASE_URL` en la primera consulta). */
  const abrirReal = () => {
    process.env['DATABASE_URL'] = base.url;
    const real = new PrismaService({ emit: jest.fn(), emitToCompany: jest.fn() } as never);
    abiertos.push(real);
    return real;
  };

  async function sembrar() {
    const p = base.prisma;
    const e1 = await p.companyProfile.create({ data: { legalName: 'Empresa Uno', rfc: 'AAA010101AAA' } });
    const e2 = await p.companyProfile.create({ data: { legalName: 'Empresa Dos', rfc: 'BBB010101BBB' } });
    const rol = await p.role.create({ data: { nombre: 'Rol de prueba' } });
    const dep = await p.department.create({ data: { nombre: 'General', companyId: e1.id } });
    const persona = (nombre: string, email: string, managerId?: number) =>
      p.user.create({ data: { nombre, email, passwordHash: 'no-es-una-contrasena', roleId: rol.id, roleKey: 'COLABORADOR', departmentId: dep.id, ...(managerId ? { managerId } : {}) } });
    const christian = await persona('Christian Dirección', 'christian@prueba-deshacer.mx');
    const luis = await persona('Luis García', 'luis@prueba-deshacer.mx', christian.id);
    const ana = await persona('Ana Pérez', 'ana@prueba-deshacer.mx', luis.id);
    const marco = await persona('Marco Rosales', 'marco@prueba-deshacer.mx', luis.id);
    for (const u of [christian, luis, ana, marco]) await p.userCompany.create({ data: { userId: u.id, companyId: e1.id } });
    const cliente = await p.serviceClient.create({ data: { name: 'Cliente Uno', companyId: e1.id } });

    const actividad = (n: number, companyId: number) =>
      p.activity.create({
        data: {
          anNumber: `AN-000${n}`,
          titulo: `Actividad ${n}`,
          prioridad: 'MEDIA',
          creadoPorId: ana.id,
          responsableId: ana.id,
          companyId,
          // Como en producción (734 de 735 actividades recientes traen inicio): el inicio y la entrega del mismo día
          // (15:00Z y 23:00Z son las 09:00 y las 17:00 de México). Sin inicio, la regla de «un solo día» no se ejercita.
          fechaInicio: new Date('2026-12-02T15:00:00.000Z'),
          fechaMaxima: new Date('2026-12-02T23:00:00.000Z'),
          fechaEntregaEsperada: new Date('2026-12-02T23:00:00.000Z'),
        },
      });
    const a1 = await actividad(1, e1.id);
    const aOtra = await actividad(2, e2.id);
    const proyecto = await p.operationalProject.create({
      data: { title: 'Bodega norte', vendorId: luis.id, clientId: cliente.id, companyId: e1.id, responsableId: ana.id, siteCount: 2, startDate: new Date('2026-12-01T00:00:00.000Z'), endDate: new Date('2026-12-15T00:00:00.000Z') },
    });
    const vehiculo = await p.vehicleAsset.create({ data: { nombre: 'Hilux', placas: 'ABC-123', companyId: e1.id } });

    const permisosActividad = [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE];
    const sesion = (u: { id: number; nombre: string; email: string }, permisos: string[] = permisosActividad) => ({ id: u.id, nombre: u.nombre, email: u.email, permissions: permisos });
    return {
      e1, e2, christian, luis, ana, marco, cliente, a1, aOtra, proyecto, vehiculo,
      sesionAna: sesion(ana),
      sesionLuis: sesion(luis),
      sesionChristian: sesion(christian),
      sesionMarco: sesion(marco),
      sesionAnaProyecto: sesion(ana, [...permisosActividad, PERMISSIONS.CONSOLE_ACCESS]),
      sesionAnaVehiculo: sesion(ana, [PERMISSIONS.VEHICLES_VIEW, PERMISSIONS.VEHICLES_INVENTORY]),
      plataforma: { id: 99999, nombre: 'Plataforma', email: 'plataforma@prueba-deshacer.mx', isSuperAdmin: true, permissions: [] as string[] },
    };
  }

  const poner = async (clave: string, valor: string | null) => {
    await base.prisma.systemSetting.deleteMany({ where: { key: clave } });
    if (valor !== null) await base.prisma.systemSetting.create({ data: { key: clave, value: valor, category: 'piloto' } });
    reiniciarCachePiloto();
  };
  const prender = async (opciones: { tabla?: string | null } = {}) => {
    await poner('piloto.historial_deshacer', 'activo');
    await poner('piloto.historial_tabla', opciones.tabla ?? null);
  };
  const enEmpresa = <T>(companyId: number, userId: number, fn: () => Promise<T>) => runWithTenantAsync({ companyId, userId }, fn);
  const exp = () => base.prisma.auditLog.findMany({ where: { action: 'EXP' }, orderBy: { id: 'asc' } });
  const tabla = () => base.prisma.historialRegistro.findMany({ orderBy: { id: 'asc' } });
  const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

  /** El mundo con los servicios REALES. `real` es el pool de la API; `otro` sirve para simular un segundo contenedor. */
  function montar(real: PrismaService) {
    const expediente = new ExpedienteService(real as never);
    const avisos = { notifyActivityCancelled: jest.fn(), notifyActivityStarted: jest.fn(), notifyActivityMarkedFinished: jest.fn() };
    const actividades = new ActivitiesService(real as never, avisos as never, { publishEntityLifecycle: jest.fn() } as never, undefined, undefined, undefined, undefined, expediente, undefined);
    const proyectos = new ProyectosProfesionalService(real as never, undefined, expediente, undefined);
    const vehiculos = new VehiclesService(real as never, avisos as never, undefined, expediente, undefined);
    const modulos = {
      get: (clase: unknown) => (clase === ActivitiesService ? actividades : clase === ProyectosProfesionalService ? proyectos : clase === VehiclesService ? vehiculos : null),
    };
    const deshacer = new DeshacerHistorialService(real as never, expediente, modulos as never);
    const pedir = (empresa: number, p: Partial<PeticionDeshacerEntrada> & { entradaId: number; user: Fila }) =>
      enEmpresa(empresa, p.user['id'], () => deshacer.deshacer({ tipo: 'Activity', registroId: 1, companyId: empresa, ...p, user: p.user as never }));
    return { expediente, actividades, proyectos, vehiculos, deshacer, pedir };
  }

  /** El historial de un registro, esperando a que las anotaciones sin espera (`void registrar`) terminen. */
  async function entradas(mundo: ReturnType<typeof montar>, empresa: number, tipo: string, id: number, cuantas: number) {
    for (let intento = 0; intento < 100; intento++) {
      const { entradas } = await enEmpresa(empresa, 1, () => mundo.expediente.historial(tipo, id, empresa, 100));
      if (entradas.length >= cuantas) return entradas;
      await espera(25);
    }
    throw new Error(`el historial de ${tipo} ${id} no llegó a ${cuantas} entradas`);
  }
  const unMinutoDespues = (iso: string) => new Date(new Date(iso).getTime() + 5_000);
  /** Un día de entre semana a `n` días de hoy (AAAA-MM-DD): mover una actividad de día no puede depender de una fecha fija (la edición real rechaza un inicio de hace más de un día). */
  const diaHabil = (n: number): string => {
    const d = new Date(Date.now() + n * 86_400_000);
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  };
  const inicioDe = (dia: string) => `${dia}T15:00:00.000Z`; // 09:00 de México
  const entregaDe = (dia: string) => `${dia}T23:00:00.000Z`; // 17:00 de México

  it('APAGADO (sin fila): 404 y no se toca nada de la base', async () => {
    const s = await sembrar();
    const real = abrirReal();
    const m = montar(real);
    await enEmpresa(s.e1.id, s.ana.id, () => m.actividades.update(s.a1.id, { titulo: 'Nuevo título' } as never, { id: s.ana.id, nombre: 'Ana Pérez', email: s.ana.email }, s.e1.id));
    const [primera] = await entradas(m, s.e1.id, 'Activity', s.a1.id, 1);
    const filasAntes = await base.prisma.auditLog.count();

    await expect(m.pedir(s.e1.id, { registroId: s.a1.id, entradaId: primera!.id, user: s.sesionAna })).rejects.toMatchObject({ status: 404 });

    expect(await base.prisma.auditLog.count()).toBe(filasAntes);
    expect((await base.prisma.activity.findUnique({ where: { id: s.a1.id } }))!.titulo).toBe('Nuevo título');
  });

  it('ACTIVO en audit_logs: Ana deshace su cambio por el servicio REAL de la actividad; una entrada con el vínculo; un segundo toque no escribe', async () => {
    const s = await sembrar();
    await prender();
    const m = montar(abrirReal());
    await enEmpresa(s.e1.id, s.ana.id, () => m.actividades.update(s.a1.id, { titulo: 'Título nuevo', prioridad: 'ALTA' } as never, { id: s.ana.id, nombre: 'Ana Pérez', email: s.ana.email }, s.e1.id));
    const [cambio] = await entradas(m, s.e1.id, 'Activity', s.a1.id, 1);
    expect(cambio!.campos.map((c) => c.campo).sort()).toEqual(['prioridad', 'titulo']);

    const r = await m.pedir(s.e1.id, { registroId: s.a1.id, entradaId: cambio!.id, user: s.sesionAna, motivo: 'Me equivoqué', ahora: unMinutoDespues(cambio!.at) });

    expect(r).toMatchObject({ ok: true, yaDeshecha: false, como: 'a_tiempo' });
    expect(r.campos.sort()).toEqual(['prioridad', 'titulo']);
    const fila = (await base.prisma.activity.findUnique({ where: { id: s.a1.id } }))!;
    expect(fila).toMatchObject({ titulo: 'Actividad 1', prioridad: 'MEDIA' });

    const filas = await exp();
    expect(filas).toHaveLength(2);
    expect(r.deshechaPorId).toBe(filas[1]!.id);
    expect(filas[1]).toMatchObject({ userId: s.ana.id, entityType: 'Activity', entityId: s.a1.id, companyId: s.e1.id });
    expect(filas[1]!.changes).toMatchObject({ v: 1, clase: 'cambio', nota: 'Me equivoqué', revierteId: cambio!.id, campos: { titulo: { antes: 'Título nuevo', despues: 'Actividad 1' } } });

    const contrato = await enEmpresa(s.e1.id, s.ana.id, () => m.expediente.consultar('Activity', s.a1.id, s.e1.id, { id: s.ana.id, permissions: [PERMISSIONS.ACTIVITIES_VIEW] }));
    expect(contrato.entradas[0]).toMatchObject({ id: filas[1]!.id, deshaceId: filas[0]!.id, titulo: 'deshizo un cambio', nota: 'Me equivoqué' });
    expect(contrato.entradas[1]).toMatchObject({ id: filas[0]!.id, deshechaPorId: filas[1]!.id });

    // Segundo toque: lo mismo, sin escribir.
    const otra = await m.pedir(s.e1.id, { registroId: s.a1.id, entradaId: cambio!.id, user: s.sesionAna, ahora: new Date(Date.now() + 3_600_000) });
    expect(otra).toMatchObject({ yaDeshecha: true, deshechaPorId: filas[1]!.id });
    expect(await exp()).toHaveLength(2);
  });

  it('ACTIVO en la tabla propia: el vínculo va en la columna revierteId y la bitácora no se toca', async () => {
    const s = await sembrar();
    await prender({ tabla: 'activo' });
    const m = montar(abrirReal());
    await enEmpresa(s.e1.id, s.ana.id, () => m.actividades.update(s.a1.id, { titulo: 'Título nuevo' } as never, { id: s.ana.id, nombre: 'Ana Pérez', email: s.ana.email }, s.e1.id));
    const [cambio] = await entradas(m, s.e1.id, 'Activity', s.a1.id, 1);
    expect(cambio!.id).toBeGreaterThan(DESPLAZAMIENTO_ID_TABLA);

    const r = await m.pedir(s.e1.id, { registroId: s.a1.id, entradaId: cambio!.id, user: s.sesionAna, ahora: unMinutoDespues(cambio!.at) });

    expect(r.ok).toBe(true);
    const filas = await tabla();
    expect(filas).toHaveLength(2);
    expect(filas[1]).toMatchObject({ revierteId: filas[0]!.id, autorId: s.ana.id, clase: 'cambio' });
    expect(filas[0]!.revierteId).toBeNull();
    expect(r.deshechaPorId).toBe(DESPLAZAMIENTO_ID_TABLA + filas[1]!.id);
    expect(await exp()).toHaveLength(0);
    const contrato = await enEmpresa(s.e1.id, s.ana.id, () => m.expediente.consultar('Activity', s.a1.id, s.e1.id, { id: s.ana.id, permissions: [PERMISSIONS.ACTIVITIES_VIEW] }));
    expect(contrato.entradas[0]).toMatchObject({ deshaceId: DESPLAZAMIENTO_ID_TABLA + filas[0]!.id });
    expect(contrato.entradas[1]).toMatchObject({ deshechaPorId: DESPLAZAMIENTO_ID_TABLA + filas[1]!.id });
  });

  it('OBSERVAR en la tabla: la pantalla lee de audit_logs; el vínculo queda ahí y el espejo no lo lleva', async () => {
    const s = await sembrar();
    await prender({ tabla: 'observar' });
    const m = montar(abrirReal());
    await enEmpresa(s.e1.id, s.ana.id, () => m.actividades.update(s.a1.id, { titulo: 'Título nuevo' } as never, { id: s.ana.id, nombre: 'Ana Pérez', email: s.ana.email }, s.e1.id));
    const [cambio] = await entradas(m, s.e1.id, 'Activity', s.a1.id, 1);
    await m.pedir(s.e1.id, { registroId: s.a1.id, entradaId: cambio!.id, user: s.sesionAna, ahora: unMinutoDespues(cambio!.at) });
    const filas = await exp();
    expect(filas[1]!.changes).toMatchObject({ revierteId: cambio!.id });
    const espejo = await tabla();
    expect(espejo).toHaveLength(2);
    expect(espejo[1]!.revierteId).toBeNull();
  });

  it('(b) ya cambió después: 409 con el nombre de quien lo cambió y la base queda como estaba', async () => {
    const s = await sembrar();
    await prender();
    const m = montar(abrirReal());
    await enEmpresa(s.e1.id, s.ana.id, () => m.actividades.update(s.a1.id, { titulo: 'De Ana' } as never, { id: s.ana.id, nombre: 'Ana Pérez', email: s.ana.email }, s.e1.id));
    await entradas(m, s.e1.id, 'Activity', s.a1.id, 1);
    await espera(20);
    await enEmpresa(s.e1.id, s.luis.id, () => m.actividades.update(s.a1.id, { titulo: 'De Luis' } as never, { id: s.luis.id, nombre: 'Luis García', email: s.luis.email }, s.e1.id));
    const hist = await entradas(m, s.e1.id, 'Activity', s.a1.id, 2);
    const deAna = hist[1]!;

    const error = await m.pedir(s.e1.id, { registroId: s.a1.id, entradaId: deAna.id, user: s.sesionAna, ahora: unMinutoDespues(deAna.at) }).catch((e) => e);

    expect(error.getStatus()).toBe(409);
    expect(error.getResponse()).toEqual({ message: 'Ya cambió después: no se puede deshacer este cambio sin pisar el de Luis García.', code: 'YA_CAMBIO_DESPUES' });
    expect((await base.prisma.activity.findUnique({ where: { id: s.a1.id } }))!.titulo).toBe('De Luis');
    expect(await exp()).toHaveLength(2);
  });

  it('(c) la regla de la pantalla se respeta: la entrega solo la cambia un superior de quien ejecuta, y el servicio real es quien lo decide', async () => {
    const s = await sembrar();
    await prender();
    const m = montar(abrirReal());
    // Un cambio de HORA el mismo día (de las 17:00 a las 15:00 de México): con inicio en la actividad, la edición real solo
    // deja mover la entrega dentro del día del inicio. Un cambio de día va en las pruebas de abajo.
    const nueva = new Date('2026-12-02T21:00:00.000Z').toISOString();
    // Luis (jefe de Ana, quien ejecuta) mueve la entrega: lo permite el servicio real.
    await enEmpresa(s.e1.id, s.luis.id, () => m.actividades.update(s.a1.id, { fechaMaxima: nueva, fechaEntregaEsperada: nueva } as never, { id: s.luis.id, nombre: 'Luis García', email: s.luis.email }, s.e1.id));
    const [cambio] = await entradas(m, s.e1.id, 'Activity', s.a1.id, 1);
    expect(cambio!.campos.map((c) => c.campo).sort()).toEqual(['fechaEntregaEsperada', 'fechaMaxima']);
    const ahora = unMinutoDespues(cambio!.at);
    const fecha = async () => (await base.prisma.activity.findUnique({ where: { id: s.a1.id } }))!.fechaMaxima!.toISOString();

    // Ni Ana ni Marco son de arriba de Luis (quien hizo el cambio): la regla del «Deshacer» los frena.
    await expect(m.pedir(s.e1.id, { registroId: s.a1.id, entradaId: cambio!.id, user: s.sesionAna, ahora })).rejects.toMatchObject({ status: 403 });
    await expect(m.pedir(s.e1.id, { registroId: s.a1.id, entradaId: cambio!.id, user: s.sesionMarco, ahora })).rejects.toMatchObject({ status: 403 });
    // Una cuenta que mi regla deja pasar (superadmin) pero que el servicio de la actividad no reconoce como superior de quien
    // ejecuta (no es de la cadena ni una cuenta de plataforma por correo): el servicio real dice que no, igual que en la pantalla.
    await expect(m.pedir(s.e1.id, { registroId: s.a1.id, entradaId: cambio!.id, user: s.plataforma, ahora })).rejects.toMatchObject({ status: 403 });
    expect(await fecha()).toBe(nueva);
    expect(await exp()).toHaveLength(1);

    // Christian (el jefe de Luis) sí, mucho después: pasa por el mismo `update` de la pantalla y vuelve a las dos fechas.
    const r = await m.pedir(s.e1.id, { registroId: s.a1.id, entradaId: cambio!.id, user: s.sesionChristian, ahora: new Date(Date.now() + 3_600_000) });
    expect(r).toMatchObject({ ok: true, como: 'superior' });
    const fila = (await base.prisma.activity.findUnique({ where: { id: s.a1.id } }))!;
    expect(fila.fechaMaxima!.toISOString()).toBe('2026-12-02T23:00:00.000Z');
    expect(fila.fechaEntregaEsperada!.toISOString()).toBe('2026-12-02T23:00:00.000Z');
    expect(await exp()).toHaveLength(2);
  });

  it('fechas, caso A (el que vio el revisor): una actividad con inicio movida de DÍA no se puede devolver desde el Historial; se dice claro y la base no se toca', async () => {
    const s = await sembrar();
    await prender();
    const m = montar(abrirReal());
    const luis = { id: s.luis.id, nombre: 'Luis García', email: s.luis.email };
    const dia = diaHabil(6);

    // La edición real no deja mover solo la entrega a otro día: el inicio (09:00 del 2-dic) quedaría en otro día.
    const rechazo = await enEmpresa(s.e1.id, s.luis.id, () => m.actividades.update(s.a1.id, { fechaMaxima: entregaDe(dia) } as never, luis, s.e1.id)).catch((e) => e);
    expect(rechazo.getResponse()).toMatchObject({ code: 'ACTIVIDAD_DIAS_DISTINTOS' });
    expect(await exp()).toHaveLength(0);

    // Lo que sí deja: mover inicio y entrega juntos. El Historial guarda solo la entrega (el inicio no es campo seguido).
    await enEmpresa(s.e1.id, s.luis.id, () =>
      m.actividades.update(s.a1.id, { fechaInicio: inicioDe(dia), fechaMaxima: entregaDe(dia), fechaEntregaEsperada: entregaDe(dia) } as never, luis, s.e1.id),
    );
    const [cambio] = await entradas(m, s.e1.id, 'Activity', s.a1.id, 1);
    expect(cambio!.campos.map((c) => c.campo).sort()).toEqual(['fechaEntregaEsperada', 'fechaMaxima']);
    const filasAntes = await exp();
    const antes = await base.prisma.activity.findUnique({ where: { id: s.a1.id } });

    // En activo: 422 claro, antes de escribir.
    const error = await m.pedir(s.e1.id, { registroId: s.a1.id, entradaId: cambio!.id, user: s.sesionLuis, ahora: unMinutoDespues(cambio!.at) }).catch((e) => e);
    expect(error.getStatus()).toBe(422);
    expect(error.getResponse()).toEqual({
      message: 'Ese cambio movió la actividad a otro día y el historial no guarda la hora de inicio de antes, así que no se puede devolver desde aquí. Cámbialo a mano.',
      code: 'DESHACER_CAMBIO_DE_DIA',
    });
    expect(await base.prisma.activity.findUnique({ where: { id: s.a1.id } })).toEqual(antes);
    expect(await exp()).toHaveLength(filasAntes.length);

    // En observar dice lo mismo (no promete lo que activo rechazaría).
    await poner('piloto.historial_deshacer', 'observar');
    const enObservar = await m.pedir(s.e1.id, { registroId: s.a1.id, entradaId: cambio!.id, user: s.sesionLuis, ahora: unMinutoDespues(cambio!.at) }).catch((e) => e);
    expect(enObservar.getResponse()).toMatchObject({ code: 'DESHACER_CAMBIO_DE_DIA' });
    expect(await base.prisma.activity.findUnique({ where: { id: s.a1.id } })).toEqual(antes);
  });

  it('fechas, caso B (el otro del revisor): un cambio de PERIODO sí se devuelve, por el servicio real; agregar un periodo que movió la actividad de día, no', async () => {
    const s = await sembrar();
    await prender();
    const m = montar(abrirReal());
    const luis = { id: s.luis.id, nombre: 'Luis García', email: s.luis.email };
    const p1 = diaHabil(5);
    const p2 = diaHabil(12);
    expect(p1).not.toBe(p2);

    // 1) Luis le pone periodo (un solo día: p1). El servicio acomoda inicio y entrega a ese día.
    await enEmpresa(s.e1.id, s.luis.id, () => m.actividades.update(s.a1.id, { periodoInicio: p1, periodoFin: p1 } as never, luis, s.e1.id));
    const [alta] = await entradas(m, s.e1.id, 'Activity', s.a1.id, 1);
    const conPeriodo = (await base.prisma.activity.findUnique({ where: { id: s.a1.id } }))!;
    expect(conPeriodo.periodoInicio!.toISOString().slice(0, 10)).toBe(p1);
    // 2) Luego lo mueve al día p2.
    await espera(20);
    await enEmpresa(s.e1.id, s.luis.id, () => m.actividades.update(s.a1.id, { periodoInicio: p2, periodoFin: p2 } as never, luis, s.e1.id));
    const hist = await entradas(m, s.e1.id, 'Activity', s.a1.id, 2);
    const movida = hist[0]!;
    expect(movida.campos.map((c) => c.campo)).toEqual(expect.arrayContaining(['periodoInicio', 'periodoFin', 'fechaMaxima', 'fechaEntregaEsperada']));
    const movidaAhora = (await base.prisma.activity.findUnique({ where: { id: s.a1.id } }))!;
    expect(movidaAhora.periodoInicio!.toISOString().slice(0, 10)).toBe(p2);
    // El inicio se fue al día nuevo y el Historial no lo guarda: justo lo que rompía el deshacer.
    expect(movidaAhora.fechaInicio!.toISOString().slice(0, 10)).toBe(p2);

    // Deshacer la movida: se manda solo el periodo y el servicio real recalcula inicio y entrega.
    const r = await m.pedir(s.e1.id, { registroId: s.a1.id, entradaId: movida.id, user: s.sesionLuis, ahora: unMinutoDespues(movida.at) });

    expect(r).toMatchObject({ ok: true, yaDeshecha: false, como: 'a_tiempo' });
    const devuelta = (await base.prisma.activity.findUnique({ where: { id: s.a1.id } }))!;
    expect(devuelta.periodoInicio!.toISOString().slice(0, 10)).toBe(p1);
    expect(devuelta.periodoFin!.toISOString().slice(0, 10)).toBe(p1);
    // La entrega quedó como estaba antes de la movida (la que el Historial guardó como «antes»).
    expect(devuelta.fechaMaxima!.toISOString()).toBe(movida.campos.find((c) => c.campo === 'fechaMaxima')!.antes);
    expect(devuelta.fechaEntregaEsperada!.toISOString()).toBe(movida.campos.find((c) => c.campo === 'fechaEntregaEsperada')!.antes);
    // El inicio lo acomoda la edición real, como cuando se mueve el periodo a mano: queda en el día devuelto.
    expect(devuelta.fechaInicio!.toISOString().slice(0, 10)).toBe(p1);
    const despues = await entradas(m, s.e1.id, 'Activity', s.a1.id, 3);
    expect(despues[0]).toMatchObject({ id: r.deshechaPorId, revierteId: movida.id });

    // Agregar el periodo (la primera entrada) movió la actividad del 2-dic a p1: quitarlo dejaría el inicio de hoy (p1) y la
    // entrega de antes (2-dic) en días distintos. Se dice claro y no se escribe.
    const filas = await exp();
    const antes = await base.prisma.activity.findUnique({ where: { id: s.a1.id } });
    const error = await m.pedir(s.e1.id, { registroId: s.a1.id, entradaId: alta!.id, user: s.sesionLuis, ahora: unMinutoDespues(alta!.at) }).catch((e) => e);
    expect(error.getStatus()).toBe(422);
    expect(error.getResponse()).toMatchObject({ code: 'DESHACER_CAMBIO_DE_DIA' });
    expect(await base.prisma.activity.findUnique({ where: { id: s.a1.id } })).toEqual(antes);
    expect(await exp()).toHaveLength(filas.length);
  });

  it('los demás campos de la lista blanca, contra la base real: proyecto (fechas y quién lo lleva), vehículo (activo y a quién) y actividad (proyecto y cliente)', async () => {
    const s = await sembrar();
    await prender();
    const m = montar(abrirReal());
    const quien = (u: { id: number; nombre: string; email: string }) => ({ id: u.id, nombre: u.nombre, email: u.email });

    // Proyecto: Luis (jefe de Ana y de Marco) cambia fechas y pasa el proyecto a Marco; el servicio real revisa su alcance.
    await enEmpresa(s.e1.id, s.luis.id, () =>
      m.proyectos.actualizar(
        s.proyecto.id,
        { startDate: '2026-12-02T00:00:00.000Z', endDate: '2026-12-20T00:00:00.000Z', actualEndDate: '2026-12-18T00:00:00.000Z', responsableId: s.marco.id } as never,
        { id: s.luis.id, isSuperAdmin: false },
        s.e1.id,
      ),
    );
    const [deProyecto] = await entradas(m, s.e1.id, 'OperationalProject', s.proyecto.id, 1);
    expect(deProyecto!.campos.map((c) => c.campo).sort()).toEqual(['actualEndDate', 'endDate', 'responsableId', 'startDate']);
    const sesionLuisProyecto = { ...s.sesionLuis, permissions: [...s.sesionLuis.permissions, PERMISSIONS.CONSOLE_ACCESS] };
    const rp = await m.pedir(s.e1.id, { tipo: 'OperationalProject', registroId: s.proyecto.id, entradaId: deProyecto!.id, user: sesionLuisProyecto, ahora: unMinutoDespues(deProyecto!.at) });
    expect(rp.ok).toBe(true);
    const proyecto = (await base.prisma.operationalProject.findUnique({ where: { id: s.proyecto.id } }))!;
    expect(proyecto.startDate!.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(proyecto.endDate!.toISOString()).toBe('2026-12-15T00:00:00.000Z');
    expect(proyecto.actualEndDate).toBeNull();
    expect(proyecto.responsableId).toBe(s.ana.id);

    // Vehículo: darlo de baja y asignarlo.
    await enEmpresa(s.e1.id, s.ana.id, () => m.vehiculos.updateAsset(s.vehiculo.id, { activo: false, assignedToId: s.marco.id }, s.e1.id, s.ana.id));
    const [deVehiculo] = await entradas(m, s.e1.id, 'VehicleAsset', s.vehiculo.id, 1);
    expect(deVehiculo!.campos.map((c) => c.campo).sort()).toEqual(['activo', 'assignedToId']);
    const rv = await m.pedir(s.e1.id, { tipo: 'VehicleAsset', registroId: s.vehiculo.id, entradaId: deVehiculo!.id, user: s.sesionAnaVehiculo, ahora: unMinutoDespues(deVehiculo!.at) });
    expect(rv.ok).toBe(true);
    expect(await base.prisma.vehicleAsset.findUnique({ where: { id: s.vehiculo.id }, select: { activo: true, assignedToId: true } })).toEqual({ activo: true, assignedToId: null });

    // Actividad: ligarla a un proyecto y a un cliente, y devolverlo.
    await enEmpresa(s.e1.id, s.ana.id, () => m.actividades.update(s.a1.id, { projectId: s.proyecto.id, clientId: s.cliente.id } as never, quien(s.ana), s.e1.id));
    const [deActividad] = await entradas(m, s.e1.id, 'Activity', s.a1.id, 1);
    expect(deActividad!.campos.map((c) => c.campo).sort()).toEqual(['clientId', 'projectId']);
    const ra = await m.pedir(s.e1.id, { registroId: s.a1.id, entradaId: deActividad!.id, user: s.sesionAna, ahora: unMinutoDespues(deActividad!.at) });
    expect(ra.ok).toBe(true);
    expect(await base.prisma.activity.findUnique({ where: { id: s.a1.id }, select: { projectId: true, clientId: true } })).toEqual({ projectId: null, clientId: null });
  });

  it('proyecto: el servicio real anota después de contestar y la entrada nueva lleva el vínculo', async () => {
    const s = await sembrar();
    await prender();
    const m = montar(abrirReal());
    await enEmpresa(s.e1.id, s.ana.id, () => m.proyectos.actualizar(s.proyecto.id, { title: 'Bodega norte (nueva)', siteCount: 5 } as never, { id: s.ana.id, isSuperAdmin: false }, s.e1.id));
    const [cambio] = await entradas(m, s.e1.id, 'OperationalProject', s.proyecto.id, 1);
    expect(cambio!.campos.map((c) => c.campo).sort()).toEqual(['siteCount', 'title']);

    const r = await m.pedir(s.e1.id, { tipo: 'OperationalProject', registroId: s.proyecto.id, entradaId: cambio!.id, user: s.sesionAnaProyecto, ahora: unMinutoDespues(cambio!.at) });

    expect(r).toMatchObject({ ok: true, campos: expect.arrayContaining(['title', 'siteCount']) });
    expect(typeof r.deshechaPorId).toBe('number');
    const fila = (await base.prisma.operationalProject.findUnique({ where: { id: s.proyecto.id } }))!;
    expect(fila).toMatchObject({ title: 'Bodega norte', siteCount: 2 });
    const hist = await entradas(m, s.e1.id, 'OperationalProject', s.proyecto.id, 2);
    expect(hist[0]).toMatchObject({ id: r.deshechaPorId, revierteId: cambio!.id });
  });

  it('vehículo: el servicio real, con la versión del registro', async () => {
    const s = await sembrar();
    await prender();
    const m = montar(abrirReal());
    await enEmpresa(s.e1.id, s.ana.id, () => m.vehiculos.updateAsset(s.vehiculo.id, { placas: 'XYZ-999', nombre: 'Hilux 2' }, s.e1.id, s.ana.id));
    const [cambio] = await entradas(m, s.e1.id, 'VehicleAsset', s.vehiculo.id, 1);
    expect(cambio!.campos.map((c) => c.campo).sort()).toEqual(['nombre', 'placas']);

    const r = await m.pedir(s.e1.id, { tipo: 'VehicleAsset', registroId: s.vehiculo.id, entradaId: cambio!.id, user: s.sesionAnaVehiculo, ahora: unMinutoDespues(cambio!.at) });

    expect(r.ok).toBe(true);
    expect(await base.prisma.vehicleAsset.findUnique({ where: { id: s.vehiculo.id }, select: { placas: true, nombre: true } })).toEqual({ placas: 'ABC-123', nombre: 'Hilux' });
    expect((await entradas(m, s.e1.id, 'VehicleAsset', s.vehiculo.id, 2))[0]).toMatchObject({ id: r.deshechaPorId, revierteId: cambio!.id });
  });

  it('otra empresa: un registro que no es de tu empresa es 404 aunque conozcas el id, y nada se escribe', async () => {
    const s = await sembrar();
    await prender();
    const m = montar(abrirReal());
    await enEmpresa(s.e2.id, s.ana.id, () => m.expediente.registrar({ tipo: 'Activity', registroId: s.aOtra.id, companyId: s.e2.id, autorId: s.ana.id, antes: { titulo: 'A' }, despues: { titulo: 'B' } }));
    const [deLaOtra] = await entradas(m, s.e2.id, 'Activity', s.aOtra.id, 1);
    const filas = await base.prisma.auditLog.count();

    await expect(m.pedir(s.e1.id, { registroId: s.aOtra.id, entradaId: deLaOtra!.id, user: s.sesionAna })).rejects.toMatchObject({ status: 404 });
    await expect(m.pedir(s.e1.id, { registroId: s.aOtra.id, entradaId: deLaOtra!.id, user: s.plataforma })).rejects.toMatchObject({ status: 404 });
    // La entrada de la otra empresa tampoco se encuentra pidiéndola como si fuera de un registro propio.
    await expect(m.pedir(s.e1.id, { registroId: s.a1.id, entradaId: deLaOtra!.id, user: s.sesionAna })).rejects.toMatchObject({ status: 404 });

    expect(await base.prisma.auditLog.count()).toBe(filas);
    expect((await base.prisma.activity.findUnique({ where: { id: s.aOtra.id } }))!.titulo).toBe('Actividad 2');
  });

  it('(d) dos toques a la vez desde DOS pools (dos contenedores): el candado de la base los turna y solo uno escribe', async () => {
    const s = await sembrar();
    await prender();
    const a = montar(abrirReal());
    const b = montar(abrirReal());
    await enEmpresa(s.e1.id, s.ana.id, () => a.actividades.update(s.a1.id, { titulo: 'Título nuevo' } as never, { id: s.ana.id, nombre: 'Ana Pérez', email: s.ana.email }, s.e1.id));
    const [cambio] = await entradas(a, s.e1.id, 'Activity', s.a1.id, 1);
    const ahora = unMinutoDespues(cambio!.at);

    const salidas = await Promise.all([
      a.pedir(s.e1.id, { registroId: s.a1.id, entradaId: cambio!.id, user: s.sesionAna, ahora }),
      b.pedir(s.e1.id, { registroId: s.a1.id, entradaId: cambio!.id, user: s.sesionAna, ahora }),
      a.pedir(s.e1.id, { registroId: s.a1.id, entradaId: cambio!.id, user: s.sesionAna, ahora }),
      b.pedir(s.e1.id, { registroId: s.a1.id, entradaId: cambio!.id, user: s.sesionAna, ahora }),
    ]);

    expect(salidas.filter((x) => !x.yaDeshecha)).toHaveLength(1);
    expect(new Set(salidas.map((x) => x.deshechaPorId)).size).toBe(1);
    expect(await exp()).toHaveLength(2);
    expect((await base.prisma.activity.findUnique({ where: { id: s.a1.id } }))!.titulo).toBe('Actividad 1');
  });

  it('(e) deshacer un «deshacer»: el título vuelve al de la primera entrada y se puede deshacer otra vez', async () => {
    const s = await sembrar();
    await prender();
    const m = montar(abrirReal());
    await enEmpresa(s.e1.id, s.ana.id, () => m.actividades.update(s.a1.id, { titulo: 'Título nuevo' } as never, { id: s.ana.id, nombre: 'Ana Pérez', email: s.ana.email }, s.e1.id));
    const [cambio] = await entradas(m, s.e1.id, 'Activity', s.a1.id, 1);
    const uno = await m.pedir(s.e1.id, { registroId: s.a1.id, entradaId: cambio!.id, user: s.sesionAna, ahora: unMinutoDespues(cambio!.at) });
    const dos = await m.pedir(s.e1.id, { registroId: s.a1.id, entradaId: uno.deshechaPorId!, user: s.sesionLuis, ahora: new Date(Date.now() + 3_600_000) });
    expect(dos).toMatchObject({ ok: true, como: 'superior' });
    expect((await base.prisma.activity.findUnique({ where: { id: s.a1.id } }))!.titulo).toBe('Título nuevo');

    const tres = await m.pedir(s.e1.id, { registroId: s.a1.id, entradaId: cambio!.id, user: s.sesionLuis, ahora: new Date(Date.now() + 3_600_000) });
    expect(tres).toMatchObject({ ok: true, yaDeshecha: false });
    expect((await base.prisma.activity.findUnique({ where: { id: s.a1.id } }))!.titulo).toBe('Actividad 1');
    expect(await exp()).toHaveLength(4);
  });

  it('(f) una nota no se deshace', async () => {
    const s = await sembrar();
    await prender();
    const m = montar(abrirReal());
    const nota = await enEmpresa(s.e1.id, s.ana.id, () => m.expediente.comentar('Activity', s.a1.id, 'Llegan el lunes.', s.e1.id, s.sesionAna));
    await expect(m.pedir(s.e1.id, { registroId: s.a1.id, entradaId: nota.id, user: s.plataforma })).rejects.toMatchObject({ status: 422 });
  });
});
