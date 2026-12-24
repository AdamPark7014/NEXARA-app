import { calculaKpisPersona, horarioDePlantilla } from '../../me/kpis-equipo.js';
import { seLeEsperaHoy } from '../recordatorio-entrada.js';
import { claveCitado, conPermisos, horarioCitado, leerCitados, minutosDePermiso } from './citados.js';

describe('a qué hora se citó a cada quien', () => {
  it('el permiso que cubre la entrada la recorre, el que cubre la salida la adelanta y el hueco no mueve nada', () => {
    expect(conPermisos('10:00', '18:00', [{ desde: '10:00', hasta: '12:00' }])).toEqual({ entrada: '12:00', salida: '18:00' });
    expect(conPermisos('10:00', '18:00', [{ desde: '16:00', hasta: '18:00' }])).toEqual({ entrada: '10:00', salida: '16:00' });
    expect(conPermisos('10:00', '18:00', [{ desde: '13:00', hasta: '15:00' }])).toEqual({ entrada: '10:00', salida: '18:00' });
    expect(conPermisos('10:00', '18:00', [{ desde: '09:00', hasta: '19:00' }])).toEqual({ entrada: '10:00', salida: '18:00' });
  });

  it('la hora puesta manda sobre la de siempre', () => {
    const c = { entrada: '06:00', salida: '18:00', graciaMin: null, programado: true, permisos: [] };
    expect(horarioCitado({ entrada: '10:00', salida: null }, c)).toEqual({ entrada: '06:00', salida: '18:00' });
    expect(horarioCitado({ entrada: '10:00', salida: null }, undefined)).toEqual({ entrada: '10:00', salida: null });
  });

  it('reconoce solo las horas de permiso que no trabajó', () => {
    const p = [{ desde: '15:00', hasta: '19:00' }];
    expect(minutosDePermiso(p, { entrada: '10:00', salida: '15:00' })).toBe(180);
    expect(minutosDePermiso(p, { entrada: '10:00', salida: '17:00' })).toBe(60);
    expect(minutosDePermiso([], { entrada: '10:00', salida: '15:00' })).toBe(0);
  });

  it('lee días puestos y permisos; sin tablas no truena', async () => {
    const fecha = new Date('2026-12-26T00:00:00Z');
    const m = await leerCitados(
      {
        horarioDia: { findMany: async () => [{ userId: 5, fecha, horaEntrada: '07:00', horaSalida: '18:00', graciaMin: 5 }] },
        leaveRequest: { findMany: async () => [{ userId: 5, startDate: fecha, horaDesde: '16:00', horaHasta: '18:00', type: 'UNPAID' }] },
      },
      1,
      [5],
      '2026-12-26',
      '2026-12-26',
    );
    expect(m.get(claveCitado(5, '2026-12-26'))).toMatchObject({ entrada: '07:00', programado: true, permisos: [{ conGoce: false }] });
    expect((await leerCitados({}, 1, [5], '2026-12-26', '2026-12-26')).size).toBe(0);
  });

  it('un sábado puesto a mano sí se espera, salvo con vacaciones', () => {
    const d = { fecha: '2026-12-26', horario: horarioDePlantilla('office_hours'), conGuardia: false, justificada: false, conPermiso: false, festivo: null };
    expect(seLeEsperaHoy(d)).toBe(false);
    expect(seLeEsperaHoy({ ...d, programado: true })).toBe(true);
    expect(seLeEsperaHoy({ ...d, programado: true, conPermiso: true })).toBe(false);
  });
});

describe('puntualidad y extra con la hora puesta', () => {
  // Miércoles 16-12-2026, México (UTC-6).
  const dia = (hEntrada: string, hSalida: string, citados?: any) =>
    calculaKpisPersona({
      desde: '2026-12-16',
      hasta: '2026-12-16',
      ahora: new Date('2026-12-17T18:00:00Z'),
      horario: horarioDePlantilla('office_hours'),
      checadas: [
        { tipo: 'entrada', at: new Date(`2026-12-16T${hEntrada}:00-06:00`) },
        { tipo: 'salida', at: new Date(`2026-12-16T${hSalida}:00-06:00`) },
      ] as any,
      comidas: [],
      actividades: [],
      citados,
    }).dias[0];

  it('citado a las 6:00 y llega 7:00: una hora tarde; lo de antes de las 10 sigue siendo extra', () => {
    const d = dia('07:00', '18:00', { '2026-12-16': { entrada: '06:00', salida: '18:00', programado: true } });
    expect(d).toMatchObject({ retardo: true, minutosTarde: 60, minutosExtra: 180, citado: { entrada: '06:00', salida: '18:00' } });
  });
  it('citado a las 12:00 no es retardo a las 11:55', () => {
    expect(dia('11:55', '18:00', { '2026-12-16': { entrada: '12:00', salida: '18:00', programado: true } }).retardo).toBe(false);
    expect(dia('11:55', '18:00').retardo).toBe(true);
  });
  it('salir antes: cuenta sin permiso y no cuenta con permiso', () => {
    expect(dia('10:00', '16:00').minutosAntes).toBe(120);
    expect(dia('10:00', '16:00', { '2026-12-16': { entrada: '10:00', salida: '16:00', programado: false } }).minutosAntes).toBe(0);
  });
});
