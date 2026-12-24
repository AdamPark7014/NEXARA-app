import { ForbiddenException } from '@nestjs/common';
import { ControlController, ControlService, ESPERA_POR_BLOQUE_MS } from './control.service';
import { INTERRUPTORES } from './interruptores';
import { FUNCIONES_PILOTO } from './funciones-piloto';
import { EscalacionService } from '../escalacion/escalacion.service';
import { ReglasNuevasService } from '../reglas-nuevas/reglas-nuevas.service';
import { VigilanteReglasService } from '../vigilante/vigilante-reglas.service';
import { SaludIntegracionesService } from '../../health/salud-integraciones.service';
import { AuditService } from '../../audit/audit.service';
import { ParametrosService } from '../../parametros/parametros.service';
import { VisibilidadService } from '../visibilidad/visibilidad.service';

type Fila = { key: string; value: string; companyId?: number | null; updatedAt?: Date };

/** Una tabla `system_settings` de mentira que filtra, ordena y escribe como la de verdad. */
function tabla(filas: Fila[]) {
  const guardadas = filas.map((f, i) => ({ companyId: null, updatedAt: new Date(Date.UTC(2026, 10, 29, 0, i)), ...f, id: i + 1 }));
  return {
    guardadas,
    findMany: jest.fn(async (a: any) => {
      const vale = (f: any) =>
        a.where.key.in.includes(f.key) &&
        (!a.where.value || a.where.value.in.includes(f.value)) &&
        (!a.where.OR || a.where.OR.some((o: any) => o.companyId === f.companyId));
      const alReves = !Array.isArray(a.orderBy);
      return guardadas.filter(vale).sort((x, y) => (alReves ? -1 : 1) * (x.updatedAt.getTime() - y.updatedAt.getTime() || x.id - y.id));
    }),
    updateMany: jest.fn(async (a: any) => {
      const suyas = guardadas.filter((f) => f.key === a.where.key);
      for (const f of suyas) Object.assign(f, a.data, { updatedAt: new Date() });
      return { count: suyas.length };
    }),
    create: jest.fn(async (a: any) => { guardadas.push({ id: guardadas.length + 1, updatedAt: new Date(), ...a.data }); }),
  };
}

function armar(opts: { filas?: Fila[]; fuentes?: Partial<Record<'vigilante' | 'reglas' | 'escalacion' | 'salud', () => Promise<unknown>>>; settingsFalla?: boolean; pasos?: number } = {}) {
  const fuentes = {
    vigilante: jest.fn(opts.fuentes?.vigilante ?? (async () => ({ modo: 'observar', rotas: 2, reglas: [] }))),
    reglas: jest.fn(opts.fuentes?.reglas ?? (async () => ({ todasApagadas: false, reglas: [] }))),
    escalacion: jest.fn(opts.fuentes?.escalacion ?? (async () => ({ modo: 'observar', atoradas: [] }))),
    salud: jest.fn(opts.fuentes?.salud ?? (async () => ({ ia: { estado: 'ok' } }))),
  };
  const ajustes = tabla(opts.filas ?? []);
  if (opts.settingsFalla) ajustes.findMany.mockRejectedValue(new Error('la base no responde: host interno db-1'));
  const prisma = { systemSetting: ajustes, workflowStep: { count: jest.fn(async () => opts.pasos ?? 0) } };
  const olvidarModos = jest.fn();
  const log = jest.fn(async (_d: unknown, _u: number) => undefined);
  const guardar = jest.fn(async () => undefined);
  const refrescarInterruptor = jest.fn(async () => true);
  const moduleRef = {
    get: jest.fn((tipo: unknown) => {
      if (tipo === VigilanteReglasService) return { resumen: fuentes.vigilante };
      if (tipo === ReglasNuevasService) return { resumen: fuentes.reglas, olvidarModos };
      if (tipo === EscalacionService) return { resumen: fuentes.escalacion };
      if (tipo === SaludIntegracionesService) return { todos: fuentes.salud };
      if (tipo === AuditService) return { log };
      if (tipo === ParametrosService) return { guardar };
      if (tipo === VisibilidadService) return { refrescarInterruptor };
      throw new Error('servicio desconocido');
    }),
  };
  const service = new ControlService(prisma as never, moduleRef as never);
  (service as unknown as { logger: { warn: jest.Mock } }).logger = { warn: jest.fn() } as never;
  const valorDe = (clave: string) => ajustes.guardadas.filter((f) => f.key === clave).map((f) => f.value);
  return { service, prisma, moduleRef, fuentes, olvidarModos, log, guardar, refrescarInterruptor, valorDe };
}

afterEach(() => jest.useRealTimers());

describe('Centro de control: una respuesta con lo de todas las piezas', () => {
  it('cada bloque es el resumen de su dueño, tal cual, y no se escribe nada', async () => {
    const { service, prisma, fuentes } = armar();
    const r = await service.resumen(null, false, new Date('2026-11-30T02:00:00Z'));
    expect(r.generadoAt).toBe('2026-11-30T02:00:00.000Z');
    expect(r.hallazgos).toEqual({ ok: true, datos: { modo: 'observar', rotas: 2, reglas: [] } });
    expect(r.reglas).toEqual({ ok: true, datos: { todasApagadas: false, reglas: [] } });
    expect(r.escalacion).toEqual({ ok: true, datos: { modo: 'observar', atoradas: [] } });
    expect(r.salud).toEqual({ ok: true, datos: { ia: { estado: 'ok' } } });
    expect(r.hizo).toEqual({ ok: true, datos: { desde: '2026-11-29T02:00:00.000Z', horas: 24, cosas: [] } });
    for (const f of Object.values(fuentes)) expect(f).toHaveBeenCalledTimes(1);
    expect(prisma.systemSetting.updateMany).not.toHaveBeenCalled();
    expect(prisma.systemSetting.create).not.toHaveBeenCalled();
  });

  it('«Actualizar» vuelve a revisar los datos y las aprobaciones; abrir la pantalla no', async () => {
    const { service, fuentes } = armar();
    const ahora = new Date('2026-11-30T02:00:00Z');
    await service.resumen(2, false, ahora).catch(() => undefined);
    expect(fuentes.vigilante).toHaveBeenLastCalledWith(ahora.getTime(), false);
    await service.resumen(null, true, ahora);
    expect(fuentes.vigilante).toHaveBeenLastCalledWith(ahora.getTime(), true);
    expect(fuentes.escalacion).toHaveBeenLastCalledWith(ahora, true);
  });

  it('«pide tu sí» quita lo que ya se hizo', async () => {
    const claves = async (opts: Parameters<typeof armar>[0]) => {
      const r = await armar(opts).service.resumen();
      return r.pendientes.ok ? r.pendientes.datos.map((d) => d.clave) : [];
    };
    expect(await claves({ pasos: 16 })).toEqual(expect.arrayContaining(['visibilidad', 'boton-deshacer', 'integra-sin-eventos', 'flujos-sin-aprobador']));
    const despues = await claves({
      filas: [{ key: 'visibilidad.compartimentada', value: 'true' }, { key: 'piloto.historial_deshacer', value: 'activo' }],
      fuentes: { salud: async () => ({ 'integra-push': { estado: 'ok' } }) },
    });
    for (const c of ['visibilidad', 'boton-deshacer', 'integra-sin-eventos', 'flujos-sin-aprobador']) expect(despues).not.toContain(c);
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

  it('si la tabla de ajustes no responde, solo caen los bloques de reglas', async () => {
    const { service } = armar({ settingsFalla: true });
    const r = await service.resumen();
    expect(r.funciones).toEqual({ ok: false, error: 'No se pudo leer este bloque. Los demás siguen al día.' });
    expect(r.interruptores.ok).toBe(false);
    expect(r.pendientes.ok).toBe(true);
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

  it('si la misma clave tiene dos filas vale la que se tocó al final, que es la que obedece el motor', async () => {
    const { service } = armar({ filas: [{ key: 'piloto.caja_negra', value: 'activo' }, { key: 'piloto.caja_negra', value: 'apagado', companyId: 2 }] });
    const r = await service.funciones();
    expect(r.funciones.find((f) => f.clave === 'piloto.caja_negra')).toMatchObject({ posicion: 'apagado', desde: '2026-11-29T00:01:00.000Z' });
  });

  it('el botón rojo se lee igual que las reglas: solo un «no» claro lo suelta', async () => {
    for (const [valor, esperado] of [['true', true], ['1', true], ['sí', true], ['cualquier cosa', true], ['false', false], ['0', false], ['no', false]] as const) {
      const { service } = armar({ filas: [{ key: 'reglas.todas.apagadas', value: valor }] });
      expect(`${valor}: ${(await service.funciones()).botonRojo}`).toBe(`${valor}: ${esperado}`);
    }
  });
});

describe('Centro de control: las reglas de la empresa y los interruptores generales', () => {
  const de = async (filas: Fila[], clave: string, empresa: number | null = 2) => (await armar({ filas }).service.interruptores(empresa)).find((i) => i.clave === clave)!;

  it('sin filas, cada una en su valor de fábrica; las fijas dicen desde cuándo', async () => {
    const todas = await armar().service.interruptores(2);
    expect(todas.map((i) => i.clave)).toEqual(INTERRUPTORES.map((i) => i.clave));
    for (const i of todas) expect(`${i.clave}: ${i.posicion}`).toBe(`${i.clave}: ${i.deFabrica}`);
    expect(todas.find((i) => i.clave === 'actividades.cierre_del_dia')!.desde).toBe('2026-11-20');
  });

  it('la de la empresa le gana a la de la plataforma aunque sea más vieja, y la de otra empresa no cuenta', async () => {
    const filas = [
      { key: 'cotizaciones.exigir_destino', value: '0', companyId: 2 },
      { key: 'cotizaciones.exigir_destino', value: '1' },
    ];
    expect((await de(filas, 'cotizaciones.exigir_destino')).posicion).toBe('apagado');
    expect((await de(filas, 'cotizaciones.exigir_destino', 7)).posicion).toBe('activo');
  });

  it('un interruptor general está prendido si cualquier fila lo dice', async () => {
    const filas = [{ key: 'visibilidad.compartimentada', value: 'true' }, { key: 'visibilidad.compartimentada', value: 'false', companyId: 2 }];
    expect((await de(filas, 'visibilidad.compartimentada')).posicion).toBe('activo');
  });
});

describe('Centro de control: mover una regla', () => {
  it('una función: escribe todas sus filas, queda en la bitácora y dice de dónde a dónde', async () => {
    const { service, valorDe, log } = armar({ filas: [{ key: 'piloto.escalacion', value: 'observar' }, { key: 'piloto.escalacion', value: 'observar', companyId: 2 }] });
    expect(await service.mover(1, 2, 'piloto.escalacion', 'activo')).toEqual({ clave: 'piloto.escalacion', antes: 'observar', ahora: 'activo' });
    expect(valorDe('piloto.escalacion')).toEqual(['activo', 'activo']);
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ entityType: 'CentroDeControl', changes: { clave: 'piloto.escalacion', antes: 'observar', ahora: 'activo' } }), 1);
  });

  it('sin fila la crea para la plataforma', async () => {
    const { service, prisma } = armar();
    await service.mover(1, 2, 'piloto.caja_negra', 'activo');
    expect(prisma.systemSetting.create).toHaveBeenCalledWith({ data: expect.objectContaining({ key: 'piloto.caja_negra', value: 'activo', category: 'piloto', companyId: null }) });
  });

  it('dejarla donde estaba no llena la bitácora', async () => {
    const { service, log } = armar();
    await service.mover(1, 2, 'piloto.escalacion', 'observar');
    expect(log).not.toHaveBeenCalled();
  });

  it('una regla en aprendizaje se activa, y se ve al momento', async () => {
    const { service, valorDe, olvidarModos } = armar({ filas: [{ key: 'reglas.recordatorio_cierre.desde', value: '2026-11-29' }] });
    expect(await service.mover(1, 2, 'recordatorio_cierre', 'activo')).toEqual({ clave: 'recordatorio_cierre', antes: 'observar', ahora: 'activo' });
    expect(valorDe('reglas.recordatorio_cierre.modo')).toEqual(['activa']);
    expect(olvidarModos).toHaveBeenCalled();
    // Volver a aprendizaje no borra los días que ya llevaba.
    await service.mover(1, 2, 'recordatorio_cierre', 'observar');
    expect(valorDe('reglas.recordatorio_cierre.desde')).toEqual(['2026-11-29']);
  });

  it('una regla apagada que vuelve a aprendizaje empieza a contar sus días desde hoy', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-25T03:00:00Z') });
    const { service, valorDe } = armar({ filas: [{ key: 'reglas.edicion_simultanea.modo', value: 'apagada' }, { key: 'reglas.edicion_simultanea.desde', value: '2026-11-29' }] });
    await service.mover(1, 2, 'edicion_simultanea', 'observar');
    // 24 de diciembre en México.
    expect(valorDe('reglas.edicion_simultanea.desde')).toEqual(['2026-12-24']);
  });

  it('el botón rojo se oprime y se suelta', async () => {
    const { service, valorDe } = armar();
    expect(await service.mover(1, 2, 'reglas.todas.apagadas', 'activo')).toMatchObject({ antes: 'apagado', ahora: 'activo' });
    expect(valorDe('reglas.todas.apagadas')).toEqual(['true']);
    expect(await service.mover(1, 2, 'reglas.todas.apagadas', 'apagado')).toMatchObject({ antes: 'activo', ahora: 'apagado' });
    await expect(service.mover(1, 2, 'reglas.todas.apagadas', 'observar')).rejects.toThrow('Las reglas nuevas se apagan o se vuelven a prender.');
  });

  it('una regla de la empresa se guarda en Parámetros, con quién la movió', async () => {
    const { service, guardar } = armar();
    await service.mover(9, 2, 'cotizaciones.exigir_destino', 'apagado');
    expect(guardar).toHaveBeenCalledWith(2, 'cotizaciones.exigir_destino', 0, 9);
    await expect(service.mover(9, null, 'cotizaciones.exigir_destino', 'apagado')).rejects.toThrow('Elige primero la empresa');
  });

  it('apagar un interruptor general apaga todas sus filas', async () => {
    const { service, valorDe, refrescarInterruptor } = armar({ filas: [{ key: 'visibilidad.compartimentada', value: 'true' }, { key: 'visibilidad.compartimentada', value: 'true', companyId: 2 }] });
    expect(await service.mover(1, 2, 'visibilidad.compartimentada', 'apagado')).toMatchObject({ antes: 'activo', ahora: 'apagado' });
    expect(valorDe('visibilidad.compartimentada')).toEqual(['false', 'false']);
    expect(refrescarInterruptor).toHaveBeenCalled();
  });

  it('lo fijo no se apaga, lo de sí o no no aprende, y una clave inventada no se escribe', async () => {
    const { service, prisma } = armar();
    await expect(service.mover(1, 2, 'actividades.cierre_del_dia', 'apagado')).rejects.toThrow('siempre está activa');
    await expect(service.mover(1, 2, 'visibilidad.compartimentada', 'observar')).rejects.toThrow('no tiene aprendizaje');
    await expect(service.mover(1, 2, 'audit.retencion_dias', 'activo')).rejects.toThrow('Esa regla no existe.');
    expect(prisma.systemSetting.updateMany).not.toHaveBeenCalled();
    expect(prisma.systemSetting.create).not.toHaveBeenCalled();
  });

  it('si la bitácora falla, el cambio se queda', async () => {
    const { service, log, valorDe } = armar();
    log.mockRejectedValue(new Error('x'));
    await service.mover(1, 2, 'piloto.escalacion', 'apagado');
    expect(valorDe('piloto.escalacion')).toEqual(['apagado']);
  });
});

describe('Centro de control: quién lo puede abrir', () => {
  const control = { resumen: jest.fn(async () => ({ ok: true })), mover: jest.fn(async () => ({ ok: true })) };
  const ctl = new ControlController(control as never);
  const dto = { clave: 'piloto.escalacion', posicion: 'activo' as const };

  it('el administrador de una empresa no: junta lo de todas las empresas', () => {
    const ceo = { id: 5, roleKey: 'ceo', permissions: ['console.admin'] };
    expect(() => ctl.resumen(ceo, 2)).toThrow(ForbiddenException);
    expect(() => ctl.resumen(undefined, 2)).toThrow(ForbiddenException);
    expect(() => ctl.mover(ceo, 2, dto)).toThrow(ForbiddenException);
    expect(control.resumen).not.toHaveBeenCalled();
    expect(control.mover).not.toHaveBeenCalled();
  });

  it('la plataforma sí', async () => {
    await ctl.resumen({ id: 1, isSuperAdmin: true }, 2, '1');
    expect(control.resumen).toHaveBeenCalledWith(2, true);
    await ctl.mover({ id: 1, isSuperAdmin: true } as never, 2, dto);
    expect(control.mover).toHaveBeenCalledWith(1, 2, 'piloto.escalacion', 'activo');
  });
});
