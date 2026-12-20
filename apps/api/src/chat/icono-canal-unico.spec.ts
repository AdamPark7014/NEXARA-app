import 'reflect-metadata';
import { ChatChannelKind } from '@prisma/client';
import { ChatService } from './chat.service.js';
import {
  BOLSA_DE_OBJETOS,
  COLORES_ICONO,
  SISTEMA_ICONO,
  claveDeIcono,
  iconoPorPalabras,
  iconoSinRepetir,
  iconoValido,
  usuarioDeIcono,
} from './icono-canal.js';

/**
 * Adam, 20-12-2026: «general y anuncios tienen el mismo ícono, todos deben tener distinto ícono, la IA no debe
 * repetir, debe ser más personalizadora». Dos canales activos de la misma empresa no comparten ícono.
 */
describe('ícono distinto por canal · reglas puras', () => {
  it('compara sin el selector de variación: «🛠️» y «🛠» son el mismo dibujo', () => {
    expect(claveDeIcono('🛠️')).toBe(claveDeIcono('🛠'));
    expect(claveDeIcono('🛠\uFE0E')).toBe('🛠');
    expect(claveDeIcono('  📣 ')).toBe('📣');
  });

  it('«general» y «anuncios» ya no comparten ícono: cada uno toma el suyo de sus alternativas', () => {
    const general = iconoPorPalabras('General');
    expect(general.icono).toBe('💬');
    const anuncios = iconoPorPalabras('Anuncios', [general]);
    expect(anuncios.icono).toBe('📣');
    // Si Anuncios llegó primero con 💬 (así estaban), General toma la siguiente libre de su fila.
    expect(iconoPorPalabras('General', ['💬']).icono).toBe('🏠');
    expect(iconoPorPalabras('General', ['💬', '🏠']).icono).toBe('🧩');
    expect(iconoPorPalabras('Anuncios', ['📣']).icono).toBe('📌');
    expect(iconoPorPalabras('Anuncios', ['📣', '📌']).icono).toBe('🗞️');
  });

  it('el respaldo no repite aunque lo usado venga con otro selector de variación', () => {
    expect(iconoPorPalabras('Obras', ['🏗']).icono).toBe('🧱');
    expect(iconoPorPalabras('Obras', ['🏗️']).icono).toBe('🧱');
    expect(iconoPorPalabras('Gastos', [{ icono: '💰', color: 'verde' }, '🧾']).icono).toBe('💳');
  });

  it('un nombre sin pistas toma de la bolsa de objetos y salta los usados', () => {
    const primero = iconoPorPalabras('Zeta');
    expect(BOLSA_DE_OBJETOS).toContain(primero.icono);
    const segundo = iconoPorPalabras('Zeta', [primero]);
    expect(segundo.icono).not.toBe(primero.icono);
    expect(BOLSA_DE_OBJETOS).toContain(segundo.icono);
    // Estable: mismo nombre y mismo uso, mismo resultado.
    expect(iconoPorPalabras('Zeta', [primero])).toEqual(segundo);
  });

  it('con alternativas y bolsa usadas, hasta el último recurso es libre mientras quede uno', () => {
    const casiTodos = BOLSA_DE_OBJETOS.slice(0, -1);
    const r = iconoPorPalabras('Zeta', casiTodos);
    expect(r.icono).toBe(BOLSA_DE_OBJETOS[BOLSA_DE_OBJETOS.length - 1]);
  });

  it('si se agotan todos, repite pero con un color distinto al que ese ícono ya tiene', () => {
    const todos = BOLSA_DE_OBJETOS.map((icono) => ({ icono, color: 'azul' }));
    const r = iconoPorPalabras('Zeta', todos);
    expect(BOLSA_DE_OBJETOS).toContain(r.icono);
    expect(r.color).not.toBe('azul');
    expect(COLORES_ICONO).toContain(r.color);
    // Agotado un tema con alternativas: repite la primera con color nuevo.
    const gastos = iconoPorPalabras('Gastos', [...todos, { icono: '💰', color: 'verde' }, '🧾', '💳', '🪙']);
    expect(gastos.icono).toBe('💰');
    expect(gastos.color).not.toBe('verde');
  });

  it('la bolsa y las alternativas son emojis válidos y sin repetidos dentro de la bolsa', () => {
    const claves = BOLSA_DE_OBJETOS.map(claveDeIcono);
    expect(new Set(claves).size).toBe(claves.length);
    for (const icono of BOLSA_DE_OBJETOS) expect(iconoValido({ icono, color: 'azul' })).not.toBeNull();
    for (const nombre of ['General', 'Anuncios', 'Gastos', 'Cámaras', 'Obras', 'Soporte', 'Ventas', 'Vehículos', 'Almacén', 'RH', 'Dirección', 'Red']) {
      let usados: string[] = [];
      const vistos = new Set<string>();
      for (let k = 0; k < 6; k++) {
        const r = iconoPorPalabras(nombre, usados);
        expect(vistos.has(claveDeIcono(r.icono))).toBe(false);
        expect(iconoValido(r)).not.toBeNull();
        vistos.add(claveDeIcono(r.icono));
        usados = [...usados, r.icono];
      }
    }
  });

  it('la IA vale si no repite; si repite (aunque sea sin selector) se descarta y manda el respaldo sin repetir', () => {
    expect(iconoSinRepetir({ icono: '🔭', color: 'rosa' }, 'Observatorio', ['📣'])).toEqual({ icono: '🔭', color: 'rosa' });
    const repetida = iconoSinRepetir({ icono: '🏗', color: 'rosa' }, 'Obras de Puebla', ['🏗️']);
    expect(claveDeIcono(repetida.icono)).not.toBe('🏗');
    expect(repetida.icono).toBe('🧱');
    expect(iconoSinRepetir({ icono: 'caja', color: 'gris' }, 'Gastos', [])).toEqual({ icono: '💰', color: 'verde' });
    expect(iconoSinRepetir(null, 'Gastos', ['💰'])).toEqual({ icono: '🧾', color: 'verde' });
  });

  it('la petición a la IA lleva lo ya usado, pide algo específico y no repetir', () => {
    expect(SISTEMA_ICONO.join(' ')).toMatch(/Nunca uno de los íconos ya usados/);
    expect(SISTEMA_ICONO.join(' ')).toMatch(/Personaliza/);
    expect(SISTEMA_ICONO.join(' ')).toMatch(/evita lo genérico/);
    const u = usuarioDeIcono('Gastos', 'Caja chica', [{ icono: '📣', color: 'rojo' }, '💬', '📣']);
    expect(u).toContain('Nombre: Gastos');
    expect(u).toContain('Descripción: Caja chica');
    expect(u).toContain('no repitas ninguno): 📣 💬');
    expect(usuarioDeIcono('Gastos', null, [])).toContain('ninguno todavía');
  });
});

/** El servicio con una base de mentira que guarda lo que se le escribe, y una IA que contesta lo que se le diga. */
const EMPRESA = 7;
type Fila = {
  id: number;
  name: string;
  description: string | null;
  companyId: number;
  kind: ChatChannelKind;
  icono: string | null;
  iconoColor: string | null;
  fotoUrl: string | null;
  isArchived: boolean;
  createdAt: Date;
};
let siguiente = 1;
const canal = (name: string, extra: Partial<Fila> = {}): Fila => ({
  id: siguiente++,
  name,
  description: null,
  companyId: EMPRESA,
  kind: ChatChannelKind.PUBLIC,
  icono: null,
  iconoColor: null,
  fotoUrl: null,
  isArchived: false,
  createdAt: new Date(2026, 0, 1, 0, siguiente),
  ...extra,
});

function armar(filas: Fila[], respuestasIA: Array<unknown | Error> = []) {
  const settings = new Map<string, number>();
  const cumple = (f: Fila, where: any): boolean => {
    if (where.companyId !== undefined && f.companyId !== where.companyId) return false;
    if (where.isArchived !== undefined && f.isArchived !== where.isArchived) return false;
    if (where.kind?.in && !where.kind.in.includes(f.kind)) return false;
    if (where.icono === null && f.icono !== null) return false;
    if (where.icono?.not === null && f.icono === null) return false;
    if (where.id?.not !== undefined && f.id === where.id.not) return false;
    return true;
  };
  const chatChannel = {
    findUnique: jest.fn(async ({ where }: any) => filas.find((f) => f.id === where.id) ?? null),
    findMany: jest.fn(async ({ where, orderBy, select, distinct }: any) => {
      let r = filas.filter((f) => cumple(f, where));
      if (orderBy) r = [...r].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id - b.id);
      if (distinct) {
        const vistos = new Set();
        r = r.filter((f) => (vistos.has(f.companyId) ? false : (vistos.add(f.companyId), true)));
      }
      return r.map((f) => (select ? Object.fromEntries(Object.keys(select).map((k) => [k, (f as any)[k]])) : f));
    }),
    update: jest.fn(async ({ where, data }: any) => {
      const f = filas.find((x) => x.id === where.id)!;
      Object.assign(f, data);
      return f;
    }),
  };
  const systemSetting = {
    create: jest.fn(async ({ data }: any) => {
      const k = `${data.key}:${data.companyId}`;
      if (settings.has(k)) throw Object.assign(new Error('Unique'), { code: 'P2002' });
      settings.set(k, 1);
      return data;
    }),
    deleteMany: jest.fn(async ({ where }: any) => {
      settings.delete(`${where.key}:${where.companyId}`);
      return { count: 1 };
    }),
  };
  const prisma: any = { chatChannel, systemSetting };
  const realtime = { emitToRoom: jest.fn() } as any;
  const respuestas = [...respuestasIA];
  const claude = {
    json: jest.fn(async () => {
      const r = respuestas.length ? respuestas.shift() : new Error('sin IA');
      if (r instanceof Error) throw r;
      return { datos: r };
    }),
  };
  const moduleRef = { get: jest.fn(() => claude) } as any;
  const sinIA = { get: jest.fn(() => { throw new Error('sin ClaudeService'); }) } as any;
  const crear = (conIA: boolean) => new ChatService(prisma, realtime, {} as any, undefined, conIA ? moduleRef : sinIA);
  return { prisma, filas, chatChannel, systemSetting, realtime, claude, svc: crear(true), svcSinIA: crear(false), settings };
}

describe('ícono distinto por canal · al elegirlo', () => {
  it('a la IA se le pasan los íconos que ya usan los demás canales activos de la empresa (no el suyo, no archivados, no otra empresa)', async () => {
    const general = canal('General', { icono: '📣', iconoColor: 'rojo' });
    const archivado = canal('Viejo', { icono: '🔭', isArchived: true });
    const otraEmpresa = canal('Ajeno', { icono: '🧲', companyId: 99 });
    const directo = canal('md', { kind: ChatChannelKind.DIRECT, icono: '🔑' });
    const nuevo = canal('Anuncios', { description: 'Avisos fijos para todo el equipo' });
    const { svc, claude } = armar([general, archivado, otraEmpresa, directo, nuevo], [{ icono: '📌', color: 'ambar' }]);

    const r = await svc.ponerIcono(nuevo.id);

    expect(r).toEqual({ icono: '📌', iconoColor: 'ambar' });
    const pedido = (claude.json.mock.calls as any[][])[0]![0] as { usuario: string; sistema: string[] };
    expect(pedido.usuario).toContain('Nombre: Anuncios');
    expect(pedido.usuario).toContain('Avisos fijos para todo el equipo');
    expect(pedido.usuario).toContain('no repitas ninguno): 📣');
    expect(pedido.usuario).not.toContain('🔭');
    expect(pedido.usuario).not.toContain('🧲');
    expect(pedido.usuario).not.toContain('🔑');
    expect(pedido.sistema.join(' ')).toMatch(/Nunca uno de los íconos ya usados/);
  });

  it('si la IA devuelve uno ya usado (aunque sin selector de variación), se descarta y el respaldo toma otro libre', async () => {
    const general = canal('General', { icono: '💬', iconoColor: 'azul' });
    const anuncios = canal('Anuncios');
    const { svc, filas } = armar([general, anuncios], [{ icono: '💬', color: 'azul' }]);
    await svc.ponerIcono(anuncios.id);
    expect(claveDeIcono(filas[1]!.icono!)).not.toBe('💬');
    expect(filas[1]!.icono).toBe('📣');

    const obras = canal('Obras', { icono: '🏗️' });
    const nuevaObra = canal('Obras Puebla');
    const b = armar([obras, nuevaObra], [{ icono: '🏗', color: 'ambar' }]);
    await b.svc.ponerIcono(nuevaObra.id);
    expect(b.filas[1]!.icono).toBe('🧱');
  });

  it('sin IA (o si falla) el respaldo por palabras tampoco repite', async () => {
    const general = canal('General', { icono: '💬', iconoColor: 'azul' });
    const anuncios = canal('Anuncios', { icono: '📣', iconoColor: 'rojo' });
    const otroGeneral = canal('General de obra');
    const { svcSinIA, filas } = armar([general, anuncios, otroGeneral]);
    await svcSinIA.ponerIcono(otroGeneral.id);
    expect(['💬', '📣']).not.toContain(filas[2]!.icono);

    const falla = armar([canal('Gastos', { icono: '💰' }), canal('Gastos extra')], [new Error('timeout')]);
    await falla.svc.ponerIcono(falla.filas[1]!.id);
    expect(falla.filas[1]!.icono).toBe('🧾');
  });

  it('un canal que se reelige no choca consigo mismo: su ícono actual no cuenta como «usado»', async () => {
    const solo = canal('Gastos', { icono: '💰', iconoColor: 'verde' });
    const { svcSinIA, filas } = armar([solo]);
    await svcSinIA.ponerIcono(solo.id);
    expect(filas[0]!.icono).toBe('💰');
  });

  it('avisa por tiempo real el ícono nuevo del canal', async () => {
    const nuevo = canal('Almacén');
    const { svcSinIA, realtime } = armar([nuevo]);
    await svcSinIA.ponerIcono(nuevo.id);
    expect(realtime.emitToRoom).toHaveBeenCalledWith(expect.anything(), 'chat:channel-updated', expect.objectContaining({ id: nuevo.id, icono: '📦' }));
  });
});

describe('ícono distinto por canal · llenar los que faltan y reparar los repetidos', () => {
  it('«general» y «anuncios» que tenían el mismo ícono: el más antiguo conserva el suyo y el otro elige uno nuevo', async () => {
    const general = canal('General', { icono: '💬', iconoColor: 'azul', createdAt: new Date('2026-01-01') });
    const anuncios = canal('Anuncios', { icono: '💬', iconoColor: 'azul', createdAt: new Date('2026-01-02') });
    const { svcSinIA, filas } = armar([general, anuncios]);

    const r = await svcSinIA.repararIconosRepetidos(EMPRESA);

    expect(r).toEqual({ repetidos: 1, corregidos: 1 });
    expect(filas[0]!.icono).toBe('💬');
    expect(filas[1]!.icono).toBe('📣');
  });

  it('un grupo de varios repetidos: queda uno, los demás salen distintos entre sí y de todo lo usado', async () => {
    const filas = ['Uno', 'Dos', 'Tres', 'Cuatro'].map((n, k) => canal(n, { icono: '📦', iconoColor: 'gris', createdAt: new Date(2026, 0, 1 + k) }));
    const { svcSinIA } = armar(filas);
    const r = await svcSinIA.repararIconosRepetidos(EMPRESA);
    expect(r).toEqual({ repetidos: 3, corregidos: 3 });
    const claves = filas.map((f) => claveDeIcono(f.icono!));
    expect(new Set(claves).size).toBe(4);
    expect(filas[0]!.icono).toBe('📦');
  });

  it('no toca un canal con foto subida, ni archivados, ni directos, ni a otra empresa; no cambia nada más que icono y color', async () => {
    const base = canal('General', { icono: '💬', iconoColor: 'azul', createdAt: new Date('2026-01-01') });
    const conFoto = canal('Anuncios', { icono: '💬', iconoColor: 'azul', fotoUrl: '/uploads/chat/foto.jpg', createdAt: new Date('2026-01-02') });
    const archivado = canal('Viejo', { icono: '💬', isArchived: true, createdAt: new Date('2026-01-03') });
    const directo = canal('md', { icono: '💬', kind: ChatChannelKind.DIRECT, createdAt: new Date('2026-01-04') });
    const otra = canal('General', { icono: '💬', companyId: 99, createdAt: new Date('2026-01-05') });
    const { svcSinIA, chatChannel, filas } = armar([base, conFoto, archivado, directo, otra]);

    const r = await svcSinIA.repararIconosRepetidos(null);

    expect(r).toEqual({ repetidos: 0, corregidos: 0 });
    expect(chatChannel.update).not.toHaveBeenCalled();
    expect(filas.map((f) => f.icono)).toEqual(['💬', '💬', '💬', '💬', '💬']);
    expect(conFoto.fotoUrl).toBe('/uploads/chat/foto.jpg');
  });

  it('solo escribe icono e iconoColor', async () => {
    const a = canal('General', { icono: '💬', iconoColor: 'azul', createdAt: new Date('2026-01-01') });
    const b = canal('Anuncios', { icono: '💬', iconoColor: 'azul', createdAt: new Date('2026-01-02') });
    const { svcSinIA, chatChannel } = armar([a, b]);
    await svcSinIA.repararIconosRepetidos(EMPRESA);
    expect(chatChannel.update).toHaveBeenCalledTimes(1);
    expect(Object.keys((chatChannel.update.mock.calls as any[][])[0]![0].data).sort()).toEqual(['icono', 'iconoColor']);
  });

  it('con IA, los que repiten vuelven a elegir con la lista de lo usado; si la IA repite otra vez, manda el respaldo', async () => {
    const a = canal('General', { icono: '💬', iconoColor: 'azul', createdAt: new Date('2026-01-01') });
    const b = canal('Anuncios', { icono: '💬', iconoColor: 'azul', createdAt: new Date('2026-01-02') });
    const c = canal('Soporte', { icono: '💬', iconoColor: 'azul', createdAt: new Date('2026-01-03') });
    const { svc, claude, filas } = armar([a, b, c], [{ icono: '📌', color: 'rojo' }, { icono: '📌', color: 'rojo' }]);
    const r = await svc.repararIconosRepetidos(EMPRESA);
    expect(r).toEqual({ repetidos: 2, corregidos: 2 });
    expect(filas[1]!.icono).toBe('📌');
    // Soporte: la IA insistió con 📌 (ya tomado por Anuncios) → respaldo por palabras: 🛠️.
    expect(filas[2]!.icono).toBe('🛠️');
    const segundoPedido = (claude.json.mock.calls as any[][])[1]![0] as { usuario: string };
    expect(segundoPedido.usuario).toContain('📌');
  });

  it('ponerIconosFaltantes da ícono a los que no tienen (el más antiguo primero), sin repetir, y luego repara repetidos', async () => {
    const general = canal('General', { createdAt: new Date('2026-01-01') });
    const anuncios = canal('Anuncios', { createdAt: new Date('2026-01-02') });
    const viejoA = canal('Gastos', { icono: '💰', iconoColor: 'verde', createdAt: new Date('2025-12-01') });
    const viejoB = canal('Caja', { icono: '💰', iconoColor: 'verde', createdAt: new Date('2025-12-02') });
    const { svcSinIA, filas } = armar([general, anuncios, viejoA, viejoB]);

    const r = await svcSinIA.ponerIconosFaltantes(EMPRESA);

    expect(r).toEqual({ revisados: 2, conIcono: 2, repetidos: 1, corregidos: 1 });
    expect(filas[0]!.icono).toBe('💬');
    expect(filas[1]!.icono).toBe('📣');
    expect(filas[2]!.icono).toBe('💰');
    expect(filas[3]!.icono).not.toBe('💰');
    const claves = filas.map((f) => claveDeIcono(f.icono!));
    expect(new Set(claves).size).toBe(claves.length);
  });
});

describe('ícono distinto por canal · una sola vez tras desplegar', () => {
  const repetidos = () => [
    canal('General', { icono: '💬', iconoColor: 'azul', createdAt: new Date('2026-01-01') }),
    canal('Anuncios', { icono: '💬', iconoColor: 'azul', createdAt: new Date('2026-01-02') }),
  ];

  it('la primera vez repara; la segunda no hace nada (la marca ya está)', async () => {
    const { svcSinIA, filas, systemSetting, chatChannel } = armar(repetidos());
    const primera = await svcSinIA.repararIconosUnaVez();
    expect(primera).toEqual([{ companyId: EMPRESA, revisados: 0, conIcono: 0, repetidos: 1, corregidos: 1 }]);
    expect(filas[1]!.icono).toBe('📣');
    expect(systemSetting.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ key: 'chat.iconos-unicos.v1', category: 'chat', companyId: EMPRESA }),
    });

    chatChannel.update.mockClear();
    const segunda = await svcSinIA.repararIconosUnaVez();
    expect(segunda).toEqual([]);
    expect(chatChannel.update).not.toHaveBeenCalled();
  });

  it('dos instancias a la vez: solo una reclama la marca y trabaja', async () => {
    const { svcSinIA, chatChannel } = armar(repetidos());
    const [a, b] = await Promise.all([svcSinIA.repararIconosUnaVez(), svcSinIA.repararIconosUnaVez()]);
    expect(a.length + b.length).toBe(1);
    expect(chatChannel.update).toHaveBeenCalledTimes(1);
  });

  it('cada empresa lleva su propia marca', async () => {
    const otra = [canal('General', { icono: '💬', companyId: 8, createdAt: new Date('2026-01-01') }), canal('Anuncios', { icono: '💬', companyId: 8, createdAt: new Date('2026-01-02') })];
    const { svcSinIA, filas } = armar([...repetidos(), ...otra]);
    const r = await svcSinIA.repararIconosUnaVez();
    expect(r.map((x) => x.companyId).sort()).toEqual([7, 8]);
    expect(filas.map((f) => f.icono)).toEqual(['💬', '📣', '💬', '📣']);
  });

  it('si el trabajo falla, la marca se quita para reintentar en la siguiente pasada', async () => {
    const { svcSinIA, systemSetting, settings, chatChannel } = armar(repetidos());
    chatChannel.findMany.mockImplementationOnce(async () => [{ companyId: EMPRESA }]).mockRejectedValueOnce(new Error('base caída'));
    await svcSinIA.repararIconosUnaVez();
    expect(systemSetting.deleteMany).toHaveBeenCalledWith({ where: { key: 'chat.iconos-unicos.v1', companyId: EMPRESA } });
    expect(settings.size).toBe(0);
  });

  it('la pasada diaria de canales la dispara (sin catálogo nuevo: es la misma tarea chat:reparar-canales)', async () => {
    const { svcSinIA, filas } = armar(repetidos());
    (svcSinIA as any).prisma.userCompany = { findMany: jest.fn(async () => []) };
    await svcSinIA.repararCanalesDiario();
    expect(filas[1]!.icono).toBe('📣');
  });
});
