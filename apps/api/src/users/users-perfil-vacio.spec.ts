import { BadRequestException } from '@nestjs/common';
import { UsersController } from './users.controller.js';

/**
 * Android hasta la 1.5.9: si «Mi perfil» no cargaba, el formulario salía vacío con «Guardar perfil» encendido. El
 * guardado llegaba con los catorce campos vacíos y el servidor los guardaba vacíos: se perdían teléfono, CURP, RFC,
 * NSS y domicilio. `PATCH users/profile/me` ya no acepta ese guardado sobre un perfil que tiene datos.
 */
function armar(perfil: Record<string, unknown> | null) {
  const usersService = {
    getProfile: jest.fn(async () => ({ id: 7, perfil })),
    upsertProfile: jest.fn(async (_id: number, datos: Record<string, unknown>) => ({ id: 1, ...datos })),
  };
  return { c: new UsersController(usersService as never, {} as never, {} as never), usersService };
}

const YO = { id: 7 };
// Datos de prueba inventados.
const CON_DATOS = { telefono: '5550000000', curp: 'PRUEBA000000XXXXXX', rfc: null, direccion: 'Calle de prueba 1', sueldoSemanal: 1 };

describe('Mi perfil · un guardado vacío no borra los datos', () => {
  it('rechaza el guardado que llega vacío sobre un perfil con datos', async () => {
    for (const cuerpo of [{}, undefined, { telefono: '', curp: null, direccion: '' }]) {
      const { c, usersService } = armar(CON_DATOS);
      const intento = c.updateMyProfile(YO, cuerpo);
      await expect(intento).rejects.toBeInstanceOf(BadRequestException);
      await expect(intento).rejects.toThrow('tu perfil llegó vacío');
      expect(usersService.upsertProfile).not.toHaveBeenCalled();
    }
  });

  it('sin nada que perder, el guardado vacío pasa como antes', async () => {
    // Sin perfil todavía, o con uno que solo trae lo que captura Recursos Humanos.
    for (const perfil of [null, { telefono: null, curp: null, direccion: '', sueldoSemanal: 1 }]) {
      const { c, usersService } = armar(perfil);
      await expect(c.updateMyProfile(YO, {})).resolves.toBeDefined();
      expect(usersService.upsertProfile).toHaveBeenCalledTimes(1);
      const [quien, datos] = usersService.upsertProfile.mock.calls[0];
      expect(quien).toBe(7);
      expect(Object.keys(datos)).toHaveLength(14);
      expect(Object.values(datos).every((valor) => valor === null)).toBe(true);
    }
  });

  it('con un solo dato escrito se guarda sin releer el perfil, y lo que no llega queda vacío', async () => {
    const { c, usersService } = armar(CON_DATOS);
    await c.updateMyProfile(YO, { telefono: '5551111111', fechaNacimiento: '1990-05-17' });
    expect(usersService.getProfile).not.toHaveBeenCalled();
    const [, datos] = usersService.upsertProfile.mock.calls[0];
    expect(datos.telefono).toBe('5551111111');
    expect(datos.fechaNacimiento).toEqual(new Date('1990-05-17'));
    expect(datos.curp).toBeNull();
    expect(datos.direccion).toBeNull();
  });
});
