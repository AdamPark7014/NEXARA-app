import { LunchBreaksService } from './lunch-breaks.service';

/** Tere y Liz son externas (Adam, 17-12-2026): no registran comida ni salen como pendientes. */
function build(usuarios: Array<{ id: number; email: string; roleKey: string | null; managerId: number | null }>) {
  const prisma: any = {
    lunchBreak: { findFirst: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]) },
    user: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue(usuarios.map((u) => ({ nombre: `U${u.id}`, avatarUrl: null, puesto: null, ...u }))),
    },
    workSchedule: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null) },
  };
  return new LunchBreaksService(prisma, { notifyLunchBreakChange: jest.fn() } as any);
}

describe('comidas de las externas', () => {
  it('Liz y Tere no tienen comida que registrar', async () => {
    const s = build([]);
    const liz = await s.miDia({ id: 26, email: 'lizeth.antonio@nexara.com.mx', roleKey: 'coord_admin' }, 2).catch((e) => e);
    const tere = await s.miDia({ id: 30, email: 'tere.garcia@nexara.com.mx', roleKey: 'rh' }, 2).catch((e) => e);
    expect(liz.debeRegistrar).toBe(false);
    expect(liz.siguiente).toBe('no_aplica');
    expect(tere.debeRegistrar).toBe(false);
  });

  it('un técnico sí', async () => {
    const s = build([]);
    const r = await s.miDia({ id: 9, email: 'ivan.tapia@nexara.com.mx', roleKey: 'ing_campo' }, 2);
    expect(r.debeRegistrar).toBe(true);
  });
});

describe('comidas del equipo', () => {
  it('Christian no ve a Tere ni a Liz como «sin registrar»', async () => {
    const s = build([
      { id: 9, email: 'ivan.tapia@nexara.com.mx', roleKey: 'ing_campo', managerId: null },
      { id: 26, email: 'lizeth.antonio@nexara.com.mx', roleKey: 'coord_admin', managerId: null },
      { id: 30, email: 'tere.garcia@nexara.com.mx', roleKey: 'rh', managerId: null },
    ]);
    const r = await s.equipo({ id: 1, email: 'gerencia@nexara.com.mx', roleKey: 'ceo' }, '2026-12-17', 2);
    expect(r.filas.map((f: { userId: number }) => f.userId)).toEqual([9]);
  });
});
