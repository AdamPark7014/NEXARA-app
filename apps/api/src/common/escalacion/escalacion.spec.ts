import {
  armarOrganigrama,
  armarResumen,
  aprobadorEfectivo,
  cadenaDeMando,
  CONFIG_OMISION,
  CLAVES_CONFIG,
  CLAVES_FUENTE,
  entidadDeAviso,
  esSubordinadoDe,
  evaluarPendiente,
  evaluarTodos,
  FUENTES,
  horasHabilesEntre,
  JORNADA_OMISION,
  leerConfigEscalacion,
  leerJornada,
  minutosDeJornadaEntre,
  nivelPorHoras,
  planearAvisos,
  primerJefeActivo,
  textoAviso,
  tiempoTexto,
  type ConfigEscalacion,
  type ContextoEvaluacion,
  type Pendiente,
  type PersonaOrg,
} from './escalacion';

/** Hora de México (UTC−6, sin horario de verano) como instante. */
const mx = (texto: string) => new Date(`${texto}-06:00`);

describe('horas hábiles (jornada 10:00 a 18:00, lunes a viernes, sin festivos)', () => {
  // Noviembre de 2026: lunes 2, 9, 16 (festivo de ley), 23 y 30. Viernes 6, 13, 20 y 27.
  it('dentro de la jornada de un mismo día cuenta lo que pasó', () => {
    expect(horasHabilesEntre(mx('2026-11-23T11:00:00'), mx('2026-11-23T15:00:00'))).toBe(4);
    expect(minutosDeJornadaEntre(mx('2026-11-23T11:00:00'), mx('2026-11-23T11:45:00'))).toBe(45);
  });

  it('lo que pasa antes de la entrada o después de la salida no cuenta', () => {
    expect(horasHabilesEntre(mx('2026-11-23T08:00:00'), mx('2026-11-23T20:00:00'))).toBe(8);
    expect(horasHabilesEntre(mx('2026-11-23T18:00:00'), mx('2026-11-24T10:00:00'))).toBe(0);
    expect(horasHabilesEntre(mx('2026-11-23T23:00:00'), mx('2026-11-24T10:30:00'))).toBe(0.5);
  });

  it('un día completo son 8 horas; tres días, 24', () => {
    expect(horasHabilesEntre(mx('2026-11-23T10:00:00'), mx('2026-11-24T10:00:00'))).toBe(8);
    expect(horasHabilesEntre(mx('2026-11-23T10:00:00'), mx('2026-11-26T10:00:00'))).toBe(24);
  });

  it('el fin de semana no cuenta: viernes 17:00 a lunes 11:00 son 2 horas', () => {
    expect(horasHabilesEntre(mx('2026-11-20T17:00:00'), mx('2026-11-23T11:00:00'))).toBe(2);
    // Todo el sábado y domingo: nada.
    expect(horasHabilesEntre(mx('2026-11-21T00:00:00'), mx('2026-11-22T23:59:00'))).toBe(0);
  });

  it('un festivo que no se labora no cuenta; sin marcarlo, sí', () => {
    const festivo = new Set(['2026-11-16']);
    // Viernes 13 a las 17:00 → martes 17 a las 11:00.
    expect(horasHabilesEntre(mx('2026-11-13T17:00:00'), mx('2026-11-17T11:00:00'), JORNADA_OMISION, festivo)).toBe(2);
    expect(horasHabilesEntre(mx('2026-11-13T17:00:00'), mx('2026-11-17T11:00:00'))).toBe(10);
  });

  it('dos semanas con festivo: 10 días de trabajo son 80 horas; el festivo resta 8', () => {
    const desde = mx('2026-11-02T10:00:00');
    const hasta = mx('2026-11-16T18:00:00');
    expect(horasHabilesEntre(desde, hasta)).toBe(88);
    expect(horasHabilesEntre(desde, hasta, JORNADA_OMISION, new Set(['2026-11-16']))).toBe(80);
  });

  it('la jornada es configurable', () => {
    const corta = { inicioMin: 9 * 60, finMin: 13 * 60 };
    expect(horasHabilesEntre(mx('2026-11-23T08:00:00'), mx('2026-11-24T08:00:00'), corta)).toBe(4);
  });

  it('el día se mide en México y no en UTC: las 18:00 de México ya son «mañana» en UTC y sigue siendo el mismo día', () => {
    // 2026-11-24T00:00Z es lunes 23 a las 18:00 de México y 2026-11-24T01:30Z las 19:30: fuera de jornada.
    expect(horasHabilesEntre(new Date('2026-11-24T00:00:00Z'), new Date('2026-11-24T01:30:00Z'))).toBe(0);
    expect(horasHabilesEntre(new Date('2026-11-23T20:00:00Z'), new Date('2026-11-24T01:30:00Z'))).toBe(4);
    expect(horasHabilesEntre(new Date('2026-11-23T16:00:00Z'), new Date('2026-11-23T20:00:00Z'))).toBe(4);
  });

  it('fechas al revés, vacías o ilegibles dan 0 y nunca lanzan', () => {
    expect(horasHabilesEntre(mx('2026-11-24T10:00:00'), mx('2026-11-23T10:00:00'))).toBe(0);
    expect(horasHabilesEntre(new Date('nada'), mx('2026-11-23T10:00:00'))).toBe(0);
    expect(horasHabilesEntre(mx('2026-11-23T10:00:00'), undefined as never)).toBe(0);
  });

  it('repetir el cálculo da lo mismo, aunque cambie la jornada entre una vez y otra (el caché de días no mezcla jornadas)', () => {
    const desde = mx('2026-11-23T08:00:00');
    const hasta = mx('2026-11-24T20:00:00');
    expect(horasHabilesEntre(desde, hasta)).toBe(16);
    expect(horasHabilesEntre(desde, hasta, { inicioMin: 9 * 60, finMin: 13 * 60 })).toBe(8);
    expect(horasHabilesEntre(desde, hasta)).toBe(16);
    expect(horasHabilesEntre(desde, hasta, JORNADA_OMISION, new Set(['2026-11-24']))).toBe(8);
    expect(horasHabilesEntre(desde, hasta)).toBe(16);
  });

  it('500 cosas viejas se evalúan en pocos segundos (un día se calcula una sola vez)', () => {
    const org = armarOrganigrama([persona(1, null), persona(2, 1)]);
    const pendientes: Pendiente[] = Array.from({ length: 500 }, (_, i) => ({
      fuente: 'viatico',
      id: i + 1,
      companyId: 1,
      desde: new Date(mx('2025-10-01T10:00:00').getTime() + i * 3_600_000),
      aprobadores: [2],
      duenoId: null,
      titulo: `Viático #${i + 1}`,
      ruta: '/erp/finance/viatics',
      nivelesPropios: 0,
    }));
    const t0 = Date.now();
    const evaluados = evaluarTodos(pendientes, {
      ahora: mx('2026-11-23T10:00:00'),
      config: CONFIG_OMISION,
      org,
      direccionDe: () => [1],
      noHabilesDe: () => new Set<string>(),
    });
    expect(evaluados).toHaveLength(500);
    expect(evaluados.every((e) => e.nivel === 2)).toBe(true);
    expect(Date.now() - t0).toBeLessThan(3_000);
  });

  it('una espera de años termina rápido (tope de días recorridos)', () => {
    const t0 = Date.now();
    const horas = horasHabilesEntre(mx('2020-01-01T10:00:00'), mx('2026-11-23T10:00:00'));
    expect(horas).toBeGreaterThan(24 * 20);
    expect(Date.now() - t0).toBeLessThan(5_000);
  });
});

describe('jornada configurable', () => {
  it('entiende 10:00-18:00 y rechaza lo que no tiene sentido', () => {
    expect(leerJornada('10:00-18:00')).toEqual({ inicioMin: 600, finMin: 1080 });
    expect(leerJornada(' 9:30 – 13:15 ')).toEqual({ inicioMin: 570, finMin: 795 });
    for (const mala of ['18:00-10:00', '10:00-10:00', '25:00-26:00', 'todo el día', '', null, undefined, '10-18']) {
      expect(leerJornada(mala)).toBeNull();
    }
  });
});

describe('configuración piloto.escalacion.*', () => {
  it('sin nada, de fábrica: 8 h, 24 h, jornada de oficina, sin jefe va a dirección, lo propio no se repite', () => {
    expect(leerConfigEscalacion()).toEqual(CONFIG_OMISION);
    expect(leerConfigEscalacion({})).toEqual({
      horasAviso: 8,
      horasSuperior: 24,
      jornada: { inicioMin: 600, finMin: 1080 },
      sinJefe: 'direccion',
      repetirPropias: false,
      topeAvisos: 40,
    });
  });

  it('lee lo guardado, con espacios, comas… y textos', () => {
    expect(
      leerConfigEscalacion({
        [CLAVES_CONFIG.HORAS_AVISO]: ' 4 ',
        [CLAVES_CONFIG.HORAS_SUPERIOR]: '16',
        [CLAVES_CONFIG.JORNADA]: '09:00-17:00',
        [CLAVES_CONFIG.SIN_JEFE]: 'Nadie',
        [CLAVES_CONFIG.REPETIR_PROPIAS]: 'Sí',
        [CLAVES_CONFIG.TOPE_AVISOS]: '10',
      }),
    ).toEqual({ horasAviso: 4, horasSuperior: 16, jornada: { inicioMin: 540, finMin: 1020 }, sinJefe: 'nadie', repetirPropias: true, topeAvisos: 10 });
  });

  it('un valor roto o fuera de rango deja el de fábrica, nunca lanza', () => {
    const c = leerConfigEscalacion({
      [CLAVES_CONFIG.HORAS_AVISO]: 'mucho',
      [CLAVES_CONFIG.HORAS_SUPERIOR]: '-3',
      [CLAVES_CONFIG.JORNADA]: 'siempre',
      [CLAVES_CONFIG.SIN_JEFE]: 'quien sea',
      [CLAVES_CONFIG.REPETIR_PROPIAS]: 'tal vez',
      [CLAVES_CONFIG.TOPE_AVISOS]: '0',
    });
    expect(c).toEqual(CONFIG_OMISION);
    expect(leerConfigEscalacion({ [CLAVES_CONFIG.HORAS_AVISO]: '' }).horasAviso).toBe(8);
    expect(leerConfigEscalacion({ [CLAVES_CONFIG.HORAS_AVISO]: '99999' }).horasAviso).toBe(8);
  });

  it('el segundo umbral siempre es mayor que el primero', () => {
    expect(leerConfigEscalacion({ [CLAVES_CONFIG.HORAS_AVISO]: '30', [CLAVES_CONFIG.HORAS_SUPERIOR]: '10' })).toMatchObject({ horasAviso: 30, horasSuperior: 90 });
    expect(leerConfigEscalacion({ [CLAVES_CONFIG.HORAS_AVISO]: '10', [CLAVES_CONFIG.HORAS_SUPERIOR]: '10' })).toMatchObject({ horasAviso: 10, horasSuperior: 24 });
    expect(leerConfigEscalacion({ [CLAVES_CONFIG.HORAS_AVISO]: '2' })).toMatchObject({ horasAviso: 2, horasSuperior: 24 });
  });

  it('los umbrales: justo en el límite ya cuenta', () => {
    const c = { horasAviso: 8, horasSuperior: 24 };
    expect([0, 7.9, 8, 23.9, 24, 500].map((h) => nivelPorHoras(h, c))).toEqual([0, 0, 1, 1, 2, 2]);
  });
});

const persona = (id: number, managerId: number | null, isActive = true): PersonaOrg => ({ id, managerId, isActive });

describe('organigrama: jefe, jefe dado de baja y ciclo de jefes', () => {
  // 1 (dirección) ← 2 ← 3 ← 4
  const base = [persona(1, null), persona(2, 1), persona(3, 2), persona(4, 3)];

  it('la cadena va del jefe directo hacia arriba', () => {
    expect(cadenaDeMando(4, armarOrganigrama(base))).toEqual({ jefes: [3, 2, 1], ciclo: false });
    expect(cadenaDeMando(1, armarOrganigrama(base))).toEqual({ jefes: [], ciclo: false });
  });

  it('sin jefe no hay superior', () => {
    expect(primerJefeActivo(1, armarOrganigrama(base))).toEqual({ id: null, ciclo: false });
  });

  it('un jefe dado de baja se salta: sube al siguiente activo', () => {
    const org = armarOrganigrama([persona(1, null), persona(2, 1), persona(3, 2, false), persona(4, 3)]);
    expect(primerJefeActivo(4, org)).toEqual({ id: 2, ciclo: false });
  });

  it('si todos los de arriba están dados de baja, no hay superior', () => {
    const org = armarOrganigrama([persona(1, null, false), persona(2, 1, false), persona(4, 2)]);
    expect(primerJefeActivo(4, org)).toEqual({ id: null, ciclo: false });
  });

  it('un jefe que ya no existe en el organigrama cuenta como dado de baja', () => {
    const org = armarOrganigrama([persona(4, 99)]);
    expect(cadenaDeMando(4, org)).toEqual({ jefes: [99], ciclo: false });
    expect(primerJefeActivo(4, org)).toEqual({ id: null, ciclo: false });
  });

  it('un ciclo de jefes (A→B→A) no cuelga y se marca', () => {
    const org = armarOrganigrama([persona(1, 2), persona(2, 1), persona(3, 1)]);
    expect(cadenaDeMando(1, org)).toEqual({ jefes: [2], ciclo: true });
    expect(cadenaDeMando(3, org)).toEqual({ jefes: [1, 2], ciclo: true });
    // Alguien que es su propio jefe.
    expect(cadenaDeMando(5, armarOrganigrama([persona(5, 5)]))).toEqual({ jefes: [], ciclo: true });
    // Un ciclo sin activos: no hay a quién subir.
    const muertos = armarOrganigrama([persona(1, 2, false), persona(2, 1, false), persona(3, 1)]);
    expect(primerJefeActivo(3, muertos)).toEqual({ id: null, ciclo: true });
  });

  it('quien decide dado de baja lo reemplaza su primer jefe activo', () => {
    const org = armarOrganigrama([persona(1, null), persona(2, 1, false), persona(3, 2)]);
    expect(aprobadorEfectivo(2, org)).toEqual({ id: 1, sustituido: true, ciclo: false });
    expect(aprobadorEfectivo(3, org)).toEqual({ id: 3, sustituido: false, ciclo: false });
    expect(aprobadorEfectivo(77, org)).toEqual({ id: null, sustituido: true, ciclo: false });
  });

  it('esSubordinadoDe: le reporta a alguien, directa o indirectamente, y nunca al revés', () => {
    const org = armarOrganigrama(base);
    expect(esSubordinadoDe(2, new Set([1]), org)).toBe(true);
    expect(esSubordinadoDe(4, new Set([1]), org)).toBe(true);
    expect(esSubordinadoDe(4, new Set([9, 2]), org)).toBe(true);
    // El jefe no es subordinado de su equipo, ni nadie lo es de sí mismo, ni de un conjunto vacío.
    expect(esSubordinadoDe(2, new Set([3, 4]), org)).toBe(false);
    expect(esSubordinadoDe(1, new Set([1]), org)).toBe(false);
    expect(esSubordinadoDe(4, new Set(), org)).toBe(false);
    // Alguien que no está en el organigrama no le reporta a nadie.
    expect(esSubordinadoDe(99, new Set([1]), org)).toBe(false);
    // Un ciclo de jefes no cuelga.
    const ciclo = armarOrganigrama([persona(1, 2), persona(2, 1), persona(3, 1)]);
    expect(esSubordinadoDe(3, new Set([2]), ciclo)).toBe(true);
    expect(esSubordinadoDe(1, new Set([3]), ciclo)).toBe(false);
  });
});

describe('evaluar lo que espera', () => {
  // 10 dirección (CEO) ← 20 director ← 30 coordinador ← 40 técnico. 11 es otra dirección real. 50 dado de baja.
  const personas = [
    persona(10, null),
    persona(11, null),
    persona(20, 10),
    persona(30, 20),
    persona(40, 30),
    persona(50, 20, false),
  ];
  const config: ConfigEscalacion = { ...CONFIG_OMISION };
  const lunes = mx('2026-11-23T10:00:00');
  /** Cuántas horas de jornada lleva esperando = lunes a las 10:00 + N horas de oficina. */
  const hace = (horas: number): Date => {
    // Lunes 10:00 más `horas` de jornada: 8 h por día de trabajo, saltando la tarde y la noche.
    const dias = Math.floor(horas / 8);
    const resto = horas % 8;
    return mx(`2026-11-${String(23 + dias).padStart(2, '0')}T${String(10 + resto).padStart(2, '0')}:00:00`);
  };
  const contexto = (extra: Partial<ContextoEvaluacion> = {}, orgPersonas = personas): ContextoEvaluacion => ({
    ahora: mx('2026-11-23T10:00:00'),
    config,
    org: armarOrganigrama(orgPersonas),
    direccionDe: () => [10, 11],
    noHabilesDe: () => new Set<string>(),
    ...extra,
  });
  const pendiente = (extra: Partial<Pendiente> = {}): Pendiente => ({
    fuente: 'viatico',
    id: 7,
    companyId: 1,
    desde: lunes,
    aprobadores: [30],
    duenoId: 40,
    titulo: 'Viático #7',
    ruta: '/erp/finance/viatics?highlight=7',
    nivelesPropios: 0,
    ...extra,
  });
  /** Evalúa con `ahora` = `desde` + `horas` de jornada (lunes 10:00 de partida). */
  const evaluar = (horas: number, extra: Partial<Pendiente> = {}, ctx: Partial<ContextoEvaluacion> = {}, orgPersonas = personas) =>
    evaluarPendiente(pendiente({ desde: lunes, ...extra }), contexto({ ahora: hace(horas), ...ctx }, orgPersonas));

  it('antes del primer umbral no avisa; al llegar a 8 h avisa a quien decide; a las 24 h también a su jefe', () => {
    expect(evaluar(7)).toMatchObject({ nivel: 0, horasHabiles: 7, destinos: { nivel1: [], nivel2: [] } });
    expect(evaluar(8)).toMatchObject({ nivel: 1, destinos: { nivel1: [30], nivel2: [] } });
    expect(evaluar(23)).toMatchObject({ nivel: 1, destinos: { nivel1: [30], nivel2: [] } });
    const dos = evaluar(24);
    expect(dos).toMatchObject({ nivel: 2, horasHabiles: 24, destinos: { nivel1: [30], nivel2: [20] } });
    expect(dos.alertas).toEqual([]);
  });

  it('un fin de semana en medio no cuenta: lo del viernes por la tarde casi no ha esperado el lunes por la mañana', () => {
    const e = evaluarPendiente(pendiente({ desde: mx('2026-11-20T17:00:00') }), contexto({ ahora: mx('2026-11-23T11:00:00') }));
    expect(e).toMatchObject({ horasHabiles: 2, nivel: 0 });
    const m = evaluarPendiente(pendiente({ desde: mx('2026-11-20T10:00:00') }), contexto({ ahora: mx('2026-11-23T10:00:00') }));
    expect(m).toMatchObject({ horasHabiles: 8, nivel: 1 });
  });

  it('un festivo en medio tampoco cuenta', () => {
    const desde = mx('2026-11-13T10:00:00');
    const ahora = mx('2026-11-17T10:00:00');
    expect(evaluarPendiente(pendiente({ desde }), contexto({ ahora })).horasHabiles).toBe(16);
    expect(evaluarPendiente(pendiente({ desde }), contexto({ ahora, noHabilesDe: () => new Set(['2026-11-16']) })).horasHabiles).toBe(8);
  });

  it('el jefe dado de baja se salta y se avisa al siguiente activo hacia arriba', () => {
    // 30 tiene jefe 20, dado de baja → su siguiente activo es 10.
    const org = [persona(10, null), persona(20, 10, false), persona(30, 20), persona(40, 30)];
    expect(evaluar(24, {}, {}, org).destinos).toEqual({ nivel1: [30], nivel2: [10] });
  });

  it('sin jefe: alerta sin_superior y el aviso sube a la dirección real, sin repetir a quien ya decidió', () => {
    const e = evaluar(24, { aprobadores: [10], duenoId: 40 });
    expect(e.alertas).toEqual(['sin_superior']);
    expect(e.destinos).toEqual({ nivel1: [10], nivel2: [11] });
  });

  it('sin jefe y con sin_jefe = nadie: solo la alerta, ningún aviso de nivel 2', () => {
    const e = evaluar(24, { aprobadores: [10] }, { config: { ...config, sinJefe: 'nadie' } });
    expect(e.alertas).toEqual(['sin_superior']);
    expect(e.destinos).toEqual({ nivel1: [10], nivel2: [] });
  });

  it('un ciclo de jefes se marca y no cuelga: la persona de arriba del ciclo sigue siendo el superior', () => {
    const ciclo = [persona(30, 20), persona(20, 30), persona(40, 30), persona(10, null)];
    const e = evaluar(24, {}, {}, ciclo);
    expect(e.alertas).toContain('ciclo');
    expect(e.destinos).toEqual({ nivel1: [30], nivel2: [20] });
  });

  it('nunca le avisa a la persona dueña de lo que espera: si su jefe es el dueño, sube más', () => {
    // El dueño es 20 (el jefe de quien decide): no se le avisa de lo suyo; el superior pasa a la dirección.
    const e = evaluar(24, { duenoId: 20 });
    expect(e.destinos.nivel1).toEqual([30]);
    expect(e.destinos.nivel2).not.toContain(20);
    expect(e.destinos.nivel2).toEqual([10, 11]);
    expect(e.alertas).toEqual(['sin_superior']);
  });

  it('si quien decide es el dueño de la cosa, no se le avisa de lo suyo: cae en la dirección', () => {
    const e = evaluar(24, { aprobadores: [30], duenoId: 30 });
    expect(e.alertas).toContain('sin_aprobador');
    expect(e.destinos.nivel1).toEqual([10, 11]);
    expect(e.destinos.nivel1).not.toContain(30);
  });

  it('quien decide dado de baja: lo atiende su primer jefe activo y queda la alerta', () => {
    const e = evaluar(24, { aprobadores: [50] });
    expect(e.alertas).toContain('aprobador_de_baja');
    expect(e.destinos).toEqual({ nivel1: [20], nivel2: [10] });
  });

  it('sin nadie que decida: alerta sin_aprobador y el aviso va a la dirección real (o a nadie)', () => {
    const e = evaluar(24, { aprobadores: [] });
    expect(e.alertas).toEqual(['sin_aprobador']);
    expect(e.destinos).toEqual({ nivel1: [10, 11], nivel2: [] });
    expect(evaluar(24, { aprobadores: [] }, { config: { ...config, sinJefe: 'nadie' } }).destinos).toEqual({ nivel1: [], nivel2: [] });
  });

  it('la dirección que ya no está activa no recibe avisos', () => {
    const e = evaluar(24, { aprobadores: [] }, { direccionDe: () => [10, 50, 777] });
    expect(e.destinos.nivel1).toEqual([10]);
  });

  it('lo que su propio motor ya avisa no se duplica, salvo que se pida', () => {
    expect(evaluar(24, { nivelesPropios: 2 }).destinos).toEqual({ nivel1: [], nivel2: [] });
    expect(evaluar(24, { nivelesPropios: 1 }).destinos).toEqual({ nivel1: [], nivel2: [20] });
    expect(evaluar(24, { nivelesPropios: 2 }, { config: { ...config, repetirPropias: true } }).destinos).toEqual({ nivel1: [30], nivel2: [20] });
    // Se cuenta aunque no se avise.
    expect(evaluar(24, { nivelesPropios: 2 })).toMatchObject({ nivel: 2, cubiertaPorSuMotor: true });
  });

  it('LISTA ROJA: pagos, gastos, horas extra y multas solo se cuentan, por viejos que sean', () => {
    const viejo = mx('2026-01-05T10:00:00');
    for (const fuente of ['gasto', 'horas_extra', 'multa', 'pago'] as const) {
      expect(FUENTES[fuente].avisa).toBe(false);
      const e = evaluarPendiente(pendiente({ fuente, desde: viejo, aprobadores: [30], duenoId: null }), contexto());
      expect(e).toMatchObject({ avisa: false, nivel: 2, destinos: { nivel1: [], nivel2: [] }, alertas: [] });
      expect(e.horasHabiles).toBeGreaterThan(24 * 20);
    }
    // Ni siquiera pidiendo repetir lo propio.
    const repetir = contexto({ config: { ...config, repetirPropias: true } });
    expect(evaluarPendiente(pendiente({ fuente: 'pago', desde: viejo }), repetir).destinos).toEqual({ nivel1: [], nivel2: [] });
  });

  it('las bajas son confidenciales: avisan a quien las decide y no suben más', () => {
    expect(FUENTES.baja.maxNivel).toBe(1);
    const e = evaluarPendiente(pendiente({ fuente: 'baja', desde: mx('2026-06-01T10:00:00'), aprobadores: [10, 11], duenoId: 40 }), contexto());
    expect(e.nivel).toBe(1);
    expect(e.destinos).toEqual({ nivel1: [10, 11], nivel2: [] });
  });

  it('varios aprobadores: cada uno recibe el nivel 1 y los superiores se juntan sin repetirse', () => {
    const e = evaluar(24, { aprobadores: [30, 20, 30] });
    expect(e.destinos.nivel1).toEqual([30, 20]);
    // El jefe de 30 es 20 (ya decide, no se repite); el de 20 es 10.
    expect(e.destinos.nivel2).toEqual([10]);
  });

  it('cada fuente está en el catálogo con su etiqueta en español', () => {
    expect(CLAVES_FUENTE).toHaveLength(10);
    for (const f of CLAVES_FUENTE) {
      expect(FUENTES[f].etiqueta.length).toBeGreaterThan(5);
      expect(entidadDeAviso(f, 2).length).toBeLessThanOrEqual(50);
    }
  });
});

describe('la dirección de respaldo nunca sube el aviso hacia abajo', () => {
  // Forma del organigrama de producción (29-11): dos CEO sin jefe (1 y 70) y un director de operaciones (7) que le
  // reporta al CEO 1. 8 es otro director sin jefe. 10 es un técnico que le reporta al director 7.
  const personas = [persona(1, null), persona(70, null), persona(7, 1), persona(8, null), persona(10, 7)];
  const desde = mx('2026-11-23T10:00:00');
  const ctx = (extra: Partial<ContextoEvaluacion> = {}, orgPersonas: PersonaOrg[] = personas): ContextoEvaluacion => ({
    // Jueves a las 10:00: tres jornadas = 24 h, el segundo umbral.
    ahora: mx('2026-11-26T10:00:00'),
    config: CONFIG_OMISION,
    org: armarOrganigrama(orgPersonas),
    direccionDe: () => [1, 70, 7],
    noHabilesDe: () => new Set<string>(),
    ...extra,
  });
  const espera = (extra: Partial<Pendiente> = {}): Pendiente => ({
    fuente: 'viatico',
    id: 21,
    companyId: 1,
    desde,
    aprobadores: [1, 70],
    duenoId: 10,
    titulo: 'Viático #21',
    ruta: '/erp/finance/viatics?highlight=21',
    nivelesPropios: 0,
    ...extra,
  });

  it('un viático atorado con los dos CEO: el director que le reporta al CEO NO se entera; solo queda la alerta', () => {
    const e = evaluarPendiente(espera(), ctx());
    expect(e.nivel).toBe(2);
    expect(e.destinos).toEqual({ nivel1: [1, 70], nivel2: [] });
    expect(e.alertas).toEqual(['sin_superior']);
    expect(planearAvisos([e]).map((a) => `${a.userId}:n${a.nivel}`)).toEqual(['1:n1', '70:n1']);
  });

  it('si decide un solo CEO, el aviso sube a su par (el otro CEO sin jefe), no a su subordinado', () => {
    const e = evaluarPendiente(espera({ aprobadores: [1] }), ctx());
    expect(e.destinos).toEqual({ nivel1: [1], nivel2: [70] });
    expect(e.alertas).toEqual(['sin_superior']);
  });

  it('un director que no le reporta a quien decide sí es un par y recibe el aviso', () => {
    const e = evaluarPendiente(espera({ aprobadores: [1] }), ctx({ direccionDe: () => [1, 70, 7, 8] }));
    expect(e.destinos.nivel2).toEqual([70, 8]);
    expect(e.destinos.nivel2).not.toContain(7);
  });

  it('evidencia de un director cuyo revisor es el CEO (las 5 de hoy): con repetir lo propio, el aviso va al otro CEO y no al director', () => {
    const cfg = { ...CONFIG_OMISION, repetirPropias: true };
    const e = evaluarPendiente(
      espera({ fuente: 'evidencia', aprobadores: [1], duenoId: 7, nivelesPropios: 2 }),
      ctx({ config: cfg }),
    );
    expect(e.destinos).toEqual({ nivel1: [1], nivel2: [70] });
    // Con la configuración de fábrica no sale nada: su propio motor ya la avisa.
    const fabrica = evaluarPendiente(espera({ fuente: 'evidencia', aprobadores: [1], duenoId: 7, nivelesPropios: 2 }), ctx());
    expect(fabrica.destinos).toEqual({ nivel1: [], nivel2: [] });
    expect(fabrica.cubiertaPorSuMotor).toBe(true);
  });

  it('si quien decide es el dueño de la cosa, la dirección de respaldo tampoco incluye a quien le reporta', () => {
    const e = evaluarPendiente(espera({ aprobadores: [1], duenoId: 1 }), ctx());
    expect(e.alertas).toEqual(['sin_aprobador']);
    // 1 es el dueño y 7 le reporta: solo queda el otro CEO.
    expect(e.destinos).toEqual({ nivel1: [70], nivel2: [] });
  });

  it('si quien decide está dado de baja y no tiene a quién subir, quien le reportaba sí puede enterarse', () => {
    const org = [persona(30, null, false), persona(7, 30), persona(10, 7)];
    const e = evaluarPendiente(espera({ aprobadores: [30] }), ctx({ direccionDe: () => [7] }, org));
    expect(e.alertas).toEqual(expect.arrayContaining(['aprobador_de_baja', 'sin_aprobador']));
    expect(e.destinos.nivel1).toEqual([7]);
  });

  it('sin nadie asignado, toda la dirección real puede decidir y recibe el aviso (nadie le reporta a nadie que decida)', () => {
    const e = evaluarPendiente(espera({ aprobadores: [] }), ctx());
    expect(e.alertas).toEqual(['sin_aprobador']);
    expect(e.destinos).toEqual({ nivel1: [1, 70, 7], nivel2: [] });
  });
});

describe('avisos planeados y su texto', () => {
  const personas = [persona(10, null), persona(20, 10), persona(30, 20), persona(40, 30)];
  const ctx = (ahora: string): ContextoEvaluacion => ({
    ahora: mx(ahora),
    config: CONFIG_OMISION,
    org: armarOrganigrama(personas),
    direccionDe: () => [10],
    noHabilesDe: () => new Set<string>(),
  });
  const p = (id: number, desde: string, extra: Partial<Pendiente> = {}): Pendiente => ({
    fuente: 'viatico',
    id,
    companyId: 1,
    desde: mx(desde),
    aprobadores: [30],
    duenoId: 40,
    titulo: `Viático #${id}`,
    ruta: `/erp/finance/viatics?highlight=${id}`,
    nivelesPropios: 0,
    ...extra,
  });

  it('lo más viejo va primero y cada persona recibe uno por cosa y nivel', () => {
    const evaluados = [p(1, '2026-11-24T10:00:00'), p(2, '2026-11-23T10:00:00'), p(3, '2026-11-26T10:00:00')].map((x) => evaluarPendiente(x, ctx('2026-11-26T10:00:00')));
    const avisos = planearAvisos(evaluados);
    expect(avisos.map((a) => `${a.id}:n${a.nivel}:u${a.userId}`)).toEqual(['2:n1:u30', '2:n2:u20', '1:n1:u30']);
  });

  it('deja fuera a quien no es de la empresa de la cosa', () => {
    const evaluados = [evaluarPendiente(p(2, '2026-11-23T10:00:00'), ctx('2026-11-26T10:00:00'))];
    const soloDe30 = planearAvisos(evaluados, (_c, u) => u === 30);
    expect(soloDe30.map((a) => a.userId)).toEqual([30]);
    expect(planearAvisos(evaluados, () => false)).toEqual([]);
  });

  it('el texto es corto, en español sencillo y sin nombres ni importes', () => {
    const [primero, segundo] = planearAvisos([evaluarPendiente(p(2, '2026-11-23T10:00:00'), ctx('2026-11-26T10:00:00'))]);
    const uno = textoAviso(primero!);
    expect(uno.title).toBe('Te falta decidir: Viático #2');
    expect(uno.message).toBe('Lleva 3 días de trabajo esperando tu respuesta. Ábrelo y apruébalo o recházalo para que no se atore.');
    const dos = textoAviso(segundo!);
    expect(dos.title).toBe('Sin respuesta en tu equipo: Viático #2');
    expect(dos.message).toBe('Lleva 3 días de trabajo esperando la decisión de otra persona. Revisa si necesita tu apoyo.');
    expect(`${uno.title}${uno.message}${dos.title}${dos.message}`).not.toMatch(/\$|MXN/);
  });

  it('el tiempo se dice en horas o días de trabajo', () => {
    expect(tiempoTexto(8.4)).toBe('8 horas de trabajo');
    expect(tiempoTexto(1.2)).toBe('1 hora de trabajo');
    expect(tiempoTexto(0.3)).toBe('1 hora de trabajo');
    expect(tiempoTexto(16)).toBe('2 días de trabajo');
    expect(tiempoTexto(35)).toBe('4 días de trabajo');
    expect(tiempoTexto(10, { inicioMin: 540, finMin: 1020 })).toBe('10 horas de trabajo');
  });
});

describe('resumen', () => {
  const personas = [persona(10, null), persona(20, 10), persona(30, 20)];
  const ctx: ContextoEvaluacion = {
    ahora: mx('2026-11-27T18:00:00'),
    config: CONFIG_OMISION,
    org: armarOrganigrama(personas),
    direccionDe: () => [10],
    noHabilesDe: () => new Set<string>(),
  };
  const p = (fuente: Pendiente['fuente'], id: number, desde: string, extra: Partial<Pendiente> = {}): Pendiente => ({
    fuente, id, companyId: 1, desde: mx(desde), aprobadores: [30], duenoId: null, titulo: `${fuente} #${id}`, ruta: '/erp/approvals', nivelesPropios: 0, ...extra,
  });

  it('cuenta por fuente y por empresa, lista lo más viejo primero y marca lo que no se pudo leer', () => {
    const evaluados = [
      p('viatico', 1, '2026-11-27T10:00:00'),
      p('viatico', 2, '2026-11-23T10:00:00'),
      p('evidencia', 3, '2026-11-23T11:00:00', { nivelesPropios: 2 }),
      p('gasto', 4, '2026-10-06T12:00:00', { aprobadores: [] }),
      p('baja', 5, '2026-11-26T10:00:00', { companyId: 2, aprobadores: [] }),
      p('viatico', 6, '2026-11-27T17:00:00'),
    ].map((x) => evaluarPendiente(x, ctx));
    const r = armarResumen(evaluados, { sinDato: ['pago'], truncadas: ['viatico'] });

    expect(r.totales).toEqual({ esperando: 6, nivel1: 5, nivel2: 3, sinAprobador: 1, sinSuperior: 0 });
    const viaticos = r.fuentes.find((f) => f.fuente === 'viatico')!;
    expect(viaticos).toMatchObject({ esperando: 3, nivel1: 2, nivel2: 1, avisa: true, hayMas: true, sinDato: false });
    expect(viaticos.masViejoDesde).toBe(mx('2026-11-23T10:00:00').toISOString());
    expect(r.fuentes.find((f) => f.fuente === 'evidencia')).toMatchObject({ cubiertas: 1, nivel2: 1 });
    expect(r.fuentes.find((f) => f.fuente === 'gasto')).toMatchObject({ avisa: false, esperando: 1, nivel2: 1, sinAprobador: 0 });
    expect(r.fuentes.find((f) => f.fuente === 'pago')).toMatchObject({ esperando: 0, masViejoHoras: null, masViejoDesde: null, sinDato: true });
    expect(r.fuentes).toHaveLength(10);
    expect(r.empresas).toEqual([
      { companyId: 1, esperando: 5, nivel1: 4, nivel2: 3 },
      { companyId: 2, esperando: 1, nivel1: 1, nivel2: 0 },
    ]);
    // Lo más viejo primero; lo que aún no llega al primer umbral (el viático 6) no sale.
    expect(r.atoradas.map((a) => `${a.fuente}#${a.id}`)).toEqual(['gasto#4', 'viatico#2', 'evidencia#3', 'baja#5', 'viatico#1']);
    expect(r.atoradas[0]!.avisaA).toEqual({ nivel1: [], nivel2: [] });
  });

  it('sin nada esperando devuelve ceros y las diez fuentes', () => {
    const r = armarResumen([]);
    expect(r.totales).toEqual({ esperando: 0, nivel1: 0, nivel2: 0, sinAprobador: 0, sinSuperior: 0 });
    expect(r.fuentes).toHaveLength(10);
    expect(r.atoradas).toEqual([]);
    expect(r.empresas).toEqual([]);
  });
});
