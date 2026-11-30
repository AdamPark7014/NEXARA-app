import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { IsBoolean, IsOptional, IsString } from 'class-validator';
import { ValidacionEnEspanolPipe } from '../../common/validacion-es';
import { RbacGuard } from '../../common/rbac.guard';
import { UrlAccessGuard } from '../../common/rbac/url-access.guard';
import { CotizacionVisibleInterceptor } from '../../common/visibilidad/cotizacion-visible.interceptor';
import { PrismaService } from '../../prisma/prisma.service';
import { JobQueueService } from '../../jobs/job-queue.service';
import { QuoteCopilotService } from '../ai/quote-copilot.service';
import { SupplierAnalyticsService } from '../analytics/supplier-analytics.service';
import { SolutionConfiguratorService } from '../configurator/solution-configurator.service';
import { LaborCatalogService } from '../labor/labor-catalog.service';
import { CtPurchaseOrderService } from '../orders/ct-purchase-order.service';
import { ProductSearchService } from '../search/product-search.service';
import { SmartQuoteController } from '../smart-quote.controller';
import { CtCatalogSyncService } from '../sync/ct-catalog-sync.service';
import { QuoteVersionService } from '../versioning/quote-version.service';
import { CommercialRulesService } from './commercial-rules.service';
import { ReglaComercialDto } from './regla-comercial.dto';

/**
 * `PUT /api/smart-quote/rules` recibía `@Body() body: any`: el `ValidationPipe` global no revisa un parámetro sin clase.
 * Ahora el cuerpo es `ReglaComercialDto`. Ni la web ni las apps llaman hoy a esta ruta (la web solo usa
 * `POST rules/check-margin`), así que «lo que manda la web» es el contrato del servicio: los cuerpos de
 * `commercial-rules.service.spec.ts` y los campos de la columna. La prueba usa el mismo pipe y las mismas opciones que
 * `main.ts`.
 */

/** Igual que el `ValidationPipe` global de `main.ts`. */
const OPCIONES_DE_MAIN = {
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  transformOptions: { enableImplicitConversion: true },
  stopAtFirstError: true,
} as const;
const pipe = () => new ValidacionEnEspanolPipe({ ...OPCIONES_DE_MAIN });

/** El cuerpo como lo entrega el pipe al controlador. */
const revisar = (cuerpo: unknown) => pipe().transform(cuerpo, { type: 'body', metatype: ReglaComercialDto });
/** El error 400 con su mensaje, o `null` si el cuerpo pasó. */
async function rechazo(cuerpo: unknown): Promise<string | null> {
  try {
    await revisar(cuerpo);
    return null;
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException);
    const mensaje = (e as BadRequestException).getResponse() as { message: string | string[] };
    return Array.isArray(mensaje.message) ? mensaje.message.join(' | ') : mensaje.message;
  }
}

/** Los cuerpos que el servicio ya aceptaba (los de `commercial-rules.service.spec.ts` y los de la columna). */
const CUERPOS_DE_SIEMPRE: Array<Record<string, unknown>> = [
  { name: 'Margen mínimo global' },
  { id: 1, name: 'Margen de cámaras', scope: 'CATEGORY', scopeValue: 'CCTV', minMarginPercent: 25, maxDiscountPercent: 10, requiresApproval: false, active: true },
  { id: 1, name: 'Solo el nombre' },
  { name: 'Por marca', scope: 'BRAND', scopeValue: 'Hikvision', minMarginPercent: 18.5, maxDiscountPercent: 7.25, requiresApproval: true, active: false },
  { name: 'Sin topes', scope: 'GLOBAL', scopeValue: null, minMarginPercent: null, maxDiscountPercent: null },
  { id: null, name: 'Nueva con id nulo' },
  { name: 'Nueva', minMarginPercent: 18 },
  { name: 'En los bordes', minMarginPercent: 0, maxDiscountPercent: 100 },
  { name: 'En los otros bordes', minMarginPercent: 100, maxDiscountPercent: 0 },
];

describe('ReglaComercialDto: lo que el servicio ya aceptaba sigue pasando idéntico', () => {
  it.each(CUERPOS_DE_SIEMPRE.map((c) => [JSON.stringify(c), c] as const))('pasa %s sin cambiar ningún valor', async (_texto, cuerpo) => {
    const entregado = (await revisar(cuerpo)) as ReglaComercialDto;
    expect(entregado).toBeInstanceOf(ReglaComercialDto);
    // Mismas llaves y mismos valores que mandó quien llamó: el pipe no agrega, no quita y no cambia nada.
    expect({ ...entregado }).toEqual(cuerpo);
  });

  it('un campo ausente sigue ausente (el servicio pone sus valores de omisión, no el pipe)', async () => {
    const entregado = (await revisar({ name: 'Solo el nombre' })) as ReglaComercialDto;
    expect(Object.keys(entregado)).toEqual(['name']);
  });

  it('el id y los porcentajes como texto numérico (un formulario) llegan como número, igual que los leía el servicio', async () => {
    expect({ ...((await revisar({ id: '7', name: 'Por texto', minMarginPercent: '25', maxDiscountPercent: ' 12.5 ' })) as object) }).toEqual({
      id: 7,
      name: 'Por texto',
      minMarginPercent: 25,
      maxDiscountPercent: 12.5,
    });
  });

  it('el nombre de 120 caracteres (el largo de la columna) y el id más grande de un entero de 32 bits pasan', async () => {
    expect(await rechazo({ name: 'a'.repeat(120), scopeValue: 'b'.repeat(120) })).toBeNull();
    expect(await rechazo({ id: 2147483647, name: 'x' })).toBeNull();
  });

  it('el controlador usa el DTO en el cuerpo de PUT rules (sin esto el pipe global no lo revisa)', () => {
    const tipos = Reflect.getMetadata('design:paramtypes', SmartQuoteController.prototype, 'rulesUpsert') as unknown[];
    expect(tipos[1]).toBe(ReglaComercialDto);
  });
});

describe('ReglaComercialDto: lo demás se rechaza con 400', () => {
  it('un campo que no es de la regla (la empresa, las fechas, cualquier otro) se rechaza, no se ignora', async () => {
    for (const extra of [{ companyId: 1 }, { createdAt: '2026-01-01' }, { updatedAt: 1 }, { company: { id: 2 } }, { otra: 1 }, { rol: 'x' }, { 'id ': 1 }, { Name: 'otro' }]) {
      const motivo = await rechazo({ name: 'Regla', ...extra });
      expect(`${JSON.stringify(extra)} → ${motivo !== null}`).toBe(`${JSON.stringify(extra)} → true`);
    }
    expect(await rechazo({ name: 'Regla', companyId: 1 })).toMatch(/companyId/);
  });

  it('el nombre es obligatorio, es texto, no va en blanco y cabe en la columna', async () => {
    for (const nombre of [undefined, null, '', '   ', '\n\t', 5, true, {}, ['a'], { toString: 1 }, 'a'.repeat(121)]) {
      const cuerpo = nombre === undefined ? {} : { name: nombre };
      expect(`${JSON.stringify(cuerpo)?.slice(0, 30)} → ${(await rechazo(cuerpo)) !== null}`).toMatch(/→ true$/);
    }
    expect(await rechazo({})).toBe('Escribe el nombre de la regla');
    expect(await rechazo({ name: 'a'.repeat(121) })).toMatch(/no puede pasar de 120/);
  });

  it('el alcance es uno de los tres que entiende el cálculo del margen', async () => {
    for (const scope of ['', 'global', 'CATEGORIA', 'ALL', 'x'.repeat(41), 1, true, {}, ['GLOBAL']]) {
      expect(`${JSON.stringify(scope)} → ${(await rechazo({ name: 'x', scope })) !== null}`).toMatch(/→ true$/);
    }
    for (const scope of ['GLOBAL', 'CATEGORY', 'BRAND']) expect(await rechazo({ name: 'x', scope })).toBeNull();
  });

  it('los márgenes y los descuentos van de 0 a 100 y son números', async () => {
    for (const campo of ['minMarginPercent', 'maxDiscountPercent']) {
      for (const valor of [-1, -0.01, 100.01, 101, 1000, 'abc', '', ' ', '12abc', '1e3', true, false, {}, [], [5], '-5', '100.5']) {
        const motivo = await rechazo({ name: 'x', [campo]: valor });
        expect(`${campo}=${JSON.stringify(valor)} → ${motivo !== null}`).toBe(`${campo}=${JSON.stringify(valor)} → true`);
      }
    }
    expect(await rechazo({ name: 'x', minMarginPercent: 120 })).toBe('El margen mínimo no puede pasar de 100');
    expect(await rechazo({ name: 'x', maxDiscountPercent: -3 })).toBe('El descuento máximo no puede ser negativo');
    expect(await rechazo({ name: 'x', minMarginPercent: 'abc' })).toBe('El margen mínimo debe ser un número');
  });

  it('«requiere aprobación» y «activa» son sí o no de verdad: «false», «true», 0, 1 y vacío dan 400 con un motivo claro', async () => {
    for (const campo of ['requiresApproval', 'active']) {
      for (const valor of ['false', 'true', '0', '1', 0, 1, '', {}, []]) {
        const motivo = await rechazo({ name: 'x', [campo]: valor });
        expect(`${campo}=${JSON.stringify(valor)} → ${motivo !== null}`).toBe(`${campo}=${JSON.stringify(valor)} → true`);
      }
      expect(await rechazo({ name: 'x', [campo]: true })).toBeNull();
      expect(await rechazo({ name: 'x', [campo]: false })).toBeNull();
    }
  });

  it('el id debe ser un entero positivo (o su texto de dígitos): un filtro de Prisma, un cero o un decimal no pasan', async () => {
    const filtros = [{ gt: 0 }, { gte: 1 }, { in: [1, 2] }, { not: 0 }, {}, [1], true, false, 'abc', '1 OR 1=1', '-3', '1.5', -5, 1.5, 0, '', '0', ' 7', '7 ', Number.MAX_SAFE_INTEGER, 2147483648, '2147483648', '1234567890'];
    for (const id of filtros) {
      const motivo = await rechazo({ id, name: 'x' });
      expect(`${JSON.stringify(id)} → ${motivo}`).toBe(`${JSON.stringify(id)} → La regla indicada no es válida`);
    }
  });

  it('el valor de alcance es texto y cabe en la columna', async () => {
    for (const scopeValue of [5, true, {}, ['CCTV'], 'c'.repeat(121)]) {
      expect(`${JSON.stringify(scopeValue)?.slice(0, 20)} → ${(await rechazo({ name: 'x', scopeValue })) !== null}`).toMatch(/→ true$/);
    }
    expect(await rechazo({ name: 'x', scopeValue: null })).toBeNull();
    expect(await rechazo({ name: 'x', scopeValue: '' })).toBeNull();
  });

  it('un objeto con «toString» que no es función da 400 en cualquier campo, no un 500 del pipe (un DTO con campos tipados y sin `@Type(() => Object)` sí lo tumbaría; el cuerpo `any` de antes no pasaba por la conversión)', async () => {
    for (const campo of ['id', 'name', 'scope', 'scopeValue', 'minMarginPercent', 'maxDiscountPercent', 'requiresApproval', 'active']) {
      for (const raro of [{ toString: 1 }, { valueOf: 1, toString: 'x' }]) {
        // `rechazo` falla la prueba si lo que se lanza no es un 400.
        expect(`${campo} → ${(await rechazo({ name: 'x', [campo]: raro })) !== null}`).toBe(`${campo} → true`);
      }
    }
  });

  it('un cuerpo que no es un objeto (lista, texto, número) no pasa', async () => {
    for (const cuerpo of [[], [{ name: 'x' }], 'texto', 5, true]) {
      expect(`${JSON.stringify(cuerpo)} → ${(await rechazo(cuerpo)) !== null}`).toMatch(/→ true$/);
    }
    // Sin cuerpo, el pipe lo trata como `{}`: falta el nombre.
    expect(await rechazo(undefined)).toBe('Escribe el nombre de la regla');
    expect(await rechazo(null)).toBe('Escribe el nombre de la regla');
  });
});

/**
 * Lo que pasaba ANTES y el riesgo que el DTO evita, medidos con el mismo pipe. Dos cosas distintas que no hay que
 * mezclar al explicarlas:
 *  - Antes (`@Body() body: any`, metatype `Object`): el pipe no revisa ni convierte nada. El texto «false» llegaba al
 *    servicio como texto y el servicio se lo pasaba a Prisma (`body.active ?? true`), que lo rechaza con un
 *    `PrismaClientValidationError`; el filtro global lo responde como 400 «Parámetros de la petición inválidos» (medido
 *    contra Postgres 17 desechable). No se volvía «sí».
 *  - Un DTO con campos tipados y SIN `@Type(() => Object)`: ahí sí actúa la conversión implícita y «false» sale `true`
 *    o `{ toString: 1 }` tumba el pipe. Nunca estuvo publicado; es el riesgo que `ReglaComercialDto` evita.
 */
describe('Antes (cuerpo sin clase) y el riesgo de un DTO tipado sin @Type(() => Object)', () => {
  it('con el cuerpo sin clase el pipe global no revisa ni convierte nada: «false» llega como texto y los campos de más pasan', async () => {
    const cuerpo = { id: 1, name: 'x', active: 'false', requiresApproval: 'false', companyId: 9, minMarginPercent: 500 };
    const entregado = (await pipe().transform(cuerpo, { type: 'body', metatype: Object })) as Record<string, unknown>;
    expect(entregado).toEqual(cuerpo);
    expect(typeof entregado['active']).toBe('string');
    // Es lo que `rulesUpsert` recibía: el servicio hacía `body.active ?? true` con ese texto.
    expect(entregado['active'] ?? true).toBe('false');
  });

  it('un DTO con campos tipados y sin `@Type(() => Object)` sí corrompe el cuerpo: «false» se vuelve true y `{ toString: 1 }` tumba el pipe', async () => {
    class SinProteccion {
      @IsOptional()
      @IsBoolean()
      active?: boolean;

      @IsString()
      name!: string;
    }
    const entregado = (await pipe().transform({ name: 'x', active: 'false' }, { type: 'body', metatype: SinProteccion })) as SinProteccion;
    expect(entregado.active).toBe(true);
    await expect(pipe().transform({ name: { toString: 1 } }, { type: 'body', metatype: SinProteccion })).rejects.toThrow(TypeError);
    // El DTO real, con `@Type(() => Object)`, no cae en ninguna de las dos.
    expect(await rechazo({ name: 'x', active: 'false' })).toMatch(/está activa/);
    expect(await rechazo({ name: { toString: 1 } })).toBe('Escribe el nombre de la regla');
  });
});

/**
 * La ruta de verdad, por HTTP: el controlador real con el pipe de `main.ts`, el servicio real de reglas y una tabla en
 * memoria con el mismo filtro `{ id, companyId }`. Comprueba que un cuerpo rechazado no toca la tabla y que uno válido
 * deja exactamente la misma fila que dejaba antes.
 */
type Fila = {
  id: number;
  companyId: number;
  name: string;
  scope: string;
  scopeValue: string | null;
  minMarginPercent: Prisma.Decimal | null;
  maxDiscountPercent: Prisma.Decimal | null;
  requiresApproval: boolean;
  active: boolean;
};

function tabla(filas: Fila[]) {
  const coincide = (f: Fila, where: Record<string, unknown>) => Object.entries(where).every(([k, v]) => (f as unknown as Record<string, unknown>)[k] === v);
  const commercialRule = {
    count: jest.fn(async ({ where }: { where: Record<string, unknown> }) => filas.filter((f) => coincide(f, where)).length),
    findMany: jest.fn(async ({ where }: { where: Record<string, unknown> }) => filas.filter((f) => coincide(f, where))),
    findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => filas.find((f) => coincide(f, where)) ?? null),
    create: jest.fn(async ({ data }: { data: Omit<Fila, 'id'> }) => {
      const fila = { id: filas.length + 100, ...data } as Fila;
      filas.push(fila);
      return fila;
    }),
    updateMany: jest.fn(async ({ where, data }: { where: Record<string, unknown>; data: Partial<Fila> }) => {
      const objetivo = filas.filter((f) => coincide(f, where));
      for (const f of objetivo) Object.assign(f, data);
      return { count: objetivo.length };
    }),
  };
  return { commercialRule, filas };
}

const regla = (id: number, companyId: number): Fila => ({
  id,
  companyId,
  name: `Regla ${id}`,
  scope: 'GLOBAL',
  scopeValue: null,
  minMarginPercent: new Prisma.Decimal(20),
  maxDiscountPercent: new Prisma.Decimal(15),
  requiresApproval: true,
  active: true,
});

/** La fila sin lo que cambia entre corridas (el id nuevo), con los decimales como número. */
const plana = (f: Fila) => ({
  ...f,
  id: undefined,
  minMarginPercent: f.minMarginPercent === null ? null : Number(f.minMarginPercent),
  maxDiscountPercent: f.maxDiscountPercent === null ? null : Number(f.maxDiscountPercent),
});

describe('PUT /smart-quote/rules por HTTP de verdad', () => {
  async function levantar(filas: Fila[]) {
    const { commercialRule } = tabla(filas);
    const prisma = { commercialRule };
    const modulo = await Test.createTestingModule({
      controllers: [SmartQuoteController],
      providers: [
        CommercialRulesService,
        { provide: PrismaService, useValue: prisma },
        ...[CtCatalogSyncService, ProductSearchService, LaborCatalogService, SolutionConfiguratorService, QuoteVersionService, QuoteCopilotService, JobQueueService, CtPurchaseOrderService, SupplierAnalyticsService].map(
          (provide) => ({ provide, useValue: {} }),
        ),
      ],
    })
      .overrideGuard(UrlAccessGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RbacGuard)
      .useValue({ canActivate: () => true })
      .overrideInterceptor(CotizacionVisibleInterceptor)
      .useValue({ intercept: (_c: unknown, next: { handle(): unknown }) => next.handle() })
      .compile();
    const app = modulo.createNestApplication();
    // La empresa de la sesión, como la deja `TenantInterceptor`.
    app.use((req: any, _res: unknown, next: () => void) => {
      const cabecera = req.headers['x-empresa'];
      if (cabecera) req.companyId = Number(cabecera);
      next();
    });
    app.useGlobalPipes(pipe());
    await app.listen(0, '127.0.0.1');
    const { port } = app.getHttpServer().address() as { port: number };
    const poner = async (empresa: number, cuerpo: unknown) => {
      const r = await fetch(`http://127.0.0.1:${port}/smart-quote/rules`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', 'x-empresa': String(empresa) },
        body: JSON.stringify(cuerpo),
      });
      return { status: r.status, cuerpo: (await r.json().catch(() => null)) as any };
    };
    return { app, poner, commercialRule };
  }

  it('un cuerpo válido crea o cambia exactamente lo mismo que el servicio hacía con el cuerpo crudo', async () => {
    const cuerpos = CUERPOS_DE_SIEMPRE.filter((c) => c['id'] === undefined || c['id'] === null || c['id'] === 1);
    for (const cuerpo of cuerpos) {
      // Lo de antes: el servicio directo, con el cuerpo sin pasar por el DTO.
      const antes = tabla([regla(1, 1), regla(2, 2)]);
      const resultadoAntes = await new CommercialRulesService({ commercialRule: antes.commercialRule } as never).upsert(1, cuerpo as never);
      // Lo de ahora: la ruta, con el pipe de verdad.
      const { app, poner } = await levantar([regla(1, 1), regla(2, 2)]);
      try {
        const respuesta = await poner(1, cuerpo);
        expect(`${JSON.stringify(cuerpo)} → ${respuesta.status}`).toBe(`${JSON.stringify(cuerpo)} → 200`);
        // La respuesta lleva los mismos valores (los decimales viajan como texto en JSON).
        expect({ ...respuesta.cuerpo, id: undefined, minMarginPercent: respuesta.cuerpo.minMarginPercent === null ? null : Number(respuesta.cuerpo.minMarginPercent), maxDiscountPercent: respuesta.cuerpo.maxDiscountPercent === null ? null : Number(respuesta.cuerpo.maxDiscountPercent) }).toEqual(plana(resultadoAntes as Fila));
      } finally {
        await app.close();
      }
    }
  });

  it('un cuerpo rechazado responde 400 con su motivo en español y no toca la tabla', async () => {
    const filas = [regla(1, 1), regla(2, 2)];
    const antes = JSON.stringify(filas);
    const { app, poner, commercialRule } = await levantar(filas);
    try {
      const malos: Array<[unknown, RegExp]> = [
        [{ name: 'x', companyId: 2 }, /companyId/],
        [{ name: 'x', minMarginPercent: 150 }, /margen mínimo no puede pasar de 100/],
        [{ name: 'x', maxDiscountPercent: -1 }, /descuento máximo no puede ser negativo/],
        [{ name: 'x', active: 'false' }, /está activa/],
        [{ name: 'x', scope: 'TODAS' }, /GLOBAL, CATEGORY o BRAND/],
        [{ id: { gt: 0 }, name: 'x' }, /regla indicada no es válida/],
        [{ id: 0, name: 'x' }, /regla indicada no es válida/],
        [{ id: 1 }, /nombre de la regla/],
        [{}, /nombre de la regla/],
        [{ name: 7 }, /nombre de la regla/],
      ];
      for (const [cuerpo, motivo] of malos) {
        const r = await poner(1, cuerpo);
        expect(`${JSON.stringify(cuerpo)} → ${r.status}`).toBe(`${JSON.stringify(cuerpo)} → 400`);
        expect(JSON.stringify(r.cuerpo.message)).toMatch(motivo);
      }
      expect(commercialRule.create).not.toHaveBeenCalled();
      expect(commercialRule.updateMany).not.toHaveBeenCalled();
      expect(JSON.stringify(filas)).toBe(antes);
    } finally {
      await app.close();
    }
  });

  it('el candado de empresa no cambia: una regla de otra empresa sigue respondiendo 404', async () => {
    const filas = [regla(1, 1), regla(2, 2)];
    const antes = JSON.stringify(filas);
    const { app, poner } = await levantar(filas);
    try {
      expect((await poner(2, { id: 1, name: 'Reescrita' })).status).toBe(404);
      expect(JSON.stringify(filas)).toBe(antes);
      expect((await poner(1, { id: 1, name: 'Mía', minMarginPercent: 30 })).status).toBe(200);
      expect(filas[0]).toMatchObject({ name: 'Mía', companyId: 1 });
      expect(Number(filas[0]!.minMarginPercent)).toBe(30);
    } finally {
      await app.close();
    }
  });
});
