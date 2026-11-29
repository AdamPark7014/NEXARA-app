import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PERMISSIONS } from '../permissions';
import { reiniciarCachePiloto } from '../piloto/interruptor-piloto';
import { CLAVES_TIPO, TIPOS_REGISTRO, normalizarTipo, permiteEscrituraAutomatica, rutaDeRegistro, tipoRegistro } from '../registros/tipos-registro';
import { runWithTenantAsync } from '../tenant/tenant-context';
import { fijarCompartimentada } from '../visibilidad/visibilidad';
import {
  accesoAlExpediente,
  diffSeguido,
  esAdministradorConsola,
  leerFilaExpediente,
  origenDeUserAgent,
  valorAnterior,
  valorSeguido,
} from './expediente';
import { ACCION_EXPEDIENTE, ExpedienteController, ExpedienteService } from './expediente.service';

describe('catálogo de tipos de registro', () => {
  it('cualquier forma de escribirlo da la misma clave', () => {
    for (const forma of ['Activity', 'ACTIVITY', 'activity', 'actividades', ' Actividad ']) expect(normalizarTipo(forma)).toBe('Activity');
    for (const forma of ['Cotizacion', 'COTIZACION', 'cotización', 'cotizaciones']) expect(normalizarTipo(forma)).toBe('Cotizacion');
    expect(normalizarTipo('project')).toBe('OperationalProject');
    expect(normalizarTipo('cosa-rara')).toBeNull();
    expect(normalizarTipo(7)).toBeNull();
  });

  it('cada tipo tiene etiqueta, campos seguidos y ninguno sigue datos sensibles', () => {
    for (const clave of CLAVES_TIPO) {
      const t = TIPOS_REGISTRO[clave];
      expect(t.clave).toBe(clave);
      expect(t.etiqueta.length).toBeGreaterThan(2);
      expect(t.camposSeguidos.length).toBeGreaterThan(0);
      expect(t.camposSeguidos.filter((c) => /pass|token|secret|hash|clabe|curp|nss/i.test(c))).toEqual([]);
    }
  });

  it('lista roja: dinero, nómina y personas no admiten escritura automática; lo desconocido tampoco', () => {
    expect(permiteEscrituraAutomatica('activity')).toBe(true);
    expect(permiteEscrituraAutomatica('cotizacion')).toBe(true);
    for (const rojo of ['Viatico', 'gastos', 'EmployeePayment', 'user', 'inventado']) expect(permiteEscrituraAutomatica(rojo)).toBe(false);
    expect(rutaDeRegistro('actividades', 407)).toBe('/erp/actividades/407');
    expect(rutaDeRegistro('EmployeePayment', 1)).toBeNull();
  });
});

describe('expediente · piezas puras', () => {
  it('solo guarda los campos seguidos que cambiaron y que vienen en los dos lados', () => {
    const antes = { estatus: 'Pendiente', responsableId: 3, titulo: 'Instalar', fechaMaxima: new Date('2026-12-01T05:59:59Z'), notasInternas: 'a' };
    const despues = { estatus: 'En Proceso', responsableId: 3, titulo: 'Instalar', fechaMaxima: new Date('2026-12-02T05:59:59Z'), notasInternas: 'b', prioridad: 'ALTA' };
    expect(diffSeguido('ACTIVITY', antes, despues)).toEqual({
      estatus: { antes: 'Pendiente', despues: 'En Proceso' },
      fechaMaxima: { antes: '2026-12-01T05:59:59.000Z', despues: '2026-12-02T05:59:59.000Z' },
    });
    expect(diffSeguido('Activity', antes, { ...antes })).toBeNull();
    expect(diffSeguido('inventado', antes, despues)).toBeNull();
    expect(diffSeguido('Activity', null, despues)).toBeNull();
  });

  it('valores: fechas a ISO, textos largos recortados, decimales por su texto', () => {
    expect(valorSeguido(undefined)).toBeNull();
    expect(valorSeguido('x'.repeat(400))).toHaveLength(301);
    expect(valorSeguido({ toFixed: () => '', toString: () => '1500.50' })).toBe('1500.50');
    expect(valorSeguido(new Date('nope'))).toBeNull();
    expect(valorSeguido({ a: 1 })).toBe('{"a":1}');
  });

  it('lee filas v1, ignora lo demás y sabe el valor anterior de un campo', () => {
    const fila = (id: number, changes: unknown) => ({ id, createdAt: new Date('2026-11-28T18:00:00Z'), entityType: 'Activity', entityId: 407, changes, user: { id: 3, nombre: 'Ana' } });
    const buenas = [
      leerFilaExpediente(fila(2, { v: 1, clase: 'cambio', origen: 'app', campos: { estatus: { antes: 'En Proceso', despues: 'Por Validar' } } })),
      leerFilaExpediente(fila(1, { v: 1, clase: 'cambio', origen: 'raro', campos: { estatus: { antes: 'Pendiente', despues: 'En Proceso' }, responsableId: { antes: 3, despues: 5 } } })),
    ];
    expect(buenas[0]).toMatchObject({ tipo: 'Activity', registroId: 407, origen: 'app', autor: { nombre: 'Ana' }, campos: [{ campo: 'estatus', antes: 'En Proceso', despues: 'Por Validar' }] });
    expect(buenas[1]!.origen).toBe('sistema');
    expect(leerFilaExpediente(fila(3, { data: { estatus: 'x' } }))).toBeNull();
    expect(leerFilaExpediente(fila(4, null))).toBeNull();
    expect(valorAnterior(buenas as never, 'estatus')).toBe('En Proceso');
    expect(valorAnterior(buenas as never, 'responsableId')).toBe(3);
    expect(valorAnterior(buenas as never, 'titulo')).toBeUndefined();
  });
});

describe('ExpedienteService', () => {
  const armar = (modo: string | null) => {
    const create = jest.fn(async () => ({}));
    const findMany = jest.fn(async () => [] as unknown[]);
    const prisma = { systemSetting: { findFirst: jest.fn(async () => (modo === null ? null : { value: modo })) }, auditLog: { create, findMany } };
    return { svc: new ExpedienteService(prisma as never), create, findMany };
  };
  const cambio = { tipo: 'actividades', registroId: 407, companyId: 1, autorId: 3, antes: { estatus: 'Pendiente' }, despues: { estatus: 'En Proceso' } };
  const previo = process.env.EXPEDIENTE;
  beforeEach(() => {
    reiniciarCachePiloto();
    delete process.env.EXPEDIENTE;
  });
  afterAll(() => {
    if (previo === undefined) delete process.env.EXPEDIENTE;
    else process.env.EXPEDIENTE = previo;
  });

  it('guarda una fila con el tipo canónico, la empresa, el autor y solo lo que cambió', async () => {
    const { svc, create } = armar(null);
    expect(await svc.registrar({ ...cambio, origen: 'app' })).toBe(1);
    expect((create.mock.calls[0] as any)[0].data).toEqual({
      entityType: 'Activity', entityId: 407, action: ACCION_EXPEDIENTE, source: 'expediente', companyId: 1, userId: 3,
      changes: { v: 1, clase: 'cambio', origen: 'app', campos: { estatus: { antes: 'Pendiente', despues: 'En Proceso' } } },
    });
  });

  it('sin cambio seguido, tipo desconocido, apagado u observar: no guarda', async () => {
    const a = armar(null);
    expect(await a.svc.registrar({ ...cambio, despues: { estatus: 'Pendiente' } })).toBe(0);
    expect(await a.svc.registrar({ ...cambio, tipo: 'inventado' })).toBe(0);
    expect(await a.svc.registrar({ ...cambio, registroId: 0 })).toBe(0);
    expect(a.create).not.toHaveBeenCalled();
    for (const modo of ['apagado', 'observar']) {
      reiniciarCachePiloto();
      const b = armar(modo);
      expect(await b.svc.registrar(cambio)).toBe(0);
      expect(b.create).not.toHaveBeenCalled();
    }
    process.env.EXPEDIENTE = '0';
    reiniciarCachePiloto();
    const c = armar(null);
    expect(await c.svc.registrar(cambio)).toBe(0);
  });

  it('nunca lanza aunque la base falle, y un comentario necesita texto', async () => {
    const { svc, create } = armar(null);
    create.mockRejectedValueOnce(new Error('base caída'));
    await expect(svc.registrar(cambio)).resolves.toBe(0);
    expect(await svc.registrar({ tipo: 'Activity', registroId: 407, companyId: 1, clase: 'comentario', nota: '  ' })).toBe(0);
    expect(await svc.registrar({ tipo: 'Activity', registroId: 407, companyId: 1, clase: 'sistema', nota: 'La regla R7 la reasignó', origen: 'regla', motor: 'R7' })).toBe(1);
    expect((create.mock.calls.at(-1) as any)[0].data.changes).toMatchObject({ clase: 'sistema', origen: 'regla', motor: 'R7', nota: 'La regla R7 la reasignó' });
  });

  it('el historial pide solo filas del expediente, de ese registro y de esa empresa', async () => {
    const { svc, findMany } = armar(null);
    findMany.mockResolvedValueOnce([
      { id: 9, createdAt: new Date(), entityType: 'Activity', entityId: 407, changes: { v: 1, clase: 'cambio', origen: 'web', campos: { estatus: { antes: 'a', despues: 'b' } } }, user: null },
      { id: 8, createdAt: new Date(), entityType: 'Activity', entityId: 407, changes: { basura: true }, user: null },
    ]);
    const r = await svc.historial('ACTIVITY', 407, 1);
    expect(r.entradas).toHaveLength(1);
    expect((findMany.mock.calls[0] as any)[0].where).toEqual({ entityType: 'Activity', entityId: 407, action: 'EXP', companyId: 1 });
    await expect(svc.historial('inventado', 1, 1)).rejects.toThrow('no tiene expediente');
  });
});

describe('expediente · de dónde vino el cambio', () => {
  const APP_ANDROID = 'NexaraApp/1.4.0 (Android 14; samsung SM-A536B) OkHttp';
  const APP_IOS = 'NexaraApp/1.4.0 (iOS 18.1; iPhone 16 Pro)';
  const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
  const SAFARI_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';

  it('las dos apps, y sus clientes de cola sin identidad, son «app»', () => {
    for (const ua of [APP_ANDROID, APP_IOS, 'nexaraapp/2.0', 'okhttp/4.12.0', 'Nexara/1 CFNetwork/1494.0.7 Darwin/23.4.0']) {
      expect(origenDeUserAgent(ua)).toBe('app');
    }
  });

  it('un navegador, aunque sea de un teléfono, o la falta de dato, son «web»', () => {
    for (const ua of [CHROME, SAFARI_IPHONE, 'Mozilla/5.0 (iPhone) CFNetwork/1494 Darwin/23.4', '', '   ', null, undefined]) {
      expect(origenDeUserAgent(ua)).toBe('web');
    }
  });

  const armar = () => {
    const create = jest.fn(async () => ({}));
    const prisma = { systemSetting: { findFirst: jest.fn(async () => null) }, auditLog: { create, findMany: jest.fn(async () => []) } };
    return { svc: new ExpedienteService(prisma as never), create };
  };
  const cambio = { tipo: 'actividades', registroId: 407, companyId: 1, autorId: 3, antes: { estatus: 'Pendiente' }, despues: { estatus: 'En Proceso' } };
  const origenGuardado = (create: jest.Mock) => (create.mock.calls.at(-1) as any)[0].data.changes.origen;

  beforeEach(() => {
    reiniciarCachePiloto();
    delete process.env.EXPEDIENTE;
  });

  it('sin `origen`, lo deduce del User-Agent que le pasan', async () => {
    const { svc, create } = armar();
    await svc.registrar({ ...cambio, userAgent: APP_ANDROID });
    expect(origenGuardado(create)).toBe('app');
    await svc.registrar({ ...cambio, userAgent: CHROME });
    expect(origenGuardado(create)).toBe('web');
  });

  it('sin `origen` ni User-Agent, lo toma de la petición en curso; fuera de una petición queda «web»', async () => {
    const { svc, create } = armar();
    await runWithTenantAsync({ companyId: 1, userAgent: APP_IOS }, () => svc.registrar(cambio));
    expect(origenGuardado(create)).toBe('app');
    await runWithTenantAsync({ companyId: 1, userAgent: CHROME }, () => svc.registrar(cambio));
    expect(origenGuardado(create)).toBe('web');
    await svc.registrar(cambio);
    expect(origenGuardado(create)).toBe('web');
  });

  it('el `origen` que da quien llama manda sobre el User-Agent (reglas e IA)', async () => {
    const { svc, create } = armar();
    await runWithTenantAsync({ companyId: 1, userAgent: APP_ANDROID }, () => svc.registrar({ ...cambio, origen: 'regla', userAgent: APP_ANDROID }));
    expect(origenGuardado(create)).toBe('regla');
  });
});

describe('expediente · quién puede leer qué historial', () => {
  afterEach(() => fijarCompartimentada(false));

  const auditor = { id: 7, permissions: [PERMISSIONS.AUDIT_VIEW] };
  const conPrecios = { id: 8, permissions: [PERMISSIONS.AUDIT_VIEW], accesos: ['precios.ver'] };
  const admin = { id: 9, permissions: [PERMISSIONS.CONSOLE_ADMIN] };
  const ROJOS = CLAVES_TIPO.filter((c) => tipoRegistro(c)?.rojo);

  it('reconoce al administrador igual que el guardia: permiso, bandera vieja o superadmin', () => {
    expect(esAdministradorConsola(admin)).toBe(true);
    expect(esAdministradorConsola({ admin: true })).toBe(true);
    expect(esAdministradorConsola({ roleFlags: { accesoConsoleAdmin: true } })).toBe(true);
    expect(esAdministradorConsola({ isSuperAdmin: true })).toBe(true);
    expect(esAdministradorConsola({ role: 'super_admin' })).toBe(true);
    expect(esAdministradorConsola(auditor)).toBe(false);
    expect(esAdministradorConsola(null)).toBe(false);
  });

  it('lista roja (dinero, nómina, personas): solo administradores, estén o no prendidas las reglas', () => {
    expect(ROJOS.sort()).toEqual(['EmployeePayment', 'Expense', 'User', 'Viatico']);
    for (const prendida of [false, true]) {
      fijarCompartimentada(prendida);
      for (const rojo of ROJOS) {
        expect(accesoAlExpediente(rojo, auditor)).toBe('solo-administradores');
        expect(accesoAlExpediente(rojo, conPrecios)).toBe('solo-administradores');
        expect(accesoAlExpediente(rojo, admin)).toBe('ok');
      }
    }
  });

  it('cotizaciones y proyectos traen montos: con las reglas prendidas piden «Ver precios»', () => {
    fijarCompartimentada(true);
    for (const tipo of ['Cotizacion', 'OperationalProject'] as const) {
      expect(accesoAlExpediente(tipo, auditor)).toBe('sin-precios');
      expect(accesoAlExpediente(tipo, conPrecios)).toBe('ok');
      expect(accesoAlExpediente(tipo, admin)).toBe('ok');
      expect(accesoAlExpediente(tipo, { id: 1, isSuperAdmin: true })).toBe('ok');
    }
  });

  it('con las reglas apagadas todo sigue como antes: quien ve la bitácora ve cotizaciones y proyectos', () => {
    fijarCompartimentada(false);
    expect(accesoAlExpediente('Cotizacion', auditor)).toBe('ok');
    expect(accesoAlExpediente('OperationalProject', auditor)).toBe('ok');
  });

  it('actividades, clientes y vehículos no cambian: los ve quien ve la bitácora', () => {
    fijarCompartimentada(true);
    for (const tipo of ['Activity', 'ServiceClient', 'VehicleAsset'] as const) expect(accesoAlExpediente(tipo, auditor)).toBe('ok');
  });

  describe('la ruta GET /expediente/:tipo/:id', () => {
    /**
     * El controlador con el servicio de verdad y una base de mentira donde TODO registro con id 5 existe en la
     * empresa 1 (lo que se prueba aquí es quién entra; la base completa se simula en `acceso-registro.spec.ts`).
     */
    const armar = () => {
      const existe = () => ({ findFirst: jest.fn(async () => ({ id: 5, responsableId: 99, creadoPorId: 99, assignees: [] })), findMany: jest.fn(async () => []) });
      const auditLog = { create: jest.fn(async () => ({})), findMany: jest.fn(async () => [] as unknown[]) };
      const prisma = {
        systemSetting: { findFirst: jest.fn(async () => null) },
        auditLog,
        activity: existe(), cotizacion: existe(), operationalProject: existe(), serviceClient: existe(), vehicleAsset: existe(),
        viatico: existe(), expense: existe(), employeePayment: existe(), user: existe(),
      };
      const assertCotizacionVisible = jest.fn(async () => undefined);
      const servicio = new ExpedienteService(prisma as never, { assertCotizacionVisible } as never);
      const historial = jest.spyOn(servicio, 'historial');
      return { controlador: new ExpedienteController(servicio), historial, assertCotizacionVisible, prisma };
    };
    // Quienes abren el detalle del registro (sin rol de matriz: aquí cuentan los permisos del controlador).
    const contador = { id: 21, permissions: [PERMISSIONS.COTIZACIONES_ACCESS] };
    const contadorConPrecios = { ...contador, accesos: ['precios.ver'] };

    it('un auditor no abre el historial de un viático ni de una persona', async () => {
      const { controlador, historial } = armar();
      for (const tipo of ['viaticos', 'user', 'EmployeePayment', 'gastos']) {
        await expect(controlador.historial(tipo, 5, undefined, 1, auditor)).rejects.toBeInstanceOf(ForbiddenException);
      }
      expect(historial).not.toHaveBeenCalled();
      await controlador.historial('viaticos', 5, undefined, 1, admin);
      expect(historial).toHaveBeenCalledTimes(1);
    });

    it('quien no puede abrir la cotización ni el proyecto no ve su historial (404, no se dice si existe)', async () => {
      fijarCompartimentada(true);
      const { controlador, historial, assertCotizacionVisible } = armar();
      await expect(controlador.historial('cotizaciones', 5, undefined, 1, auditor)).rejects.toBeInstanceOf(NotFoundException);
      await expect(controlador.historial('project', 5, undefined, 1, auditor)).rejects.toBeInstanceOf(NotFoundException);
      expect(historial).not.toHaveBeenCalled();
      expect(assertCotizacionVisible).not.toHaveBeenCalled();
    });

    it('una cotización se abre solo si quien consulta puede verla; sin «Ver precios» se abre sin los montos', async () => {
      fijarCompartimentada(true);
      const { controlador, historial, assertCotizacionVisible } = armar();
      const r = await controlador.historial('Cotizacion', 5, undefined, 1, contadorConPrecios);
      expect(assertCotizacionVisible).toHaveBeenCalledWith(5, contadorConPrecios, 1);
      expect(r).toMatchObject({ tipo: 'Cotizacion', registroId: 5, puedeComentar: true });
      expect(historial).toHaveBeenCalledTimes(1);
      assertCotizacionVisible.mockRejectedValueOnce(new NotFoundException('Cotización no encontrada'));
      await expect(controlador.historial('Cotizacion', 5, undefined, 1, contadorConPrecios)).rejects.toBeInstanceOf(NotFoundException);
      expect(historial).toHaveBeenCalledTimes(1);
      // Sin «Ver precios» la cotización se abre igual que su detalle (con los montos en «Confidencial»): el historial, sin dinero.
      await expect(controlador.historial('Cotizacion', 5, undefined, 1, contador)).resolves.toMatchObject({ puedeComentar: true });
      // Un proyecto no consulta cotizaciones.
      assertCotizacionVisible.mockClear();
      await controlador.historial('project', 5, undefined, 1, { id: 22, permissions: [PERMISSIONS.CONSOLE_ACCESS] });
      expect(assertCotizacionVisible).not.toHaveBeenCalled();
    });

    it('el administrador de una empresa entra a todo, pero en cotizaciones respeta «quién ve qué»; el de plataforma no pregunta', async () => {
      fijarCompartimentada(true);
      const { controlador, historial, assertCotizacionVisible } = armar();
      for (const tipo of ['cotizaciones', 'project', 'viaticos', 'actividades']) await controlador.historial(tipo, 5, undefined, 1, admin);
      expect(historial).toHaveBeenCalledTimes(4);
      // Solo la cotización pasa por la regla de visibilidad: el detalle real también se la aplicaría.
      expect(assertCotizacionVisible).toHaveBeenCalledTimes(1);

      await controlador.historial('cotizaciones', 5, undefined, 1, { ...admin, isSuperAdmin: true });
      expect(assertCotizacionVisible).toHaveBeenCalledTimes(1);
    });

    it('actividades, clientes y vehículos se abren a quien puede abrir su detalle, no a quien solo ve la bitácora; un tipo raro da 400', async () => {
      fijarCompartimentada(true);
      const { controlador, historial } = armar();
      for (const tipo of ['actividades', 'clientes', 'vehiculos']) {
        await expect(controlador.historial(tipo, 5, '20', 1, auditor)).rejects.toBeInstanceOf(NotFoundException);
      }
      await expect(controlador.historial('inventado', 5, '20', 1, auditor)).rejects.toThrow('no tiene expediente');
      expect(historial).not.toHaveBeenCalled();

      const conDetalle = { id: 30, permissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.SUPPORT_VIEW, PERMISSIONS.VEHICLES_VIEW] };
      for (const tipo of ['actividades', 'clientes', 'vehiculos']) await controlador.historial(tipo, 5, '20', 1, conDetalle);
      expect(historial).toHaveBeenCalledTimes(3);
      expect(historial).toHaveBeenLastCalledWith('VehicleAsset', 5, 1, 20);
    });
  });
});
