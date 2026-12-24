import { beforeEach, describe, expect, it } from 'vitest';
import { nuevoRenglonLocal, type PersonaCierre } from './supervision-api';
import { borradorDe, cifrasDelDia, deQueEs, diaDe, enDoce, enOrdenDelCierre, faltaEn, guardarBorrador, horaDelDia, horario, leerBorrador, notaDe, paraMandar } from './supervision-plan';

describe('lo que le falta a un renglón', () => {
  it('lo dice junto y en orden', () => {
    expect(faltaEn(nuevoRenglonLocal())).toBe('Falta la persona, qué va a hacer y de qué es');
    expect(faltaEn(nuevoRenglonLocal({ personaId: 3, actividad: 'Canalizar' }))).toBe('Falta de qué es');
    expect(faltaEn({ ...nuevoRenglonLocal({ personaId: 3, actividad: 'Canalizar' }), interna: true })).toBeNull();
  });

  it('lo guardado sin proyecto ni cliente es interno; lo que propone la IA se pregunta', () => {
    const r = nuevoRenglonLocal({ actividad: 'Recoger material' });
    expect(deQueEs(borradorDe(r, true))).toBe('INTERNO');
    expect(deQueEs(borradorDe(r))).toBeNull();
    // Un nombre escrito a mano en un plan de antes no es un proyecto elegido.
    expect(deQueEs(borradorDe({ ...r, proyectoNombre: 'IPADE' }, true))).toBeNull();
    expect('interna' in paraMandar(borradorDe(r, true))).toBe(false);
  });
});

describe('horas y días', () => {
  it('se leen como se dicen', () => {
    expect(horario({ horarioEstimado: '08:30', horarioFin: '15:00' })).toBe('8:30 a 15:00');
    expect(horario({ horarioEstimado: '08:30', horarioFin: '' })).toBe('8:30');
    expect(horario({ horarioEstimado: 'en la mañana', horarioFin: '' })).toBe('en la mañana');
    expect(enDoce('17:00')).toBe('5:00 p.m.');
    expect(enDoce('00:15')).toBe('12:15 a.m.');
    expect(horaDelDia('2026-12-16T22:52:00Z')).toBe('4:52 p.m.');
    expect(horaDelDia('nada')).toBe('');
    expect(diaDe('2026-12-17')).toBe('jueves 17');
  });
});

describe('el cierre', () => {
  it('planeado no cuenta lo que salió ese día, y hecho cuenta lo que espera revisión', () => {
    expect(cifrasDelDia({ programadas: 31, terminadas: 20, en_revision: 7, fuera_de_plan: 3 })).toEqual({ planeado: 28, hecho: 27, fuera: 3, enRevision: 7 });
  });

  it('una línea por persona, sin inventar una falta a quien tiene permiso', () => {
    const p = { no_cumplidas: 1, en_curso: 0, sin_empezar: 2, falta: true, justificado: true, retardo: false, minutosTarde: 0 } as PersonaCierre;
    expect(notaDe(p)).toBe('Permiso o falta justificada · 1 no cumplida · 2 sin empezar');
  });
});

describe('el plan a medias', () => {
  beforeEach(() => window.localStorage.clear());

  it('se guarda por persona y por día, y se va al quedar vacío', () => {
    guardarBorrador(20, '2099-01-05', [nuevoRenglonLocal({ id: 'a', actividad: 'Canalizar' })]);
    expect(leerBorrador(20, '2099-01-05').map((r) => r.actividad)).toEqual(['Canalizar']);
    expect(leerBorrador(21, '2099-01-05')).toEqual([]);
    guardarBorrador(20, '2099-01-05', []);
    expect(window.localStorage.length).toBe(0);
  });

  it('un guardado dañado no rompe la pantalla', () => {
    window.localStorage.setItem('nexara.plan:20:2099-01-05', '{mal');
    expect(leerBorrador(20, '2099-01-05')).toEqual([]);
  });
});

describe('el orden del cierre', () => {
  const persona = (userId: number, nombre: string, datos: Partial<PersonaCierre>): PersonaCierre => ({
    userId,
    nombre,
    programadas: 0,
    terminadas: 0,
    en_revision: 0,
    no_cumplidas: 0,
    sin_empezar: 0,
    en_curso: 0,
    checo: true,
    retardo: false,
    minutosTarde: 0,
    falta: false,
    ...datos,
  });

  it('arriba lo que no salió, abajo lo terminado, y aparte quien no tenía nada', () => {
    const { con, sin } = enOrdenDelCierre([
      persona(1, 'Ana', { programadas: 2, terminadas: 2 }),
      persona(2, 'Beto', { programadas: 2, terminadas: 1, en_curso: 1 }),
      persona(3, 'Caro', { programadas: 1, no_cumplidas: 1 }),
      persona(4, 'Dora', { programadas: 1, sin_empezar: 1, falta: true }),
      persona(5, 'Eva', {}),
      persona(6, 'Fer', { falta: true }),
    ]);
    expect(con.map((p) => p.nombre)).toEqual(['Caro', 'Dora', 'Beto', 'Ana']);
    expect(sin.map((p) => p.nombre)).toEqual(['Fer', 'Eva']);
  });
});
