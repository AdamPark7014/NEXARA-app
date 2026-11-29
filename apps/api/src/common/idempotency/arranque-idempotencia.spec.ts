/**
 * Arranque: arma el AppModule completo (como `src/arranque-di.spec.ts`, sin conectar a nada) y comprueba lo que el
 * interceptor de `Idempotency-Key` necesita de Nest de verdad:
 *   - que quede registrado UNA sola vez como interceptor global;
 *   - que `ModuleRef` encuentre el `CompanyService` real (así `AuditModule` no tiene que importar `CompanyModule`);
 *   - que, con ese cableado, resuelva la empresa aunque corra antes que `TenantInterceptor` (el hallazgo original).
 */
import { ModuleRef } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { lastValueFrom, of } from 'rxjs';
import { reiniciarCachePiloto } from '../piloto/interruptor-piloto';
import { IdempotencyInterceptor } from './idempotency.interceptor';

jest.setTimeout(180_000);

const ENTORNO_MINIMO: Record<string, string> = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://prueba:prueba@127.0.0.1:59999/prueba',
  JWT_SECRET: 'solo-para-la-prueba-de-arranque-0123456789abcdef',
  JWT_REFRESH_SECRET: 'solo-para-la-prueba-de-arranque-fedcba9876543210',
  PULSO_LATIDO: '0',
};

describe('arranque · interceptor de Idempotency-Key', () => {
  const previo: Record<string, string | undefined> = {};
  let modulo: TestingModule | undefined;

  beforeAll(() => {
    for (const [clave, valor] of Object.entries(ENTORNO_MINIMO)) {
      previo[clave] = process.env[clave];
      if (!process.env[clave]) process.env[clave] = valor;
    }
  });

  afterAll(async () => {
    await modulo?.close().catch(() => undefined);
    for (const [clave, valor] of Object.entries(previo)) {
      if (valor === undefined) delete process.env[clave];
      else process.env[clave] = valor;
    }
  });

  it('queda registrado una sola vez, con DI completa, y encuentra el CompanyService real', async () => {
    reiniciarCachePiloto();
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { AppModule } = require('../../app.module');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { CompanyService } = require('../../company/company.service');
    modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = modulo.createNestApplication();
    const globales = ((app as any).config.getGlobalInterceptors() as Array<{ constructor: { name: string } }>).map((i) => i.constructor.name);

    expect(globales.filter((n) => n === 'IdempotencyInterceptor')).toHaveLength(1);
    // Documenta el hallazgo: corre ANTES que el interceptor de empresa. Por eso resuelve su propia empresa.
    expect(globales.indexOf('IdempotencyInterceptor')).toBeLessThan(globales.indexOf('TenantInterceptor'));

    const interceptor = (app as any).config.getGlobalInterceptors().find((i: unknown) => i instanceof IdempotencyInterceptor) as IdempotencyInterceptor;
    expect(interceptor).toBeDefined();
    const empresas = modulo.get(CompanyService, { strict: false });
    expect(empresas).toBeDefined();
    expect((interceptor as any).moduleRef).toBeInstanceOf(ModuleRef);
    expect((interceptor as any).moduleRef.get(CompanyService, { strict: false })).toBe(empresas);

    // Con ese cableado, sin `req.companyId`, resuelve la empresa con el CompanyService real y guarda la clave.
    const resolver = jest.spyOn(empresas, 'resolveForUser').mockResolvedValue({ id: 1 } as never);
    const filas: unknown[] = [];
    (interceptor as any).almacen = {
      reclamar: async (d: unknown) => {
        filas.push(d);
        return { estado: 'nuevo', id: 1 };
      },
      completar: async () => true,
      liberar: async () => undefined,
      contar: async () => undefined,
      purgar: async () => 0,
    };
    (interceptor as any).prisma = { systemSetting: { findFirst: async () => ({ value: 'observar' }) } };
    const req = {
      method: 'POST',
      originalUrl: '/api/attendance/salida',
      headers: { 'idempotency-key': 'a3f1c2d4-5b6e-4f70-8a91-0b2c3d4e5f60' },
      body: { nota: 'hola' },
      user: { id: 5 },
    };
    const res = { statusCode: 201 };
    const contexto = { getType: () => 'http', switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }) };
    const salida = await lastValueFrom(await interceptor.intercept(contexto as never, { handle: () => of({ ok: true }) } as never));
    expect(salida).toEqual({ ok: true });
    expect(resolver).toHaveBeenCalledWith({ companyId: undefined, userId: 5, isSuperAdmin: false });
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ companyId: 1, userId: 5, method: 'POST', path: '/api/attendance/salida' });
  });
});
