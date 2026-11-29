import { TIPOS_REGISTRO } from '../registros/tipos-registro';
import {
  formatearBooleano,
  formatearDinero,
  formatearFecha,
  formatearMinutos,
  formatearValor,
  humanizar,
  idDeValor,
} from './formato-valores';

// Los 28 de noviembre de 2026 en México (UTC-6, sin horario de verano).
const AHORA = new Date('2026-11-28T20:00:00.000Z');
const CAMPOS_ACTIVIDAD = TIPOS_REGISTRO.Activity.campos;

describe('formato · fechas con hora (hora de México)', () => {
  it('escribe día corto, número, mes y hora de 12 con a.m./p.m.', () => {
    // 6:00 p.m. en México = 00:00 UTC del día siguiente.
    expect(formatearFecha('2026-11-29T00:00:00.000Z', 'instante', AHORA)).toBe('sáb 28 nov, 6:00 p.m.');
    expect(formatearFecha('2026-11-30T00:00:00.000Z', 'instante', AHORA)).toBe('dom 29 nov, 6:00 p.m.');
    expect(formatearFecha('2026-11-28T16:12:00.000Z', 'instante', AHORA)).toBe('sáb 28 nov, 10:12 a.m.');
  });

  it('una fecha a las 00:00 UTC cae la tarde de la víspera en México, no «a las 12 de la noche»', () => {
    expect(formatearFecha('2026-11-28T00:00:00.000Z', 'instante', AHORA)).toBe('vie 27 nov, 6:00 p.m.');
  });

  it('medianoche y mediodía de México usan 12:00 a.m. y 12:00 p.m.', () => {
    expect(formatearFecha('2026-11-28T06:00:00.000Z', 'instante', AHORA)).toBe('sáb 28 nov, 12:00 a.m.');
    expect(formatearFecha('2026-11-28T18:00:00.000Z', 'instante', AHORA)).toBe('sáb 28 nov, 12:00 p.m.');
  });

  it('el fin del día que guarda el sistema (23:59 de México) se lee 11:59 p.m. del mismo día', () => {
    expect(formatearFecha('2026-12-01T05:59:59.999Z', 'instante', AHORA)).toBe('lun 30 nov, 11:59 p.m.');
  });

  it('agrega el año solo si no es el año en curso', () => {
    expect(formatearFecha('2027-01-05T18:30:00.000Z', 'instante', AHORA)).toBe('mar 5 ene 2027, 12:30 p.m.');
    expect(formatearFecha('2025-12-31T15:00:00.000Z', 'instante', AHORA)).toBe('mié 31 dic 2025, 9:00 a.m.');
  });

  it('sin valor sale vacío y un texto que no es fecha sale tal cual', () => {
    expect(formatearFecha(null, 'instante', AHORA)).toBeNull();
    expect(formatearFecha('', 'instante', AHORA)).toBeNull();
    expect(formatearFecha('pronto', 'instante', AHORA)).toBe('pronto');
  });
});

describe('formato · días sin hora', () => {
  it('un día guardado a medianoche UTC se lee tal cual, sin pasarlo a la víspera', () => {
    expect(formatearFecha('2026-11-28T00:00:00.000Z', 'dia', AHORA)).toBe('sáb 28 nov');
    expect(formatearFecha('2026-12-01T00:00:00.000Z', 'dia', AHORA)).toBe('mar 1 dic');
    expect(formatearFecha('2026-11-28', 'dia', AHORA)).toBe('sáb 28 nov');
  });

  it('un día con hora se pasa al día de México y nunca muestra hora', () => {
    expect(formatearFecha('2026-11-29T03:00:00.000Z', 'dia', AHORA)).toBe('sáb 28 nov');
  });

  it('el año aparece si no es el actual', () => {
    expect(formatearFecha('2027-02-03T00:00:00.000Z', 'dia', AHORA)).toBe('mié 3 feb 2027');
  });
});

describe('formato · minutos, dinero, booleanos y opciones', () => {
  it('minutos a horas', () => {
    expect(formatearMinutos(420)).toBe('7 h');
    expect(formatearMinutos(45)).toBe('45 min');
    expect(formatearMinutos(450)).toBe('7 h 30 min');
    expect(formatearMinutos('90')).toBe('1 h 30 min');
    expect(formatearMinutos(0)).toBe('0 min');
    expect(formatearMinutos(null)).toBeNull();
    expect(formatearMinutos('mucho')).toBe('mucho');
  });

  it('dinero con pesos, miles y dos decimales', () => {
    expect(formatearDinero(1234.5)).toBe('$1,234.50');
    expect(formatearDinero('1500.50')).toBe('$1,500.50');
    expect(formatearDinero('1234567')).toBe('$1,234,567.00');
    expect(formatearDinero(0)).toBe('$0.00');
    expect(formatearDinero(-80)).toBe('-$80.00');
    expect(formatearDinero(null)).toBeNull();
    expect(formatearDinero('por definir')).toBe('por definir');
  });

  it('booleanos a Sí / No', () => {
    expect(formatearBooleano(true)).toBe('Sí');
    expect(formatearBooleano(false)).toBe('No');
    expect(formatearBooleano('true')).toBe('Sí');
    expect(formatearBooleano(null)).toBeNull();
  });

  it('opciones y estados: primera en mayúscula, sin guiones bajos', () => {
    expect(humanizar('EN_PROCESO')).toBe('En proceso');
    expect(humanizar('En Proceso')).toBe('En proceso');
    expect(humanizar('ALTA')).toBe('Alta');
    expect(humanizar('')).toBe('');
  });

  it('reconoce ids, y rechaza lo que no lo es', () => {
    expect(idDeValor(12)).toBe(12);
    expect(idDeValor('12')).toBe(12);
    expect(idDeValor('12.5')).toBeNull();
    expect(idDeValor(0)).toBeNull();
    expect(idDeValor('abc')).toBeNull();
    expect(idDeValor(null)).toBeNull();
  });
});

describe('formato · un valor según la clase de su campo', () => {
  const nombres = {
    persona: new Map([[3, 'Luis García'], [5, 'Marco Antonio Rosales']]),
    proyecto: new Map([[40, 'Proyecto CCTV Bodega']]),
    cliente: new Map([[9, 'Distribuidora del Centro']]),
  };
  const f = (valor: unknown, campo: string, tipo: 'Activity' | 'Cotizacion' | 'OperationalProject' | 'VehicleAsset' = 'Activity') =>
    formatearValor(valor as never, TIPOS_REGISTRO[tipo].campos[campo], { nombres, ahora: AHORA });

  it('ids de persona, proyecto y cliente salen con su nombre', () => {
    expect(f(3, 'responsableId')).toBe('Luis García');
    expect(f(40, 'projectId')).toBe('Proyecto CCTV Bodega');
    expect(f(9, 'clientId')).toBe('Distribuidora del Centro');
  });

  it('un id que no se pudo resolver sale como «#id»', () => {
    expect(f(77, 'responsableId')).toBe('#77');
    expect(f('88', 'projectId')).toBe('#88');
    expect(formatearValor(5, CAMPOS_ACTIVIDAD['clientId'], { nombres: {}, ahora: AHORA })).toBe('#5');
  });

  it('cada clase de valor usa su formato', () => {
    expect(f('2026-11-29T00:00:00.000Z', 'fechaMaxima')).toBe('sáb 28 nov, 6:00 p.m.');
    expect(f('2026-11-28T00:00:00.000Z', 'periodoInicio')).toBe('sáb 28 nov');
    expect(f(420, 'tiempoEstimadoMin')).toBe('7 h');
    expect(f('En Proceso', 'estatus')).toBe('En proceso');
    expect(f('ALTA', 'complejidad')).toBe('Alta');
    expect(f('Instalar 14 cámaras', 'titulo')).toBe('Instalar 14 cámaras');
    expect(f(null, 'titulo')).toBeNull();
    expect(f('', 'titulo')).toBeNull();
  });

  it('los códigos con texto propio se traducen y el dinero lleva formato', () => {
    expect(f('DRAFT', 'status', 'Cotizacion')).toBe('Borrador');
    expect(f('SENT', 'status', 'Cotizacion')).toBe('Enviada');
    expect(f('RARO', 'status', 'Cotizacion')).toBe('Raro');
    expect(f('1234.5', 'total', 'Cotizacion')).toBe('$1,234.50');
    expect(f(true, 'conIva', 'Cotizacion')).toBe('Sí');
    expect(f(false, 'activo', 'VehicleAsset')).toBe('No');
    expect(f(14, 'siteCount', 'OperationalProject')).toBe('14');
  });

  it('un campo que ya no está en el catálogo sale tal cual (y los booleanos como Sí / No)', () => {
    expect(formatearValor('hola', undefined, { nombres: {} })).toBe('hola');
    expect(formatearValor(true, undefined, { nombres: {} })).toBe('Sí');
    expect(formatearValor(12, undefined, { nombres: {} })).toBe('12');
  });
});
