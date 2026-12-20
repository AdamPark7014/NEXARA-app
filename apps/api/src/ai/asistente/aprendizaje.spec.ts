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

describe('lecciones para el prompt (20-12-2026)', () => {
  const { correcciones, bloqueLecciones } = jest.requireActual('./aprendizaje') as typeof import('./aprendizaje');
  const base = { coreKind: 'SOPORTE', subtipo: 'Mantenimiento', responsableId: 5, responsableOrigen: 'sugerido', clientId: 1, projectId: null, dia: '2026-12-10', tiempoEstimadoMin: 60, prioridad: 'Media' };
  const en = new Date('2026-12-10T16:00:00Z');
  const creada = (id: number, titulo: string, cambios: Record<string, unknown>) => ({ ...base, ...cambios, titulo, id, creadaEn: new Date(en.getTime() + 5 * 60_000) });

  it('convierte lo corregido en ejemplos, sin repetir títulos parecidos y con nombre solo si se conoce', () => {
    // La más reciente gana entre títulos parecidos.
    const lotes = [{ en: new Date(en.getTime() - 60_000), userId: 9, propuestas: [{ ...base, titulo: 'Revisar DVR de Oxxo Centro sur' }] }, { en, userId: 9, propuestas: [
      { ...base, titulo: 'Revisar DVR de Oxxo Centro' },
      { ...base, titulo: 'Cablear rack de bodega' },
      { ...base, titulo: 'Visita a cliente Pádel' },
    ] }];
    const creadas = new Map([[9, [
      creada(1, 'Revisar DVR de Oxxo Centro', { coreKind: 'INSTALACION', subtipo: null, tiempoEstimadoMin: 120, responsableId: 7 }),
      creada(2, 'Revisar DVR de Oxxo Centro sur', { coreKind: 'INSTALACION', subtipo: null }),
      creada(3, 'Cablear rack de bodega', { responsableId: 8 }),
      creada(4, 'Visita a cliente Pádel', { dia: '2026-12-11' }),
    ]]]);
    const lista = correcciones(lotes as any, creadas as any);
    expect(lista).toHaveLength(4);
    const texto = bloqueLecciones(lista, new Map([[7, 'Juan']]));
    expect(texto).toContain('«Revisar DVR de Oxxo Centro»: tipo SOPORTE / Mantenimiento → INSTALACION; responsable → Juan; duración 1 h → 2 h');
    expect(texto.match(/Oxxo/g)).toHaveLength(1);
    // Responsable sin nombre conocido y cambio solo de día: no enseñan nada.
    expect(texto).not.toContain('Cablear');
    expect(texto).not.toContain('Pádel');
  });

  it('sin correcciones no hay bloque (el prompt queda como siempre)', () => {
    expect(bloqueLecciones([], new Map())).toBe('');
  });
});
