import { AsyncLocalStorage } from 'node:async_hooks';
import type { EntradaExpediente } from './expediente';
import type { EntradaContrato } from './historial-contrato';
import { conVinculosDeDeshacer, deshechasPor, TITULO_DESHIZO } from './deshacer-vinculos';
import { correrDeshaciendo, crearContextoDeshacer, esperarAnotacion, vinculoDeDeshacer } from './deshacer-contexto';

const cruda = (id: number, revierteId?: number): EntradaExpediente => ({
  id,
  at: '2026-11-29T18:00:00.000Z',
  tipo: 'Activity',
  registroId: 5,
  clase: 'cambio',
  origen: 'web',
  autor: { id: 3, nombre: 'Ana Pérez' },
  campos: [{ campo: 'titulo', antes: 'A', despues: 'B' }],
  nota: null,
  motor: null,
  ...(revierteId ? { revierteId } : {}),
});

const armada = (id: number): EntradaContrato => ({
  id,
  at: '2026-11-29T18:00:00.000Z',
  clase: 'cambio',
  origen: 'web',
  autor: { id: 3, nombre: 'Ana Pérez' },
  titulo: 'cambió el título',
  campos: [{ campo: 'titulo', etiqueta: 'Título', antes: 'A', despues: 'B' }],
  nota: null,
  motor: null,
});

describe('deshechasPor: quién deshizo a quién', () => {
  it('sin vínculos no hay nada', () => {
    expect(deshechasPor([cruda(3), cruda(2), cruda(1)]).size).toBe(0);
  });

  it('una entrada que deshace otra la marca como deshecha', () => {
    expect([...deshechasPor([cruda(2, 1), cruda(1)])]).toEqual([[1, 2]]);
  });

  it('deshacer un «deshacer» (e): la primera vuelve a estar en pie y la segunda queda deshecha', () => {
    // 1 = el cambio; 2 deshace a 1; 3 deshace a 2.
    const vivas = deshechasPor([cruda(3, 2), cruda(2, 1), cruda(1)]);
    expect(vivas.get(2)).toBe(3);
    expect(vivas.has(1)).toBe(false);
  });

  it('una cadena de cuatro sigue valiendo: la 1 queda deshecha por la 2, y la 3 por la 4', () => {
    // 2 deshace a 1; 3 deshace a 2; 4 deshace a 3 → 3 muerta, así que 2 está viva y 1 sigue deshecha por 2.
    const vivas = deshechasPor([cruda(4, 3), cruda(3, 2), cruda(2, 1), cruda(1)]);
    expect(vivas.get(1)).toBe(2);
    expect(vivas.get(3)).toBe(4);
    expect(vivas.has(2)).toBe(false);
  });

  it('si dos entradas vivas deshacen la misma, cuenta la más reciente', () => {
    expect(deshechasPor([cruda(5, 1), cruda(3, 1), cruda(1)]).get(1)).toBe(5);
  });
});

describe('conVinculosDeDeshacer: el contrato del Historial', () => {
  it('sin ningún vínculo devuelve LA MISMA lista, sin una llave nueva (el comportamiento de hoy)', () => {
    const lista = [armada(3), armada(2), armada(1)];
    const salida = conVinculosDeDeshacer(lista, [cruda(3), cruda(2), cruda(1)]);
    expect(salida).toBe(lista);
    for (const e of salida) {
      expect(e).not.toHaveProperty('deshaceId');
      expect(e).not.toHaveProperty('deshechaPorId');
    }
  });

  it('la que deshace lleva «deshaceId» y su título; la deshecha lleva «deshechaPorId»; las demás no cambian', () => {
    const lista = [armada(3), armada(2), armada(1)];
    const salida = conVinculosDeDeshacer(lista, [cruda(3), cruda(2, 1), cruda(1)]);
    expect(salida[0]).toBe(lista[0]);
    expect(salida[1]).toMatchObject({ id: 2, deshaceId: 1, titulo: TITULO_DESHIZO });
    expect(salida[1]).not.toHaveProperty('deshechaPorId');
    expect(salida[2]).toMatchObject({ id: 1, deshechaPorId: 2, titulo: 'cambió el título' });
    expect(salida[2]).not.toHaveProperty('deshaceId');
  });

  it('una entrada que deshace y a su vez fue deshecha lleva las dos llaves', () => {
    const salida = conVinculosDeDeshacer([armada(3), armada(2), armada(1)], [cruda(3, 2), cruda(2, 1), cruda(1)]);
    expect(salida[1]).toMatchObject({ id: 2, deshaceId: 1, deshechaPorId: 3 });
    expect(salida[2]).not.toHaveProperty('deshechaPorId');
  });

  it('no señala a una entrada que quien consulta no ve (no sale en la lista armada)', () => {
    // La 2 deshace a la 1, pero la 2 no salió (se ocultó): la 1 no puede decir «deshecha por 2».
    const salida = conVinculosDeDeshacer([armada(1)], [cruda(2, 1), cruda(1)]);
    expect(salida[0]).not.toHaveProperty('deshechaPorId');
  });
});

describe('contexto de «estoy deshaciendo»', () => {
  it('sin contexto no hay vínculo', () => {
    expect(vinculoDeDeshacer({ tipo: 'Activity', registroId: 5 })).toBeNull();
  });

  it('con contexto, solo vale para el mismo tipo (en cualquiera de sus formas de escribirse) y el mismo registro', async () => {
    const ctx = crearContextoDeshacer({ tipo: 'Activity', registroId: 5, revierteId: 77, motivo: '  Me equivoqué  ' });
    expect(ctx.motivo).toBe('Me equivoqué');
    await correrDeshaciendo(ctx, async () => {
      expect(vinculoDeDeshacer({ tipo: 'Activity', registroId: 5 })).toBe(ctx);
      expect(vinculoDeDeshacer({ tipo: 'actividades', registroId: 5 })).toBe(ctx);
      expect(vinculoDeDeshacer({ tipo: 'Activity', registroId: 6 })).toBeNull();
      expect(vinculoDeDeshacer({ tipo: 'OperationalProject', registroId: 5 })).toBeNull();
      expect(vinculoDeDeshacer({ tipo: 'sin-tipo', registroId: 5 })).toBeNull();
    });
    // Fuera del bloque ya no hay contexto.
    expect(vinculoDeDeshacer({ tipo: 'Activity', registroId: 5 })).toBeNull();
  });

  it('el contexto sobrevive a esperas, promesas encadenadas y temporizadores (así llegan las anotaciones tardías)', async () => {
    const ctx = crearContextoDeshacer({ tipo: 'OperationalProject', registroId: 40, revierteId: 1 });
    const vistas: Array<unknown> = [];
    await correrDeshaciendo(ctx, async () => {
      void Promise.resolve().then(() => vistas.push(vinculoDeDeshacer({ tipo: 'OperationalProject', registroId: 40 })));
      setTimeout(() => vistas.push(vinculoDeDeshacer({ tipo: 'OperationalProject', registroId: 40 })), 1);
      await new Promise((r) => setTimeout(r, 15));
    });
    expect(vistas).toEqual([ctx, ctx]);
  });

  it('la primera anotación gana y la espera la devuelve; si nadie anota, vence y devuelve null', async () => {
    const ctx = crearContextoDeshacer({ tipo: 'Activity', registroId: 5, revierteId: 1 });
    ctx.anotar(Promise.resolve({ n: 1, entradaId: 10 }));
    ctx.anotar(Promise.resolve({ n: 2, entradaId: 11 }));
    await expect(esperarAnotacion(ctx, 50)).resolves.toEqual({ n: 1, entradaId: 10 });

    const sola = crearContextoDeshacer({ tipo: 'Activity', registroId: 5, revierteId: 1 });
    await expect(esperarAnotacion(sola, 10)).resolves.toBeNull();
  });

  it('el motivo vacío o de puros espacios no se guarda y uno largo se recorta a 500', () => {
    expect(crearContextoDeshacer({ tipo: 'Activity', registroId: 5, revierteId: 1, motivo: '   ' }).motivo).toBeNull();
    expect(crearContextoDeshacer({ tipo: 'Activity', registroId: 5, revierteId: 1, motivo: 'x'.repeat(900) }).motivo).toHaveLength(500);
  });

  it('usa el almacén de Node (no un global compartido): dos contextos a la vez no se mezclan', async () => {
    expect(AsyncLocalStorage).toBeDefined();
    const a = crearContextoDeshacer({ tipo: 'Activity', registroId: 5, revierteId: 1 });
    const b = crearContextoDeshacer({ tipo: 'Activity', registroId: 5, revierteId: 2 });
    const vistos: number[] = [];
    await Promise.all([
      correrDeshaciendo(a, async () => {
        await new Promise((r) => setTimeout(r, 5));
        vistos.push(vinculoDeDeshacer({ tipo: 'Activity', registroId: 5 })!.revierteId);
      }),
      correrDeshaciendo(b, async () => {
        vistos.push(vinculoDeDeshacer({ tipo: 'Activity', registroId: 5 })!.revierteId);
      }),
    ]);
    expect(vistos.sort()).toEqual([1, 2]);
  });
});
