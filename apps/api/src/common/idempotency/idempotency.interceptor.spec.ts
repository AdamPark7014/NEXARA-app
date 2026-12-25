import { EventEmitter } from 'node:events';
import 'reflect-metadata';
import { Controller, ForbiddenException, HttpException, Module, Post, Body, Req } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { defer, lastValueFrom } from 'rxjs';
import { CompanyService } from '../../company/company.service';
import { PrismaService } from '../../prisma/prisma.service';
import { reiniciarCachePiloto } from '../piloto/interruptor-piloto';
import {
  ALMACEN_CLAVES,
  type AlmacenClaves,
  type CampoContador,
  type DatosReclamo,
  type ReclamoClave,
} from './almacen-claves';
import { huellaDeClave } from './clave-idempotencia';
import { IdempotencyInterceptor } from './idempotency.interceptor';
import {
  CODIGOS_QUE_LAS_APPS_DESCARTAN,
  LIMPIEZA_CADA_MS,
  RESPUESTA_MAX_CARACTERES,
  VIDA_EN_CURSO_SEG,
  VIDA_TERMINADA_SEG,
} from './idempotencia-reglas';

type Fila = Record<string, any>;

const CLAVE = 'a3f1c2d4-5b6e-4f70-8a91-0b2c3d4e5f60';
const RUTA = '/api/attendance/salida';

/** El almacén en memoria: las mismas reglas que el SQL de `AlmacenPrisma` (lo comprueba `almacen-claves.pg.spec.ts`). */
class AlmacenMemoria implements AlmacenClaves {
  filas = new Map<string, Fila>();
  reloj = { ahora: 1_000_000_000 };
  secuencia = 0;
  purgas = 0;
  fallaAlReclamar = false;
  fallaAlCompletar = false;

  private llave = (d: { companyId: number; key: string; method: string; path: string }) => `${d.companyId}|${d.key}|${d.method}|${d.path}`;

  async reclamar(d: DatosReclamo): Promise<ReclamoClave> {
    if (this.fallaAlReclamar) throw new Error('base caída');
    const k = this.llave(d);
    const fila = this.filas.get(k);
    const vence = this.reloj.ahora + d.vidaEnCursoSeg * 1000;
    if (!fila) {
      const nueva = { id: ++this.secuencia, companyId: d.companyId, key: d.key, method: d.method, path: d.path, userId: d.userId, requestHash: d.requestHash, statusCode: 0, responseBody: null, expiresAt: vence };
      this.filas.set(k, nueva);
      return { estado: 'nuevo', id: nueva.id };
    }
    if (fila['expiresAt'] <= this.reloj.ahora) {
      Object.assign(fila, { userId: d.userId, requestHash: d.requestHash, statusCode: 0, responseBody: null, expiresAt: vence });
      return { estado: 'nuevo', id: fila['id'] };
    }
    return {
      estado: 'existente',
      fila: {
        id: fila['id'],
        userId: fila['userId'],
        requestHash: fila['requestHash'],
        statusCode: fila['statusCode'],
        responseBody: fila['responseBody'],
        terminada: fila['statusCode'] > 0,
        vencida: false,
      },
    };
  }

  private porId(id: number, companyId: number) {
    return [...this.filas.values()].find((f) => f['id'] === id && f['companyId'] === companyId);
  }

  async completar(id: number, companyId: number, statusCode: number, respuestaJson: string, vidaSeg: number): Promise<boolean> {
    if (this.fallaAlCompletar) throw new Error('base caída');
    const f = this.porId(id, companyId);
    if (!f || f['statusCode'] !== 0) return false;
    f['statusCode'] = statusCode;
    f['responseBody'] = JSON.parse(respuestaJson);
    f['expiresAt'] = this.reloj.ahora + vidaSeg * 1000;
    return true;
  }

  async liberar(id: number, companyId: number): Promise<void> {
    const f = this.porId(id, companyId);
    if (f && f['statusCode'] === 0) this.filas.delete(this.llave(f as never));
  }

  async contar(id: number, companyId: number, campo: CampoContador): Promise<void> {
    const f = this.porId(id, companyId);
    if (f && f['statusCode'] > 0 && f['responseBody']) f['responseBody'][campo] = (f['responseBody'][campo] ?? 0) + 1;
  }

  async purgar(): Promise<number> {
    this.purgas += 1;
    let n = 0;
    for (const [k, f] of this.filas) {
      if (f['expiresAt'] < this.reloj.ahora) {
        this.filas.delete(k);
        n += 1;
      }
    }
    return n;
  }

  todas(): Fila[] {
    return [...this.filas.values()];
  }
}

/** Reglas de `CompanyService.resolveForUser`, en chico: membresías por persona, empresa 1 primaria. */
function armarEmpresas(membresias: Record<number, number[]> = { 5: [1], 8: [1, 2], 9: [2] }, porOmision: Record<number, number> = { 8: 1, 9: 2 }) {
  return {
    resolveForUser: jest.fn(async ({ companyId, userId, isSuperAdmin }: { companyId?: number; userId?: number; isSuperAdmin?: boolean }) => {
      if (!userId) return { id: 1 };
      if (isSuperAdmin) return { id: companyId || 1 };
      if (companyId) {
        if (!(membresias[userId] ?? []).includes(companyId)) throw new ForbiddenException('No tienes acceso a esta empresa');
        return { id: companyId };
      }
      return { id: porOmision[userId] ?? 1 };
    }),
  };
}

function armarInterceptor(opciones: { modo?: string | null; almacen?: AlmacenMemoria; empresas?: ReturnType<typeof armarEmpresas> | null } = {}) {
  const almacen = opciones.almacen ?? new AlmacenMemoria();
  const empresas = opciones.empresas === undefined ? armarEmpresas() : opciones.empresas;
  const prisma = { systemSetting: { findFirst: jest.fn(async () => (opciones.modo == null ? null : { value: opciones.modo })) } };
  const moduleRef = { get: jest.fn(() => { if (!empresas) throw new Error('sin CompanyService'); return empresas; }) };
  const interceptor = new IdempotencyInterceptor(prisma as never, moduleRef as never, almacen);
  interceptor.esperaEnCursoMs = 300;
  interceptor.pasoEsperaMs = 5;
  return { interceptor, almacen, empresas, prisma, moduleRef };
}

function peticion(cambios: Fila = {}, cabeceras: Fila = {}): Fila {
  return {
    method: 'POST',
    originalUrl: RUTA,
    headers: { 'idempotency-key': CLAVE, 'content-type': 'application/json', ...cabeceras },
    body: { nota: 'Llegan el lunes.' },
    user: { id: 5 },
    ...cambios,
  };
}

function respuesta(estado = 201): Fila {
  const res: Fila = {
    statusCode: estado,
    cabeceras: {} as Record<string, string>,
    status(codigo: number) {
      res['statusCode'] = codigo;
      return res;
    },
    setHeader(nombre: string, valor: string) {
      res['cabeceras'][nombre] = valor;
    },
  };
  return res;
}

const contexto = (req: Fila, res: Fila) =>
  ({ getType: () => 'http', switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }) }) as never;

/** Una petición completa por el interceptor. `manejador` es lo que haría el controlador; cuenta cuántas veces corrió. */
async function enviar(
  interceptor: IdempotencyInterceptor,
  req: Fila,
  manejador: () => Promise<unknown> | unknown,
  res: Fila = respuesta(),
): Promise<{ cuerpo: unknown; res: Fila }> {
  const next = { handle: () => defer(async () => manejador()) };
  const observable = await interceptor.intercept(contexto(req, res), next as never);
  const cuerpo = await lastValueFrom(observable);
  return { cuerpo, res };
}

function contador(cuerpo: unknown = { id: 1, nota: 'Llegan el lunes.' }) {
  const corre = jest.fn(async () => cuerpo);
  return corre;
}

beforeEach(() => {
  reiniciarCachePiloto();
});

describe('el interceptor resuelve su propia empresa (el hallazgo: corría antes de TenantInterceptor)', () => {
  it('sin `req.companyId`, igual guarda la clave con la empresa que resuelve CompanyService', async () => {
    const { interceptor, almacen, empresas } = armarInterceptor({ modo: 'observar' });
    const req = peticion();
    expect(req['companyId']).toBeUndefined();
    await enviar(interceptor, req, contador());
    expect(empresas!.resolveForUser).toHaveBeenCalledWith({ companyId: undefined, userId: 5, isSuperAdmin: false });
    expect(almacen.todas()).toHaveLength(1);
    expect(almacen.todas()[0]).toMatchObject({ companyId: 1, userId: 5, method: 'POST', path: RUTA, statusCode: 201 });
  });

  it('respeta `X-Company-Id` con las mismas reglas de membresía', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'observar' });
    await enviar(interceptor, peticion({ user: { id: 8 } }, { 'x-company-id': '2' }), contador());
    expect(almacen.todas()[0]).toMatchObject({ companyId: 2, userId: 8 });
  });

  it('una empresa que la persona no tiene: no hace nada (el 403 es de TenantInterceptor) y la petición corre', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'activo' });
    const corre = contador();
    const r = await enviar(interceptor, peticion({ user: { id: 5 } }, { 'x-company-id': '2' }), corre);
    expect(corre).toHaveBeenCalledTimes(1);
    expect(r.cuerpo).toEqual({ id: 1, nota: 'Llegan el lunes.' });
    expect(almacen.todas()).toHaveLength(0);
  });

  it('portales, rutas sin sesión y llaves sin empresa: no se toca nada', async () => {
    const { interceptor, almacen, empresas } = armarInterceptor({ modo: 'activo' });
    const corre = contador();
    await enviar(interceptor, peticion({ user: { id: null, isClient: true } }), corre);
    await enviar(interceptor, peticion({ user: { id: null, isBranchUser: true } }), corre);
    await enviar(interceptor, peticion({ user: undefined }), corre);
    await enviar(interceptor, peticion({ user: { id: 0 } }), corre);
    expect(corre).toHaveBeenCalledTimes(4);
    expect(almacen.todas()).toHaveLength(0);
    expect(empresas!.resolveForUser).not.toHaveBeenCalled();
  });

  it('una llave de API trae su empresa de la guardia: se guarda con ella y sin persona', async () => {
    const { interceptor, almacen, empresas } = armarInterceptor({ modo: 'observar' });
    await enviar(interceptor, peticion({ user: { id: 0, apiKeyId: 7 }, apiKeyId: 7, companyId: 2 }), contador());
    expect(empresas!.resolveForUser).not.toHaveBeenCalled();
    expect(almacen.todas()[0]).toMatchObject({ companyId: 2, userId: null });
    expect(almacen.todas()[0]!['key']).toMatch(/^k7:[0-9a-f]{64}$/);
  });

  it('si otra guardia ya puso una empresa distinta, no hay certeza: no hace nada', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'observar' });
    await enviar(interceptor, peticion({ companyId: 2 }), contador());
    expect(almacen.todas()).toHaveLength(0);
  });

  it('si CompanyService no se encuentra, deja pasar la petición como hoy', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'activo', empresas: null });
    const corre = contador();
    await enviar(interceptor, peticion(), corre);
    await enviar(interceptor, peticion(), corre);
    expect(corre).toHaveBeenCalledTimes(2);
    expect(almacen.todas()).toHaveLength(0);
  });
});

describe('modo apagado: no toca nada', () => {
  it('ni resuelve empresa, ni guarda, ni contesta; la petición corre cada vez', async () => {
    const { interceptor, almacen, empresas } = armarInterceptor({ modo: 'apagado' });
    const corre = contador();
    await enviar(interceptor, peticion(), corre);
    await enviar(interceptor, peticion(), corre);
    expect(corre).toHaveBeenCalledTimes(2);
    expect(almacen.todas()).toHaveLength(0);
    expect(empresas!.resolveForUser).not.toHaveBeenCalled();
  });

  it('tampoco rechaza una clave larga (antes respondía 409)', async () => {
    const { interceptor } = armarInterceptor({ modo: 'apagado' });
    const corre = contador();
    await enviar(interceptor, peticion({}, { 'idempotency-key': 'x'.repeat(121) }), corre);
    expect(corre).toHaveBeenCalledTimes(1);
  });
});

describe('modo observar (sin fila del interruptor es el modo por omisión): guarda y cuenta, pero deja pasar', () => {
  it.each([[null], ['observar']])('con el interruptor en %p: guarda la primera y cuenta las repeticiones sin contestarlas', async (modo) => {
    const { interceptor, almacen } = armarInterceptor({ modo });
    const corre = contador({ id: 1 });
    const primera = await enviar(interceptor, peticion(), corre);
    expect(almacen.todas()).toHaveLength(1);
    expect(almacen.todas()[0]).toMatchObject({ statusCode: 201, responseBody: { v: 1, vacio: false, cuerpo: { id: 1 } } });

    const otraRespuesta = contador({ id: 2 });
    const segunda = await enviar(interceptor, peticion(), otraRespuesta);
    const tercera = await enviar(interceptor, peticion(), otraRespuesta);
    // La petición corrió las tres veces, como hoy, y cada una contestó lo suyo.
    expect(corre).toHaveBeenCalledTimes(1);
    expect(otraRespuesta).toHaveBeenCalledTimes(2);
    expect(primera.cuerpo).toEqual({ id: 1 });
    expect(segunda.cuerpo).toEqual({ id: 2 });
    expect(tercera.res['cabeceras']['Idempotent-Replayed']).toBeUndefined();
    // Lo guardado sigue siendo lo de la primera, con las dos repeticiones contadas.
    expect(almacen.todas()[0]!['responseBody']).toEqual({ v: 1, vacio: false, cuerpo: { id: 1 }, repeticiones: 2 });
    expect(interceptor.contadores).toMatchObject({ reclamadas: 1, terminadas: 1, repeticiones: 2, repetidasContestadas: 0 });
  });

  it('la misma clave con otro cuerpo se cuenta y NO se rechaza', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'observar' });
    await enviar(interceptor, peticion(), contador());
    const corre = contador({ id: 9 });
    const r = await enviar(interceptor, peticion({ body: { nota: 'Otra cosa.' } }), corre);
    expect(r.cuerpo).toEqual({ id: 9 });
    expect(corre).toHaveBeenCalledTimes(1);
    expect(almacen.todas()[0]!['responseBody']['cuerposDistintos']).toBe(1);
  });

  it('una repetición mientras la primera sigue en curso pasa sin esperar y se cuenta', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'observar' });
    let soltar!: () => void;
    const detenida = new Promise<void>((r) => (soltar = r));
    const primera = enviar(interceptor, peticion(), async () => {
      await detenida;
      return { id: 1 };
    });
    await new Promise((r) => setImmediate(r));
    const corre = contador({ id: 2 });
    const t0 = Date.now();
    const segunda = await enviar(interceptor, peticion(), corre);
    expect(Date.now() - t0).toBeLessThan(100);
    expect(segunda.cuerpo).toEqual({ id: 2 });
    expect(interceptor.contadores.enCurso).toBe(1);
    soltar();
    await primera;
    expect(almacen.todas()[0]!['statusCode']).toBe(201);
  });
});

describe('claves del primer envío (`envio-`, las apps desde el 25-12-2026)', () => {
  const nueva = { headers: { 'idempotency-key': 'envio-3f1c2d4a-5b6e-4f70-8a91-0b2c3d4e5f60' } };

  it.each([[null], ['observar'], ['activo']])('con el interruptor en %p: si la respuesta se perdió, el segundo toque recibe lo ya guardado y no se hace dos veces', async (modo) => {
    const { interceptor } = armarInterceptor({ modo });
    await enviar(interceptor, peticion(nueva), contador({ id: 1 }));
    const otra = contador({ id: 2 });
    // La cola de Android le agrega `offline: true` al mismo cuerpo.
    const r = await enviar(interceptor, peticion({ ...nueva, body: { ...peticion()['body'], offline: true } }), otra);
    expect(otra).not.toHaveBeenCalled();
    expect(r.cuerpo).toEqual({ id: 1 });
  });

  const conFoto = () => ({
    headers: { ...nueva.headers, 'content-type': 'multipart/form-data; boundary=xyz', 'content-length': '3000000' },
    body: undefined,
  });

  it('un PDF que el manejador escribe él mismo se vuelve a generar: no se contesta en blanco', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'observar' });
    const corre = jest.fn(async () => undefined);
    const conPdf = () => ({ ...respuesta(200), getHeader: () => 'application/pdf' });
    for (let i = 0; i < 2; i++) await enviar(interceptor, peticion({}, { 'idempotency-key': `envio-${CLAVE}` }), corre, conPdf());
    expect(corre).toHaveBeenCalledTimes(2);
    expect(almacen.todas()).toHaveLength(0);
  });

  it('un formulario con foto (viático, gasto, pago) tampoco se hace dos veces', async () => {
    const { interceptor } = armarInterceptor({ modo: null });
    await enviar(interceptor, peticion(conFoto()), contador({ id: 1 }));
    const otra = contador({ id: 2 });
    const r = await enviar(interceptor, peticion(conFoto()), otra);
    expect(otra).not.toHaveBeenCalled();
    expect(r.cuerpo).toEqual({ id: 1 });
  });

  it('si la foto se cortó a medio subir, la clave se suelta y el reintento corre', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: null });
    const cortada = Object.assign(new EventEmitter(), peticion(conFoto()), { complete: false });
    void enviar(interceptor, cortada, () => new Promise(() => undefined));
    await new Promise((r) => setTimeout(r, 20));
    expect(almacen.todas()).toHaveLength(1);
    cortada.emit('close');
    const r = await enviar(interceptor, peticion(conFoto()), contador({ id: 2 }));
    expect(r.cuerpo).toEqual({ id: 2 });
  });

  it('apagado sigue apagando todo', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'apagado' });
    await enviar(interceptor, peticion(nueva), contador({ id: 1 }));
    const r = await enviar(interceptor, peticion(nueva), contador({ id: 2 }));
    expect(r.cuerpo).toEqual({ id: 2 });
    expect(almacen.todas()).toHaveLength(0);
  });
});

describe('modo activo: contesta lo guardado', () => {
  it('la repetición recibe el mismo cuerpo y el mismo código, sin correr la petición', async () => {
    const { interceptor } = armarInterceptor({ modo: 'activo' });
    const corre = contador({ id: 1, nota: 'Llegan el lunes.' });
    const primera = await enviar(interceptor, peticion(), corre);
    const nada = contador({ id: 99 });
    const segunda = await enviar(interceptor, peticion(), nada, respuesta(200));
    expect(nada).not.toHaveBeenCalled();
    expect(segunda.cuerpo).toEqual(primera.cuerpo);
    expect(segunda.res['statusCode']).toBe(201);
    expect(segunda.res['cabeceras']['Idempotent-Replayed']).toBe('true');
  });

  it('una respuesta vacía (204) también se repite vacía y con su código', async () => {
    const { interceptor } = armarInterceptor({ modo: 'activo' });
    await enviar(interceptor, peticion({ method: 'DELETE' }), async () => undefined, respuesta(204));
    const nada = jest.fn(async () => 'no debía correr');
    const segunda = await enviar(interceptor, peticion({ method: 'DELETE' }), nada, respuesta(200));
    expect(nada).not.toHaveBeenCalled();
    expect(segunda.cuerpo).toBeUndefined();
    expect(segunda.res['statusCode']).toBe(204);
  });

  it('la misma clave con otro cuerpo NO es un 409 ni contesta lo guardado: la petición corre como una normal y se cuenta', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'activo' });
    await enviar(interceptor, peticion(), contador({ id: 1 }));
    const corre = contador({ id: 2 });
    const res = respuesta(201);
    const r = await enviar(interceptor, peticion({ body: { nota: 'Otra cosa.' } }), corre, res);
    expect(corre).toHaveBeenCalledTimes(1);
    expect(r.cuerpo).toEqual({ id: 2 });
    expect(res['statusCode']).toBe(201);
    expect(res['cabeceras']['Idempotent-Replayed']).toBeUndefined();
    expect(interceptor.contadores).toMatchObject({ cuerposDistintos: 1, repetidasContestadas: 0 });
    // Lo guardado sigue siendo lo de la primera, con el cuerpo distinto contado; la petición «pasada» no guarda nada.
    expect(almacen.todas()).toHaveLength(1);
    expect(almacen.todas()[0]!['responseBody']).toEqual({ v: 1, vacio: false, cuerpo: { id: 1 }, cuerposDistintos: 1 });
  });

  it('la checada con `offline: true` y la misma clave que otra sin él es la misma: contesta lo guardado y no checa dos veces', async () => {
    // Android agrega `offline: true` al encolar lo que ya había intentado con la misma clave.
    const { interceptor, almacen } = armarInterceptor({ modo: 'activo' });
    const ruta = '/api/attendance';
    const checada = { type: 'ENTRADA', latitude: 19.04, longitude: -98.2 };
    await enviar(interceptor, peticion({ originalUrl: ruta, body: checada }), contador({ id: 10 }));
    const corre = contador({ id: 11 });
    const r = await enviar(interceptor, peticion({ originalUrl: ruta, body: { offline: true, ...checada } }), corre);
    expect(corre).not.toHaveBeenCalled();
    expect(r.cuerpo).toEqual({ id: 10 });
    expect(almacen.todas()[0]!['responseBody']['cuerposDistintos']).toBeUndefined();
  });

  it('tras una con otro cuerpo, un reenvío idéntico al primero sigue recibiendo lo guardado', async () => {
    const { interceptor } = armarInterceptor({ modo: 'activo' });
    await enviar(interceptor, peticion(), contador({ id: 1 }));
    await enviar(interceptor, peticion({ body: { nota: 'Otra cosa.' } }), contador({ id: 2 }));
    const nada = contador({ id: 3 });
    const r = await enviar(interceptor, peticion(), nada);
    expect(nada).not.toHaveBeenCalled();
    expect(r.cuerpo).toEqual({ id: 1 });
    expect(r.res['cabeceras']['Idempotent-Replayed']).toBe('true');
  });

  it('el cuerpo cuenta con su cadena de consulta: la misma ruta con otra consulta es otra petición (corre, no es un 409)', async () => {
    const { interceptor } = armarInterceptor({ modo: 'activo' });
    await enviar(interceptor, peticion({ originalUrl: `${RUTA}?a=1` }), contador({ id: 1 }));
    const corre = contador({ id: 2 });
    const r = await enviar(interceptor, peticion({ originalUrl: `${RUTA}?a=2` }), corre);
    expect(corre).toHaveBeenCalledTimes(1);
    expect(r.cuerpo).toEqual({ id: 2 });
    expect(interceptor.contadores.cuerposDistintos).toBe(1);
  });

  it('una fila guardada con un código que no es de éxito no se contesta jamás (una app lo descartaría): la petición corre', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'activo' });
    await enviar(interceptor, peticion(), contador({ id: 1 }));
    // Una base tocada a mano o una versión vieja dejó un 409 guardado con la misma clave y el mismo cuerpo.
    almacen.todas()[0]!['statusCode'] = 409;
    const corre = contador({ id: 2 });
    const res = respuesta(201);
    const r = await enviar(interceptor, peticion(), corre, res);
    expect(corre).toHaveBeenCalledTimes(1);
    expect(r.cuerpo).toEqual({ id: 2 });
    expect(res['statusCode']).toBe(201);
    expect(res['cabeceras']['Idempotent-Replayed']).toBeUndefined();
  });

  it('una clave vencida (24 h) se trata como una petición nueva', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'activo' });
    await enviar(interceptor, peticion(), contador({ id: 1 }));
    almacen.reloj.ahora += VIDA_TERMINADA_SEG * 1000 - 1;
    const antes = contador();
    await enviar(interceptor, peticion(), antes);
    expect(antes).not.toHaveBeenCalled();
    almacen.reloj.ahora += 2;
    const nueva = contador({ id: 2 });
    const r = await enviar(interceptor, peticion(), nueva);
    expect(nueva).toHaveBeenCalledTimes(1);
    expect(r.cuerpo).toEqual({ id: 2 });
  });

  it('un «en curso» cuyo proceso murió (120 s) lo toma la siguiente petición', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'activo' });
    // Una petición reclamó la clave y nunca terminó.
    await almacen.reclamar({ companyId: 1, key: `u5:${huellaDeClave(CLAVE)}`, method: 'POST', path: RUTA, requestHash: 'x', userId: 5, vidaEnCursoSeg: VIDA_EN_CURSO_SEG });
    almacen.reloj.ahora += VIDA_EN_CURSO_SEG * 1000 + 1;
    const corre = contador({ id: 7 });
    const r = await enviar(interceptor, peticion(), corre);
    expect(corre).toHaveBeenCalledTimes(1);
    expect(r.cuerpo).toEqual({ id: 7 });
  });
});

describe('los tres modos, con la misma clave y el cuerpo igual o distinto: ninguno responde un código que una app descarte', () => {
  // [modo, mismo cuerpo, ¿corre la segunda?, ¿contesta lo guardado?, lo que queda contado en la fila de la primera]
  const casos: Array<[string, boolean, boolean, boolean, Record<string, number>]> = [
    ['apagado', true, true, false, {}],
    ['apagado', false, true, false, {}],
    ['observar', true, true, false, { repeticiones: 1 }],
    ['observar', false, true, false, { cuerposDistintos: 1 }],
    ['activo', true, false, true, {}],
    ['activo', false, true, false, { cuerposDistintos: 1 }],
  ];

  it.each(casos)('modo %s, cuerpo %s igual → corre la segunda: %s, contesta lo guardado: %s', async (modo, igual, correLaSegunda, contesta, contado) => {
    const { interceptor, almacen } = armarInterceptor({ modo });
    const primera = contador({ id: 1 });
    await enviar(interceptor, peticion(), primera);
    const segunda = contador({ id: 2 });
    const res = respuesta(201);
    const salida = await enviar(interceptor, peticion(igual ? {} : { body: { nota: 'Llegan el martes.' } }), segunda, res);

    expect(segunda).toHaveBeenCalledTimes(correLaSegunda ? 1 : 0);
    expect(salida.cuerpo).toEqual(contesta ? { id: 1 } : { id: 2 });
    expect(res['statusCode']).toBe(201);
    expect(res['cabeceras']['Idempotent-Replayed']).toBe(contesta ? 'true' : undefined);
    // La fila de la primera: nada en apagado; la primera respuesta intacta y solo con los contadores esperados en los otros.
    if (modo === 'apagado') {
      expect(almacen.todas()).toHaveLength(0);
    } else {
      expect(almacen.todas()).toHaveLength(1);
      expect(almacen.todas()[0]).toMatchObject({ statusCode: 201 });
      expect(almacen.todas()[0]!['responseBody']).toEqual({ v: 1, vacio: false, cuerpo: { id: 1 }, ...contado });
    }
  });

  it.each(['apagado', 'observar', 'activo'])('modo %s: con cuerpo igual o distinto, lo que contesta el propio interceptor nunca es un código que las apps descartan', async (modo) => {
    const { interceptor } = armarInterceptor({ modo });
    await enviar(interceptor, peticion(), contador());
    for (const cuerpo of [{ nota: 'Llegan el lunes.' }, { nota: 'Otra.' }, { offline: true, nota: 'Llegan el lunes.' }, {}, undefined]) {
      const res = respuesta(201);
      const r = await enviar(interceptor, peticion({ body: cuerpo }), contador({ ok: true }), res).catch((e) => e);
      expect(r).not.toBeInstanceOf(Error);
      expect(res['statusCode']).toBe(201);
    }
  });
});

describe('modo activo: una petición todavía en curso con la misma clave', () => {
  it('la segunda espera a que termine la primera y contesta lo mismo, sin correr dos veces', async () => {
    const { interceptor } = armarInterceptor({ modo: 'activo' });
    let soltar!: () => void;
    const detenida = new Promise<void>((r) => (soltar = r));
    const corre = jest.fn(async () => {
      await detenida;
      return { id: 1 };
    });
    const primera = enviar(interceptor, peticion(), corre);
    await new Promise((r) => setImmediate(r));
    const nada = contador({ id: 2 });
    const segunda = enviar(interceptor, peticion(), nada);
    setTimeout(soltar, 40);
    const [a, b] = await Promise.all([primera, segunda]);
    expect(corre).toHaveBeenCalledTimes(1);
    expect(nada).not.toHaveBeenCalled();
    expect(b.cuerpo).toEqual(a.cuerpo);
    expect(b.res['statusCode']).toBe(201);
  });

  it('si la primera no termina a tiempo, la segunda recibe 425 con Retry-After (las apps reintentan un 425, un 409 lo descartan)', async () => {
    const { interceptor } = armarInterceptor({ modo: 'activo' });
    interceptor.esperaEnCursoMs = 60;
    let soltar!: () => void;
    const detenida = new Promise<void>((r) => (soltar = r));
    const primera = enviar(interceptor, peticion(), async () => {
      await detenida;
      return { id: 1 };
    });
    await new Promise((r) => setImmediate(r));
    const res = respuesta();
    const nada = contador();
    const error = await enviar(interceptor, peticion(), nada, res).catch((e) => e);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(425);
    expect(CODIGOS_QUE_LAS_APPS_DESCARTAN).not.toContain((error as HttpException).getStatus());
    expect(res['cabeceras']['Retry-After']).toBe('2');
    expect(nada).not.toHaveBeenCalled();
    soltar();
    await primera;
  });

  it('con OTRO cuerpo también espera a la primera y luego corre como una normal (así la regla de la ruta ya ve lo guardado); nunca 409', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'activo' });
    let soltar!: () => void;
    const detenida = new Promise<void>((r) => (soltar = r));
    const primera = enviar(interceptor, peticion(), async () => {
      await detenida;
      return { id: 1 };
    });
    await new Promise((r) => setImmediate(r));
    const corre = contador({ id: 2 });
    const segunda = enviar(interceptor, peticion({ body: { nota: 'Otra cosa.' } }), corre);
    // Mientras la primera sigue en curso, la segunda no ha corrido.
    await new Promise((r) => setTimeout(r, 30));
    expect(corre).not.toHaveBeenCalled();
    soltar();
    const [a, b] = await Promise.all([primera, segunda]);
    expect(a.cuerpo).toEqual({ id: 1 });
    expect(b.cuerpo).toEqual({ id: 2 });
    expect(corre).toHaveBeenCalledTimes(1);
    expect(almacen.todas()[0]!['responseBody']).toEqual({ v: 1, vacio: false, cuerpo: { id: 1 }, cuerposDistintos: 1 });
  });

  it('con OTRO cuerpo y la primera sin terminar a tiempo: 425 (que las apps reintentan), jamás 409', async () => {
    const { interceptor } = armarInterceptor({ modo: 'activo' });
    interceptor.esperaEnCursoMs = 60;
    let soltar!: () => void;
    const detenida = new Promise<void>((r) => (soltar = r));
    const primera = enviar(interceptor, peticion(), async () => {
      await detenida;
      return { id: 1 };
    });
    await new Promise((r) => setImmediate(r));
    const error = await enviar(interceptor, peticion({ body: { nota: 'Otra cosa.' } }), contador()).catch((e) => e);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(425);
    expect(CODIGOS_QUE_LAS_APPS_DESCARTAN).not.toContain((error as HttpException).getStatus());
    soltar();
    await primera;
  });

  it('si la primera falla, la clave se libera y la que esperaba la ejecuta ella', async () => {
    const { interceptor } = armarInterceptor({ modo: 'activo' });
    const primera = enviar(interceptor, peticion(), async () => {
      await new Promise((r) => setTimeout(r, 30));
      throw new Error('falló');
    }).catch((e) => e);
    await new Promise((r) => setImmediate(r));
    const corre = contador({ id: 5 });
    const segunda = await enviar(interceptor, peticion(), corre);
    expect(((await primera) as Error).message).toBe('falló');
    expect(corre).toHaveBeenCalledTimes(1);
    expect(segunda.cuerpo).toEqual({ id: 5 });
  });
});

describe('aislamiento: una clave jamás devuelve la respuesta de otra persona, otra empresa u otra ruta', () => {
  it('la misma clave, ruta y cuerpo de dos personas de la misma empresa: cada una recibe lo suyo', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'activo' });
    const deMarco = await enviar(interceptor, peticion({ user: { id: 5 } }), contador({ autor: 'Marco' }));
    const correLuis = contador({ autor: 'Luis' });
    const deLuis = await enviar(interceptor, peticion({ user: { id: 8 } }), correLuis);
    expect(correLuis).toHaveBeenCalledTimes(1);
    expect(deMarco.cuerpo).toEqual({ autor: 'Marco' });
    expect(deLuis.cuerpo).toEqual({ autor: 'Luis' });
    expect(almacen.todas()).toHaveLength(2);
    // Y cada una, al repetir, recibe SU respuesta.
    const nada = contador({ autor: 'nadie' });
    expect((await enviar(interceptor, peticion({ user: { id: 8 } }), nada)).cuerpo).toEqual({ autor: 'Luis' });
    expect((await enviar(interceptor, peticion({ user: { id: 5 } }), nada)).cuerpo).toEqual({ autor: 'Marco' });
    expect(nada).not.toHaveBeenCalled();
  });

  it('la misma persona con la misma clave en dos empresas: dos filas, cada empresa con la suya', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'activo' });
    const e1 = await enviar(interceptor, peticion({ user: { id: 8 } }, { 'x-company-id': '1' }), contador({ empresa: 1 }));
    const e2 = await enviar(interceptor, peticion({ user: { id: 8 } }, { 'x-company-id': '2' }), contador({ empresa: 2 }));
    expect(e1.cuerpo).toEqual({ empresa: 1 });
    expect(e2.cuerpo).toEqual({ empresa: 2 });
    expect(almacen.todas().map((f) => f['companyId']).sort()).toEqual([1, 2]);
  });

  it('otra ruta u otro método con la misma clave son peticiones distintas', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'activo' });
    await enviar(interceptor, peticion(), contador({ n: 1 }));
    const otraRuta = contador({ n: 2 });
    await enviar(interceptor, peticion({ originalUrl: '/api/attendance/entrada' }), otraRuta);
    const otroMetodo = contador({ n: 3 });
    await enviar(interceptor, peticion({ method: 'PUT' }), otroMetodo);
    expect(otraRuta).toHaveBeenCalledTimes(1);
    expect(otroMetodo).toHaveBeenCalledTimes(1);
    expect(almacen.todas()).toHaveLength(3);
  });

  it('la clave de la app nunca se guarda tal cual: solo `<dueño>:<huella SHA-256>`', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'observar' });
    await enviar(interceptor, peticion(), contador());
    const guardada = almacen.todas()[0]!;
    expect(guardada['key']).toBe(`u5:${huellaDeClave(CLAVE)}`);
    expect(JSON.stringify(almacen.todas())).not.toContain(CLAVE);
    expect((guardada['key'] as string).length).toBeLessThanOrEqual(120);
  });

  it('cinturón: si la fila encontrada es de otra persona (no debería), la petición corre y no se contesta con ella', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'activo' });
    await enviar(interceptor, peticion({ user: { id: 5 } }), contador({ autor: 'Marco' }));
    // Alguien (un error, una base tocada a mano) deja la fila de Marco con otro dueño y la clave de Luis.
    const fila = almacen.todas()[0]!;
    fila['userId'] = 99;
    const corre = contador({ autor: 'Marco otra vez' });
    const r = await enviar(interceptor, peticion({ user: { id: 5 } }), corre);
    expect(corre).toHaveBeenCalledTimes(1);
    expect(r.cuerpo).toEqual({ autor: 'Marco otra vez' });
  });
});

describe('errores, cuerpos grandes, archivos y secretos', () => {
  it('un error del manejador suelta la clave: el reintento corre de verdad', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'activo' });
    const falla = await enviar(interceptor, peticion(), async () => {
      throw new Error('boom');
    }).catch((e) => e);
    expect((falla as Error).message).toBe('boom');
    expect(almacen.todas()).toHaveLength(0);
    const corre = contador({ ok: true });
    const r = await enviar(interceptor, peticion(), corre);
    expect(r.cuerpo).toEqual({ ok: true });
    expect(corre).toHaveBeenCalledTimes(1);
  });

  it('un error que viaja como respuesta (código 4xx o 5xx) tampoco se guarda', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'activo' });
    await enviar(interceptor, peticion(), contador({ error: 'mal' }), respuesta(422));
    expect(almacen.todas()).toHaveLength(0);
    await enviar(interceptor, peticion(), contador({ error: 'mal' }), respuesta(503));
    expect(almacen.todas()).toHaveLength(0);
  });

  it.each([
    ['con una llave de token', { accessToken: 'abc', ok: true }],
    ['con una contraseña anidada', { usuario: { password: 'x' } }],
    ['con una llave de API en una lista', [{ apiKey: 'nxk_123' }]],
    ['de más de 100,000 caracteres', { texto: 'x'.repeat(RESPUESTA_MAX_CARACTERES + 10) }],
    ['que es un archivo (Buffer)', Buffer.from('hola')],
    ['que es un flujo', { pipe: () => undefined }],
  ])('una respuesta %s no se guarda y esa petición queda sin protección', async (_n, cuerpo) => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'activo' });
    const corre = jest.fn(async () => cuerpo);
    await enviar(interceptor, peticion(), corre);
    await enviar(interceptor, peticion(), corre);
    expect(corre).toHaveBeenCalledTimes(2);
    expect(almacen.todas()).toHaveLength(0);
    expect(interceptor.contadores.noGuardadas).toBe(2);
  });

  it('autorizar un gasto dos veces con la misma clave: corre una vez y contesta lo guardado, sin la contraseña', async () => {
    const { interceptor } = armarInterceptor({ modo: 'activo' });
    const corre = jest.fn(async () => ({ id: 8, usuario: { id: 5, passwordHash: 'x', passwordChangedAt: null } }));
    await enviar(interceptor, peticion(), corre);
    const segunda = await enviar(interceptor, peticion(), corre);
    expect(corre).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(segunda)).not.toContain('passwordHash');
  });

  it('archivos (multipart), cuerpos de más de 1 MB, sesiones y contraseñas: no se tocan', async () => {
    const { interceptor, almacen, empresas } = armarInterceptor({ modo: 'activo' });
    const corre = contador();
    await enviar(interceptor, peticion({}, { 'content-type': 'multipart/form-data; boundary=xyz' }), corre);
    await enviar(interceptor, peticion({}, { 'content-length': '2000000' }), corre);
    await enviar(interceptor, peticion({ originalUrl: '/api/auth/login' }), corre);
    await enviar(interceptor, peticion({ originalUrl: '/api/auth/refresh' }), corre);
    await enviar(interceptor, peticion({ originalUrl: '/api/users/5/password' }), corre);
    await enviar(interceptor, peticion({ originalUrl: '/api/portal/login' }), corre);
    await enviar(interceptor, peticion({ originalUrl: '/api/integra/hik/evento' }), corre);
    await enviar(interceptor, peticion({ originalUrl: '/otra/ruta' }), corre);
    expect(corre).toHaveBeenCalledTimes(8);
    expect(almacen.todas()).toHaveLength(0);
    expect(empresas!.resolveForUser).not.toHaveBeenCalled();
  });

  it('las notas del historial llevan su propia clave de envío: este interceptor no las toca', async () => {
    const { interceptor, almacen, empresas } = armarInterceptor({ modo: 'activo' });
    const corre = contador();
    await enviar(interceptor, peticion({ originalUrl: '/api/expediente/Activity/5/notas' }), corre);
    await enviar(interceptor, peticion({ originalUrl: '/api/expediente/Activity/5/notas' }), corre);
    expect(corre).toHaveBeenCalledTimes(2);
    expect(almacen.todas()).toHaveLength(0);
    expect(empresas!.resolveForUser).not.toHaveBeenCalled();
  });

  it('un GET, una petición sin clave o con una clave inválida se dejan pasar; una clave larga ya no da 409', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'activo' });
    const corre = contador();
    await enviar(interceptor, peticion({ method: 'GET' }), corre);
    await enviar(interceptor, peticion({}, { 'idempotency-key': undefined }), corre);
    await enviar(interceptor, peticion({}, { 'idempotency-key': 'corta' }), corre);
    await enviar(interceptor, peticion({}, { 'idempotency-key': 'x'.repeat(121) }), corre);
    await enviar(interceptor, peticion({}, { 'idempotency-key': 'con espacios y cosas raras!!' }), corre);
    await enviar(interceptor, peticion({}, { 'idempotency-key': ['a'.repeat(10), 'b'.repeat(10)] }), corre);
    expect(corre).toHaveBeenCalledTimes(6);
    expect(almacen.todas()).toHaveLength(0);
  });

  it('el cuerpo se guarda como JSON simple: lo que Express habría escrito', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'activo' });
    await enviar(interceptor, peticion(), contador({ fecha: new Date('2026-11-29T00:00:00.000Z'), nada: undefined, n: 3 }));
    expect(almacen.todas()[0]!['responseBody']).toEqual({ v: 1, vacio: false, cuerpo: { fecha: '2026-11-29T00:00:00.000Z', n: 3 } });
  });
});

describe('si el almacén falla, la petición sigue (la protección es un extra)', () => {
  it.each(['observar', 'activo'])('en %s: una base caída al reclamar deja pasar la petición', async (modo) => {
    const { interceptor, almacen } = armarInterceptor({ modo });
    almacen.fallaAlReclamar = true;
    const corre = contador({ id: 1 });
    const r = await enviar(interceptor, peticion(), corre);
    expect(r.cuerpo).toEqual({ id: 1 });
    expect(corre).toHaveBeenCalledTimes(1);
    expect(interceptor.contadores.fallosDelAlmacen).toBe(1);
  });

  it('una base caída al guardar la respuesta no pierde la respuesta ni deja la clave colgada', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'activo' });
    almacen.fallaAlCompletar = true;
    const r = await enviar(interceptor, peticion(), contador({ id: 1 }));
    expect(r.cuerpo).toEqual({ id: 1 });
    expect(almacen.todas()).toHaveLength(0);
  });
});

describe('limpieza de claves vencidas', () => {
  it('borra a lo más una vez cada 10 minutos por proceso y solo cuando hay una petición con clave', async () => {
    const { interceptor, almacen } = armarInterceptor({ modo: 'observar' });
    const reloj = jest.spyOn(Date, 'now');
    try {
      const t0 = 5_000_000_000_000;
      reloj.mockReturnValue(t0);
      await enviar(interceptor, peticion(), contador());
      expect(almacen.purgas).toBe(1);
      reloj.mockReturnValue(t0 + LIMPIEZA_CADA_MS - 1);
      await enviar(interceptor, peticion({}, { 'idempotency-key': 'otra-clave-1234' }), contador());
      expect(almacen.purgas).toBe(1);
      reloj.mockReturnValue(t0 + LIMPIEZA_CADA_MS + 1);
      await enviar(interceptor, peticion({}, { 'idempotency-key': 'otra-clave-5678' }), contador());
      expect(almacen.purgas).toBe(2);
    } finally {
      reloj.mockRestore();
    }
  });

  it('una petición sin clave o en modo apagado no dispara la limpieza', async () => {
    const a = armarInterceptor({ modo: 'observar' });
    await enviar(a.interceptor, peticion({}, { 'idempotency-key': undefined }), contador());
    expect(a.almacen.purgas).toBe(0);
    reiniciarCachePiloto();
    const b = armarInterceptor({ modo: 'apagado' });
    await enviar(b.interceptor, peticion(), contador());
    expect(b.almacen.purgas).toBe(0);
  });
});

// Cada prueba de este bloque levanta un módulo de Nest y hace varias peticiones: sola tarda 1 a 2 s, pero con la suite
// completa ocupando todos los núcleos pasa de los 5 s de fábrica; si jest la corta, su cuerpo sigue corriendo y ensucia
// la caché de `leerModoPiloto` de la prueba siguiente (falla intermitente vista el 29-11-2026).
jest.setTimeout(120_000);

describe('por HTTP, con Nest de verdad y el orden de producción (corre ANTES que el interceptor de empresa)', () => {
  @Controller('api/demo')
  class DemoController {
    llamadas = 0;
    @Post('notas')
    notas(@Body() cuerpo: { texto?: string }, @Req() req: Fila) {
      this.llamadas += 1;
      return { id: this.llamadas, texto: cuerpo?.texto, autor: req.user?.id };
    }
  }

  async function levantar(modo: string | null) {
    const almacen = new AlmacenMemoria();
    const empresas = armarEmpresas();
    const guardiaDePrueba = {
      canActivate: (ctx: any) => {
        const req = ctx.switchToHttp().getRequest();
        const id = Number(req.headers['x-prueba-persona']);
        if (id) req.user = { id };
        return true;
      },
    };
    @Module({
      controllers: [DemoController],
      providers: [
        { provide: PrismaService, useValue: { systemSetting: { findFirst: async () => (modo == null ? null : { value: modo }) } } },
        { provide: CompanyService, useValue: empresas },
        { provide: ALMACEN_CLAVES, useValue: almacen },
        { provide: APP_GUARD, useValue: guardiaDePrueba },
        { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
      ],
    })
    class ModuloDePrueba {}
    const modulo = await Test.createTestingModule({ imports: [ModuloDePrueba] }).compile();
    const app = modulo.createNestApplication();
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl();
    const controlador = modulo.get(DemoController);
    const enviarHttp = (persona: number, texto: string, clave: string | null = CLAVE) =>
      fetch(`${url.replace('[::1]', '127.0.0.1')}/api/demo/notas`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-prueba-persona': String(persona), ...(clave ? { 'idempotency-key': clave } : {}) },
        body: JSON.stringify({ texto }),
      });
    return { app, almacen, controlador, enviarHttp };
  }

  it('activo: el reenvío contesta 201 con el mismo cuerpo y la petición no corre otra vez; otra persona no recibe lo ajeno', async () => {
    const { app, controlador, enviarHttp, almacen } = await levantar('activo');
    try {
      const a = await enviarHttp(5, 'hola');
      const cuerpoA = await a.json();
      expect(a.status).toBe(201);
      expect(a.headers.get('idempotent-replayed')).toBeNull();

      const b = await enviarHttp(5, 'hola');
      expect(b.status).toBe(201);
      expect(await b.json()).toEqual(cuerpoA);
      expect(b.headers.get('idempotent-replayed')).toBe('true');
      expect(controlador.llamadas).toBe(1);

      const c = await enviarHttp(8, 'hola');
      const cuerpoC = (await c.json()) as Fila;
      expect(c.status).toBe(201);
      expect(cuerpoC['autor']).toBe(8);
      expect(controlador.llamadas).toBe(2);
      expect(almacen.todas()).toHaveLength(2);

      // La misma clave con otro cuerpo: ya NO es un 409 (una app lo descartaría). Corre como una petición normal.
      const d = await enviarHttp(5, 'otro texto');
      expect(d.status).toBe(201);
      expect(d.headers.get('idempotent-replayed')).toBeNull();
      expect(((await d.json()) as Fila)['texto']).toBe('otro texto');
      expect(controlador.llamadas).toBe(3);
      // Y un reenvío idéntico al primero sigue recibiendo lo guardado.
      const e = await enviarHttp(5, 'hola');
      expect(e.status).toBe(201);
      expect(e.headers.get('idempotent-replayed')).toBe('true');
      expect(controlador.llamadas).toBe(3);
    } finally {
      await app.close();
    }
  });

  it('observar: guarda y cuenta, pero la petición corre cada vez y no hay cabecera de repetida', async () => {
    const { app, controlador, enviarHttp, almacen } = await levantar(null);
    try {
      await enviarHttp(5, 'hola');
      const b = await enviarHttp(5, 'hola');
      expect(b.status).toBe(201);
      expect(b.headers.get('idempotent-replayed')).toBeNull();
      expect(controlador.llamadas).toBe(2);
      expect(almacen.todas()[0]!['responseBody']['repeticiones']).toBe(1);
    } finally {
      await app.close();
    }
  });

  it('apagado: no guarda nada; sin sesión (ruta pública) o sin clave tampoco', async () => {
    const apagado = await levantar('apagado');
    try {
      await apagado.enviarHttp(5, 'hola');
      await apagado.enviarHttp(5, 'hola');
      expect(apagado.controlador.llamadas).toBe(2);
      expect(apagado.almacen.todas()).toHaveLength(0);
    } finally {
      await apagado.app.close();
    }
    reiniciarCachePiloto();
    const activo = await levantar('activo');
    try {
      await activo.enviarHttp(0, 'sin sesión');
      await activo.enviarHttp(5, 'sin clave', null);
      await activo.enviarHttp(5, 'sin clave', null);
      expect(activo.almacen.todas()).toHaveLength(0);
      expect(activo.controlador.llamadas).toBe(3);
    } finally {
      await activo.app.close();
    }
  });
});

