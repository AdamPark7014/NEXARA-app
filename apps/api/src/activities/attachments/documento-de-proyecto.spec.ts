import { seccionDeProyecto } from './documento-de-proyecto';

describe('adjunto de actividad → sección del proyecto', () => {
  it('un plano de un proyecto va a Planos', () => {
    expect(seccionDeProyecto({ tipoClave: 'proyectos.planos', projectId: 7 })).toBe('PLANO');
  });
  it('reporte o presupuesto va a Reportes; cierre al acta', () => {
    expect(seccionDeProyecto({ tipoClave: 'proyectos.documentacion', projectId: 7 })).toBe('REPORTE');
    expect(seccionDeProyecto({ tipoClave: 'proyectos.cierre', projectId: 7 })).toBe('ACTA');
  });
  it('la cotización va a su sección protegida', () => {
    expect(seccionDeProyecto({ tipoClave: 'proyectos.cotizacion', projectId: 7 })).toBe('COTIZACION');
  });
  it('sin proyecto o de otro tipo, no se copia', () => {
    expect(seccionDeProyecto({ tipoClave: 'proyectos.planos', projectId: null })).toBeNull();
    expect(seccionDeProyecto({ tipoClave: 'proyectos.instalacion', projectId: 7 })).toBeNull();
  });
  it('sin tipo guardado se deduce del título', () => {
    expect(seccionDeProyecto({ titulo: 'Planos: bodega VDM', coreKind: 'proyecto', projectId: 7 })).toBe('PLANO');
  });
});
