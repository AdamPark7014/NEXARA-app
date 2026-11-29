/**
 * Una ruta `@Sse` devuelve un flujo que no termina. `TenantInterceptor` lo envolvía con `lastValueFrom(next.handle())`,
 * que espera al ÚLTIMO valor: el cliente recibía los encabezados y ningún evento, y al irse el cliente el flujo del
 * controlador (un `interval` que consulta la base) quedaba suscrito para siempre.
 *
 * Aquí corre una app de Nest de verdad (servidor HTTP real, cliente `http`), con el `TenantInterceptor` global y el
 * `CompanyService` real; lo único simulado es la base y el guardia (un middleware que pone `req.user`).
 */
import 'reflect-metadata';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Controller, Get, Logger, NotFoundException, type INestApplication, Sse } from '@nestjs/common';
import { SSE_METADATA } from '@nestjs/common/constants';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { Observable, concatMap, finalize, interval, map, of } from 'rxjs';
import { CompanyService } from '../../company/company.service.js';
import { CurrentCompanyId } from './current-company.decorator.js';
import { getRequestCompanyId, getRequestUserId } from './tenant-context.js';
import { TenantInterceptor } from './tenant.interceptor.js';

const PRINCIPAL = 1;
const OTRA = 2;

/** Cada ejecución de un flujo y cada cierre, para comprobar que se suscribe una vez y se cancela al irse el cliente. */
const bitacora = { abiertos: 0, cerrados: 0, normales: 0 };

/** La base simulada se cae cuando `caida` es true. El texto es el que da Prisma de verdad: trae el host y el puerto internos. */
const estadoBase = { caida: false };
const TEXTO_DE_LA_BASE = "Invalid `prisma.companyProfile.findFirst()` invocation: Can't reach database server at `nexara-db-prod:5432`";

type Evento = { data: Record<string, unknown> };

@Controller('flujo')
class FlujoController {
  /** Cada 15 ms, con la empresa y la persona que ve el controlador en ESE momento. */
  @Sse('vivo')
  vivo(): Observable<Evento> {
    bitacora.abiertos += 1;
    return interval(15).pipe(
      map((n) => ({ data: { n, empresa: getRequestCompanyId(), persona: getRequestUserId() } })),
      finalize(() => {
        bitacora.cerrados += 1;
      }),
    );
  }

  /** Lo mismo, pero leyendo el contexto DESPUÉS de esperar: el contexto no puede acabarse con el primer evento. */
  @Sse('vivo-async')
  vivoAsync(): Observable<Evento> {
    return interval(15).pipe(
      concatMap(async (n) => {
        await new Promise((r) => setTimeout(r, 5));
        return { data: { n, empresa: getRequestCompanyId(), persona: getRequestUserId() } };
      }),
    );
  }

  /** Como `integra/push/stream`: la empresa llega por `@CurrentCompanyId()`, que lee `req.companyId` al invocar al controlador. */
  @Sse('decorador')
  decorador(@CurrentCompanyId() empresa: number | null): Observable<Evento> {
    return interval(15).pipe(map((n) => ({ data: { n, empresa } })));
  }

  /** Un flujo que sí termina (tres eventos): su cierre llega al cliente sin cambios. */
  @Sse('corto')
  corto(): Observable<Evento> {
    return of(1, 2, 3).pipe(map((n) => ({ data: { n, empresa: getRequestCompanyId() } })));
  }

  @Get('normal')
  normal() {
    bitacora.normales += 1;
    return { empresa: getRequestCompanyId(), persona: getRequestUserId() };
  }

  @Get('despues-de-esperar')
  async despuesDeEsperar() {
    await new Promise((r) => setTimeout(r, 10));
    return { empresa: getRequestCompanyId() };
  }

  @Get('varios')
  varios() {
    return of(1, 2, 3);
  }

  @Get('falla')
  falla() {
    throw new NotFoundException('Esto no existe');
  }
}

const armarServicio = (membresias: Array<{ userId: number; companyId: number; isDefault?: boolean }>) => {
  const empresas = [PRINCIPAL, OTRA];
  const prisma = {
    companyProfile: {
      findFirst: jest.fn(async () => {
        if (estadoBase.caida) throw new Error(TEXTO_DE_LA_BASE);
        return { id: PRINCIPAL, isPrimary: true };
      }),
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
  return new CompanyService(prisma as any);
};

type Cliente = {
  estado: number;
  tipo: string | undefined;
  eventos: Array<Record<string, any>>;
  /** Todo el texto que llegó por el socket, tal cual (para comprobar lo que NO debe aparecer en ninguna parte). */
  crudo: () => string;
  esperar: (cuantos: number, ms: number) => Promise<Array<Record<string, any>>>;
  cerrar: () => void;
};

/** Abre un flujo SSE y va juntando los eventos `data:` que llegan. Rechaza si ni siquiera llegan los encabezados. */
function abrirFlujo(base: string, ruta: string, headers: http.OutgoingHttpHeaders = {}): Promise<Cliente> {
  return new Promise((resolve, reject) => {
    const eventos: Array<Record<string, any>> = [];
    let pendiente = '';
    let crudo = '';
    const aviso = new Set<() => void>();
    const peticion = http.get(`${base}${ruta}`, { headers: { accept: 'text/event-stream', ...headers } }, (res) => {
      res.setEncoding('utf8');
      res.on('data', (trozo: string) => {
        pendiente += trozo;
        crudo += trozo;
        const bloques = pendiente.split('\n\n');
        pendiente = bloques.pop() ?? '';
        for (const bloque of bloques) {
          const lineas = bloque.split('\n');
          const tipo = lineas.find((l) => l.startsWith('event:'))?.slice(6).trim();
          const datos = lineas.filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
          if (!datos) continue;
          let valor: any;
          try {
            valor = JSON.parse(datos);
          } catch {
            valor = { texto: datos };
          }
          eventos.push(tipo ? { __evento: tipo, ...valor } : valor);
        }
        aviso.forEach((f) => f());
      });
      res.on('error', () => undefined);
      resolve({
        estado: res.statusCode ?? 0,
        tipo: res.headers['content-type'],
        eventos,
        crudo: () => crudo,
        esperar: (cuantos, ms) =>
          new Promise((listo) => {
            const revisar = () => {
              if (eventos.length >= cuantos) {
                aviso.delete(revisar);
                clearTimeout(reloj);
                listo(eventos.slice());
              }
            };
            const reloj = setTimeout(() => {
              aviso.delete(revisar);
              listo(eventos.slice());
            }, ms);
            aviso.add(revisar);
            revisar();
          }),
        cerrar: () => {
          res.destroy();
          peticion.destroy();
        },
      });
    });
    peticion.on('error', reject);
    peticion.setTimeout(3000, () => {
      peticion.destroy(new Error('no llegaron ni los encabezados'));
    });
  });
}

/** Espera a que `condicion` se cumpla, hasta `ms`. */
async function hasta(condicion: () => boolean, ms: number): Promise<boolean> {
  const limite = Date.now() + ms;
  while (Date.now() < limite) {
    if (condicion()) return true;
    await new Promise((r) => setTimeout(r, 10));
  }
  return condicion();
}

const persona = (id: number, extra: Record<string, unknown> = {}) => ({ 'x-test-user': JSON.stringify({ id, isSuperAdmin: false, ...extra }) });
const cabecera = (id: number | string) => ({ 'x-company-id': String(id) });

describe('TenantInterceptor con rutas @Sse y respuestas normales (Nest de verdad)', () => {
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    const servicio = armarServicio([
      { userId: 42, companyId: OTRA, isDefault: true },
      { userId: 43, companyId: PRINCIPAL, isDefault: true },
    ]);
    const modulo = await Test.createTestingModule({
      controllers: [FlujoController],
      providers: [
        { provide: CompanyService, useValue: servicio },
        { provide: APP_INTERCEPTOR, useClass: TenantInterceptor },
      ],
    }).compile();
    app = modulo.createNestApplication({ logger: false });
    // El guardia real pone `req.user` antes de los interceptores; aquí lo hace un middleware con la cabecera de prueba.
    app.use((req: any, _res: unknown, next: () => void) => {
      const crudo = req.headers['x-test-user'];
      if (typeof crudo === 'string') req.user = JSON.parse(crudo);
      next();
    });
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    bitacora.abiertos = 0;
    bitacora.cerrados = 0;
    bitacora.normales = 0;
  });

  // El cierre de un flujo llega al servidor un instante después de que el cliente cuelga: que ese cierre no caiga en
  // la cuenta de la prueba siguiente.
  afterEach(async () => {
    await hasta(() => bitacora.cerrados >= bitacora.abiertos, 3000);
  });

  it('Nest marca las rutas @Sse con la misma clave que busca el interceptor', () => {
    expect(SSE_METADATA).toBe('__sse__');
    expect(Reflect.getMetadata(SSE_METADATA, FlujoController.prototype.vivo)).toBe(true);
    expect(Reflect.getMetadata(SSE_METADATA, FlujoController.prototype.normal)).toBeUndefined();
  });

  describe('flujo @Sse (no termina)', () => {
    it('el primer evento llega sin esperar a que el flujo cierre', async () => {
      const c = await abrirFlujo(base, '/flujo/vivo', persona(42));
      try {
        expect(c.estado).toBe(200);
        expect(c.tipo).toContain('text/event-stream');
        const eventos = await c.esperar(1, 1500);
        expect(eventos.length).toBeGreaterThanOrEqual(1);
        expect(eventos[0]).toMatchObject({ n: 0 });
      } finally {
        c.cerrar();
      }
    });

    it('la empresa y la persona siguen puestas en TODOS los eventos, no solo en el primero', async () => {
      const c = await abrirFlujo(base, '/flujo/vivo', { ...persona(42), ...cabecera(OTRA) });
      try {
        const eventos = await c.esperar(5, 2000);
        expect(eventos.length).toBeGreaterThanOrEqual(5);
        for (const e of eventos) expect(e).toMatchObject({ empresa: OTRA, persona: 42 });
        expect(eventos.map((e) => e.n)).toEqual(eventos.map((_e, i) => i));
      } finally {
        c.cerrar();
      }
    });

    it('el contexto también vive después de esperar dentro del flujo (async)', async () => {
      const c = await abrirFlujo(base, '/flujo/vivo-async', persona(43));
      try {
        const eventos = await c.esperar(4, 2000);
        expect(eventos.length).toBeGreaterThanOrEqual(4);
        for (const e of eventos) expect(e).toMatchObject({ empresa: PRINCIPAL, persona: 43 });
      } finally {
        c.cerrar();
      }
    });

    it('@CurrentCompanyId() ya trae la empresa cuando el controlador de un @Sse arranca', async () => {
      const c = await abrirFlujo(base, '/flujo/decorador', persona(42));
      try {
        const eventos = await c.esperar(3, 2000);
        expect(eventos.length).toBeGreaterThanOrEqual(3);
        for (const e of eventos) expect(e.empresa).toBe(OTRA);
      } finally {
        c.cerrar();
      }
    });

    it('dos clientes a la vez de empresas distintas no se mezclan', async () => {
      const a = await abrirFlujo(base, '/flujo/vivo', persona(42));
      const b = await abrirFlujo(base, '/flujo/vivo', persona(43));
      try {
        const [ea, eb] = await Promise.all([a.esperar(4, 2000), b.esperar(4, 2000)]);
        expect(ea.length).toBeGreaterThanOrEqual(4);
        expect(eb.length).toBeGreaterThanOrEqual(4);
        for (const e of ea) expect(e).toMatchObject({ empresa: OTRA, persona: 42 });
        for (const e of eb) expect(e).toMatchObject({ empresa: PRINCIPAL, persona: 43 });
      } finally {
        a.cerrar();
        b.cerrar();
      }
    });

    it('el flujo del controlador se suscribe una sola vez y se cancela cuando el cliente se va', async () => {
      const c = await abrirFlujo(base, '/flujo/vivo', persona(42));
      try {
        await c.esperar(2, 2000);
        expect(bitacora.abiertos).toBe(1);
        expect(bitacora.cerrados).toBe(0);
      } finally {
        c.cerrar();
      }
      // Antes: nunca se cancelaba (un `interval` por cada conexión, consultando la base hasta reiniciar el proceso).
      expect(await hasta(() => bitacora.cerrados === 1, 2000)).toBe(true);
    });

    it('un flujo que sí termina llega completo y se cierra', async () => {
      const c = await abrirFlujo(base, '/flujo/corto', persona(42));
      try {
        const eventos = await c.esperar(3, 2000);
        expect(eventos.map((e) => e.n)).toEqual([1, 2, 3]);
        for (const e of eventos) expect(e.empresa).toBe(OTRA);
      } finally {
        c.cerrar();
      }
    });

    it('quien no pertenece a la empresa que pide no recibe eventos y el flujo ni siquiera se suscribe', async () => {
      const c = await abrirFlujo(base, '/flujo/vivo', { ...persona(43), ...cabecera(OTRA) });
      try {
        const eventos = await c.esperar(1, 600);
        expect(eventos.some((e) => 'n' in e)).toBe(false);
      } finally {
        c.cerrar();
      }
      expect(bitacora.cerrados).toBe(0);
    });
  });

  // Nest NO pasa por el filtro de excepciones el error de un flujo @Sse: copia `err.message` a un `event: error` y lo
  // manda al cliente tal cual. En una ruta normal ese mismo fallo sale como un 500 genérico. Por eso el interceptor
  // entrega a Nest solo errores HTTP (403, 404: sus mensajes ya son para el cliente); cualquier otra cosa, un 500 genérico,
  // y la causa real se anota en el log del servidor.
  describe('flujo @Sse cuando la empresa no se puede resolver', () => {
    let registro: jest.SpyInstance;
    let aviso: jest.SpyInstance;

    beforeEach(() => {
      registro = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      aviso = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    });

    afterEach(() => {
      estadoBase.caida = false;
      registro.mockRestore();
      aviso.mockRestore();
    });

    it('la base caída llega al cliente como un 500 genérico, sin el texto de Prisma ni el host de la base', async () => {
      estadoBase.caida = true;
      const c = await abrirFlujo(base, '/flujo/vivo', persona(42));
      try {
        const eventos = await c.esperar(1, 1500);
        expect(eventos[0]).toMatchObject({ __evento: 'error' });
        const crudo = c.crudo();
        expect(crudo).toContain('Internal Server Error');
        for (const filtrado of ["Can't reach", 'prisma', 'invocation', 'nexara-db-prod', '5432']) expect(crudo).not.toContain(filtrado);
        expect(eventos.some((e) => 'n' in e)).toBe(false);
      } finally {
        c.cerrar();
      }
      expect(bitacora.abiertos).toBe(0);
    });

    it('la causa real no se pierde: queda en el log del servidor, que es lo que haría el filtro de una ruta normal', async () => {
      estadoBase.caida = true;
      const c = await abrirFlujo(base, '/flujo/vivo', persona(42));
      try {
        await c.esperar(1, 1500);
      } finally {
        c.cerrar();
      }
      const lineas = registro.mock.calls.map((llamada) => String(llamada[0]));
      expect(lineas.some((l) => l.includes('nexara-db-prod'))).toBe(true);
    });

    it('un 403 (no pertenece a la empresa) llega con su mensaje y no se anota como error del servidor', async () => {
      const c = await abrirFlujo(base, '/flujo/vivo', { ...persona(43), ...cabecera(OTRA) });
      try {
        const eventos = await c.esperar(1, 1500);
        expect(eventos[0]).toMatchObject({ __evento: 'error', texto: 'No tienes acceso a esta empresa' });
      } finally {
        c.cerrar();
      }
      expect(registro).not.toHaveBeenCalled();
      expect(bitacora.abiertos).toBe(0);
    });

    it('un 404 (empresa que no existe, super administrador) llega con su mensaje y no se anota como error del servidor', async () => {
      const c = await abrirFlujo(base, '/flujo/vivo', { ...persona(1, { isSuperAdmin: true }), ...cabecera(999) });
      try {
        const eventos = await c.esperar(1, 1500);
        expect(eventos[0]).toMatchObject({ __evento: 'error', texto: 'Empresa 999 no encontrada' });
      } finally {
        c.cerrar();
      }
      expect(registro).not.toHaveBeenCalled();
      expect(bitacora.abiertos).toBe(0);
    });

    it('una cabecera imposible también llega como 403 por el flujo', async () => {
      const c = await abrirFlujo(base, '/flujo/vivo', { ...persona(42), ...cabecera('99999999999') });
      try {
        const eventos = await c.esperar(1, 1500);
        expect(eventos[0]).toMatchObject({ __evento: 'error', texto: 'No tienes acceso a esta empresa' });
      } finally {
        c.cerrar();
      }
      expect(bitacora.abiertos).toBe(0);
    });

    it('sin sesión y con la base caída el flujo sigue sin empresa, como siempre (y deja su aviso)', async () => {
      estadoBase.caida = true;
      const c = await abrirFlujo(base, '/flujo/vivo');
      try {
        const eventos = await c.esperar(3, 2000);
        expect(eventos.length).toBeGreaterThanOrEqual(3);
        for (const e of eventos) expect(e).toMatchObject({ empresa: null, persona: null });
      } finally {
        c.cerrar();
      }
      expect(aviso).toHaveBeenCalledTimes(1);
      expect(registro).not.toHaveBeenCalled();
    });
  });

  describe('respuestas normales: no cambia nada', () => {
    it('devuelve el JSON del controlador con la empresa de la persona', async () => {
      const r = await pedir(base, '/flujo/normal', persona(42));
      expect(r.estado).toBe(200);
      expect(JSON.parse(r.cuerpo)).toEqual({ empresa: OTRA, persona: 42 });
    });

    it('con la cabecera de una empresa a la que pertenece, esa', async () => {
      const r = await pedir(base, '/flujo/normal', { ...persona(42), ...cabecera(OTRA) });
      expect(JSON.parse(r.cuerpo)).toEqual({ empresa: OTRA, persona: 42 });
    });

    it('la empresa sigue puesta si el controlador espera antes de leerla', async () => {
      const r = await pedir(base, '/flujo/despues-de-esperar', persona(42));
      expect(JSON.parse(r.cuerpo)).toEqual({ empresa: OTRA });
    });

    it('un flujo de varios valores que NO es @Sse entrega solo el último, como siempre', async () => {
      const r = await pedir(base, '/flujo/varios', persona(42));
      expect(r.estado).toBe(200);
      expect(JSON.parse(r.cuerpo)).toBe(3);
    });

    it('el error del controlador sigue siendo el mismo (404 con su mensaje)', async () => {
      const r = await pedir(base, '/flujo/falla', persona(42));
      expect(r.estado).toBe(404);
      expect(JSON.parse(r.cuerpo)).toMatchObject({ statusCode: 404, message: 'Esto no existe' });
    });

    it('quien no pertenece a la empresa que pide recibe 403 y el controlador no corre', async () => {
      const r = await pedir(base, '/flujo/normal', { ...persona(43), ...cabecera(OTRA) });
      expect(r.estado).toBe(403);
      expect(bitacora.normales).toBe(0);
    });

    it('sin sesión cae en la empresa principal', async () => {
      const r = await pedir(base, '/flujo/normal');
      expect(r.estado).toBe(200);
      expect(JSON.parse(r.cuerpo)).toEqual({ empresa: PRINCIPAL, persona: null });
    });
  });
});

function pedir(base: string, ruta: string, headers: http.OutgoingHttpHeaders = {}): Promise<{ estado: number; cuerpo: string }> {
  return new Promise((resolve, reject) => {
    const p = http.get(`${base}${ruta}`, { headers }, (res) => {
      let cuerpo = '';
      res.setEncoding('utf8');
      res.on('data', (t: string) => (cuerpo += t));
      res.on('end', () => resolve({ estado: res.statusCode ?? 0, cuerpo }));
    });
    p.on('error', reject);
    p.setTimeout(3000, () => p.destroy(new Error('sin respuesta')));
  });
}
