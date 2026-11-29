import 'reflect-metadata';
import { Body, Controller, HttpStatus, type INestApplication, Module, Patch, UseFilters } from '@nestjs/common';
import { APP_FILTER, NestFactory } from '@nestjs/core';
import { AllExceptionsFilter } from '../errors/all-exception.filter';
import { CODIGO_EDICION_SIMULTANEA, EdicionSimultaneaError, errorDeChoque } from './edicion-simultanea';
import { FiltroEdicionSimultanea } from './filtro-edicion-simultanea';

/**
 * Por HTTP de verdad, con el filtro global de errores puesto como en `app.module.ts`: el cuerpo del 409 llega
 * completo (`codigo`, `message`, `actual`) solo si la ruta lleva `FiltroEdicionSimultanea`. Sin él, el filtro global
 * deja pasar `message` y `code` y se come `actual`: la hora nueva y quién cambió el registro no llegarían a la web.
 */
const ACTUAL = new Date('2026-11-29T10:05:00.250Z');

async function choque(): Promise<EdicionSimultaneaError> {
  return errorDeChoque(
    {
      tipo: 'Cotizacion',
      registroId: 50,
      companyId: 7,
      expediente: {
        historial: async () => ({ entradas: [{ at: ACTUAL.toISOString(), clase: 'cambio', autor: { id: 2, nombre: 'Ana' } }] }),
      },
    },
    ACTUAL,
  );
}

@Controller('registros')
class RegistrosController {
  @Patch('con-filtro')
  @UseFilters(FiltroEdicionSimultanea)
  async conFiltro(@Body() _cuerpo: unknown) {
    throw await choque();
  }

  @Patch('sin-filtro')
  async sinFiltro(@Body() _cuerpo: unknown) {
    throw await choque();
  }
}

@Module({
  controllers: [RegistrosController],
  providers: [
    {
      provide: APP_FILTER,
      useFactory: () => new AllExceptionsFilter({ error: jest.fn(), warn: jest.fn() }),
    },
  ],
})
class RegistrosModule {}

describe('edición simultánea · el 409 por HTTP', () => {
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    app = await NestFactory.create(RegistrosModule, { logger: false });
    await app.listen(0, '127.0.0.1');
    base = (await app.getUrl()).replace('[::1]', '127.0.0.1');
  });

  afterAll(async () => {
    await app.close();
  });

  const patch = async (ruta: string) => {
    const respuesta = await fetch(`${base}/registros/${ruta}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ titulo: 'x' }),
    });
    return { status: respuesta.status, cuerpo: (await respuesta.json()) as Record<string, any> };
  };

  it('con el filtro de ruta: 409 con el cuerpo del contrato completo', async () => {
    const { status, cuerpo } = await patch('con-filtro');
    expect(status).toBe(HttpStatus.CONFLICT);
    expect(cuerpo).toMatchObject({
      statusCode: 409,
      codigo: 'EDICION_SIMULTANEA',
      message: 'Alguien más cambió este registro mientras lo editabas. Recárgalo para ver lo nuevo.',
      actual: { updatedAt: '2026-11-29T10:05:00.250Z', cambiadoPor: { id: 2, nombre: 'Ana' } },
    });
    // Los nombres con que el resto de la API y de las apps ya reconocen un error con causa propia.
    expect(cuerpo['code']).toBe(CODIGO_EDICION_SIMULTANEA);
    expect(cuerpo['errorCode']).toBe(CODIGO_EDICION_SIMULTANEA);
  });

  it('sin el filtro de ruta, el filtro global se come `actual` (por eso cada ruta de edición lo lleva)', async () => {
    const { status, cuerpo } = await patch('sin-filtro');
    expect(status).toBe(HttpStatus.CONFLICT);
    expect(cuerpo['actual']).toBeUndefined();
    expect(cuerpo['codigo']).toBeUndefined();
    // Lo único que sobrevive es el código propio y el mensaje.
    expect(cuerpo['code']).toBe(CODIGO_EDICION_SIMULTANEA);
    expect(cuerpo['message']).toContain('Alguien más cambió');
  });
});
