import { armarEnEspera, type DatosEnEspera } from './en-espera';

/** Miércoles 4 de noviembre de 2026, 10:00 en México. */
const AHORA = new Date('2026-11-04T16:00:00.000Z');
/** Un día pactado se guarda a mediodía de México. */
const dia = (d: string) => new Date(`${d}T18:00:00.000Z`);

function datos(cambios: Partial<DatosEnEspera> = {}): DatosEnEspera {
  return { vehiculos: [], herramientas: [], material: [], viaticos: [], ahora: AHORA, ...cambios };
}

const frontier = { id: 7, unidad: ' Nissan Frontier ', inicio: new Date('2026-11-04T15:00:00.000Z'), fin: new Date('2026-11-05T00:00:00.000Z') };
const escalera = { id: 3, nombre: 'Escalera de tijera', inicio: dia('2026-11-05') };
const viatico = { id: 9, monto: 260, motivo: ' Casetas y comida ' };

describe('lo que pidió y sigue sin autorizar', () => {
  it('sin nada pendiente no hay renglón', () => {
    expect(armarEnEspera(datos())).toBeNull();
  });

  it('un vehículo dice cuál y para cuándo, con las palabras de Vehículos', () => {
    expect(armarEnEspera(datos({ vehiculos: [frontier] }))).toEqual({
      resumen: 'Nissan Frontier · hoy, de 09:00 a 18:00',
      filas: [{ clave: 'vehiculo:7', tipo: 'vehiculo', titulo: 'Nissan Frontier', detalle: 'Hoy, de 09:00 a 18:00', href: '/erp/vehiculos' }],
    });
  });

  it('una herramienta dice el día: hoy, mañana, la fecha o que ya pasó', () => {
    const para = (d: string) => armarEnEspera(datos({ herramientas: [{ ...escalera, inicio: dia(d) }] }));
    expect(para('2026-11-05')).toEqual({
      resumen: 'Escalera de tijera · para mañana',
      filas: [{ clave: 'herramienta:3', tipo: 'herramienta', titulo: 'Escalera de tijera', detalle: 'Para mañana', href: '/erp/almacen/herramientas?tab=myloans' }],
    });
    expect(para('2026-11-04')?.resumen).toBe('Escalera de tijera · para hoy');
    expect(para('2026-11-10')?.resumen).toBe('Escalera de tijera · para el 10 nov');
    expect(para('2026-11-03')?.filas[0]?.detalle).toBe('Era para ayer');
    // Como la mandaba la web: medianoche UTC es el día escrito, no la tarde anterior en México.
    expect(armarEnEspera(datos({ herramientas: [{ ...escalera, inicio: new Date('2026-11-04T00:00:00.000Z') }] }))?.resumen).toBe('Escalera de tijera · para hoy');
  });

  it('el material nombra sus artículos sin llenar el renglón', () => {
    const material = [{ id: 5, articulos: ['Cable UTP cat 6', 'Conector RJ45', 'Canaleta', 'Taquete', 'Cable UTP cat 6'], paraCuando: dia('2026-11-04') }];
    expect(armarEnEspera(datos({ material }))).toEqual({
      resumen: 'Material de almacén · Cable UTP cat 6, Conector RJ45 y 2 más · para hoy',
      filas: [{ clave: 'material:5', tipo: 'material', titulo: 'Material de almacén', detalle: 'Cable UTP cat 6, Conector RJ45 y 2 más · para hoy', href: '/erp/almacen/herramientas?tab=material' }],
    });
    expect(armarEnEspera(datos({ material: [{ id: 5, articulos: [], paraCuando: null }] }))?.filas[0]?.detalle).toBeNull();
  });

  it('un viático dice cuánto y para qué', () => {
    expect(armarEnEspera(datos({ viaticos: [viatico] }))).toEqual({
      resumen: 'Viático de $260 · Casetas y comida',
      filas: [{ clave: 'viatico:9', tipo: 'viatico', titulo: 'Viático de $260', detalle: 'Casetas y comida', href: '/erp/finance/viatics' }],
    });
  });

  it('varias cosas caben en una línea, en el orden en que las necesita para salir', () => {
    const r = armarEnEspera(datos({ viaticos: [viatico], herramientas: [escalera], vehiculos: [frontier] }));
    expect(r?.resumen).toBe('Nissan Frontier, Escalera de tijera y un viático de $260');
    expect(r?.filas.map((f) => f.tipo)).toEqual(['vehiculo', 'herramienta', 'viatico']);
    expect(r?.filas.map((f) => f.detalle)).toEqual(['Hoy, de 09:00 a 18:00', 'Para mañana', 'Casetas y comida']);
  });

  it('varias de lo mismo se cuentan, con sus nombres o lo que suman', () => {
    const r = armarEnEspera(
      datos({
        herramientas: [escalera, { id: 4, nombre: 'Taladro', inicio: dia('2026-11-05') }],
        material: [{ id: 5, articulos: ['Cable'], paraCuando: null }],
        viaticos: [viatico, { id: 10, monto: 500, motivo: null }],
      }),
    );
    expect(r?.resumen).toBe('2 herramientas, material de almacén y 2 viáticos');
    expect(r?.filas).toEqual([
      { clave: 'herramienta:3', tipo: 'herramienta', titulo: '2 herramientas', detalle: 'Escalera de tijera y Taladro', href: '/erp/almacen/herramientas?tab=myloans' },
      { clave: 'material:5', tipo: 'material', titulo: 'Material de almacén', detalle: 'Cable', href: '/erp/almacen/herramientas?tab=material' },
      { clave: 'viatico:9', tipo: 'viatico', titulo: '2 viáticos', detalle: 'Suman $760', href: '/erp/finance/viatics' },
    ]);
  });

  it('sin nombre de unidad no inventa uno, y la línea empieza con mayúscula', () => {
    const sinUnidad = { ...frontier, unidad: null };
    expect(armarEnEspera(datos({ vehiculos: [sinUnidad] }))?.resumen).toBe('Vehículo · hoy, de 09:00 a 18:00');
    expect(armarEnEspera(datos({ vehiculos: [sinUnidad], viaticos: [viatico] }))?.resumen).toBe('Un vehículo y un viático de $260');
    expect(armarEnEspera(datos({ vehiculos: [frontier, { ...frontier, id: 8, unidad: 'Chevrolet Aveo' }] }))?.filas[0]).toMatchObject({
      titulo: '2 vehículos',
      detalle: 'Nissan Frontier y Chevrolet Aveo',
    });
  });
});
