import { claseDeActividad, conversion, cotizacionesDelProyecto, genteDelProyecto } from './proyecto-expediente';

const cot = (id: number, status: string) => ({
  id, status, folioEnviado: null, projectName: `P${id}`, subtotal: '100.00', total: '116.00', currency: 'MXN',
  createdAt: new Date(0), updatedAt: new Date(0), createdById: 7,
});

describe('expediente del proyecto', () => {
  it('marca la cotización que originó el proyecto y las que trabaja una actividad', () => {
    const out = cotizacionesDelProyecto([cot(1, 'APPROVED'), cot(2, 'DRAFT'), cot(3, 'REJECTED')], 1, new Set([2]), new Map([[7, 'Daniela']]));
    expect(out.map((c) => [c.id, c.origen, c.ligada])).toEqual([[1, true, true], [2, false, true], [3, false, false]]);
    expect(out[0]).toMatchObject({ folio: 'COT-1', total: 116, hechaPor: 'Daniela', aprobada: true });
  });

  it('una cotización mandada a este proyecto es suya; la mandada a otro lado no se ofrece', () => {
    const out = cotizacionesDelProyecto(
      [{ ...cot(4, 'DRAFT'), proyectoId: 9, destino: 'PROYECTO' }, { ...cot(5, 'DRAFT'), proyectoId: 2, destino: 'PROYECTO' }, { ...cot(6, 'DRAFT'), destino: 'OPERATIVO' }],
      null, new Set(), new Map(), 9,
    );
    expect(out.map((c) => [c.id, c.ligada, c.enOtroLado])).toEqual([[4, true, false], [5, false, true], [6, false, true]]);
  });

  it('la conversión solo cuenta las cotizaciones con respuesta', () => {
    expect(conversion([cot(1, 'APPROVED'), cot(2, 'DRAFT'), cot(3, 'REJECTED'), cot(4, 'EXPIRED')])).toEqual({
      total: 4, aprobadas: 1, rechazadas: 2, abiertas: 1, porcentaje: 33,
    });
    expect(conversion([cot(1, 'DRAFT')]).porcentaje).toBeNull();
  });

  it('cotizar es administrativa; lo demás es campo', () => {
    expect(claseDeActividad({ coreKind: 'obra', cotizacionId: null })).toBe('campo');
    expect(claseDeActividad({ coreKind: 'obra', cotizacionId: 5 })).toBe('administrativa');
    expect(claseDeActividad({ coreKind: 'comercial', cotizacionId: null })).toBe('administrativa');
  });

  it('suma gente y horas sin contar dos veces a quien es responsable y asignado', () => {
    const gente = genteDelProyecto(
      [
        { id: 1, titulo: 'a', estatus: 'En Proceso', coreKind: 'obra', cotizacionId: null, responsableId: 1, tiempoEstimadoMin: 120,
          assignees: [{ userId: 1, horasPlan: '4', horasReales: '5' }, { userId: 2, horasPlan: '4', horasReales: null }] },
        { id: 2, titulo: 'b', estatus: 'Finalizada', coreKind: 'obra', cotizacionId: null, responsableId: 1, tiempoEstimadoMin: 90, assignees: [] },
      ],
      new Map([[1, 'Luis'], [2, 'Iván']]),
    );
    expect(gente).toEqual([
      { userId: 1, nombre: 'Luis', actividades: 2, abiertas: 1, horasPlan: 5.5, horasReales: 5 },
      { userId: 2, nombre: 'Iván', actividades: 1, abiertas: 1, horasPlan: 4, horasReales: 0 },
    ]);
  });
});
