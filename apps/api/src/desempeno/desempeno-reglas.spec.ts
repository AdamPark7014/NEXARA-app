import {
  REGLAS_FABRICA,
  comoSeCalcula,
  grupoDeRol,
  gruposVisibles,
  lunesDe,
  medirActividad,
  nivelDeIndice,
  ordenarRanking,
  reglasDesde,
  resumir,
  seMide,
  type ActividadMedible,
} from './desempeno-reglas.js';

const act = (planMin: number | null, realMin: number | null, noCumplida = false): ActividadMedible => ({
  id: 1, folio: 'AN-1', titulo: 'x', dia: '2026-12-08', estatus: noCumplida ? 'No cumplida' : 'Finalizada', noCumplida, planMin, realMin,
});

describe('desempeño: rangos', () => {
  it('instaladores y soporte son campo; lo demás, mandos', () => {
    expect(grupoDeRol('ing_campo')).toBe('campo');
    expect(grupoDeRol('ing_soporte')).toBe('campo');
    expect(grupoDeRol('administrativo')).toBe('mandos');
    expect(grupoDeRol('coord_operaciones')).toBe('mandos');
    expect(grupoDeRol('enc_soporte')).toBe('mandos');
    expect(grupoDeRol('dir_operaciones')).toBe('mandos');
  });

  it('cada quien ve su rango y dirección ve los dos', () => {
    expect(gruposVisibles({ id: 1, roleKey: 'ing_campo' })).toEqual(['campo']);
    expect(gruposVisibles({ id: 1, roleKey: 'administrativo' })).toEqual(['mandos']);
    expect(gruposVisibles({ id: 1, roleKey: 'ceo' })).toEqual(['campo', 'mandos']);
    expect(gruposVisibles({ id: 1, roleKey: 'administrativo', email: 'gerencia@nexara.com.mx' })).toEqual(['campo', 'mandos']);
  });

  it('dirección, RH y la gestora de viáticos no entran al ranking', () => {
    expect(seMide({ roleKey: 'ceo', email: 'x@nexara.com.mx' })).toBe(false);
    expect(seMide({ roleKey: 'rh', email: 'x@nexara.com.mx' })).toBe(false);
    expect(seMide({ roleKey: 'coord_admin', email: 'x@nexara.com.mx' })).toBe(false);
    expect(seMide({ roleKey: 'ing_campo', email: 'x@nexara.com.mx' })).toBe(true);
  });
});

describe('desempeño: contra lo planeado con ±10 %', () => {
  it('antes del plan es alto, dentro del 10 % en tiempo, después bajo', () => {
    expect(medirActividad(act(100, 80)).resultado).toBe('ALTO');
    expect(medirActividad(act(100, 91)).resultado).toBe('EN_TIEMPO');
    expect(medirActividad(act(100, 110)).resultado).toBe('EN_TIEMPO');
    expect(medirActividad(act(100, 111)).resultado).toBe('BAJO');
  });

  it('sin plan o sin tiempo no se mide', () => {
    expect(medirActividad(act(null, 50)).resultado).toBe('SIN_PLAN');
    expect(medirActividad(act(60, null)).resultado).toBe('SIN_TIEMPO');
  });

  it('una no cumplida cuenta como el doble del plan', () => {
    const m = medirActividad(act(60, 30, true));
    expect(m.resultado).toBe('NO_CUMPLIDA');
    expect(m.realCuenta).toBe(120);
  });

  it('un dato raro no manda: tope de 3 veces el plan', () => {
    expect(medirActividad(act(60, 10)).realCuenta).toBe(20);
    expect(medirActividad(act(60, 1000)).realCuenta).toBe(180);
  });

  it('índice = plan entre real; 100 es justo el plan', () => {
    const r = resumir([medirActividad(act(120, 100)), medirActividad(act(60, 60)), medirActividad(act(null, 10))]);
    expect(r.indice).toBe(113);
    expect(r.nivel).toBe('ALTO');
    expect(r.medidas).toBe(2);
    expect(r.sinMedir).toBe(1);
    expect(nivelDeIndice(95)).toBe('EN_TIEMPO');
    expect(nivelDeIndice(89)).toBe('BAJO');
  });
});

describe('desempeño: ranking', () => {
  const fila = (nombre: string, plan: number, real: number, n = 3) => ({
    persona: { nombre },
    resumen: resumir(Array.from({ length: n }, () => medirActividad(act(plan, real)))),
  });

  it('ordena por índice y deja sin lugar a quien tiene pocas medidas', () => {
    const r = ordenarRanking([fila('Ana', 60, 90), fila('Beto', 60, 50), fila('Caro', 60, 30, 2), fila('Dan', 60, 60)]);
    expect(r.map((f) => [f.persona.nombre, f.lugar])).toEqual([
      ['Beto', 1],
      ['Dan', 2],
      ['Ana', 3],
      ['Caro', null],
    ]);
  });

  it('empate exacto comparte lugar', () => {
    const r = ordenarRanking([fila('Ana', 60, 60), fila('Beto', 60, 60)]);
    expect(r.map((f) => f.lugar)).toEqual([1, 1]);
  });

  it('la semana empieza en lunes', () => {
    expect(lunesDe('2026-12-13')).toBe('2026-12-07');
    expect(lunesDe('2026-12-07')).toBe('2026-12-07');
  });
});

describe('desempeño: reglas ajustables en Parámetros', () => {
  it('sin ajuste (o con basura) rigen las de fábrica', () => {
    expect(reglasDesde(null)).toEqual(REGLAS_FABRICA);
    expect(reglasDesde({})).toEqual(REGLAS_FABRICA);
    expect(reglasDesde({ holguraPct: NaN, minimoMedidas: NaN, tope: NaN, castigoNoCumplida: NaN, rolesCampo: [] })).toEqual(REGLAS_FABRICA);
  });

  it('lo fuera de rango se acota: el ranking nunca queda sin sentido', () => {
    const r = reglasDesde({ holguraPct: 90, minimoMedidas: 0, tope: 1, castigoNoCumplida: 50 });
    expect(r.holgura).toBe(0.5);
    expect(r.minimoMedidas).toBe(1);
    expect(r.tope).toBe(1.5);
    expect(r.castigoNoCumplida).toBe(1.5); // nunca más que el tope
  });

  it('la holgura mueve la frontera de «en tiempo»', () => {
    const estricta = reglasDesde({ holguraPct: 0 });
    const amplia = reglasDesde({ holguraPct: 25 });
    expect(medirActividad(act(100, 105), estricta).resultado).toBe('BAJO');
    expect(medirActividad(act(100, 120), amplia).resultado).toBe('EN_TIEMPO');
    expect(medirActividad(act(100, 80), amplia).resultado).toBe('EN_TIEMPO');
    expect(nivelDeIndice(112, amplia)).toBe('EN_TIEMPO');
    expect(nivelDeIndice(112)).toBe('ALTO');
  });

  it('el castigo de la «No cumplida» y el tope se ajustan', () => {
    expect(medirActividad(act(60, 30, true), reglasDesde({ castigoNoCumplida: 1 })).realCuenta).toBe(60);
    expect(medirActividad(act(60, 30, true), reglasDesde({ castigoNoCumplida: 3 })).realCuenta).toBe(180);
    expect(medirActividad(act(60, 1000), reglasDesde({ tope: 5 })).realCuenta).toBe(300);
  });

  it('el mínimo para tener lugar se ajusta', () => {
    const fila = (nombre: string, n: number) => ({
      persona: { nombre },
      resumen: resumir(Array.from({ length: n }, () => medirActividad(act(60, 60)))),
    });
    const filas = [fila('Ana', 1), fila('Beto', 5)];
    expect(ordenarRanking(filas).map((f) => f.lugar)).toEqual([1, null]);
    expect(ordenarRanking(filas, reglasDesde({ minimoMedidas: 1 })).map((f) => f.lugar)).toEqual([1, 1]);
    expect(ordenarRanking(filas, reglasDesde({ minimoMedidas: 6 })).map((f) => f.lugar)).toEqual([null, null]);
  });

  it('qué puestos compiten en campo se ajusta, y las claves viejas cuentan como su puesto de hoy', () => {
    const r = reglasDesde({ rolesCampo: ['ing_campo', 'ing_soporte', 'enc_soporte'] });
    expect(grupoDeRol('enc_soporte', r)).toBe('campo');
    expect(grupoDeRol('enc_soporte')).toBe('mandos');
    expect(grupoDeRol('field_engineer')).toBe('campo');
    expect(grupoDeRol('instalador')).toBe('campo');
    expect(grupoDeRol('support_agent')).toBe('campo');
    expect(gruposVisibles({ id: 1, roleKey: 'enc_soporte' }, r)).toEqual(['campo']);
  });

  it('la explicación dice los números que rigen hoy', () => {
    const texto = comoSeCalcula(reglasDesde({ holguraPct: 15, minimoMedidas: 5, castigoNoCumplida: 3 })).join(' ');
    expect(texto).toContain('15 %');
    expect(texto).toContain('al menos 5 actividades');
    expect(texto).toContain('el triple');
    expect(comoSeCalcula().join(' ')).toContain('10 %');
  });
});

describe('Tere (RH) supervisa el cumplimiento de todos (Adam, 17-12-2026)', () => {
  it('ve los dos rankings, como dirección', () => {
    const { gruposVisibles, veTodo } = require('./desempeno-reglas');
    expect(veTodo({ id: 30, email: 'tere.garcia@nexara.com.mx', roleKey: 'rh' })).toBe(true);
    expect(gruposVisibles({ id: 30, email: 'tere.garcia@nexara.com.mx', roleKey: 'rh' })).toEqual(['campo', 'mandos']);
  });
});
