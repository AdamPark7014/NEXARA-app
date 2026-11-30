import { ForbiddenException } from '@nestjs/common';
import { ControlController, ControlService, ESPERA_POR_BLOQUE_MS } from './control.service';
import { DECISIONES_PENDIENTES } from './decisiones-pendientes';
import { FUNCIONES_PILOTO } from './funciones-piloto';
import { EscalacionService } from '../escalacion/escalacion.service';
import { ReglasNuevasService } from '../reglas-nuevas/reglas-nuevas.service';
import { VigilanteReglasService } from '../vigilante/vigilante-reglas.service';
import { SaludIntegracionesService } from '../../health/salud-integraciones.service';

type Fila = { key: string; value: string };

function armar(opts: { filas?: Fila[]; fuentes?: Partial<Record<'vigilante' | 'reglas' | 'escalacion' | 'salud', () => Promise<unknown>>>; settingsFalla?: boolean } = {}) {
  const fuentes = {
    vigilante: jest.fn(opts.fuentes?.vigilante ?? (async () => ({ modo: 'observar', rotas: 2, reglas: [] }))),
    reglas: jest.fn(opts.fuentes?.reglas ?? (async () => ({ todasApagadas: false, reglas: [] }))),
    escalacion: jest.fn(opts.fuentes?.escalacion ?? (async () => ({ modo: 'observar', atoradas: [] }))),
    salud: jest.fn(opts.fuentes?.salud ?? (async () => ({ ia: { estado: 'ok' } }))),
  };
  const prisma = {
    systemSetting: {
      findMany: jest.fn(async (_a: { where: { key: { in: string[] } } }) => {
        if (opts.settingsFalla) throw new Error('la base no responde: host interno db-1');
        return opts.filas ?? [];
      }),
    },
  };
  const moduleRef = {
    get: jest.fn((tipo: unknown) => {
      if (tipo === VigilanteReglasService) return { resumen: fuentes.vigilante };
      if (tipo === ReglasNuevasService) return { resumen: fuentes.reglas };
      if (tipo === EscalacionService) return { resumen: fuentes.escalacion };
      if (tipo === SaludIntegracionesService) return { todos: fuentes.salud };
      throw new Error('servicio desconocido');
    }),
  };
  const service = new ControlService(prisma as never, moduleRef as never);
  (service as unknown as { logger: { warn: jest.Mock } }).logger = { warn: jest.fn() } as never;
  return { service, prisma, moduleRef, fuentes };
}

afterEach(() => jest.useRealTimers());

describe('Centro de control: una respuesta con lo de todas las piezas', () => {
  it('cada bloque es el resumen de su dueño, tal cual, y no se escribe nada', async () => {
    const { service, prisma, fuentes } = armar();
    const r = await service.resumen(new Date('2026-11-30T02:00:00Z'));
    expect(r.generadoAt).toBe('2026-11-30T02:00:00.000Z');
    expect(r.hallazgos).toEqual({ ok: true, datos: { modo: 'observar', rotas: 2, reglas: [] } });
    expect(r.reglas).toEqual({ ok: true, datos: { todasApagadas: false, reglas: [] } });
    expect(r.escalacion).toEqual({ ok: true, datos: { modo: 'observar', atoradas: [] } });
    expect(r.salud).toEqual({ ok: true, datos: { ia: { estado: 'ok' } } });
    expect(r.pendientes).toEqual({ ok: true, datos: DECISIONES_PENDIENTES });
    for (const f of Object.values(fuentes)) expect(f).toHaveBeenCalledTimes(1);
    // Solo lee: la única consulta propia es la de los interruptores.
    expect(Object.keys(prisma)).toEqual(['systemSetting']);
    expect(Object.keys(prisma.systemSetting)).toEqual(['findMany']);
  });

  it('un bloque que falla no tumba a los demás, y su error no enseña nada interno', async () => {
    const { service } = armar({ fuentes: { escalacion: async () => { throw new Error('connect ECONNREFUSED 10.0.0.5:5432'); } } });
    const r = await service.resumen();
    expect(r.escalacion).toEqual({ ok: false, error: 'No se pudo leer este bloque. Los demás siguen al día.' });
    expect(r.hallazgos.ok && r.reglas.ok && r.salud.ok && r.funciones.ok).toBe(true);
    expect(JSON.stringify(r)).not.toMatch(/ECONNREFUSED|10\.0\.0\.5/);
  });

  it('un bloque que lanza al arrancar (su servicio no existe) también queda aislado', async () => {
    const { service, moduleRef } = armar();
    moduleRef.get.mockImplementation((tipo: unknown) => {
      if (tipo === SaludIntegracionesService) throw new Error('Nest could not find SaludIntegracionesService');
      return { resumen: async () => ({}) };
    });
    const r = await service.resumen();
    expect(r.salud.ok).toBe(false);
    expect(r.hallazgos.ok).toBe(true);
  });

  it('un bloque que tarda más del tope se da por no leído y la respuesta sale', async () => {
    jest.useFakeTimers();
    const { service } = armar({ fuentes: { vigilante: () => new Promise(() => undefined) } });
    const pendiente = service.resumen();
    await jest.advanceTimersByTimeAsync(ESPERA_POR_BLOQUE_MS + 10);
    const r = await pendiente;
    expect(r.hallazgos).toEqual({ ok: false, error: 'Este bloque tardó demasiado en responder. Vuelve a intentarlo en un momento.' });
    expect(r.reglas.ok).toBe(true);
  });

  it('si la tabla de ajustes no responde, solo cae el bloque de funciones', async () => {
    const { service } = armar({ settingsFalla: true });
    const r = await service.resumen();
    expect(r.funciones).toEqual({ ok: false, error: 'No se pudo leer este bloque. Los demás siguen al día.' });
    expect(JSON.stringify(r)).not.toMatch(/db-1/);
    expect(r.hallazgos.ok).toBe(true);
  });
});

describe('Centro de control: en qué posición corre cada función', () => {
  it('sin filas, todas corren en su valor de fábrica y el botón rojo está suelto', async () => {
    const { service, prisma } = armar();
    const r = await service.funciones();
    expect(r.botonRojo).toBe(false);
    expect(r.funciones.map((f) => f.clave)).toEqual(FUNCIONES_PILOTO.map((f) => f.clave));
    for (const f of r.funciones) expect(`${f.clave}: ${f.posicion} ${f.conFila}`).toBe(`${f.clave}: ${f.deFabrica} false`);
    const pedido = prisma.systemSetting.findMany.mock.calls[0]![0].where.key.in;
    expect(pedido).toEqual([...FUNCIONES_PILOTO.map((f) => f.clave), 'reglas.todas.apagadas']);
  });

  it('la fila guardada manda; una ilegible vale apagado y se marca', async () => {
    const { service } = armar({
      filas: [
        { key: 'piloto.reglas_conteos', value: 'activo' },
        { key: 'piloto.historial_tabla', value: 'observar' },
        { key: 'piloto.escalacion', value: 'actvo' },
      ],
    });
    const r = await service.funciones();
    const de = (clave: string) => r.funciones.find((f) => f.clave === clave)!;
    expect(de('piloto.reglas_conteos')).toMatchObject({ posicion: 'activo', conFila: true, ilegible: false });
    expect(de('piloto.historial_tabla')).toMatchObject({ posicion: 'observar', conFila: true });
    expect(de('piloto.escalacion')).toMatchObject({ posicion: 'apagado', conFila: true, ilegible: true });
    expect(de('piloto.expediente')).toMatchObject({ posicion: 'activo', conFila: false });
  });

  it('si la misma clave tiene dos filas, vale la más antigua (la primera que devuelve la consulta ordenada)', async () => {
    const { service } = armar({ filas: [{ key: 'piloto.caja_negra', value: 'activo' }, { key: 'piloto.caja_negra', value: 'apagado' }] });
    const r = await service.funciones();
    expect(r.funciones.find((f) => f.clave === 'piloto.caja_negra')!.posicion).toBe('activo');
  });

  it('el botón rojo se lee igual que las reglas: solo un «no» claro lo suelta', async () => {
    for (const [valor, esperado] of [['true', true], ['1', true], ['sí', true], ['cualquier cosa', true], ['false', false], ['0', false], ['no', false]] as const) {
      const { service } = armar({ filas: [{ key: 'reglas.todas.apagadas', value: valor }] });
      expect(`${valor}: ${(await service.funciones()).botonRojo}`).toBe(`${valor}: ${esperado}`);
    }
  });
});

describe('Centro de control: quién lo puede abrir', () => {
  const control = { resumen: jest.fn(async () => ({ ok: true })) };
  const ctl = new ControlController(control as never);

  it('el administrador de una empresa no: junta lo de todas las empresas', () => {
    expect(() => ctl.resumen({ id: 5, roleKey: 'ceo', permissions: ['console.admin'] })).toThrow(ForbiddenException);
    expect(() => ctl.resumen(undefined)).toThrow(ForbiddenException);
    expect(control.resumen).not.toHaveBeenCalled();
  });

  it('la plataforma sí', async () => {
    await ctl.resumen({ id: 1, isSuperAdmin: true });
    expect(control.resumen).toHaveBeenCalledTimes(1);
  });
});
