import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { EXCEPTION_FILTERS_METADATA } from '@nestjs/common/constants';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { FiltroEdicionSimultanea } from '../../common/edicion-simultanea/filtro-edicion-simultanea';
import { AllExceptionsFilter } from '../../common/errors/all-exception.filter';
import { RbacGuard } from '../../common/rbac.guard';
import { ValidacionEnEspanolPipe } from '../../common/validacion-es';
import { PrismaService } from '../../prisma/prisma.service';
import { CostosVehiculosController } from './costos-vehiculos.controller';
import { CostosVehiculosService } from './costos-vehiculos.service';
import { LecturaVehiculoService } from './lectura-vehiculo.service';

/**
 * `PUT /api/vehicles/ficha/:id` por HTTP de verdad, con las mismas piezas globales que `main.ts` (la validación con
 * `whitelist` y `forbidNonWhitelisted`, y el filtro global de errores):
 *   - el DTO y la respuesta salen juntos: la ficha devuelve `vehiculo.updatedAt` y el cuerpo acepta `versionEsperada`
 *     (con un DTO viejo, una web que mande el campo recibiría 400);
 *   - el 409 llega completo (`codigo`, `message`, `actual`) porque la ruta lleva su propio filtro: el global se come
 *     `actual`.
 */
const T0 = new Date('2026-11-29T10:00:00.000Z');
const AJENA = '2026-11-29T09:00:00.000Z';
const USUARIO = { id: 9, roleKey: 'ceo', email: 'gerencia@nexara.com.mx', permissions: ['vehicles.inventory'] };

type Llamada = { status: number; cuerpo: Record<string, any> };

describe('ficha del vehículo · edición simultánea por HTTP', () => {
  let app: INestApplication;
  let base: string;
  let servicio: CostosVehiculosService;
  let reglas: { decidir: jest.Mock };
  let transaccion: jest.Mock;

  beforeAll(async () => {
    reglas = { decidir: jest.fn(async (_clave: string, d: { chocaria: boolean }) => ({ aplicar: d.chocaria, modo: 'activa' })) };
    // La base de mentira solo llega hasta abrir la transacción: lo que importa aquí es si la comprobación deja pasar.
    transaccion = jest.fn(async () => {
      throw new Error('aquí termina la base de mentira');
    });
    const prisma = {
      user: { findUnique: jest.fn(async () => ({ puesto: 'Dirección General' })) },
      vehicleAsset: { findFirst: jest.fn(async () => ({ id: 2, updatedAt: T0 })) },
      $transaction: transaccion,
    };
    const expediente = {
      historial: jest.fn(async () => ({ entradas: [{ at: new Date(T0.getTime() + 500).toISOString(), clase: 'cambio', autor: { id: 4, nombre: 'Beto Ruiz' } }] })),
    };
    servicio = new CostosVehiculosService(prisma as never, {} as never, {} as never, {} as never, reglas as never, expediente as never);

    const modulo = await Test.createTestingModule({
      controllers: [CostosVehiculosController],
      providers: [
        { provide: PrismaService, useValue: prisma },
        { provide: CostosVehiculosService, useValue: servicio },
        { provide: LecturaVehiculoService, useValue: {} },
        { provide: APP_FILTER, useFactory: () => new AllExceptionsFilter({ error: jest.fn(), warn: jest.fn() }) },
      ],
    })
      .overrideGuard(RbacGuard)
      .useValue({
        canActivate: (contexto: any) => {
          const peticion = contexto.switchToHttp().getRequest();
          peticion.user = USUARIO;
          peticion.companyId = 1;
          return true;
        },
      })
      .compile();
    app = modulo.createNestApplication({ logger: false });
    // Las mismas opciones que `main.ts`.
    app.useGlobalPipes(
      new ValidacionEnEspanolPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
        stopAtFirstError: true,
      }),
    );
    await app.listen(0, '127.0.0.1');
    base = (await app.getUrl()).replace('[::1]', '127.0.0.1');
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.restoreAllMocks();
    reglas.decidir.mockClear();
    transaccion.mockClear();
  });

  const enviar = async (metodo: 'PUT' | 'POST', ruta: string, cuerpo: unknown): Promise<Llamada> => {
    const respuesta = await fetch(`${base}/vehicles/ficha${ruta}`, {
      method: metodo,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
    return { status: respuesta.status, cuerpo: (await respuesta.json().catch(() => ({}))) as Record<string, any> };
  };

  it('la ruta de edición lleva su filtro (el global se come `actual`)', () => {
    const filtros: unknown[] = Reflect.getMetadata(EXCEPTION_FILTERS_METADATA, CostosVehiculosController.prototype['editar']) ?? [];
    expect(filtros).toContain(FiltroEdicionSimultanea);
  });

  it('acepta `versionEsperada` (el updatedAt tal como lo devolvió la ficha) y la pasa al servicio como texto', async () => {
    const guardar = jest.spyOn(servicio, 'guardar').mockResolvedValue({ vehiculo: { id: 2 } } as never);
    const { status } = await enviar('PUT', '/2', { nombre: 'Frontier', placas: 'TXA-12-34', marca: 'Nissan', versionEsperada: T0.toISOString() });
    expect(status).toBe(200);
    expect(guardar).toHaveBeenCalledTimes(1);
    const [empresa, id, datos, , opciones] = guardar.mock.calls[0]!;
    expect([empresa, id]).toEqual([1, 2]);
    expect(datos).toMatchObject({ nombre: 'Frontier', placas: 'TXA-12-34', marca: 'Nissan', versionEsperada: T0.toISOString() });
    expect(opciones).toEqual({ recostear: false });
  });

  it('acepta también `null` y la fecha con zona: lo que mande una pantalla que aún no conoce la versión', async () => {
    jest.spyOn(servicio, 'guardar').mockResolvedValue({ vehiculo: { id: 2 } } as never);
    expect((await enviar('PUT', '/2', { placas: 'X', versionEsperada: null })).status).toBe(200);
    expect((await enviar('PUT', '/2', { placas: 'X', versionEsperada: '2026-11-29T04:00:00-06:00' })).status).toBe(200);
  });

  it('sin `versionEsperada` (apps viejas) el cuerpo pasa igual que hoy y el servicio no recibe el campo', async () => {
    const guardar = jest.spyOn(servicio, 'guardar').mockResolvedValue({ vehiculo: { id: 2 } } as never);
    const { status } = await enviar('PUT', '/2?recostear=1', { placas: 'TXA-12-34' });
    expect(status).toBe(200);
    const [, , datos, , opciones] = guardar.mock.calls[0]!;
    expect(datos).not.toHaveProperty('versionEsperada');
    expect(opciones).toEqual({ recostear: true });
  });

  it('una versión que no es fecha se rechaza con 400 y en español, y no se guarda nada', async () => {
    const guardar = jest.spyOn(servicio, 'guardar').mockResolvedValue({} as never);
    const { status, cuerpo } = await enviar('PUT', '/2', { placas: 'X', versionEsperada: 'ayer' });
    expect(status).toBe(400);
    expect(JSON.stringify(cuerpo['message'])).toContain('La versión del registro no es una fecha válida.');
    expect(guardar).not.toHaveBeenCalled();
  });

  it('seguir pidiendo campos de más sigue siendo 400, con o sin `versionEsperada`', async () => {
    const guardar = jest.spyOn(servicio, 'guardar').mockResolvedValue({} as never);
    expect((await enviar('PUT', '/2', { placas: 'X', versionEsperada: T0.toISOString(), campoInventado: 1 })).status).toBe(400);
    expect(guardar).not.toHaveBeenCalled();
  });

  it('el alta (POST) comparte el cuerpo: el campo se acepta y el servicio la trata como alta', async () => {
    const guardar = jest.spyOn(servicio, 'guardar').mockResolvedValue({ vehiculo: { id: 5 } } as never);
    const { status } = await enviar('POST', '', { marca: 'Nissan', modelo: 'NP300', versionEsperada: T0.toISOString() });
    expect(status).toBe(201);
    expect(guardar.mock.calls[0]![1]).toBeNull();
  });

  it('con la regla activa y otra persona que guardó antes: 409 con el cuerpo completo, quién cambió y la hora de ahora', async () => {
    const { status, cuerpo } = await enviar('PUT', '/2', { placas: 'TXA-99-99', versionEsperada: AJENA });
    expect(status).toBe(409);
    expect(cuerpo).toMatchObject({
      statusCode: 409,
      codigo: 'EDICION_SIMULTANEA',
      message: 'Alguien más cambió este registro mientras lo editabas. Recárgalo para ver lo nuevo.',
      actual: { updatedAt: T0.toISOString(), cambiadoPor: { id: 4, nombre: 'Beto Ruiz' } },
    });
    // Los nombres con que la web y las apps ya reconocen un error con causa propia.
    expect(cuerpo['code']).toBe('EDICION_SIMULTANEA');
    expect(cuerpo['errorCode']).toBe('EDICION_SIMULTANEA');
    expect(reglas.decidir).toHaveBeenCalledWith('edicion_simultanea', { companyId: 1, chocaria: true });
  });

  it('«Guardar de todos modos»: mandar la versión que dijo el 409 ya no choca', async () => {
    const choque = await enviar('PUT', '/2', { placas: 'TXA-99-99', versionEsperada: AJENA });
    expect(choque.status).toBe(409);
    expect(transaccion).not.toHaveBeenCalled();
    const reintento = await enviar('PUT', '/2', { placas: 'TXA-99-99', versionEsperada: choque.cuerpo['actual'].updatedAt });
    // Pasó la comprobación de versión y se llegó a escribir (ahí termina la base de mentira: 500, nunca otro 409).
    expect(reintento.status).toBe(500);
    expect(transaccion).toHaveBeenCalledTimes(1);
    expect(reglas.decidir).toHaveBeenLastCalledWith('edicion_simultanea', { companyId: 1, chocaria: false });
  });
});
