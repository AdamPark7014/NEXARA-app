import {
  clientesQueCoinciden,
  contactoDelProspecto,
  limpiarMandarProspecto,
  mensajeDelProspecto,
  nombreComparable,
  type ClienteConocido,
} from './prospectos-reglas.js';

const CLIENTES: ClienteConocido[] = [
  { vertiente: 'proyecto', id: 1, nombres: ['IPADE'], correo: 'sistemas@ipade.mx', telefono: '55 5354 1800' },
  { vertiente: 'servicio', id: 7, nombres: ['TaskUs', 'TASKUS MÉXICO, S. DE R.L. DE C.V.'], correo: 'facilities@taskus.com', telefono: null },
  { vertiente: 'proyecto', id: 2, nombres: ['Grupo Ánfora S.A. de C.V.'], correo: 'compras@gmail.com', telefono: '(222) 123-4567' },
];

describe('prospectos-reglas', () => {
  describe('nombreComparable', () => {
    it('quita acentos, mayúsculas, signos y la razón social', () => {
      expect(nombreComparable('  Grupo Ánfora, S.A. de C.V. ')).toBe('grupo anfora');
      expect(nombreComparable('TASKUS MÉXICO, S. DE R.L. DE C.V.')).toBe('taskus mexico');
      expect(nombreComparable('IPADE')).toBe('ipade');
      expect(nombreComparable(null)).toBe('');
    });
  });

  describe('clientesQueCoinciden', () => {
    it('sin datos en común no hay cliente: es un prospecto nuevo', () => {
      expect(clientesQueCoinciden({ name: 'Rosa Pérez', company: 'Ferretería El Clavo', email: 'rosa@elclavo.mx', phone: '2229990000' }, CLIENTES)).toEqual([]);
    });

    it('lo reconoce por el correo del contacto, sin importar mayúsculas', () => {
      expect(clientesQueCoinciden({ name: 'Iván', company: null, email: ' Sistemas@IPADE.mx ', phone: null }, CLIENTES)).toEqual([
        { vertiente: 'proyecto', id: 1, nombre: 'IPADE', por: 'correo' },
      ]);
    });

    it('lo reconoce por el teléfono aunque venga escrito distinto', () => {
      expect(clientesQueCoinciden({ name: 'Luz', company: null, email: 'luz@otro.mx', phone: '+52 222 123 45 67' }, CLIENTES)).toEqual([
        { vertiente: 'proyecto', id: 2, nombre: 'Grupo Ánfora S.A. de C.V.', por: 'telefono' },
      ]);
    });

    it('un teléfono corto no alcanza para decir que es el mismo', () => {
      expect(clientesQueCoinciden({ name: 'Luz', company: null, email: null, phone: '4567' }, CLIENTES)).toEqual([]);
    });

    it('lo reconoce por el nombre de la empresa, también contra la razón social', () => {
      expect(clientesQueCoinciden({ name: 'Ana', company: 'Taskus México', email: 'ana@hotmail.com', phone: null }, CLIENTES)).toEqual([
        { vertiente: 'servicio', id: 7, nombre: 'TaskUs', por: 'nombre' },
      ]);
      expect(clientesQueCoinciden({ name: 'Ana', company: 'grupo anfora', email: null, phone: null }, CLIENTES)).toEqual([
        { vertiente: 'proyecto', id: 2, nombre: 'Grupo Ánfora S.A. de C.V.', por: 'nombre' },
      ]);
    });

    it('lo reconoce por el dominio del correo cuando es de empresa', () => {
      expect(clientesQueCoinciden({ name: 'Beto', company: null, email: 'beto.ruiz@taskus.com', phone: null }, CLIENTES)).toEqual([
        { vertiente: 'servicio', id: 7, nombre: 'TaskUs', por: 'dominio' },
      ]);
    });

    it('un correo de gmail o hotmail no dice de qué empresa es', () => {
      expect(clientesQueCoinciden({ name: 'Beto', company: null, email: 'beto@gmail.com', phone: null }, CLIENTES)).toEqual([]);
    });

    it('un cliente sale una sola vez, con la razón más fuerte, y los más seguros primero', () => {
      const r = clientesQueCoinciden({ name: 'Iván', company: 'TaskUs', email: 'sistemas@ipade.mx', phone: '5553541800' }, CLIENTES);
      expect(r).toEqual([
        { vertiente: 'proyecto', id: 1, nombre: 'IPADE', por: 'correo' },
        { vertiente: 'servicio', id: 7, nombre: 'TaskUs', por: 'nombre' },
      ]);
    });
  });

  describe('lo que escribió el prospecto', () => {
    it('separa el mensaje del renglón de origen que pone el formulario del sitio', () => {
      expect(mensajeDelProspecto('Origen: contacto-page. Página: /contacto.\n\nNecesito 12 cámaras para una bodega.')).toBe('Necesito 12 cámaras para una bodega.');
      expect(mensajeDelProspecto('Llamó preguntando por cableado')).toBe('Llamó preguntando por cableado');
      expect(mensajeDelProspecto(null)).toBe('');
    });

    it('arma el renglón de contacto con lo que haya', () => {
      expect(contactoDelProspecto({ name: 'Ana Ruiz', company: 'TaskUs', email: 'ana@taskus.com', phone: '2221234567' })).toBe(
        'Ana Ruiz (TaskUs) · ana@taskus.com · 2221234567',
      );
      expect(contactoDelProspecto({ name: null, company: 'TaskUs', email: null, phone: null })).toBe('TaskUs');
    });
  });

  describe('limpiarMandarProspecto', () => {
    it('solo a proyecto o a servicio', () => {
      expect(limpiarMandarProspecto({ destino: 'operativo', clienteId: 1, titulo: 'Cámaras para bodega' })).toEqual({ error: 'Elige si va a un proyecto o a un servicio.' });
    });

    it('pide el cliente que ya existe', () => {
      expect(limpiarMandarProspecto({ destino: 'proyecto', titulo: 'Cámaras para bodega' })).toEqual({ error: 'Elige el cliente.' });
    });

    it('pide decir de qué se trata', () => {
      expect(limpiarMandarProspecto({ destino: 'proyecto', clienteId: 1, titulo: '  ' })).toEqual({ error: 'Escribe el nombre del proyecto.' });
      expect(limpiarMandarProspecto({ destino: 'servicio', clienteId: 7, titulo: '' })).toEqual({ error: 'Escribe qué pide el cliente.' });
    });

    it('deja los datos limpios', () => {
      expect(limpiarMandarProspecto({ destino: 'servicio', clienteId: '7', titulo: '  Revisar   2 cámaras sin imagen ' })).toEqual({
        datos: { destino: 'servicio', clienteId: 7, titulo: 'Revisar 2 cámaras sin imagen' },
      });
    });
  });
});
