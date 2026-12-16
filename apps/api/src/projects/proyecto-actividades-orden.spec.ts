import { ordenarActividadesDeProyecto } from './proyecto-actividades-orden';

/**
 * En la ficha del proyecto la lista de actividades se lee de arriba hacia abajo como el trabajo: primero lo
 * abierto, por el día en que toca; al final lo cerrado, lo más reciente arriba. Antes salía por fecha de
 * asignación al revés y un proyecto recién programado enseñaba primero el último día de la última etapa.
 */
const a = (id: number, extra: Record<string, unknown> = {}) => ({
  id, estatus: 'Pendiente', fechaInicio: null, periodoInicio: null, fechaEntregaEsperada: null, fechaFinalizacion: null, ...extra,
});
const ids = (lista: { id: number }[]) => lista.map((x) => x.id);

describe('ordenarActividadesDeProyecto', () => {
  it('lo abierto va por el día en que toca, lo más próximo arriba', () => {
    const lista = [
      a(32, { fechaInicio: new Date('2027-01-21T15:00:00Z') }),
      a(31, { fechaInicio: new Date('2027-01-20T15:00:00Z') }),
      a(7, { fechaInicio: new Date('2026-12-17T15:00:00Z') }),
    ];
    expect(ids(ordenarActividadesDeProyecto(lista))).toEqual([7, 31, 32]);
  });

  it('usa el arranque del periodo, luego el inicio y luego la entrega; sin fecha va al final de lo abierto', () => {
    const lista = [
      a(1),
      a(2, { fechaEntregaEsperada: '2027-01-10T00:00:00.000Z' }),
      a(3, { fechaInicio: '2027-01-08T00:00:00.000Z', fechaEntregaEsperada: '2027-01-30T00:00:00.000Z' }),
      a(4, { periodoInicio: '2027-01-05T00:00:00.000Z', fechaInicio: '2027-01-20T00:00:00.000Z' }),
    ];
    expect(ids(ordenarActividadesDeProyecto(lista))).toEqual([4, 3, 2, 1]);
  });

  it('el mismo día respeta el orden en que se crearon', () => {
    const dia = '2027-01-08T00:00:00.000Z';
    expect(ids(ordenarActividadesDeProyecto([a(9, { fechaInicio: dia }), a(5, { fechaInicio: dia })]))).toEqual([5, 9]);
  });

  it('lo cerrado o cancelado baja al final, lo cerrado más reciente primero', () => {
    const lista = [
      a(1, { estatus: 'Finalizada', fechaInicio: '2026-12-01T00:00:00.000Z', fechaFinalizacion: '2026-12-02T00:00:00.000Z' }),
      a(2, { fechaInicio: '2027-01-08T00:00:00.000Z' }),
      a(3, { estatus: 'Cancelada', fechaInicio: '2026-12-03T00:00:00.000Z' }),
      a(4, { estatus: 'No cumplida', fechaInicio: '2026-12-04T00:00:00.000Z', fechaFinalizacion: '2026-12-05T00:00:00.000Z' }),
    ];
    expect(ids(ordenarActividadesDeProyecto(lista))).toEqual([2, 4, 1, 3]);
  });

  it('no cambia la lista que recibe', () => {
    const lista = [a(2, { fechaInicio: '2027-01-08T00:00:00.000Z' }), a(1, { fechaInicio: '2027-01-07T00:00:00.000Z' })];
    ordenarActividadesDeProyecto(lista);
    expect(ids(lista)).toEqual([2, 1]);
  });
});
