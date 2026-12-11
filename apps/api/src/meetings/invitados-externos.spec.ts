import { BadRequestException } from '@nestjs/common';
import { describirInvitado, leerInvitados, normalizarInvitados } from './invitados-externos.js';

describe('invitados externos de una reunión', () => {
  it('limpia espacios, baja el correo y quita repetidos', () => {
    expect(
      normalizarInvitados([
        { nombre: '  Arturo   Pérez ', empresa: 'ARTA Producciones', correo: 'Arturo@Arta.MX' },
        { nombre: 'arturo pérez', empresa: 'arta producciones' },
        { nombre: 'Lucía', empresa: 'IPADE', puesto: 'Profesora' },
      ]),
    ).toEqual([
      { nombre: 'Arturo Pérez', empresa: 'ARTA Producciones', puesto: null, correo: 'arturo@arta.mx' },
      { nombre: 'Lucía', empresa: 'IPADE', puesto: 'Profesora', correo: null },
    ]);
  });

  it('pide nombre y un correo válido', () => {
    expect(() => normalizarInvitados([{ empresa: 'IPADE' }])).toThrow(BadRequestException);
    expect(() => normalizarInvitados([{ nombre: 'Ana', correo: 'no-es-correo' }])).toThrow(/correo de Ana/);
    expect(() => normalizarInvitados('x')).toThrow(BadRequestException);
  });

  it('lo guardado raro no truena', () => {
    expect(leerInvitados(null)).toEqual([]);
    expect(leerInvitados([{ x: 1 }, { nombre: 'Ana' }])).toEqual([{ nombre: 'Ana', empresa: null, puesto: null, correo: null }]);
  });

  it('se describe con empresa y puesto', () => {
    expect(describirInvitado({ nombre: 'Arturo', empresa: 'ARTA Producciones', puesto: 'Director', correo: null })).toBe(
      'Arturo (ARTA Producciones, Director)',
    );
    expect(describirInvitado({ nombre: 'Ana', empresa: null, puesto: null, correo: null })).toBe('Ana');
  });
});
