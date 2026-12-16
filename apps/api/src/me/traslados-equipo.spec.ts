import { estadoDeTraslado, ordenarTraslados, resumenDeTraslados, type TrasladoEquipo } from './traslados-equipo.js';

const base = { endedAt: null, finMotivo: null, desvioAvisos: 0, desvioSeguidos: 0 };

describe('estadoDeTraslado', () => {
  it('sin tramo, el traslado está por salir', () => {
    expect(estadoDeTraslado(null)).toBe('por_salir');
  });

  it('tramo abierto sin desvío: va en ruta', () => {
    expect(estadoDeTraslado(base)).toBe('en_ruta');
  });

  it('fuera de ruta solo si ya se le avisó y sigue fuera', () => {
    expect(estadoDeTraslado({ ...base, desvioAvisos: 1, desvioSeguidos: 3 })).toBe('fuera_de_ruta');
    // Volvió a la ruta: `desvioSeguidos` se limpia y deja de contar como fuera.
    expect(estadoDeTraslado({ ...base, desvioAvisos: 1, desvioSeguidos: 0 })).toBe('en_ruta');
    // Un punto fuera, sin aviso todavía: aún no se le marca al jefe.
    expect(estadoDeTraslado({ ...base, desvioAvisos: 0, desvioSeguidos: 1 })).toBe('en_ruta');
  });

  it('tramo cerrado al llegar o al iniciar la actividad: llegó', () => {
    const fin = new Date('2026-12-16T16:00:00Z');
    expect(estadoDeTraslado({ ...base, endedAt: fin, finMotivo: 'LLEGADA' })).toBe('llego');
    expect(estadoDeTraslado({ ...base, endedAt: fin, finMotivo: 'INICIO' })).toBe('llego');
  });

  it('tramo cerrado sin prueba de llegada (salida de jornada o empezó otro): terminó', () => {
    const fin = new Date('2026-12-16T16:00:00Z');
    expect(estadoDeTraslado({ ...base, endedAt: fin, finMotivo: 'SALIDA' })).toBe('termino');
    expect(estadoDeTraslado({ ...base, endedAt: fin, finMotivo: 'NUEVO' })).toBe('termino');
  });
});

const fila = (over: Partial<TrasladoEquipo>): TrasladoEquipo => ({
  activityId: 1,
  trayectoId: 1,
  persona: { id: 1, nombre: 'Iván', avatarUrl: null },
  titulo: 'Traslado',
  destino: null,
  proyecto: null,
  cliente: null,
  tipo: 'IDA',
  modo: 'TRANSPORTE',
  estado: 'en_ruta',
  salioAt: '2026-12-16T16:10:00.000Z',
  llegoAt: null,
  llegadaEstimadaAt: null,
  estimadoMin: null,
  minutos: 10,
  aTiempo: null,
  pasos: [],
  km: null,
  pasaje: null,
  desvioMaxM: null,
  ...over,
});

describe('ordenarTraslados', () => {
  it('primero lo que pide atención: fuera de ruta, en ruta, por salir, y al final lo que ya llegó', () => {
    const lista = ordenarTraslados([
      fila({ activityId: 1, estado: 'llego' }),
      fila({ activityId: 2, estado: 'por_salir', salioAt: null }),
      fila({ activityId: 3, estado: 'en_ruta' }),
      fila({ activityId: 4, estado: 'fuera_de_ruta' }),
      fila({ activityId: 5, estado: 'termino' }),
    ]);
    expect(lista.map((t) => t.activityId)).toEqual([4, 3, 2, 1, 5]);
  });
});

describe('resumenDeTraslados', () => {
  it('cuenta cada estado y suma solo los pasajes de hoy', () => {
    const r = resumenDeTraslados(
      [
        fila({ estado: 'en_ruta', pasaje: 8.5 }),
        fila({ estado: 'fuera_de_ruta', pasaje: 8.5 }),
        fila({ estado: 'por_salir', salioAt: null, pasaje: null }),
        fila({ estado: 'llego', pasaje: 17 }),
        fila({ estado: 'llego', modo: 'AUTO', pasaje: null }),
      ],
      { aTiempo: 23, medidos: 25 },
    );
    expect(r).toEqual({
      todos: 5,
      enRuta: 1,
      fueraDeRuta: 1,
      porSalir: 1,
      llegaron: 2,
      pasajesHoy: 34,
      llegadasATiempoMes: 92,
    });
  });

  it('sin llegadas medidas en el mes no inventa un porcentaje', () => {
    expect(resumenDeTraslados([], { aTiempo: 0, medidos: 0 }).llegadasATiempoMes).toBeNull();
  });
});
