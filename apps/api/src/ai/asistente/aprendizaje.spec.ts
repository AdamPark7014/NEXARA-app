import { camposCorregidos, empatar, guardable, parecidoTitulo, reporteAprendizaje, type ActividadCreada, type PropuestaGuardada } from './aprendizaje.js';

const base: PropuestaGuardada = {
  titulo: 'Mantenimiento preventivo de cámaras en Toks Angelópolis',
  coreKind: 'servicio',
  subtipo: 'PREVENTIVO',
  responsableId: 7,
  responsableOrigen: 'sugerido',
  clientId: 3,
  projectId: null,
  dia: '2026-12-15',
  tiempoEstimadoMin: 120,
  prioridad: 'Media',
};
const en = new Date('2026-12-14T16:00:00Z');
const creada = (id: number, cambios: Partial<ActividadCreada> = {}, minutos = 3): ActividadCreada => ({
  ...base,
  id,
  creadaEn: new Date(en.getTime() + minutos * 60_000),
  ...cambios,
});

describe('aprendizaje de Asignar con IA', () => {
  it('títulos iguales o casi iguales se parecen; distintos no', () => {
    expect(parecidoTitulo(base.titulo, 'Mantenimiento preventivo cámaras Toks Angelópolis')).toBeGreaterThan(0.7);
    expect(parecidoTitulo(base.titulo, 'Entrega de factura en Liverpool')).toBeLessThan(0.2);
  });

  it('sin cambios no marca campos; redondeos de duración no cuentan', () => {
    expect(camposCorregidos(base, { ...base, tiempoEstimadoMin: 130 })).toEqual([]);
  });

  it('marca responsable, día, duración y subtipo cambiados', () => {
    const a = { ...base, responsableId: 9, dia: '2026-12-16', tiempoEstimadoMin: 240, subtipo: 'CORRECTIVO' };
    expect(camposCorregidos(base, a)).toEqual(['subtipo', 'responsable', 'dia', 'duracion']);
  });

  it('cambio de tipo no cuenta además el subtipo', () => {
    expect(camposCorregidos(base, { ...base, coreKind: 'tarea', subtipo: 'Entrega' })).toEqual(['tipo']);
  });

  it('empata solo dentro de la ventana y una actividad una sola vez', () => {
    const usadas = new Set<number>();
    expect(empatar(base, en, [creada(1, {}, 45)], usadas)).toBeNull();
    expect(empatar(base, en, [creada(2, {}, -1)], usadas)).toBeNull();
    expect(empatar(base, en, [creada(3)], new Set([3]))).toBeNull();
    expect(empatar(base, en, [creada(4, { titulo: 'Junta con proveedor' }), creada(5)], usadas)?.id).toBe(5);
  });

  it('reporte: creadas, descartadas, campos y sugerido cambiado', () => {
    const otra: PropuestaGuardada = { ...base, titulo: 'Cotizar cableado del almacén de Sephora', responsableOrigen: 'dicho' };
    const r = reporteAprendizaje(
      [{ en, userId: 1, propuestas: [base, otra] }],
      new Map([[1, [creada(10, { responsableId: 8 })]]]),
    );
    expect(r).toMatchObject({ propuestas: 2, creadas: 1, descartadas: 1, sinCambios: 0, sugeridoCambiado: 1 });
    expect(r.porCampo.responsable).toBe(1);
    expect(r.ejemplos[0].campos).toEqual(['responsable']);
  });

  it('guardable lee el payload del alta y la fila de Activity igual', () => {
    const g = guardable(
      { titulo: 'X', coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Entrega', responsableId: 4, fechaInicio: '2026-12-15T01:00:00Z', tiempoEstimadoMin: '60', prioridad: 'Alta' },
      'dicho',
    );
    expect(g).toMatchObject({ subtipo: 'Entrega', responsableId: 4, dia: '2026-12-14', tiempoEstimadoMin: 60, clientId: null, responsableOrigen: 'dicho' });
  });
});
