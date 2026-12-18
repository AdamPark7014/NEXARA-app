import { BadRequestException } from '@nestjs/common';
import { conservarClientes, describirInvitado, leerInvitados, normalizarInvitados } from './invitados-externos.js';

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

describe('cliente invitado en la lista de invitados (18-12-2026)', () => {
  const guardado = [
    { nombre: 'Laura Méndez', empresa: 'Clínica Norte', puesto: null, correo: null, clienteId: 31 },
    { nombre: 'Arturo', empresa: 'ARTA', puesto: null, correo: null },
  ];

  it('al leer de la base conserva al cliente ligado', () => {
    expect(leerInvitados(guardado)[0]).toEqual({ nombre: 'Laura Méndez', empresa: 'Clínica Norte', puesto: null, correo: null, clienteId: 31 });
    expect(leerInvitados(guardado)[1].clienteId).toBeUndefined();
  });

  it('la pantalla no puede ligar a un cliente escribiendo su id', () => {
    expect(normalizarInvitados([{ nombre: 'Otro', empresa: 'X', clienteId: 9 }])[0]).not.toHaveProperty('clienteId');
  });

  it('al editar la lista no se pierde el cliente invitado', () => {
    const nueva = normalizarInvitados([{ nombre: 'laura  méndez', empresa: 'clínica norte' }, { nombre: 'Lucía', empresa: 'IPADE' }]);
    const out = conservarClientes(nueva, leerInvitados(guardado));
    expect(out[0].clienteId).toBe(31);
    expect(out[1].clienteId).toBeUndefined();
  });
});
