import { HttpException } from '@nestjs/common';
import { AllExceptionsFilter } from '../errors/all-exception.filter';
import { reiniciarCachePiloto } from '../piloto/interruptor-piloto';
import {
  AcumuladorHora,
  HUELLA_DESBORDE,
  MAX_HUELLAS_POR_HORA,
  MAX_PERSONAS,
  inicioDeHora,
  resumirRenglones,
} from './acumulador-hora';
import { CajaNegraService, ENTIDAD_CAJA_NEGRA } from './caja-negra.service';

const T0 = Date.parse('2026-11-28T18:05:00Z');
const ev = (extra: Record<string, unknown> = {}) => ({
  metodo: 'post',
  ruta: '/api/attendance/check-in',
  estado: 422,
  codigo: 'UBICACION_OBLIGATORIA',
  mensaje: 'Falta la ubicación del empleado 4821',
  usuarioId: 7,
  ...extra,
});

describe('AcumuladorHora', () => {
  it('el mismo error con números distintos es un solo renglón, con veces y personas', () => {
    const a = new AcumuladorHora();
    a.registrar(ev(), T0);
    a.registrar(ev({ mensaje: 'Falta la ubicación del empleado 99', usuarioId: 8 }), T0 + 60_000);
    a.registrar(ev({ usuarioId: 7 }), T0 + 120_000);
    a.registrar(ev({ usuarioId: null }), T0 + 180_000);
    const [r, ...resto] = a.vaciar(T0 + 200_000);
    expect(resto).toHaveLength(0);
    expect(r).toMatchObject({ v: 1, hora: '2026-11-28T18:00:00.000Z', metodo: 'POST', estado: 422, n: 4, personas: 2, anonimos: 1 });
    expect(r!.mensaje).not.toMatch(/4821|99/);
    expect(r!.primera < r!.ultima).toBe(true);
    expect(JSON.stringify(r)).not.toContain('quienes');
    expect(a.pendientes).toBe(0);
  });

  it('otra hora, otro estado u otra ruta son renglones distintos', () => {
    const a = new AcumuladorHora();
    a.registrar(ev(), T0);
    a.registrar(ev(), T0 + 3_600_000);
    a.registrar(ev({ estado: 500 }), T0);
    a.registrar(ev({ ruta: '/api/otra' }), T0);
    expect(a.vaciar(T0)).toHaveLength(4);
  });

  it('una avalancha de errores distintos no pasa del tope: lo demás va al renglón desbordado', () => {
    const a = new AcumuladorHora();
    for (let i = 0; i < MAX_HUELLAS_POR_HORA + 50; i += 1) a.registrar(ev({ ruta: `/api/r${'x'.repeat(i % 7)}/${'abc'[i % 3]}${i}z` , codigo: `C${i}` }), T0);
    const renglones = a.vaciar(T0);
    expect(renglones.length).toBe(MAX_HUELLAS_POR_HORA + 1);
    expect(renglones.find((r) => r.huella === HUELLA_DESBORDE)?.n).toBe(50);
    // En la misma hora el cupo sigue gastado aunque ya se haya vaciado.
    a.registrar(ev({ codigo: 'NUEVO' }), T0 + 1000);
    expect(a.vaciar(T0 + 1000)[0]!.huella).toBe(HUELLA_DESBORDE);
    // En la hora siguiente hay cupo otra vez.
    a.registrar(ev({ codigo: 'NUEVO' }), T0 + 3_600_000);
    expect(a.vaciar(T0 + 3_600_000)[0]!.huella).not.toBe(HUELLA_DESBORDE);
  });

  it('las personas se cuentan hasta el tope y entradas raras no rompen', () => {
    const a = new AcumuladorHora();
    for (let i = 1; i <= MAX_PERSONAS + 30; i += 1) a.registrar(ev({ usuarioId: i }), T0);
    a.registrar({ metodo: undefined as any, ruta: null as any, estado: NaN, mensaje: { a: 1 } }, T0);
    const renglones = a.vaciar(T0);
    expect(renglones.find((r) => r.estado === 422)).toMatchObject({ n: MAX_PERSONAS + 30, personas: MAX_PERSONAS });
    expect(renglones.find((r) => r.estado === 500)).toMatchObject({ n: 1, anonimos: 1 });
  });

  it('inicioDeHora redondea hacia abajo', () => {
    expect(inicioDeHora(T0)).toBe('2026-11-28T18:00:00.000Z');
  });
});

describe('resumirRenglones', () => {
  it('suma los tramos del mismo error, ordena por veces e ignora basura', () => {
    const a = new AcumuladorHora();
    a.registrar(ev(), T0);
    const t1 = a.vaciar(T0).map((r) => ({ ...r, version: 'aaaaaaaa' }));
    a.registrar(ev(), T0 + 600_000);
    a.registrar(ev(), T0 + 4_000_000);
    a.registrar(ev({ estado: 500, codigo: 'INTERNAL_ERROR' }), T0 + 4_000_000);
    const t2 = a.vaciar(T0 + 4_000_000).map((r) => ({ ...r, version: 'bbbbbbbb' }));
    const res = resumirRenglones([...t1, ...t2, null, 'x', { v: 2 }, { v: 1, huella: 'h', n: -1 }]);
    expect(res).toHaveLength(2);
    expect(res[0]).toMatchObject({ estado: 422, veces: 3, horas: 2, versiones: ['aaaaaaaa', 'bbbbbbbb'] });
    expect(res[1]).toMatchObject({ estado: 500, veces: 1 });
  });
});

describe('CajaNegraService', () => {
  const armar = (valor: string | null) => {
    const createMany = jest.fn(async ({ data }: { data: unknown[] }) => ({ count: data.length }));
    const findMany = jest.fn(async () => [] as { changes: unknown }[]);
    const prisma = {
      systemSetting: { findFirst: jest.fn(async () => (valor === null ? null : { value: valor })) },
      auditLog: { createMany, findMany },
    };
    return { svc: new CajaNegraService(prisma as never), createMany, findMany, prisma };
  };
  const previo = process.env.CAJA_NEGRA;

  beforeEach(() => {
    reiniciarCachePiloto();
    delete process.env.CAJA_NEGRA;
  });
  afterAll(() => {
    if (previo === undefined) delete process.env.CAJA_NEGRA;
    else process.env.CAJA_NEGRA = previo;
  });

  it('sin fila queda en observar: no escribe en la base', async () => {
    const { svc, createMany } = armar(null);
    svc.registrar(ev(), T0);
    expect(await svc.bajar(T0)).toEqual({ modo: 'observar', renglones: 1, guardados: 0 });
    expect(createMany).not.toHaveBeenCalled();
  });

  it('apagado tira lo acumulado; un valor ilegible también es apagado', async () => {
    for (const valor of ['apagado', '???']) {
      reiniciarCachePiloto();
      const { svc, createMany } = armar(valor);
      svc.registrar(ev(), T0);
      expect((await svc.bajar(T0)).guardados).toBe(0);
      expect(createMany).not.toHaveBeenCalled();
      expect((await svc.bajar(T0)).renglones).toBe(0);
    }
  });

  it('activo guarda un renglón por error, sin empresa ni usuario, con la versión', async () => {
    const { svc, createMany } = armar('activo');
    svc.registrar(ev(), T0);
    svc.registrar(ev({ usuarioId: 9 }), T0);
    svc.registrar(ev({ estado: 500 }), T0);
    expect(await svc.bajar(T0)).toEqual({ modo: 'activo', renglones: 2, guardados: 2 });
    const data = createMany.mock.calls[0]![0].data as any[];
    expect(data[0]).toMatchObject({ entityType: ENTIDAD_CAJA_NEGRA, entityId: 0, action: 'ERR_HORA', source: 'caja-negra', companyId: null, userId: null });
    expect(data[0].changes).toMatchObject({ v: 1, n: 2, personas: 2 });
    expect(typeof data[0].changes.version).toBe('string');
    expect(JSON.stringify(data)).not.toMatch(/4821/);
  });

  it('CAJA_NEGRA=0 no acumula; y si la base falla no lanza', async () => {
    process.env.CAJA_NEGRA = '0';
    const apagada = armar('activo');
    apagada.svc.registrar(ev(), T0);
    expect((await apagada.svc.bajar(T0)).renglones).toBe(0);
    delete process.env.CAJA_NEGRA;

    const rota = armar('activo');
    rota.createMany.mockRejectedValueOnce(new Error('base caída'));
    rota.svc.registrar(ev(), T0);
    await expect(rota.svc.bajar(T0)).resolves.toMatchObject({ guardados: 0 });
    rota.svc.registrar(null as never, T0);
  });

  it('el resumen pide solo sus renglones y acota las horas', async () => {
    const { svc, findMany } = armar('activo');
    const a = new AcumuladorHora();
    a.registrar(ev(), T0);
    findMany.mockResolvedValueOnce(a.vaciar(T0).map((changes) => ({ changes })));
    const res = await svc.resumen(99_999, T0);
    expect(res).toMatchObject({ horas: 720, modo: 'activo', total: 1, tipos: 1, cortado: false });
    expect((findMany.mock.calls[0] as any)[0].where).toMatchObject({ entityType: ENTIDAD_CAJA_NEGRA });
  });
});

describe('AllExceptionsFilter + caja negra', () => {
  const host = (url: string, user?: unknown) => {
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const req = { url, originalUrl: url, method: 'POST', route: { path: '/api/cosas/:id' }, user, body: {}, query: {}, params: {} };
    return { h: { switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }) } as never, res };
  };
  const logger = () => ({ warn: jest.fn(), error: jest.fn(), log: jest.fn() });

  it('cada rechazo llega a la caja con el patrón de la ruta y sin cambiar la respuesta', () => {
    const registrar = jest.fn();
    const { h, res } = host('/api/cosas/55?x=1', { id: 12 });
    new AllExceptionsFilter(logger(), { registrar }).catch(new HttpException('No se puede con 55', 409), h);
    expect(registrar).toHaveBeenCalledWith(
      expect.objectContaining({ metodo: 'POST', ruta: '/api/cosas/:id', estado: 409, usuarioId: 12 }),
    );
    expect(res.status).toHaveBeenCalledWith(409);
  });

  it('si la caja falla, la respuesta sale igual', () => {
    const { h, res } = host('/api/cosas/55');
    const caja = { registrar: jest.fn(() => { throw new Error('rota'); }) };
    new AllExceptionsFilter(logger(), caja).catch(new Error('boom'), h);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(caja.registrar).toHaveBeenCalledWith(expect.objectContaining({ usuarioId: null }));
  });
});
