import type { ClaveTipo } from '../registros/tipos-registro';
import { leerFilaExpediente, type EntradaExpediente } from './expediente';
import { armarEntrada, armarEntradas, idsPorResolver, tituloDeEntrada } from './historial-contrato';

const AHORA = new Date('2026-11-28T22:30:00.000Z');
const NOMBRES = {
  persona: new Map([[3, 'Rubén Ortega'], [5, 'Marco Antonio Rosales']]),
  proyecto: new Map([[40, 'Proyecto CCTV Bodega']]),
  cliente: new Map([[9, 'Distribuidora del Centro']]),
};

type Cambios = Record<string, { antes: unknown; despues: unknown }>;

/** Una entrada como la deja `leerFilaExpediente` al leer `audit_logs`. */
function entrada(
  cambios: Cambios | null,
  extra: { tipo?: ClaveTipo; clase?: string; origen?: string; autor?: { id: number; nombre: string } | null; nota?: string; motor?: string; id?: number } = {},
): EntradaExpediente {
  const e = leerFilaExpediente({
    id: extra.id ?? 1,
    createdAt: new Date('2026-11-28T22:12:00.000Z'),
    entityType: extra.tipo ?? 'Activity',
    entityId: 407,
    changes: {
      v: 1,
      clase: extra.clase ?? 'cambio',
      origen: extra.origen ?? 'web',
      ...(cambios ? { campos: cambios } : {}),
      ...(extra.nota ? { nota: extra.nota } : {}),
      ...(extra.motor ? { motor: extra.motor } : {}),
    },
    user: extra.autor === undefined ? { id: 8, nombre: 'Luis García' } : extra.autor,
  });
  if (!e) throw new Error('la fila de prueba no es válida');
  return e;
}

const contexto = (tipo: ClaveTipo = 'Activity', verMontos = true) => ({ tipo, nombres: NOMBRES, verMontos, ahora: AHORA });

describe('historial · forma exacta del contrato', () => {
  it('una entrada trae id, at, clase, origen, autor, titulo, campos, nota y motor, y nada más', () => {
    const armada = armarEntrada(
      entrada({ fechaMaxima: { antes: '2026-11-29T00:00:00.000Z', despues: '2026-12-01T00:00:00.000Z' } }, { id: 31, origen: 'app' }),
      contexto(),
    );
    expect(armada).toEqual({
      id: 31,
      at: '2026-11-28T22:12:00.000Z',
      clase: 'cambio',
      origen: 'app',
      autor: { id: 8, nombre: 'Luis García' },
      titulo: 'cambió la entrega',
      campos: [{ campo: 'fechaMaxima', etiqueta: 'Entrega', antes: 'sáb 28 nov, 6:00 p.m.', despues: 'lun 30 nov, 6:00 p.m.' }],
      nota: null,
      motor: null,
    });
    expect(Object.keys(armada!).sort()).toEqual(['at', 'autor', 'campos', 'clase', 'id', 'motor', 'nota', 'origen', 'titulo']);
  });

  it('un comentario lleva la nota y ningún campo', () => {
    const armada = armarEntrada(entrada(null, { clase: 'comentario', nota: 'Faltan 6 de las 14 cámaras.' }), contexto());
    expect(armada).toMatchObject({ clase: 'comentario', titulo: 'comentó', campos: [], nota: 'Faltan 6 de las 14 cámaras.', motor: null });
  });

  it('una entrada del sistema lleva autor nulo, la nota y la regla que la hizo', () => {
    const armada = armarEntrada(
      entrada({ responsableId: { antes: 3, despues: 5 } }, { origen: 'regla', autor: null, motor: 'R7', nota: 'El responsable anterior se dio de baja.' }),
      contexto(),
    );
    expect(armada).toEqual({
      id: 1,
      at: '2026-11-28T22:12:00.000Z',
      clase: 'cambio',
      origen: 'regla',
      autor: null,
      titulo: 'la reasignó sola',
      campos: [{ campo: 'responsableId', etiqueta: 'La lleva', antes: 'Rubén Ortega', despues: 'Marco Antonio Rosales' }],
      nota: 'El responsable anterior se dio de baja.',
      motor: 'R7',
    });
  });
});

describe('historial · títulos', () => {
  const titulo = (cambios: Cambios | null, extra: Parameters<typeof entrada>[1] = {}) =>
    armarEntrada(entrada(cambios, extra), contexto(extra.tipo ?? 'Activity'))!.titulo;

  it('un solo campo: «cambió» + artículo + etiqueta, con el género de cada campo', () => {
    expect(titulo({ fechaMaxima: { antes: null, despues: '2026-12-01T05:59:59.000Z' } })).toBe('cambió la entrega');
    expect(titulo({ titulo: { antes: 'a', despues: 'b' } })).toBe('cambió el título');
    expect(titulo({ prioridad: { antes: 'MEDIA', despues: 'ALTA' } })).toBe('cambió la prioridad');
    expect(titulo({ complejidad: { antes: 'MEDIA', despues: 'ALTA' } })).toBe('cambió la complejidad');
    expect(titulo({ tiempoEstimadoMin: { antes: 300, despues: 420 } })).toBe('cambió el tiempo');
    expect(titulo({ projectId: { antes: 1, despues: 40 } })).toBe('cambió el proyecto');
    expect(titulo({ clientId: { antes: 1, despues: 9 } })).toBe('cambió el cliente');
    expect(titulo({ periodoInicio: { antes: '2026-11-28T00:00:00.000Z', despues: '2026-11-30T00:00:00.000Z' } })).toBe('cambió el día');
  });

  it('cuando la etiqueta no sirve para armar la frase, el campo trae la suya', () => {
    expect(titulo({ responsableId: { antes: 3, despues: 5 } })).toBe('cambió quién la lleva');
    expect(titulo({ responsableId: { antes: 3, despues: 5 } }, { tipo: 'OperationalProject' })).toBe('cambió quién lo lleva');
    expect(titulo({ activo: { antes: true, despues: false } }, { tipo: 'VehicleAsset' })).toBe('cambió si está activo');
    expect(titulo({ total: { antes: 100, despues: 200 } }, { tipo: 'Cotizacion' })).toBe('cambió el total');
    expect(titulo({ validUntil: { antes: null, despues: '2026-12-15T00:00:00.000Z' } }, { tipo: 'Cotizacion' })).toBe('cambió la vigencia');
    expect(titulo({ placas: { antes: 'A', despues: 'B' } }, { tipo: 'VehicleAsset' })).toBe('cambió las placas');
    expect(titulo({ siteCount: { antes: 2, despues: 3 } }, { tipo: 'OperationalProject' })).toBe('cambió los sitios');
  });

  it('varios campos: «cambió dos datos», «tres datos», y con número desde el 11', () => {
    expect(titulo({ tiempoEstimadoMin: { antes: 300, despues: 420 }, complejidad: { antes: 'MEDIA', despues: 'ALTA' } })).toBe('cambió dos datos');
    expect(
      titulo({ titulo: { antes: 'a', despues: 'b' }, prioridad: { antes: 'a', despues: 'b' }, complejidad: { antes: 'a', despues: 'b' } }),
    ).toBe('cambió tres datos');
    const muchos = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`campo${i}`, { antes: i, despues: i + 1 }]));
    expect(titulo(muchos)).toBe('cambió 11 datos');
  });

  it('comentó, la creó y lo creó', () => {
    expect(titulo(null, { clase: 'comentario', nota: 'hola' })).toBe('comentó');
    expect(titulo(null, { clase: 'alta' })).toBe('la creó');
    expect(titulo(null, { clase: 'alta', tipo: 'OperationalProject' })).toBe('lo creó');
    expect(titulo(null, { clase: 'alta', origen: 'regla', autor: null })).toBe('la creó sola');
    expect(titulo(null, { clase: 'alta', origen: 'ia', autor: null, tipo: 'VehicleAsset' })).toBe('lo creó solo');
  });

  it('lo que hace una regla o la IA sin autor: «la reasignó sola» si cambió quién la lleva, si no «la cambió sola»', () => {
    const reasigna = { responsableId: { antes: 3, despues: 5 } };
    const otra = { prioridad: { antes: 'MEDIA', despues: 'ALTA' } };
    expect(titulo(reasigna, { origen: 'regla', autor: null })).toBe('la reasignó sola');
    expect(titulo(reasigna, { origen: 'ia', autor: null })).toBe('la reasignó sola');
    expect(titulo(otra, { origen: 'regla', autor: null })).toBe('la cambió sola');
    expect(titulo(otra, { origen: 'ia', autor: null })).toBe('la cambió sola');
    expect(titulo({ ...reasigna, ...otra }, { origen: 'regla', autor: null })).toBe('la reasignó sola');
    expect(titulo(reasigna, { origen: 'regla', autor: null, tipo: 'OperationalProject' })).toBe('lo reasignó solo');
    // Con autor (por ejemplo, una regla que alguien aprobó) o sin autor pero desde la web, el título es el de siempre.
    expect(titulo(reasigna, { origen: 'regla' })).toBe('cambió quién la lleva');
    expect(titulo(reasigna, { origen: 'web', autor: null })).toBe('cambió quién la lleva');
  });

  it('un cambio de estado a un estado conocido usa su verbo', () => {
    expect(titulo({ estatus: { antes: 'Asignada', despues: 'En Proceso' } })).toBe('la empezó');
    expect(titulo({ estatus: { antes: 'En Proceso', despues: 'Finalizada' } })).toBe('la finalizó');
    expect(titulo({ estatus: { antes: 'En Proceso', despues: 'Cancelada' } })).toBe('la canceló');
    expect(titulo({ estatus: { antes: 'En Proceso', despues: 'Por Validar' } })).toBe('la mandó a validar');
    expect(titulo({ status: { antes: 'DRAFT', despues: 'SENT' } }, { tipo: 'Cotizacion' })).toBe('la envió');
    expect(titulo({ status: { antes: 'SENT', despues: 'APPROVED' } }, { tipo: 'Cotizacion' })).toBe('la aprobó');
    expect(titulo({ status: { antes: 'ACTIVE', despues: 'COMPLETED' } }, { tipo: 'OperationalProject' })).toBe('lo completó');
    expect(titulo({ status: { antes: 'ACTIVE', despues: 'ON_HOLD' } }, { tipo: 'OperationalProject' })).toBe('lo pausó');
  });

  it('un estado sin verbo, o un estado junto con otro dato, dice lo de siempre', () => {
    expect(titulo({ estatus: { antes: 'En Proceso', despues: 'Pendiente' } })).toBe('cambió el estado');
    expect(titulo({ estatus: { antes: 'Disponible', despues: 'Asignado' } }, { tipo: 'VehicleAsset' })).toBe('cambió el estado');
    expect(
      titulo({ estatus: { antes: 'Asignada', despues: 'En Proceso' }, tiempoEstimadoMin: { antes: 300, despues: 420 } }),
    ).toBe('cambió dos datos');
    // Con una regla sola, manda «sola», no el verbo.
    expect(titulo({ estatus: { antes: 'Asignada', despues: 'En Proceso' } }, { origen: 'regla', autor: null })).toBe('la cambió sola');
  });

  it('una nota del sistema sin campos dice «dejó un aviso»', () => {
    expect(titulo(null, { clase: 'sistema', origen: 'regla', autor: null, nota: 'Revisión nocturna', motor: 'R9' })).toBe('dejó un aviso');
  });

  it('un campo que ya no está en el catálogo se muestra con su nombre y dice «cambió un dato»', () => {
    const armada = armarEntrada(entrada({ campoViejo: { antes: 'a', despues: 'b' } }), contexto())!;
    expect(armada.titulo).toBe('cambió un dato');
    expect(armada.campos).toEqual([{ campo: 'campoViejo', etiqueta: 'campoViejo', antes: 'a', despues: 'b' }]);
  });

  it('tituloDeEntrada solo usa el género del tipo', () => {
    expect(tituloDeEntrada('Cotizacion', { clase: 'alta', origen: 'web', autor: { id: 1 } }, [])).toBe('la creó');
    expect(tituloDeEntrada('ServiceClient', { clase: 'alta', origen: 'web', autor: { id: 1 } }, [])).toBe('lo creó');
    expect(tituloDeEntrada('User', { clase: 'alta', origen: 'web', autor: { id: 1 } }, [])).toBe('la creó');
  });
});

describe('historial · textos de los campos', () => {
  it('los valores salen listos: fechas en español, personas por su nombre, minutos, estados', () => {
    const armada = armarEntrada(
      entrada({
        tiempoEstimadoMin: { antes: 300, despues: 420 },
        complejidad: { antes: 'MEDIA', despues: 'ALTA' },
        responsableId: { antes: 3, despues: 5 },
        estatus: { antes: 'Asignada', despues: 'En Proceso' },
        projectId: { antes: null, despues: 40 },
      }),
      contexto(),
    )!;
    expect(armada.campos).toEqual([
      { campo: 'tiempoEstimadoMin', etiqueta: 'Tiempo', antes: '5 h', despues: '7 h' },
      { campo: 'complejidad', etiqueta: 'Complejidad', antes: 'Media', despues: 'Alta' },
      { campo: 'responsableId', etiqueta: 'La lleva', antes: 'Rubén Ortega', despues: 'Marco Antonio Rosales' },
      { campo: 'estatus', etiqueta: 'Estado', antes: 'Asignada', despues: 'En proceso' },
      { campo: 'projectId', etiqueta: 'Proyecto', antes: null, despues: 'Proyecto CCTV Bodega' },
    ]);
    expect(armada.titulo).toBe('cambió cinco datos');
  });

  it('un id sin nombre sale como «#id»', () => {
    const armada = armarEntrada(entrada({ responsableId: { antes: 3, despues: 99 } }), contexto())!;
    expect(armada.campos[0]).toMatchObject({ antes: 'Rubén Ortega', despues: '#99' });
  });

  it('dos campos que se mueven juntos y dicen lo mismo salen en un solo renglón', () => {
    const dia = { antes: '2026-11-28T00:00:00.000Z', despues: '2026-11-30T00:00:00.000Z' };
    const armada = armarEntrada(entrada({ periodoInicio: dia, periodoFin: dia }), contexto())!;
    expect(armada.campos).toEqual([{ campo: 'periodoInicio', etiqueta: 'Día', antes: 'sáb 28 nov', despues: 'lun 30 nov' }]);
    expect(armada.titulo).toBe('cambió el día');
    // Si dicen cosas distintas, salen los dos.
    const distintos = armarEntrada(
      entrada({ periodoInicio: dia, periodoFin: { antes: '2026-11-28T00:00:00.000Z', despues: '2026-12-02T00:00:00.000Z' } }),
      contexto(),
    )!;
    expect(distintos.campos.map((c) => c.despues)).toEqual(['lun 30 nov', 'mié 2 dic']);
    expect(distintos.titulo).toBe('cambió dos datos');
  });

  it('un campo con nombre de dato sensible no sale aunque venga guardado', () => {
    const armada = armarEntrada(entrada({ passwordHash: { antes: 'x', despues: 'y' }, titulo: { antes: 'a', despues: 'b' } }), contexto())!;
    expect(armada.campos.map((c) => c.campo)).toEqual(['titulo']);
  });
});

describe('historial · montos ocultos', () => {
  const total = { total: { antes: '1000.00', despues: '1500.50' } };
  const estado = { status: { antes: 'DRAFT', despues: 'SENT' } };

  it('con montos a la vista, el dinero sale con formato', () => {
    const armada = armarEntrada(entrada(total, { tipo: 'Cotizacion' }), contexto('Cotizacion', true))!;
    expect(armada.campos).toEqual([{ campo: 'total', etiqueta: 'Total', antes: '$1,000.00', despues: '$1,500.50' }]);
  });

  it('sin montos, una entrada que solo cambió dinero no sale: ni el campo ni el título', () => {
    expect(armarEntrada(entrada(total, { tipo: 'Cotizacion' }), contexto('Cotizacion', false))).toBeNull();
    expect(armarEntrada(entrada({ budgetAmount: { antes: 1, despues: 2 } }, { tipo: 'OperationalProject' }), contexto('OperationalProject', false))).toBeNull();
  });

  it('sin montos, una entrada mixta sale sin el dinero y con el título de lo que sí se ve', () => {
    const armada = armarEntrada(entrada({ ...total, ...estado }, { tipo: 'Cotizacion' }), contexto('Cotizacion', false))!;
    expect(armada.campos).toEqual([{ campo: 'status', etiqueta: 'Estado', antes: 'Borrador', despues: 'Enviada' }]);
    expect(armada.titulo).toBe('la envió');
    expect(JSON.stringify(armada)).not.toMatch(/1500|1,500|Total/);
  });

  it('un campo desconocido con nombre de dinero también se oculta', () => {
    expect(armarEntrada(entrada({ costoExtra: { antes: 1, despues: 2 } }, { tipo: 'Cotizacion' }), contexto('Cotizacion', false))).toBeNull();
  });

  it('armarEntradas quita las ocultas y respeta el orden', () => {
    const lista = armarEntradas(
      [
        entrada(estado, { tipo: 'Cotizacion', id: 3 }),
        entrada(total, { tipo: 'Cotizacion', id: 2 }),
        entrada({ validUntil: { antes: null, despues: '2026-12-15T00:00:00.000Z' } }, { tipo: 'Cotizacion', id: 1 }),
      ],
      contexto('Cotizacion', false),
    );
    expect(lista.map((e) => e.id)).toEqual([3, 1]);
  });
});

describe('historial · ids por resolver', () => {
  it('junta los ids de cada clase, sin repetir, de antes y de después', () => {
    const ids = idsPorResolver('Activity', [
      entrada({ responsableId: { antes: 3, despues: 5 }, projectId: { antes: null, despues: 40 } }),
      entrada({ responsableId: { antes: 5, despues: '7' }, clientId: { antes: 9, despues: 9 } }),
      entrada({ titulo: { antes: 'a', despues: 'b' } }),
    ]);
    expect(ids.persona.sort()).toEqual([3, 5, 7]);
    expect(ids.proyecto).toEqual([40]);
    expect(ids.cliente).toEqual([9]);
    expect(ids.clienteVentas).toEqual([]);
    expect(ids.departamento).toEqual([]);
  });

  it('un valor que no es un id no se consulta', () => {
    const ids = idsPorResolver('Activity', [entrada({ responsableId: { antes: 'nadie', despues: null } })]);
    expect(ids.persona).toEqual([]);
  });
});
