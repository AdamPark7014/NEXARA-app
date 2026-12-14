import { estaAbierta, esNombreDeRelleno, limpiarActividadOperativa, limpiarClienteFinal, tipoDeCoreKind } from './operativo-reglas.js';

describe('operativo-reglas', () => {
  it('solo dos tipos: lo administrativo viejo se lee como tarea', () => {
    expect(tipoDeCoreKind('comercial')).toBe('comercial');
    expect(tipoDeCoreKind('tarea')).toBe('tarea');
    expect(tipoDeCoreKind('administrativa')).toBe('tarea');
    expect(tipoDeCoreKind(null)).toBe('tarea');
  });

  it('abierta hasta que se finaliza o cancela', () => {
    expect(estaAbierta('Pendiente')).toBe(true);
    expect(estaAbierta('Por Validar')).toBe(true);
    expect(estaAbierta('Finalizada')).toBe(false);
    expect(estaAbierta('cancelada')).toBe(false);
  });

  describe('cliente final', () => {
    it('pide nombre y rechaza los nombres de relleno', () => {
      expect(limpiarClienteFinal({})).toEqual({ error: 'Escribe el nombre del cliente.' });
      expect('error' in limpiarClienteFinal({ nombre: 'A quien corresponda' })).toBe(true);
      expect(esNombreDeRelleno(' N/a ')).toBe(true);
      expect(esNombreDeRelleno('Susana Macías')).toBe(false);
    });

    it('limpia espacios, correo en minúsculas y RFC en mayúsculas', () => {
      const r = limpiarClienteFinal({ nombre: '  Clínica   Santa Lucía ', correo: 'Compras@Clinica.MX', rfc: 'csl 990101 ab1', telefono: '222 123 4567' });
      expect(r).toEqual({
        datos: { nombre: 'Clínica Santa Lucía', contacto: null, telefono: '222 123 4567', correo: 'compras@clinica.mx', rfc: 'CSL990101AB1', notas: null },
      });
    });

    it('avisa con palabras claras si un dato está mal', () => {
      expect(limpiarClienteFinal({ nombre: 'Juan', correo: 'juan@' })).toEqual({ error: 'El correo no se ve bien escrito.' });
      expect(limpiarClienteFinal({ nombre: 'Juan', telefono: '12' })).toEqual({ error: 'El teléfono lleva al menos 7 dígitos.' });
      expect(limpiarClienteFinal({ nombre: 'Juan', rfc: 'XYZ' })).toEqual({ error: 'El RFC no tiene la forma de un RFC.' });
    });

    it('al editar solo toca lo que se mandó', () => {
      expect(limpiarClienteFinal({ telefono: '2221234567' }, true)).toEqual({ datos: { telefono: '2221234567' } });
    });
  });

  describe('actividad operativa', () => {
    it('solo comercial o tarea', () => {
      expect(limpiarActividadOperativa({ tipo: 'proyecto', titulo: 'Algo que hacer' })).toEqual({ error: 'Elige si es comercial o tarea.' });
    });

    it('una tarea no lleva cliente ni cotización', () => {
      expect(limpiarActividadOperativa({ tipo: 'tarea', titulo: 'Recoger escritorio', clienteFinalId: 3 })).toEqual({
        error: 'Una tarea es de la oficina: no lleva cliente ni cotización.',
      });
    });

    it('una venta suelta lleva su cliente y la fecha del día', () => {
      expect(limpiarActividadOperativa({ tipo: 'comercial', titulo: ' Vender laptop ', clienteFinalId: '7', fecha: '2026-12-15' })).toEqual({
        datos: { tipo: 'comercial', titulo: 'Vender laptop', descripcion: null, responsableId: null, fecha: '2026-12-15', clienteFinalId: 7, cotizacionId: null },
      });
    });

    it('rechaza fechas y números raros', () => {
      expect(limpiarActividadOperativa({ tipo: 'tarea', titulo: 'Hacer Excel', fecha: '15/12/2026' })).toEqual({ error: 'La fecha no es válida.' });
      expect(limpiarActividadOperativa({ tipo: 'comercial', titulo: 'Vender', clienteFinalId: 'x' })).toEqual({ error: 'Hay un dato que no se entiende.' });
    });
  });
});
