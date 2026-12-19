import { faltantesDelFormulario, formularioDeTipo } from './formulario-por-tipo';
import { TIPOS_ACTIVIDAD } from './tipos-actividad';

describe('formulario de evidencia por tipo (auditoría 19-12)', () => {
  it('cada uno de los 28 tipos trae al menos un campo obligatorio', () => {
    for (const t of TIPOS_ACTIVIDAD) {
      expect(t.formulario.length).toBeGreaterThan(0);
      expect(t.formulario.some((c) => c.obligatorio)).toBe(true);
    }
  });

  it('un levantamiento pide puntos y medidas; una compra, proveedor y folio', () => {
    expect(formularioDeTipo('proyectos.levantamiento').map((c) => c.clave)).toContain('puntosYMedidas');
    expect(formularioDeTipo('operativo.compra').filter((c) => c.obligatorio).map((c) => c.clave)).toEqual(['proveedor', 'folioCompra']);
  });

  it('con el formulario del tipo, falta lo obligatorio vacío', () => {
    expect(faltantesDelFormulario('operativo.compra', { proveedor: 'CT Internacional', folioCompra: '' })).toEqual([
      'Folio de factura u orden de compra',
    ]);
    expect(faltantesDelFormulario('operativo.compra', { proveedor: 'CT', folioCompra: 'F-123' })).toEqual([]);
  });

  it('una app vieja que manda el formulario de antes no se bloquea', () => {
    expect(faltantesDelFormulario('operativo.compra', { queHiciste: 'Compré cable' })).toEqual([]);
    expect(faltantesDelFormulario('servicios.correctivo', { sucursal: 'Centro', gerenteEncargado: 'Ana', queSeHizo: 'Cambié la fuente' })).toEqual([]);
    expect(faltantesDelFormulario('servicios.correctivo', { _formulario: 'tipo', sucursal: 'Centro', gerenteEncargado: 'Ana', queSeHizo: 'Cambié la fuente' })).toEqual(['Falla encontrada']);
  });
});
