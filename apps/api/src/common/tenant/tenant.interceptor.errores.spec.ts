/**
 * Qué pasa cuando `TenantInterceptor` NO logra resolver la empresa.
 *
 * Antes, cualquier error que no fuera 403 se tragaba: `req.companyId = null` y la petición seguía. Varias consultas
 * del sistema usan `companyId != null ? { companyId } : {}`, y con nulo abren TODAS las empresas. Lo que podía caer ahí
 * con sesión: la base (conexión, tiempo de espera), una empresa que no existe (super administrador con una cabecera
 * vieja) y una cabecera con una cifra que no cabe en la columna Int (más de 2,147,483,647: Prisma lanza un error).
 * Un decimal (`1.5`) NO fallaba: con el cliente Prisma 5.22 y Postgres 17 se mide que lo trunca (`1.9` se lee como `1`),
 * y uno menor que uno o un negativo no encuentra nada. Tampoco son una empresa, y ahora son 403 sin tocar la base.
 *
 * Ahora: con sesión (persona, portal de cliente o de sucursal, llave de API) todo error rechaza la petición y el
 * controlador no corre; sin sesión (health, login, webhooks, sitio público) la petición sigue sin empresa, como siempre,
 * pero deja una línea en el log.
 *
 * Aquí corren el interceptor y `CompanyService` de verdad; lo único simulado es la base.
 */
import 'reflect-metadata';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Controller, ForbiddenException, Get, Logger, NotFoundException, type INestApplication } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { lastValueFrom, of } from 'rxjs';
import { CompanyService } from '../../company/company.service.js';
import { getRequestCompanyId, getTenantStore } from './tenant-context.js';
import { TenantInterceptor } from './tenant.interceptor.js';

const PRINCIPAL = 1;
const OTRA = 2;

type Membresia = { userId: number; companyId: number; isDefault?: boolean };

/** La base simulada. Cada método es un `jest.fn` para poder hacerlo fallar o comprobar que no se tocó. */
const armarBase = (membresias: Membresia[] = []) => {
  const empresas = [PRINCIPAL, OTRA];
  return {
    companyProfile: {
      findFirst: jest.fn(async () => ({ id: PRINCIPAL, isPrimary: true })),
      findUnique: jest.fn(async ({ where }: { where: { id: number } }) => (empresas.includes(where.id) ? { id: where.id } : null)),
    },
    userCompany: {
      findUnique: jest.fn(
        async ({ where }: { where: { userId_companyId: { userId: number; companyId: number } } }) =>
          membresias.find((m) => m.userId === where.userId_companyId.userId && m.companyId === where.userId_companyId.companyId) ?? null,
      ),
      findFirst: jest.fn(async ({ where }: { where: { userId: number } }) => membresias.find((m) => m.userId === where.userId && m.isDefault) ?? null),
    },
  };
};

const armar = (membresias: Membresia[] = []) => {
  const base = armarBase(membresias);
  const interceptor = new TenantInterceptor(new CompanyService(base as any));
  return { base, interceptor };
};

const fallaLaBase = () => new Error('Connection terminated unexpectedly');

/** Pasa la petición por el interceptor. Si el flujo llega al controlador, devuelve con qué empresa llegó. */
const pasar = async (interceptor: TenantInterceptor, req: Record<string, any>) => {
  const handle = jest.fn(() => of(getTenantStore()?.companyId ?? null));
  const contexto = { switchToHttp: () => ({ getRequest: () => req }) } as any;
  let resultado: { filtro: unknown } | undefined;
  let error: unknown;
  try {
    resultado = { filtro: await lastValueFrom(interceptor.intercept(contexto, { handle } as any)) };
  } catch (e) {
    error = e;
  }
  return { resultado, error, controlador: handle.mock.calls.length, companyId: req.companyId, company: req.company };
};

const cabecera = (id: number | string) => ({ 'x-company-id': String(id) });
const persona = { id: 42, isSuperAdmin: false };
const superAdmin = { id: 1, isSuperAdmin: true };
const cliente = (companyId: number | null) => ({ id: null, isClient: true, clientId: 5, companyId });
const sucursal = (companyId: number | null) => ({ id: null, isBranchUser: true, branchId: 6, companyId });

let aviso: jest.SpyInstance;
beforeEach(() => {
  aviso = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('con sesión, un error al resolver la empresa rechaza la petición (nunca «sin empresa»)', () => {
  describe('persona', () => {
    it('la base falla al revisar su membresía', async () => {
      const { base, interceptor } = armar([{ userId: 42, companyId: OTRA }]);
      base.userCompany.findUnique.mockRejectedValue(fallaLaBase());
      const r = await pasar(interceptor, { user: persona, headers: cabecera(OTRA) });
      expect(r.error).toEqual(fallaLaBase());
      expect(r.controlador).toBe(0);
      expect(r.companyId).toBeUndefined();
      expect(aviso).not.toHaveBeenCalled();
    });

    it('la base falla al buscar la empresa principal (sin cabecera)', async () => {
      const { base, interceptor } = armar();
      base.companyProfile.findFirst.mockRejectedValue(fallaLaBase());
      const r = await pasar(interceptor, { user: persona, headers: {} });
      expect(r.error).toEqual(fallaLaBase());
      expect(r.controlador).toBe(0);
    });

    it('la base falla al buscar su empresa predeterminada', async () => {
      const { base, interceptor } = armar([{ userId: 42, companyId: OTRA, isDefault: true }]);
      base.userCompany.findFirst.mockRejectedValue(fallaLaBase());
      const r = await pasar(interceptor, { user: persona, headers: {} });
      expect(r.error).toEqual(fallaLaBase());
      expect(r.controlador).toBe(0);
    });

    it('la base falla al cargar la empresa elegida', async () => {
      const { base, interceptor } = armar([{ userId: 42, companyId: OTRA }]);
      base.companyProfile.findUnique.mockRejectedValue(fallaLaBase());
      const r = await pasar(interceptor, { user: persona, headers: cabecera(OTRA) });
      expect(r.error).toEqual(fallaLaBase());
      expect(r.controlador).toBe(0);
    });

    it('un error que ni siquiera es un Error también rechaza', async () => {
      const { base, interceptor } = armar();
      base.companyProfile.findFirst.mockRejectedValue('boom');
      const r = await pasar(interceptor, { user: persona, headers: {} });
      expect(r.error).toBe('boom');
      expect(r.controlador).toBe(0);
    });

    it('un super administrador con una empresa que no existe recibe 404 y el controlador no corre', async () => {
      const { interceptor } = armar();
      const r = await pasar(interceptor, { user: superAdmin, headers: cabecera(999) });
      expect(r.error).toBeInstanceOf(NotFoundException);
      expect(r.controlador).toBe(0);
      expect(r.companyId).toBeUndefined();
    });

    it('quien no pertenece a la empresa sigue recibiendo 403', async () => {
      const { interceptor } = armar();
      const r = await pasar(interceptor, { user: persona, headers: cabecera(OTRA) });
      expect(r.error).toBeInstanceOf(ForbiddenException);
      expect(r.controlador).toBe(0);
    });

    // Lo que antes hacía fallar la consulta de Prisma y se tragaba (la petición seguía sin empresa).
    it.each([
      ['una cifra que no cabe en la columna Int', '99999999999'],
      ['el primer entero que no cabe en la columna Int', '2147483648'],
    ])('la cabecera con %s es 403 y ni siquiera llega a la base', async (_nombre, valor) => {
      const { base, interceptor } = armar([{ userId: 42, companyId: OTRA, isDefault: true }]);
      const r = await pasar(interceptor, { user: persona, headers: cabecera(valor) });
      expect(r.error).toBeInstanceOf(ForbiddenException);
      expect(r.controlador).toBe(0);
      expect(base.userCompany.findUnique).not.toHaveBeenCalled();
      expect(base.companyProfile.findUnique).not.toHaveBeenCalled();
    });

    // Lo que Prisma no hacía fallar: truncaba el decimal o no encontraba nada. Para una persona normal el resultado ya era
    // 403 (o entraba a la empresa del entero que quedaba tras truncar); ahora se rechaza sin tocar la base.
    it.each([
      ['un decimal', '1.5'],
      ['un decimal que Prisma truncaría al id de su propia empresa', '2.9'],
      ['un decimal menor que uno', '0.25'],
      ['un negativo', '-3'],
    ])('la cabecera con %s es 403 y ni siquiera llega a la base', async (_nombre, valor) => {
      const { base, interceptor } = armar([{ userId: 42, companyId: OTRA, isDefault: true }]);
      const r = await pasar(interceptor, { user: persona, headers: cabecera(valor) });
      expect(r.error).toBeInstanceOf(ForbiddenException);
      expect(r.controlador).toBe(0);
      expect(base.userCompany.findUnique).not.toHaveBeenCalled();
      expect(base.companyProfile.findUnique).not.toHaveBeenCalled();
    });

    it('el mayor id que cabe en la columna (2147483647) sí es una cabecera posible: llega a la base y la membresía decide', async () => {
      const { base, interceptor } = armar([{ userId: 42, companyId: OTRA, isDefault: true }]);
      const r = await pasar(interceptor, { user: persona, headers: cabecera(2147483647) });
      expect(r.error).toBeInstanceOf(ForbiddenException);
      expect(r.controlador).toBe(0);
      expect(base.userCompany.findUnique).toHaveBeenCalledTimes(1);
      expect(base.companyProfile.findUnique).not.toHaveBeenCalled();
    });

    // Para el super administrador, antes: `1.5` entraba a la empresa 1 (Prisma lo truncaba), `0.5` daba un 404 que se
    // tragaba y `99999999999` un error de Prisma que se tragaba. Ahora ninguna cabecera imposible se atiende.
    it.each(['1.5', '0.5', '-3', '99999999999'])('lo mismo para el super administrador: la cabecera %s no se atiende ni lo deja sin empresa', async (valor) => {
      const { base, interceptor } = armar();
      const r = await pasar(interceptor, { user: superAdmin, headers: cabecera(valor) });
      expect(r.error).toBeInstanceOf(ForbiddenException);
      expect(r.controlador).toBe(0);
      expect(base.companyProfile.findUnique).not.toHaveBeenCalled();
    });

    it('la cabecera 0 o un texto que no es número se ignoran, como siempre (su empresa predeterminada)', async () => {
      const { interceptor } = armar([{ userId: 42, companyId: OTRA, isDefault: true }]);
      for (const valor of ['0', 'abc', '   ']) {
        const r = await pasar(interceptor, { user: persona, headers: cabecera(valor) });
        expect(r.error).toBeUndefined();
        expect(r.resultado).toEqual({ filtro: OTRA });
      }
    });

    it('sin error, nada cambia: la cabecera válida de una empresa propia entra', async () => {
      const { interceptor } = armar([{ userId: 42, companyId: OTRA }]);
      const r = await pasar(interceptor, { user: persona, headers: cabecera(OTRA) });
      expect(r.resultado).toEqual({ filtro: OTRA });
      expect(r.companyId).toBe(OTRA);
    });
  });

  describe('portal de cliente y de sucursal', () => {
    it.each([
      ['cliente', cliente(PRINCIPAL)],
      ['sucursal', sucursal(PRINCIPAL)],
      ['cliente sin empresa en su token', cliente(null)],
    ])('%s: la base falla y la petición se rechaza', async (_nombre, user) => {
      const { base, interceptor } = armar();
      base.companyProfile.findUnique.mockRejectedValue(fallaLaBase());
      base.companyProfile.findFirst.mockRejectedValue(fallaLaBase());
      const r = await pasar(interceptor, { user, headers: cabecera(OTRA) });
      expect(r.error).toEqual(fallaLaBase());
      expect(r.controlador).toBe(0);
    });

    it('un token cuya empresa ya no existe se rechaza (404), no se atiende sin empresa', async () => {
      const { interceptor } = armar();
      const r = await pasar(interceptor, { user: cliente(999), headers: {} });
      expect(r.error).toBeInstanceOf(NotFoundException);
      expect(r.controlador).toBe(0);
    });

    it('sin error siguen en la empresa de su token', async () => {
      const { interceptor } = armar();
      const a = await pasar(interceptor, { user: cliente(OTRA), headers: cabecera(PRINCIPAL) });
      expect(a.resultado).toEqual({ filtro: OTRA });
      const b = await pasar(interceptor, { user: sucursal(OTRA), headers: {} });
      expect(b.resultado).toEqual({ filtro: OTRA });
    });
  });

  describe('llave de API', () => {
    it('con su empresa ya resuelta ni consulta la base', async () => {
      const { base, interceptor } = armar();
      base.companyProfile.findFirst.mockRejectedValue(fallaLaBase());
      const r = await pasar(interceptor, { apiKeyId: 7, companyId: OTRA, user: { id: 0, apiKeyId: 7 }, headers: cabecera(PRINCIPAL) });
      expect(r.resultado).toEqual({ filtro: OTRA });
      expect(base.companyProfile.findFirst).not.toHaveBeenCalled();
      expect(base.userCompany.findUnique).not.toHaveBeenCalled();
    });

    it('una llave sin empresa y con la base caída se rechaza', async () => {
      const { base, interceptor } = armar();
      base.companyProfile.findFirst.mockRejectedValue(fallaLaBase());
      const r = await pasar(interceptor, { apiKeyId: 7, companyId: null, user: { id: 0, apiKeyId: 7 }, headers: {} });
      expect(r.error).toEqual(fallaLaBase());
      expect(r.controlador).toBe(0);
    });
  });
});

describe('sin sesión, las rutas legítimamente sin empresa siguen igual (y dejan rastro)', () => {
  it.each([
    ['ruta sin guardia', undefined],
    ['usuario nulo', null],
    ['usuario falso', false],
  ])('%s con la base caída: la petición sigue sin empresa', async (_nombre, user) => {
    const { base, interceptor } = armar();
    base.companyProfile.findFirst.mockRejectedValue(fallaLaBase());
    const req: Record<string, any> = { headers: {}, method: 'GET', route: { path: '/api/health/live' } };
    if (user !== undefined) req.user = user;
    const r = await pasar(interceptor, req);
    expect(r.error).toBeUndefined();
    expect(r.controlador).toBe(1);
    expect(r.resultado).toEqual({ filtro: null });
    expect(r.companyId).toBeNull();
    expect(r.company).toBeNull();
  });

  it('la ruta pública con la base sana cae en la empresa principal, no en nulo', async () => {
    const { interceptor } = armar();
    const r = await pasar(interceptor, { headers: cabecera(OTRA) });
    expect(r.resultado).toEqual({ filtro: PRINCIPAL });
    expect(aviso).not.toHaveBeenCalled();
  });

  it('SCIM con el secreto de la plataforma y una empresa que no existe sigue como antes (sin empresa)', async () => {
    const { interceptor } = armar();
    const r = await pasar(interceptor, { headers: cabecera(999), scimLegacyAuth: true });
    expect(r.error).toBeUndefined();
    expect(r.resultado).toEqual({ filtro: null });
    expect(r.companyId).toBeNull();
  });

  it('un 403 de la resolución se rechaza también sin sesión', async () => {
    const forbidden = new ForbiddenException('No hay empresa');
    const interceptor = new TenantInterceptor({ resolve: jest.fn().mockRejectedValue(forbidden), resolveForUser: jest.fn() } as any);
    const r = await pasar(interceptor, { headers: {} });
    expect(r.error).toBe(forbidden);
    expect(r.controlador).toBe(0);
  });

  describe('el aviso en el log', () => {
    it('anota una línea con el nombre del error y la plantilla de la ruta, sin el texto del error ni la URL', async () => {
      const { base, interceptor } = armar();
      base.companyProfile.findFirst.mockRejectedValue(Object.assign(new Error('password authentication failed for user "nexara" secreto-123'), { code: 'P1001' }));
      await pasar(interceptor, {
        headers: {},
        method: 'GET',
        originalUrl: '/api/portal/compartido/TOKEN-SECRETO?clave=abc',
        route: { path: '/api/portal/compartido/:token' },
      });
      expect(aviso).toHaveBeenCalledTimes(1);
      const linea = String(aviso.mock.calls[0][0]);
      expect(linea).toContain('Error P1001');
      expect(linea).toContain('GET /api/portal/compartido/:token');
      expect(linea).not.toContain('secreto-123');
      expect(linea).not.toContain('nexara');
      expect(linea).not.toContain('TOKEN-SECRETO');
      expect(linea).not.toContain('clave=abc');
    });

    it('como máximo una por minuto, y la siguiente cuenta las que se callaron', async () => {
      const { base, interceptor } = armar();
      base.companyProfile.findFirst.mockRejectedValue(fallaLaBase());
      const ahora = jest.spyOn(Date, 'now');
      ahora.mockReturnValue(1_000_000);
      await pasar(interceptor, { headers: {}, method: 'GET' });
      ahora.mockReturnValue(1_010_000);
      await pasar(interceptor, { headers: {}, method: 'GET' });
      ahora.mockReturnValue(1_020_000);
      await pasar(interceptor, { headers: {}, method: 'GET' });
      expect(aviso).toHaveBeenCalledTimes(1);
      ahora.mockReturnValue(1_061_000);
      await pasar(interceptor, { headers: {}, method: 'GET' });
      expect(aviso).toHaveBeenCalledTimes(2);
      expect(String(aviso.mock.calls[1][0])).toContain('2 más desde el último aviso');
    });

    it('una ruta sin plantilla (un socket) no rompe el aviso', async () => {
      const { base, interceptor } = armar();
      base.companyProfile.findFirst.mockRejectedValue(fallaLaBase());
      const r = await pasar(interceptor, {});
      expect(r.error).toBeUndefined();
      expect(String(aviso.mock.calls[0][0])).toContain('(ruta sin plantilla)');
    });
  });
});

/** Lo mismo de punta a punta, con una app de Nest de verdad y el filtro de errores por omisión. */
describe('con Nest de verdad: la base se cae', () => {
  const bitacora = { corridas: 0 };

  @Controller('prueba')
  class PruebaController {
    @Get('datos')
    datos() {
      bitacora.corridas += 1;
      // Lo que haría una consulta de las que abren todo con empresa nula.
      return { empresa: getRequestCompanyId(), abriria: getRequestCompanyId() != null ? 'solo la mía' : 'TODAS las empresas' };
    }
  }

  let app: INestApplication;
  let url: string;
  const servicio = {
    caida: false,
    resolve: jest.fn(async () => {
      if (servicio.caida) throw fallaLaBase();
      return { id: PRINCIPAL };
    }),
    resolveForUser: jest.fn(async () => {
      if (servicio.caida) throw fallaLaBase();
      return { id: OTRA };
    }),
  };

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [PruebaController],
      providers: [
        { provide: CompanyService, useValue: servicio },
        { provide: APP_INTERCEPTOR, useClass: TenantInterceptor },
      ],
    }).compile();
    app = modulo.createNestApplication({ logger: false });
    app.use((req: any, _res: unknown, next: () => void) => {
      const crudo = req.headers['x-test-user'];
      if (typeof crudo === 'string') req.user = JSON.parse(crudo);
      next();
    });
    await app.listen(0, '127.0.0.1');
    url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    bitacora.corridas = 0;
  });

  const pedir = (headers: http.OutgoingHttpHeaders = {}) =>
    new Promise<{ estado: number; cuerpo: string }>((resolver, rechazar) => {
      const p = http.get(`${url}/prueba/datos`, { headers }, (res) => {
        let cuerpo = '';
        res.setEncoding('utf8');
        res.on('data', (t: string) => (cuerpo += t));
        res.on('end', () => resolver({ estado: res.statusCode ?? 0, cuerpo }));
      });
      p.on('error', rechazar);
      p.setTimeout(3000, () => p.destroy(new Error('sin respuesta')));
    });

  const comoPersona = { 'x-test-user': JSON.stringify({ id: 42 }) };

  it('con la base sana, la persona recibe su empresa', async () => {
    servicio.caida = false;
    const r = await pedir(comoPersona);
    expect(r.estado).toBe(200);
    expect(JSON.parse(r.cuerpo)).toMatchObject({ empresa: OTRA, abriria: 'solo la mía' });
  });

  it('con la base caída, la persona con sesión recibe 500 y el controlador NO corre (antes corría con empresa nula)', async () => {
    servicio.caida = true;
    try {
      const r = await pedir(comoPersona);
      expect(r.estado).toBe(500);
      expect(r.cuerpo).not.toContain('TODAS');
      expect(bitacora.corridas).toBe(0);
    } finally {
      servicio.caida = false;
    }
  });

  it('con la base caída, la ruta sin sesión sigue respondiendo (el health no se cae con la base)', async () => {
    servicio.caida = true;
    try {
      const r = await pedir();
      expect(r.estado).toBe(200);
      expect(JSON.parse(r.cuerpo)).toMatchObject({ empresa: null });
      expect(bitacora.corridas).toBe(1);
    } finally {
      servicio.caida = false;
    }
  });
});
