import {
  DELEGACION_MAX_DIAS,
  clausulasDeBandeja,
  diaValido,
  diasDeLaDelegacion,
  estadoDelegacion,
  leTocaEnBandeja,
  motivoNoAprobarLoSuyo,
  seTraslapan,
  validarDelegacion,
} from './delegacion-aprobaciones.js';

const HOY = '2026-12-04';
const DIRECCION = { id: 1, roleId: 1, roleKey: 'ceo', role: { nombre: 'Dirección', accesoConsoleAdmin: true } };
const COORD = { id: 5, roleId: 4, roleKey: 'coord_admin', role: { nombre: 'Coord. Admin', accesoConsoleAdmin: false } };

describe('diaValido y diasDeLaDelegacion', () => {
  it('acepta solo días que existen en el calendario', () => {
    expect(diaValido('2026-12-04')).toBe('2026-12-04');
    expect(diaValido('2026-02-29')).toBeNull();
    expect(diaValido('2028-02-29')).toBe('2028-02-29');
    expect(diaValido('04-12-2026')).toBeNull();
    expect(diaValido(20261204)).toBeNull();
    expect(diaValido(null)).toBeNull();
  });
  it('cuenta ambos extremos', () => {
    expect(diasDeLaDelegacion('2026-12-04', '2026-12-04')).toBe(1);
    expect(diasDeLaDelegacion('2026-12-04', '2026-12-10')).toBe(7);
    expect(diasDeLaDelegacion('2026-12-30', '2027-01-02')).toBe(4);
  });
});

describe('validarDelegacion', () => {
  const ok = { delegadoId: 7, desde: '2026-12-05', hasta: '2026-12-12', motivo: 'Vacaciones' };
  const validar = (cuerpo: any, delegadorId = 1) => validarDelegacion(cuerpo, { delegadorId, hoy: HOY });

  it('acepta una delegación normal y recorta el motivo', () => {
    expect(validar({ ...ok, motivo: '  Vacaciones  ' })).toEqual({ ok: true, valor: ok });
    expect(validar({ ...ok, desde: HOY })).toMatchObject({ ok: true });
    expect(validar({ ...ok, desde: HOY, hasta: HOY })).toMatchObject({ ok: true });
  });
  it('nadie se delega a sí mismo', () => {
    expect(validar({ ...ok, delegadoId: 1 }, 1)).toEqual({ ok: false, error: 'No puedes delegarte tus propias aprobaciones.' });
    expect(validar({ ...ok, delegadoId: '1' }, 1)).toMatchObject({ ok: false });
  });
  it('pide un delegado válido', () => {
    for (const delegadoId of [undefined, null, 0, -3, 'abc', 1.5]) {
      expect(validar({ ...ok, delegadoId })).toMatchObject({ ok: false });
    }
  });
  it('rechaza fechas ilegibles, pasadas o al revés', () => {
    expect(validar({ ...ok, desde: 'mañana' })).toMatchObject({ ok: false });
    expect(validar({ ...ok, hasta: undefined })).toMatchObject({ ok: false });
    expect(validar({ ...ok, desde: '2026-12-03' })).toEqual({ ok: false, error: 'La delegación no puede empezar en el pasado.' });
    expect(validar({ ...ok, desde: '2026-12-10', hasta: '2026-12-09' })).toEqual({
      ok: false,
      error: 'La fecha final no puede ser anterior a la inicial.',
    });
  });
  it(`tope de ${DELEGACION_MAX_DIAS} días, contando ambos extremos`, () => {
    // 05-12-2026 + 89 días = 05-03-2027 (90 días contados) pasa; un día más no.
    expect(validar({ ...ok, desde: '2026-12-05', hasta: '2027-03-04' })).toMatchObject({ ok: true });
    expect(validar({ ...ok, desde: '2026-12-05', hasta: '2027-03-05' })).toMatchObject({ ok: false });
  });
  it('exige motivo de 3 a 300 caracteres', () => {
    expect(validar({ ...ok, motivo: '  ' })).toMatchObject({ ok: false });
    expect(validar({ ...ok, motivo: 'ab' })).toMatchObject({ ok: false });
    expect(validar({ ...ok, motivo: 'x'.repeat(301) })).toMatchObject({ ok: false });
    expect(validar({ ...ok, motivo: 'x'.repeat(300) })).toMatchObject({ ok: true });
    expect(validar({ ...ok, motivo: 42 })).toMatchObject({ ok: false });
    expect(validar(null)).toMatchObject({ ok: false });
  });
});

describe('seTraslapan y estadoDelegacion', () => {
  it('comparten al menos un día', () => {
    const a = { desde: '2026-12-05', hasta: '2026-12-10' };
    expect(seTraslapan(a, { desde: '2026-12-10', hasta: '2026-12-12' })).toBe(true);
    expect(seTraslapan(a, { desde: '2026-12-11', hasta: '2026-12-12' })).toBe(false);
    expect(seTraslapan(a, { desde: '2026-11-01', hasta: '2026-12-05' })).toBe(true);
    expect(seTraslapan(a, { desde: '2026-12-06', hasta: '2026-12-07' })).toBe(true);
    expect(seTraslapan(a, { desde: '2026-11-01', hasta: '2026-12-04' })).toBe(false);
  });
  it('programada, vigente (ambos extremos inclusive), vencida o cancelada', () => {
    const d = { desde: '2026-12-05', hasta: '2026-12-10' };
    expect(estadoDelegacion(d, '2026-12-04')).toBe('programada');
    expect(estadoDelegacion(d, '2026-12-05')).toBe('vigente');
    expect(estadoDelegacion(d, '2026-12-10')).toBe('vigente');
    expect(estadoDelegacion(d, '2026-12-11')).toBe('vencida');
    expect(estadoDelegacion({ ...d, canceladaAt: new Date() }, '2026-12-07')).toBe('cancelada');
  });
});

describe('qué le toca en la bandeja (y por tanto qué se delega)', () => {
  it('bandeja: la dirección ve además los pasos sin aprobador, pero no los de otra persona', () => {
    expect(leTocaEnBandeja(DIRECCION, { approverUserId: null, approverRoleId: null })).toBe(true);
    expect(leTocaEnBandeja(DIRECCION, { approverUserId: 99, approverRoleId: null })).toBe(false);
    expect(leTocaEnBandeja(COORD, { approverUserId: null, approverRoleId: null })).toBe(false);
    expect(leTocaEnBandeja(COORD, { approverUserId: null, approverRoleId: 4 })).toBe(true);
  });
  it('las condiciones de Prisma son las de siempre (persona, rol y, solo dirección, sin aprobador)', () => {
    expect(clausulasDeBandeja(COORD)).toEqual([{ step: { approverUserId: 5 } }, { step: { approverRoleId: 4 } }]);
    expect(clausulasDeBandeja(DIRECCION)).toContainEqual({ step: { approverUserId: null, approverRoleId: null } });
    expect(clausulasDeBandeja({ id: 8 })).toEqual([{ step: { approverUserId: 8 } }, { step: { approverRoleId: -1 } }]);
  });
});

describe('nadie aprueba lo suyo por delegación', () => {
  const delegador = { id: 1, nombre: 'Luis' };
  it('no deja pasar lo que pidió el propio delegado, por quien inició el flujo o por dueño del gasto', () => {
    const msg = 'No puedes aprobar lo que tú mismo solicitaste.';
    expect(motivoNoAprobarLoSuyo({ actorId: 7, delegador, startedById: 7, solicitantes: [] })).toBe(msg);
    expect(motivoNoAprobarLoSuyo({ actorId: 7, delegador, startedById: 3, solicitantes: [3, 7] })).toBe(msg);
  });
  it('tampoco lo que pidió quien delegó', () => {
    expect(motivoNoAprobarLoSuyo({ actorId: 7, delegador, startedById: 1, solicitantes: [] })).toBe(
      'No puedes aprobar en nombre de Luis algo que Luis mismo solicitó.',
    );
    expect(motivoNoAprobarLoSuyo({ actorId: 7, delegador, startedById: 3, solicitantes: [1] })).toMatch(/en nombre de Luis/);
  });
  it('si no se sabe de quién es la solicitud, no se aprueba por delegación', () => {
    expect(motivoNoAprobarLoSuyo({ actorId: 7, delegador, startedById: 3, solicitantes: null })).toBe(
      'No se puede aprobar por delegación algo cuyo solicitante no se conoce.',
    );
    // y los motivos de lo suyo siguen mandando aunque tampoco se conozca el dueño
    expect(motivoNoAprobarLoSuyo({ actorId: 7, delegador, startedById: 7, solicitantes: null })).toBe('No puedes aprobar lo que tú mismo solicitaste.');
  });
  it('lo ajeno a los dos sí se puede aprobar; el motivo del delegado manda sobre el del delegador', () => {
    expect(motivoNoAprobarLoSuyo({ actorId: 7, delegador, startedById: 3, solicitantes: [4, null as any] })).toBeNull();
    expect(motivoNoAprobarLoSuyo({ actorId: 7, delegador, startedById: undefined, solicitantes: [] })).toBeNull();
    expect(motivoNoAprobarLoSuyo({ actorId: 7, delegador, startedById: 1, solicitantes: [7] })).toBe(
      'No puedes aprobar lo que tú mismo solicitaste.',
    );
  });
});
