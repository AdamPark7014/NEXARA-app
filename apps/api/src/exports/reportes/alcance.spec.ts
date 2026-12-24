import { alcanceDeReportes, type QuienReporta } from './alcance.js';
import { reportesPara } from './catalogo.js';

const quien = (d: Partial<QuienReporta>): QuienReporta => ({ id: 1, email: 'x@example.com', puesto: null, roleKey: null, isSuperAdmin: false, accesos: [], permissions: [], ...d });
const salen = (d: Partial<QuienReporta>, gente = false, proyecto = false) => reportesPara(alcanceDeReportes(quien(d), { tieneEquipo: gente, llevaProyectos: proyecto })).map((r) => r.clave);

describe('qué reportes le tocan a cada quien', () => {
  it('un técnico sin gente ni proyecto no tiene ninguno, y con gente sí', () => {
    expect(salen({ roleKey: 'ing_campo' })).toEqual([]);
    expect(salen({ roleKey: 'ing_campo' }, true)).toEqual(['actividades', 'asistencia', 'indicadores', 'evidencias']);
    expect(salen({ roleKey: 'ing_soporte' }, false, true)).toEqual(['proyectos']);
  });

  it('Recursos Humanos: su gente y las cuentas; ni dinero, ni proyectos, ni evidencias', () => {
    expect(salen({ roleKey: 'rh', permissions: ['cotizaciones.access'] }, true, true)).toEqual(['actividades', 'asistencia', 'indicadores', 'usuarios']);
  });

  it('las cotizaciones piden el permiso, no solo el puesto', () => {
    expect(salen({ roleKey: 'vendedor' })).toEqual(['clientes']);
    expect(salen({ roleKey: 'vendedor', permissions: ['cotizaciones.access'] })).toEqual(['cotizaciones', 'clientes']);
  });

  it('la contadora baja viáticos y facturas aunque su rol sea administrativo', () => {
    const suyos = salen({ roleKey: 'administrativo', puesto: 'Contadora', permissions: ['invoicing.view'] }, false, true);
    expect(suyos).toEqual(['viaticos', 'proyectos', 'facturas', 'clientes']);
  });

  it('una cuenta de cliente no tiene ninguno', () => {
    expect(salen({ roleKey: 'cliente' })).toEqual([]);
  });
});
