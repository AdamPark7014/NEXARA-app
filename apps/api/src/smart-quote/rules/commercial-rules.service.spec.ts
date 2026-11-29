import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CommercialRulesService } from './commercial-rules.service';

type Regla = {
  id: number;
  companyId: number;
  name: string;
  scope: string;
  scopeValue: string | null;
  minMarginPercent: Prisma.Decimal | null;
  maxDiscountPercent: Prisma.Decimal | null;
  requiresApproval: boolean;
  active: boolean;
  updatedAt: number;
};

/**
 * Una tabla en memoria con el mismo filtro `{ id, companyId, active }` que usa el servicio. Entiende también el filtro
 * `{ gt: n }` de Prisma, como `updateMany` de verdad: así una prueba cacha si un id con forma de filtro llega a la consulta.
 */
function armar(filas: Regla[]) {
  const coincideCampo = (actual: unknown, v: unknown) => {
    if (v !== null && typeof v === 'object' && 'gt' in v) return Number(actual) > Number((v as { gt: number }).gt);
    return actual === v;
  };
  const coincide = (f: Regla, where: Record<string, unknown>) =>
    Object.entries(where).every(([k, v]) => coincideCampo((f as unknown as Record<string, unknown>)[k], v));
  let reloj = 1000;
  const commercialRule = {
    count: jest.fn(async ({ where }: { where: Record<string, unknown> }) => filas.filter((f) => coincide(f, where)).length),
    findMany: jest.fn(async ({ where }: { where: Record<string, unknown> }) => filas.filter((f) => coincide(f, where))),
    findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => filas.find((f) => coincide(f, where)) ?? null),
    create: jest.fn(async ({ data }: { data: Partial<Regla> }) => {
      const fila = { id: filas.length + 100, updatedAt: ++reloj, ...data } as Regla;
      filas.push(fila);
      return fila;
    }),
    updateMany: jest.fn(async ({ where, data }: { where: Record<string, unknown>; data: Partial<Regla> }) => {
      const objetivo = filas.filter((f) => coincide(f, where));
      for (const f of objetivo) Object.assign(f, data, { updatedAt: ++reloj });
      return { count: objetivo.length };
    }),
    // El `update` de antes: por id solo, sin empresa. Si alguien lo vuelve a usar, la prueba de abajo lo cacha.
    update: jest.fn(async () => {
      throw new Error('commercialRule.update no debe usarse: no lleva empresa');
    }),
  };
  return { svc: new CommercialRulesService({ commercialRule } as never), commercialRule, filas };
}

const regla = (id: number, companyId: number, extra: Partial<Regla> = {}): Regla => ({
  id,
  companyId,
  name: `Regla ${id}`,
  scope: 'GLOBAL',
  scopeValue: null,
  minMarginPercent: new Prisma.Decimal(20),
  maxDiscountPercent: new Prisma.Decimal(15),
  requiresApproval: true,
  active: true,
  updatedAt: 1,
  ...extra,
});

describe('CommercialRulesService.upsert con id: una regla solo la cambia su empresa', () => {
  it('la empresa dueña la cambia y recibe la fila ya cambiada, con los mismos campos que antes', async () => {
    const { svc, commercialRule } = armar([regla(1, 1), regla(2, 2)]);
    const r = await svc.upsert(1, {
      id: 1,
      name: 'Margen de cámaras',
      scope: 'CATEGORY',
      scopeValue: 'CCTV',
      minMarginPercent: 25,
      maxDiscountPercent: 10,
      requiresApproval: false,
      active: true,
    });
    expect(r).toMatchObject({
      id: 1,
      companyId: 1,
      name: 'Margen de cámaras',
      scope: 'CATEGORY',
      scopeValue: 'CCTV',
      requiresApproval: false,
      active: true,
    });
    expect(Number(r.minMarginPercent)).toBe(25);
    expect(Number(r.maxDiscountPercent)).toBe(10);
    expect(commercialRule.update).not.toHaveBeenCalled();
  });

  it('los valores de omisión no cambian: alcance GLOBAL, sin valor, aprobación pedida y activa', async () => {
    const { svc } = armar([regla(1, 1, { scope: 'BRAND', scopeValue: 'X', active: false, requiresApproval: false })]);
    const r = await svc.upsert(1, { id: 1, name: 'Solo el nombre' });
    expect(r).toMatchObject({ name: 'Solo el nombre', scope: 'GLOBAL', scopeValue: null, requiresApproval: true, active: true });
    expect(r.minMarginPercent).toBeNull();
    expect(r.maxDiscountPercent).toBeNull();
  });

  it('el id de otra empresa responde 404 y deja la regla ajena igual de intacta', async () => {
    const filas = [regla(1, 1), regla(2, 2)];
    const { svc, commercialRule } = armar(filas);
    const antes = JSON.stringify(filas);
    await expect(
      svc.upsert(2, { id: 1, name: 'Reescrita', minMarginPercent: 0, requiresApproval: false, active: false }),
    ).rejects.toThrow(NotFoundException);
    expect(JSON.stringify(filas)).toBe(antes);
    // La consulta llevó la empresa de la sesión, no solo el id.
    expect(commercialRule.updateMany.mock.calls[0]![0].where).toEqual({ id: 1, companyId: 2 });
  });

  it('el 404 de la regla ajena y el de una que no existe dicen lo mismo: no revela de quién es', async () => {
    const { svc } = armar([regla(1, 1)]);
    const ajena = await svc.upsert(2, { id: 1, name: 'x' }).catch((e) => e);
    const inexistente = await svc.upsert(2, { id: 999, name: 'x' }).catch((e) => e);
    expect(ajena).toBeInstanceOf(NotFoundException);
    expect(inexistente).toBeInstanceOf(NotFoundException);
    expect(ajena.message).toBe(inexistente.message);
    expect(JSON.stringify(ajena.getResponse())).not.toMatch(/Regla 1|companyId/);
  });

  it('un id con forma de filtro responde 400 y no cambia ninguna regla de la empresa', async () => {
    const filas = [regla(1, 1), regla(2, 1, { name: 'Segunda', active: false }), regla(3, 2)];
    const { svc, commercialRule } = armar(filas);
    const antes = JSON.stringify(filas);
    const filtros = [
      { gt: 0 },
      { gte: 1 },
      { in: [1, 2] },
      { not: 0 },
      {},
      [1],
      true,
      'abc',
      '1 OR 1=1',
      '-3',
      '1.5',
      -5,
      1.5,
      Number.POSITIVE_INFINITY,
      2147483648,
    ];
    for (const id of filtros) {
      const e = await svc
        .upsert(1, { id: id as never, name: 'x', minMarginPercent: null, requiresApproval: false, active: true })
        .catch((err) => err);
      expect(e).toBeInstanceOf(BadRequestException);
      expect(e.message).toBe('Regla inválida');
    }
    expect(commercialRule.updateMany).not.toHaveBeenCalled();
    expect(commercialRule.create).not.toHaveBeenCalled();
    expect(JSON.stringify(filas)).toBe(antes);
  });

  it('la tabla de prueba entiende { gt }: si el cerrojo del id faltara, la prueba anterior fallaría', async () => {
    // Control de la prueba anterior: con ese filtro, updateMany toca las dos reglas de la empresa 1 y deja la ajena.
    const filas = [regla(1, 1), regla(2, 1), regla(3, 2)];
    const { commercialRule } = armar(filas);
    const r = await commercialRule.updateMany({ where: { id: { gt: 0 }, companyId: 1 }, data: { name: 'x' } });
    expect(r.count).toBe(2);
    expect(filas.map((f) => f.name)).toEqual(['x', 'x', 'Regla 3']);
  });

  it('el id como texto de puros dígitos (formulario) cambia la misma regla que el número', async () => {
    const { svc, commercialRule } = armar([regla(7, 1), regla(8, 2)]);
    const r = await svc.upsert(1, { id: '7' as never, name: 'Por texto' });
    expect(r).toMatchObject({ id: 7, companyId: 1, name: 'Por texto' });
    // La consulta recibe el número, no el texto, y lleva la empresa.
    expect(commercialRule.updateMany.mock.calls[0]![0].where).toEqual({ id: 7, companyId: 1 });
    // Y una regla de otra empresa sigue sin poder tocarse por texto.
    await expect(svc.upsert(1, { id: '8' as never, name: 'x' })).rejects.toThrow(NotFoundException);
  });

  it('sin id (0, nulo, vacío o ausente) sigue creando una regla nueva, como antes', async () => {
    const { svc, filas } = armar([regla(1, 1)]);
    for (const id of [0, null, '', undefined]) {
      await svc.upsert(1, { id: id as never, name: `Nueva ${String(id)}` });
    }
    expect(filas.filter((f) => f.companyId === 1)).toHaveLength(5);
  });

  it('sin empresa en la sesión no toca nada: 403 antes de consultar', async () => {
    const { svc, commercialRule } = armar([regla(1, 1)]);
    await expect(svc.upsert(null, { id: 1, name: 'x' })).rejects.toThrow(ForbiddenException);
    await expect(svc.upsert(undefined, { id: 1, name: 'x' })).rejects.toThrow(ForbiddenException);
    expect(commercialRule.updateMany).not.toHaveBeenCalled();
  });

  it('crear sin id sigue igual: la regla nace con la empresa de la sesión, se ignore lo que diga el cuerpo', async () => {
    const { svc, filas } = armar([regla(1, 1)]);
    const r = await svc.upsert(2, { name: 'Nueva', minMarginPercent: 18, companyId: 1 } as never);
    expect(r).toMatchObject({ companyId: 2, name: 'Nueva', scope: 'GLOBAL', requiresApproval: true, active: true });
    expect(filas.filter((f) => f.companyId === 1)).toHaveLength(1);
  });
});

describe('CommercialRulesService: lecturas', () => {
  it('cada empresa ve solo las suyas y solo las activas', async () => {
    const { svc } = armar([regla(1, 1), regla(2, 2), regla(3, 2, { active: false })]);
    expect((await svc.list(1)).map((r) => r.id)).toEqual([1]);
    expect((await svc.list(2)).map((r) => r.id)).toEqual([2]);
  });

  it('ensureDefaults da la regla de margen mínimo solo a la empresa que no tiene ninguna', async () => {
    const { svc, filas } = armar([regla(1, 1)]);
    const lista = await svc.ensureDefaults(2);
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ companyId: 2, name: 'Margen mínimo global', scope: 'GLOBAL' });
    expect(filas.filter((f) => f.companyId === 1)).toHaveLength(1);
  });
});
