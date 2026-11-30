import 'reflect-metadata';
import { RequestMethod } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RbacGuard } from '../common/rbac.guard';
import { FiltroEdicionSimultanea } from '../common/edicion-simultanea/filtro-edicion-simultanea';
import { DeshacerEntradaDto } from './deshacer-historial.dto';
import { DeshacerHistorialController } from './deshacer-historial.controller';
import { DeshacerHistorialService } from './deshacer-historial.service';
import { DeshacerModule } from './deshacer.module';

// El módulo de avisos arrastra la estrategia de JWT, que exige `JWT_SECRET`: aquí solo se lee la forma del módulo.
jest.mock('../notifications/notifications.module', () => ({ NotificationsModule: class NotificationsModule {} }));

const manejador = DeshacerHistorialController.prototype.deshacer;

describe('DeshacerHistorialController: la ruta', () => {
  it('es POST /expediente/:tipo/:id/entradas/:entradaId/deshacer y contesta 200', () => {
    expect(Reflect.getMetadata('path', DeshacerHistorialController)).toBe('expediente');
    expect(Reflect.getMetadata('path', manejador)).toBe(':tipo/:id/entradas/:entradaId/deshacer');
    expect(Reflect.getMetadata('method', manejador)).toBe(RequestMethod.POST);
    expect(Reflect.getMetadata('__httpCode__', manejador)).toBe(200);
  });

  it('pide sesión y matriz de URL (RbacGuard) y NO declara permisos propios: el servicio decide por registro', () => {
    expect(Reflect.getMetadata('__guards__', DeshacerHistorialController)).toContain(RbacGuard);
    expect(Reflect.getMetadata('rbac', manejador)).toBeUndefined();
  });

  it('comparte el filtro de la edición simultánea (si esa regla está activa, el 409 trae su cuerpo completo)', () => {
    expect(Reflect.getMetadata('__exceptionFilters__', manejador)).toContain(FiltroEdicionSimultanea);
  });

  it('el módulo del «Deshacer» la registra junto con su servicio, y el de 5 s sigue ahí', () => {
    const controladores = Reflect.getMetadata('controllers', DeshacerModule) as unknown[];
    const proveedores = Reflect.getMetadata('providers', DeshacerModule) as unknown[];
    expect(controladores).toContain(DeshacerHistorialController);
    expect(proveedores).toContain(DeshacerHistorialService);
    expect(controladores).toHaveLength(2);
  });
});

describe('DeshacerEntradaDto: el cuerpo', () => {
  const revisar = (cuerpo: object) => validate(plainToInstance(DeshacerEntradaDto, cuerpo), { whitelist: true, forbidNonWhitelisted: true });

  it('sin cuerpo o con un motivo corto es válido', async () => {
    expect(await revisar({})).toHaveLength(0);
    expect(await revisar({ motivo: 'Me equivoqué' })).toHaveLength(0);
  });

  it('un motivo de más de 500 caracteres o que no es texto se rechaza, y no se aceptan campos de más', async () => {
    expect(await revisar({ motivo: 'x'.repeat(501) })).not.toHaveLength(0);
    expect(await revisar({ motivo: 12 })).not.toHaveLength(0);
    expect(await revisar({ motivo: 'ok', companyId: 2 })).not.toHaveLength(0);
    expect(await revisar({ motivo: 'x'.repeat(500) })).toHaveLength(0);
  });
});
