import { CATALOGO_PARAMETROS, defDe, leerValor, validarValor } from './catalogo';

describe('catálogo de parámetros', () => {
  it('las claves no se repiten y su valor por omisión es válido', () => {
    const claves = CATALOGO_PARAMETROS.map((p) => p.clave);
    expect(new Set(claves).size).toBe(claves.length);
    for (const p of CATALOGO_PARAMETROS) expect(validarValor(p, String(p.porOmision)).ok).toBe(true);
  });

  it('sin fila o con basura rige el valor por omisión (nada cambia)', () => {
    const radio = defDe('actividades.radio_geocerca_m')!;
    expect(leerValor(radio, null)).toBe(500);
    expect(leerValor(radio, 'abc')).toBe(500);
    expect(leerValor(radio, '99999')).toBe(500);
    expect(leerValor(radio, '800')).toBe(800);
  });

  it('valida horas en 24 h y rangos', () => {
    const entrada = defDe('jornada.entrada')!;
    expect(validarValor(entrada, '9:05')).toEqual({ ok: true, valor: '09:05' });
    expect(validarValor(entrada, '25:00').ok).toBe(false);
    expect(validarValor(defDe('evidencias.foto_calidad')!, '0,8')).toEqual({ ok: true, valor: 0.8 });
    expect(validarValor(defDe('jornada.gracia_min')!, '7.5').ok).toBe(false);
  });

  it('una lista solo acepta sus opciones y se guarda en el orden del catálogo', () => {
    const roles = defDe('desempeno.roles_campo')!;
    expect(validarValor(roles, 'ing_soporte; ING_CAMPO')).toEqual({ ok: true, valor: 'ing_campo, ing_soporte' });
    expect(validarValor(roles, 'ing_campo, ceo').ok).toBe(false);
    expect(validarValor(roles, ' , ').ok).toBe(false);
    expect(leerValor(roles, 'basura')).toBe('ing_campo, ing_soporte');
    expect(leerValor(roles, 'enc_soporte,ing_campo')).toBe('ing_campo, enc_soporte');
  });
});
