import {
  abreSupervision,
  actividadCubreFecha,
  clasificarEstatusActividad,
  esCuentaRealParaAviso,
  mananaIso,
  parseFechaIso,
  supervisa,
  tocaAvisoALas,
} from './supervision-helpers.js';

describe('supervision-helpers', () => {
  it('parseFechaIso acepta AAAA-MM-DD y rechaza basura', () => {
    expect(parseFechaIso('2026-11-17')).toEqual(new Date(Date.UTC(2026, 10, 17)));
    expect(() => parseFechaIso('17/11/2026')).toThrow(/Fecha inválida/);
  });

  it('tocaAvisoALas: una sola vuelta de 5 minutos por hora configurada, en hora de México', () => {
    const aLas = (hhmm: string) => new Date(`2026-11-17T${hhmm}:00-06:00`);
    expect(tocaAvisoALas('17:00', aLas('16:59'))).toBe(false);
    expect(tocaAvisoALas('17:00', aLas('17:00'))).toBe(true);
    expect(tocaAvisoALas('17:00', aLas('17:04'))).toBe(true);
    expect(tocaAvisoALas('17:00', aLas('17:05'))).toBe(false);
    // Una hora que no cae en múltiplo de 5 sale en la vuelta siguiente, y solo en esa.
    expect(tocaAvisoALas('17:03', aLas('17:00'))).toBe(false);
    expect(tocaAvisoALas('17:03', aLas('17:05'))).toBe(true);
    expect(tocaAvisoALas('17:03', aLas('17:10'))).toBe(false);
    expect(tocaAvisoALas('basura', aLas('17:00'))).toBe(false);
    expect(tocaAvisoALas('25:00', aLas('17:00'))).toBe(false);
  });

  it('mananaIso suma un día civil', () => {
    expect(mananaIso('2026-11-16')).toBe('2026-11-17');
    expect(mananaIso('2026-12-31')).toBe('2027-01-01');
  });

  it('esCuentaRealParaAviso filtra demos y acepta dirección real', () => {
    expect(esCuentaRealParaAviso({ email: 'gerencia@nexara.com.mx', puesto: 'CEO' })).toBe(true);
    expect(esCuentaRealParaAviso({ email: 'ceo@demo.invalid' })).toBe(false);
    expect(esCuentaRealParaAviso({ email: 'play.review@nexara.com.mx' })).toBe(false);
    expect(esCuentaRealParaAviso({ email: 'developer@nexara.com.mx' })).toBe(false);
    expect(esCuentaRealParaAviso({ email: ' CLAUDIA.BERNAL@nexara.com.mx ', puesto: 'Dirección' })).toBe(false);
    expect(esCuentaRealParaAviso({ email: 'getzemani.delvalle@nexara.com.mx' })).toBe(true);
    expect(esCuentaRealParaAviso({ email: 'otro@nexara.com.mx', puesto: 'Tester QA' })).toBe(false);
    expect(esCuentaRealParaAviso({ email: 'otro@nexara.com.mx', puesto: 'Cuenta de demostración' })).toBe(false);
  });

  it('clasificarEstatusActividad usa las mismas reglas de pizarra', () => {
    expect(clasificarEstatusActividad('Finalizada')).toBe('terminada');
    expect(clasificarEstatusActividad('Por Validar')).toBe('en_revision');
    expect(clasificarEstatusActividad('No cumplida')).toBe('no_cumplida');
    expect(clasificarEstatusActividad('Pendiente')).toBe('sin_empezar');
    expect(clasificarEstatusActividad('En Proceso')).toBe('en_curso');
  });

  it('actividadCubreFecha respeta periodo y fechaAsignacion', () => {
    expect(
      actividadCubreFecha(
        { periodoInicio: '2026-11-16', periodoFin: '2026-11-18' },
        '2026-11-17',
      ),
    ).toBe(true);
    expect(
      actividadCubreFecha(
        { periodoInicio: '2026-11-16', periodoFin: '2026-11-18' },
        '2026-11-19',
      ),
    ).toBe(false);
    expect(
      actividadCubreFecha({ fechaAsignacion: '2026-11-17T18:00:00.000Z' }, '2026-11-17'),
    ).toBe(true);
  });
});

describe('fechas límite',()=>{ it('rechaza fechas inexistentes y salta fines de semana',()=>{expect(()=>parseFechaIso('2026-02-30')).toThrow();expect(mananaIso('2026-11-20')).toBe('2026-11-23');});it('distingue una fecha civil de un instante de madrugada',()=>{expect(actividadCubreFecha({fechaInicio:new Date('2026-11-18T02:00:00Z')},'2026-11-17')).toBe(true);});});

describe('mananaIso · festivos (PAR arreglo 5)', () => {
  const { mananaIso: siguiente } = jest.requireActual('./supervision-helpers');
  it('sin festivos es el siguiente día de lunes a viernes, como siempre', () => {
    expect(siguiente('2026-12-04')).toBe('2026-12-07');
    expect(siguiente('2026-12-07')).toBe('2026-12-08');
  });
  it('salta los días sin laborar, también encadenados con el fin de semana', () => {
    // 25-dic-2026 es viernes: la víspera pide el plan del lunes 28.
    expect(siguiente('2026-12-24', ['2026-12-25'])).toBe('2026-12-28');
    expect(siguiente('2026-12-31', ['2027-01-01'])).toBe('2027-01-04');
    expect(siguiente('2026-12-23', ['2026-12-24', '2026-12-25'])).toBe('2026-12-28');
  });
});

describe('a quién le sale Supervisión', () => {
  const nada = { tieneGente: false, llevaProyecto: false };
  const abre = (roleKey: string, extra: Partial<typeof nada> = {}) => abreSupervision({ id: 1, roleKey }, { ...nada, ...extra });

  it('dirección, RH, el supervisor general y los encargados de área, siempre', () => {
    for (const rol of ['ceo', 'rh', 'dir_operaciones', 'coord_operaciones', 'arquitecto', 'administrativo', 'coord_ventas', 'enc_soporte']) expect([rol, abre(rol)]).toEqual([rol, true]);
  });

  it('un técnico solo si tiene gente a cargo o lleva un proyecto', () => {
    expect(abre('ing_campo')).toBe(false);
    expect(abre('ing_campo', { tieneGente: true })).toBe(true);
    expect(abre('ing_soporte', { llevaProyecto: true })).toBe(true);
    expect(abre('lider_diseno')).toBe(false);
  });

  it('supervisa dirección, RH, el supervisor general y quien tiene gente; los demás solo ven su plan', () => {
    for (const rol of ['ceo', 'rh', 'dir_operaciones']) expect([rol, supervisa({ id: 1, roleKey: rol }, false)]).toEqual([rol, true]);
    for (const rol of ['coord_operaciones', 'arquitecto', 'administrativo', 'ing_campo']) expect([rol, supervisa({ id: 1, roleKey: rol }, false)]).toEqual([rol, false]);
    expect(supervisa({ id: 1, roleKey: 'arquitecto' }, true)).toBe(true);
  });

  it('Liz no lleva plan: solo le sale si tiene gente', () => {
    const liz = { id: 1, roleKey: 'coord_admin', email: 'lizeth.antonio@nexara.com.mx' };
    expect(abreSupervision(liz, nada)).toBe(false);
    expect(abreSupervision(liz, { ...nada, tieneGente: true })).toBe(true);
  });
});
