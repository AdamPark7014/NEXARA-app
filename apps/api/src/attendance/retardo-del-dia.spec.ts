import { retardosDelDia } from './retardo-del-dia.js';

// 30-12-2026 es miércoles; México va seis horas atrás de UTC.
const FECHA = '2026-12-30';
const aLas = (hm: string, fecha = FECHA) => new Date(`${fecha}T${hm}:00-06:00`);

function base(extra: { horarios?: unknown[]; dias?: unknown[] } = {}) {
  return {
    workSchedule: { findMany: jest.fn(async () => extra.horarios ?? []) },
    horarioDia: { findMany: jest.fn(async () => extra.dias ?? []) },
    leaveRequest: { findMany: jest.fn(async () => []) },
    diaFestivo: { findMany: jest.fn(async () => []) },
    holiday: { findMany: jest.fn(async () => []) },
  } as any;
}
const persona = (id: number, entrada: Date | null) => ({ id, roleKey: 'ing_campo', entrada });

describe('minutos tarde de la lista de Asistencia', () => {
  it('mide contra las 10:00 con su tolerancia', async () => {
    const r = await retardosDelDia(base(), 2, FECHA, [persona(1, aLas('10:47')), persona(2, aLas('10:10')), persona(3, null)], null);
    expect([...r]).toEqual([[1, 47]]);
  });

  it('a quien se citó a otra hora se le mide con esa', async () => {
    const dias = [{ userId: 1, fecha: new Date('2026-12-30T00:00:00Z'), horaEntrada: '12:00', horaSalida: '20:00', graciaMin: null }];
    expect((await retardosDelDia(base({ dias }), 2, FECHA, [persona(1, aLas('11:55'))], null)).size).toBe(0);
  });

  it('quien entró anoche no sale doce horas tarde, y en sábado nadie va tarde', async () => {
    expect((await retardosDelDia(base(), 2, FECHA, [persona(1, aLas('22:00', '2026-12-29'))], null)).size).toBe(0);
    expect((await retardosDelDia(base(), 2, '2026-12-26', [persona(1, aLas('11:30', '2026-12-26'))], null)).size).toBe(0);
  });
});
