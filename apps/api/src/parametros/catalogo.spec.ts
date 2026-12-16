import { CLAVE_RECORDATORIO_ATRASO } from '../activities/semaforo-actividad';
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

  it('el recordatorio de actividad atrasada se ajusta con la misma clave que ya lee el cron', () => {
    const def = defDe(CLAVE_RECORDATORIO_ATRASO)!;
    expect(def).toMatchObject({ activo: true, grupo: 'Actividades', porOmision: 0, min: 0, max: 168 });
    expect(validarValor(def, '4')).toEqual({ ok: true, valor: 4 });
    expect(validarValor(def, '200').ok).toBe(false);
  });

  it('la vigencia del código de herramienta, el tope de avisos al día y el margen crítico ya los lee el sistema', () => {
    expect(defDe('herramientas.codigo_vigencia_h')).toMatchObject({ activo: true, porOmision: 48 });
    expect(defDe('avisos.tope_diario')).toMatchObject({ activo: true, grupo: 'Avisos', porOmision: 15, min: 5, max: 100 });
    expect(defDe('proyectos.alerta_margen_pct')).toMatchObject({ activo: true, grupo: 'Proyectos', porOmision: 10, min: 0, max: 50 });
  });
});

describe('catálogo · traslados (Adam, 16-12-2026)', () => {
  it('el pasaje nace en $8.50 y dirección lo puede cambiar', () => {
    expect(defDe('traslados.pasaje_tarifa')).toMatchObject({ activo: true, grupo: 'Traslados', tipo: 'decimal', porOmision: 8.5, min: 0, max: 200 });
  });

  it('el pasaje va solo a viáticos de fábrica y se puede apagar', () => {
    expect(defDe('traslados.pasaje_a_viaticos')).toMatchObject({ activo: true, grupo: 'Traslados', porOmision: 1, min: 0, max: 1 });
  });

  it('el desvío se avisa a 300 m de la ruta; con 0 no se avisa', () => {
    expect(defDe('traslados.desvio_metros')).toMatchObject({ activo: true, grupo: 'Traslados', porOmision: 300, min: 0, max: 5000 });
  });
});
