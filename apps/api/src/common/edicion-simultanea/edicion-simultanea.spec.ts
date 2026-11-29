import 'reflect-metadata';
import { NotFoundException } from '@nestjs/common';
import { ReglasNuevasService } from '../reglas-nuevas/reglas-nuevas.service';
import {
  CLAVE_EDICION_SIMULTANEA,
  CODIGO_EDICION_SIMULTANEA,
  EdicionSimultaneaError,
  EscrituraPerdida,
  MENSAJE_EDICION_SIMULTANEA,
  SIN_GUARDIA,
  TOLERANCIA_ENTRADA_MS,
  alPerderEnTransaccion,
  cuerpoDeRespuesta,
  errorDeChoque,
  errorTrasEscrituraPerdida,
  escribirConGuardia,
  evaluarEdicion,
  msDeVersion,
  quienCambio,
  separarVersionEsperada,
  type ContextoChoque,
  type LectorHistorial,
} from './edicion-simultanea';

const T0 = new Date('2026-11-29T10:00:00.000Z');
const T0_ISO = T0.toISOString();
const T1 = new Date('2026-11-29T10:05:00.250Z');

/** Una regla de mentira con el mismo contrato que `ReglasNuevasService.decidir`. */
function reglasEn(modo: 'apagada' | 'aprendizaje' | 'activa') {
  return {
    decidir: jest.fn(async (_clave: string, d: { companyId?: number | null; chocaria: boolean }) => ({
      aplicar: modo === 'activa' && d.chocaria,
      modo,
    })),
  };
}

function expedienteCon(entradas: Array<{ at: string; clase: string; autor: { id: number; nombre: string } | null }>) {
  return { historial: jest.fn(async () => ({ entradas })) } satisfies LectorHistorial;
}

describe('edición simultánea · versiones', () => {
  it('entiende fechas de la base y texto ISO, y las compara por milisegundos', () => {
    expect(msDeVersion(T0)).toBe(T0.getTime());
    expect(msDeVersion(T0_ISO)).toBe(T0.getTime());
    expect(msDeVersion('2026-11-29T10:00:00Z')).toBe(T0.getTime());
    expect(msDeVersion('2026-11-29T04:00:00-06:00')).toBe(T0.getTime());
    expect(msDeVersion('2026-11-29T10:05:00.25Z')).toBe(T1.getTime());
    expect(msDeVersion('2026-11-29T10:05:00.250Z')).toBe(msDeVersion('2026-11-29T10:05:00.25Z'));
    // Un milisegundo de diferencia ya es otra versión.
    expect(msDeVersion('2026-11-29T10:05:00.251Z')).not.toBe(T1.getTime());
  });

  it('lo que no es una fecha clara no es una versión', () => {
    for (const basura of ['', '   ', 'ayer', '12', '1', 'null', '2026-13-45', '2026-11-29T10:00:00', 7, true, {}, [], null, undefined, new Date('x')]) {
      expect(`${String(basura)} → ${msDeVersion(basura)}`).toBe(`${String(basura)} → null`);
    }
  });
});

describe('edición simultánea · separar versionEsperada del cuerpo', () => {
  it('sin el campo devuelve el mismo objeto, sin copiarlo', () => {
    const cuerpo = { titulo: 'x' };
    const { versionEsperada, resto } = separarVersionEsperada(cuerpo);
    expect(versionEsperada).toBeUndefined();
    expect(resto).toBe(cuerpo);
  });

  it('con el campo lo saca y no toca el original', () => {
    const cuerpo = { titulo: 'x', versionEsperada: T0_ISO };
    const { versionEsperada, resto } = separarVersionEsperada(cuerpo);
    expect(versionEsperada).toBe(T0_ISO);
    expect(resto).toEqual({ titulo: 'x' });
    expect('versionEsperada' in resto).toBe(false);
    expect(cuerpo).toEqual({ titulo: 'x', versionEsperada: T0_ISO });
  });

  it('tolera un cuerpo vacío o ausente', () => {
    expect(separarVersionEsperada(undefined).versionEsperada).toBeUndefined();
    expect(separarVersionEsperada(null).versionEsperada).toBeUndefined();
    expect(separarVersionEsperada({}).resto).toEqual({});
  });

  it('un `versionEsperada: null` también sale del cuerpo', () => {
    const { versionEsperada, resto } = separarVersionEsperada({ a: 1, versionEsperada: null });
    expect(versionEsperada).toBeNull();
    expect(resto).toEqual({ a: 1 });
  });
});

describe('edición simultánea · evaluarEdicion', () => {
  it('sin versionEsperada no consulta la regla ni cuenta nada: idéntico a hoy', async () => {
    const reglas = reglasEn('activa');
    expect(await evaluarEdicion(reglas, { versionEsperada: undefined, actualUpdatedAt: T0, companyId: 1 })).toBe(SIN_GUARDIA);
    expect(await evaluarEdicion(reglas, { versionEsperada: null, actualUpdatedAt: T0, companyId: 1 })).toBe(SIN_GUARDIA);
    expect(await evaluarEdicion(reglas, { versionEsperada: '', actualUpdatedAt: T0, companyId: 1 })).toBe(SIN_GUARDIA);
    expect(await evaluarEdicion(reglas, { versionEsperada: 'basura', actualUpdatedAt: T0, companyId: 1 })).toBe(SIN_GUARDIA);
    expect(reglas.decidir).not.toHaveBeenCalled();
  });

  it('si el registro no trae versión (la tabla no la guarda) no hay con qué comparar', async () => {
    const reglas = reglasEn('activa');
    expect(await evaluarEdicion(reglas, { versionEsperada: T0_ISO, actualUpdatedAt: undefined, companyId: 1 })).toBe(SIN_GUARDIA);
    expect(await evaluarEdicion(reglas, { versionEsperada: T0_ISO, actualUpdatedAt: null, companyId: 1 })).toBe(SIN_GUARDIA);
    expect(reglas.decidir).not.toHaveBeenCalled();
  });

  it('sin la regla inyectada (pruebas, arranque parcial) tampoco comprueba', async () => {
    expect(await evaluarEdicion(undefined, { versionEsperada: T1.toISOString(), actualUpdatedAt: T0 })).toBe(SIN_GUARDIA);
    expect(await evaluarEdicion(null, { versionEsperada: T1.toISOString(), actualUpdatedAt: T0 })).toBe(SIN_GUARDIA);
  });

  it('misma versión: pasa, y avisa a la regla que no hubo choque', async () => {
    const aprendizaje = reglasEn('aprendizaje');
    expect(await evaluarEdicion(aprendizaje, { versionEsperada: T0_ISO, actualUpdatedAt: T0, companyId: 7 })).toEqual({ rechazar: false, proteger: false, actual: T0 });
    expect(aprendizaje.decidir).toHaveBeenCalledWith(CLAVE_EDICION_SIMULTANEA, { companyId: 7, chocaria: false });
    // Con la regla activa la escritura se protege con la versión leída.
    const activa = reglasEn('activa');
    expect(await evaluarEdicion(activa, { versionEsperada: T0_ISO, actualUpdatedAt: T0, companyId: 7 })).toEqual({ rechazar: false, proteger: true, actual: T0 });
    // Apagada: la regla ni cuenta ni protege.
    const apagada = reglasEn('apagada');
    expect(await evaluarEdicion(apagada, { versionEsperada: T0_ISO, actualUpdatedAt: T0 })).toEqual({ rechazar: false, proteger: false, actual: T0 });
  });

  it('otra versión en aprendizaje: cuenta el choque y la edición sigue como hoy', async () => {
    const reglas = reglasEn('aprendizaje');
    const g = await evaluarEdicion(reglas, { versionEsperada: T0_ISO, actualUpdatedAt: T1, companyId: 7 });
    expect(g).toEqual({ rechazar: false, proteger: false, actual: T1 });
    expect(reglas.decidir).toHaveBeenCalledWith(CLAVE_EDICION_SIMULTANEA, { companyId: 7, chocaria: true });
  });

  it('otra versión con la regla activa: rechaza', async () => {
    const reglas = reglasEn('activa');
    expect(await evaluarEdicion(reglas, { versionEsperada: T0_ISO, actualUpdatedAt: T1, companyId: 7 })).toEqual({ rechazar: true, proteger: false, actual: T1 });
  });

  it('la regla apagada o rota no rechaza nunca', async () => {
    expect((await evaluarEdicion(reglasEn('apagada'), { versionEsperada: T0_ISO, actualUpdatedAt: T1 })).rechazar).toBe(false);
    const rota = { decidir: jest.fn().mockRejectedValue(new Error('base caída')) };
    expect(await evaluarEdicion(rota, { versionEsperada: T0_ISO, actualUpdatedAt: T1 })).toBe(SIN_GUARDIA);
  });

  it('acepta la versión con otro formato si es el mismo instante', async () => {
    const reglas = reglasEn('activa');
    const g = await evaluarEdicion(reglas, { versionEsperada: '2026-11-29T04:00:00-06:00', actualUpdatedAt: T0 });
    expect(g.rechazar).toBe(false);
    expect(reglas.decidir).toHaveBeenCalledWith(CLAVE_EDICION_SIMULTANEA, { companyId: null, chocaria: false });
  });
});

describe('edición simultánea · con la regla de verdad (ReglasNuevasService)', () => {
  /** Una base de mentira con las filas `reglas.*` que se le pidan. */
  const servicio = (filas: Array<{ key: string; value: string }>) =>
    new ReglasNuevasService({ systemSetting: { findMany: jest.fn(async () => filas) } } as never);

  it('con la fila en «activa», un choque se rechaza y una versión igual protege la escritura', async () => {
    const reglas = servicio([{ key: 'reglas.edicion_simultanea.modo', value: 'activa' }]);
    expect(await evaluarEdicion(reglas, { versionEsperada: T0_ISO, actualUpdatedAt: T1, companyId: 1 })).toMatchObject({ rechazar: true, proteger: false });
    expect(await evaluarEdicion(reglas, { versionEsperada: T0_ISO, actualUpdatedAt: T0, companyId: 1 })).toMatchObject({ rechazar: false, proteger: true });
  });

  it('con la fila en «aprendizaje» no rechaza ni protege', async () => {
    const reglas = servicio([{ key: 'reglas.edicion_simultanea.modo', value: 'aprendizaje' }]);
    expect(await evaluarEdicion(reglas, { versionEsperada: T0_ISO, actualUpdatedAt: T1, companyId: 1 })).toMatchObject({ rechazar: false, proteger: false });
  });

  it('el botón rojo apaga la regla aunque la fila diga «activa»', async () => {
    const reglas = servicio([
      { key: 'reglas.edicion_simultanea.modo', value: 'activa' },
      { key: 'reglas.todas.apagadas', value: 'true' },
    ]);
    expect(await evaluarEdicion(reglas, { versionEsperada: T0_ISO, actualUpdatedAt: T1, companyId: 1 })).toMatchObject({ rechazar: false, proteger: false });
  });
});

describe('edición simultánea · quién cambió', () => {
  const ctx = (expediente: LectorHistorial | null, companyId: number | null = 7): ContextoChoque => ({
    tipo: 'Cotizacion',
    registroId: 50,
    companyId,
    expediente,
  });
  const ANA = { id: 2, nombre: 'Ana' };
  const LUIS = { id: 3, nombre: 'Luis' };
  const CERCA = new Date(T1.getTime() + 1500).toISOString();

  it('la última entrada que cambia el registro da el autor', async () => {
    const expediente = expedienteCon([
      { at: CERCA, clase: 'cambio', autor: ANA },
      { at: T0_ISO, clase: 'cambio', autor: LUIS },
    ]);
    expect(await quienCambio(ctx(expediente), T1)).toEqual(ANA);
    expect(expediente.historial).toHaveBeenCalledWith('Cotizacion', 50, 7, 20);
  });

  it('una nota no es un cambio: se salta hasta la última entrada que sí lo es', async () => {
    const expediente = expedienteCon([
      { at: new Date(T1.getTime() + 5000).toISOString(), clase: 'comentario', autor: LUIS },
      { at: CERCA, clase: 'cambio', autor: ANA },
    ]);
    expect(await quienCambio(ctx(expediente), T1)).toEqual(ANA);
  });

  it('un cambio de un motor sin persona no se le carga a nadie, ni se baja a uno más viejo', async () => {
    const expediente = expedienteCon([
      { at: CERCA, clase: 'sistema', autor: null },
      { at: T0_ISO, clase: 'cambio', autor: LUIS },
    ]);
    expect(await quienCambio(ctx(expediente), T1)).toBeNull();
  });

  it('si lo último que pasó no quedó en el expediente, no se culpa a quien cambió antes', async () => {
    const vieja = new Date(T1.getTime() - TOLERANCIA_ENTRADA_MS - 1).toISOString();
    expect(await quienCambio(ctx(expedienteCon([{ at: vieja, clase: 'cambio', autor: LUIS }])), T1)).toBeNull();
    const justa = new Date(T1.getTime() - TOLERANCIA_ENTRADA_MS).toISOString();
    expect(await quienCambio(ctx(expedienteCon([{ at: justa, clase: 'cambio', autor: LUIS }])), T1)).toEqual(LUIS);
  });

  it('sin expediente, sin empresa, sin entradas o con el expediente roto: null, nunca un error', async () => {
    expect(await quienCambio(ctx(null), T1)).toBeNull();
    expect(await quienCambio(ctx(expedienteCon([{ at: CERCA, clase: 'cambio', autor: ANA }]), null), T1)).toBeNull();
    expect(await quienCambio(ctx(expedienteCon([])), T1)).toBeNull();
    const roto: LectorHistorial = { historial: jest.fn().mockRejectedValue(new Error('base caída')) };
    expect(await quienCambio(ctx(roto), T1)).toBeNull();
    expect(await quienCambio(ctx(expedienteCon([{ at: 'no es fecha', clase: 'cambio', autor: ANA }])), T1)).toBeNull();
  });
});

describe('edición simultánea · el 409', () => {
  it('lleva el cuerpo del contrato: codigo, message y actual con la hora y quién cambió', async () => {
    const expediente = expedienteCon([{ at: T1.toISOString(), clase: 'cambio', autor: { id: 2, nombre: 'Ana' } }]);
    const error = await errorDeChoque({ tipo: 'Activity', registroId: 5, companyId: 7, expediente }, T1);
    expect(error).toBeInstanceOf(EdicionSimultaneaError);
    expect(error.getStatus()).toBe(409);
    expect(error.cuerpo).toEqual({
      statusCode: 409,
      codigo: 'EDICION_SIMULTANEA',
      message: 'Alguien más cambió este registro mientras lo editabas. Recárgalo para ver lo nuevo.',
      actual: { updatedAt: '2026-11-29T10:05:00.250Z', cambiadoPor: { id: 2, nombre: 'Ana' } },
    });
    expect(MENSAJE_EDICION_SIMULTANEA).toBe(error.cuerpo.message);
  });

  it('sin expediente, cambiadoPor es null', async () => {
    const error = await errorDeChoque({ tipo: 'Activity', registroId: 5, companyId: 7 }, T1);
    expect(error.cuerpo.actual).toEqual({ updatedAt: T1.toISOString(), cambiadoPor: null });
  });

  it('la respuesta suma `code` y `errorCode`, los nombres que ya reconocen la web y las apps', async () => {
    const error = await errorDeChoque({ tipo: 'Activity', registroId: 5, companyId: 7 }, T1);
    expect(cuerpoDeRespuesta(error.cuerpo)).toEqual({ ...error.cuerpo, code: CODIGO_EDICION_SIMULTANEA, errorCode: CODIGO_EDICION_SIMULTANEA });
  });
});

describe('edición simultánea · escribirConGuardia', () => {
  const alPerder = () => jest.fn(async (): Promise<never> => { throw new Error('perdida'); });
  const guardiaProtegida = { rechazar: false, proteger: true, actual: T0 };

  it('sin protección escribe como siempre: ni una condición de más', async () => {
    const escribir = jest.fn(async (_donde: { updatedAt?: Date }) => ({ id: 1 }));
    const perder = alPerder();
    expect(await escribirConGuardia(SIN_GUARDIA, escribir, perder)).toEqual({ id: 1 });
    expect(await escribirConGuardia({ rechazar: false, proteger: false, actual: T0 }, escribir, perder)).toEqual({ id: 1 });
    expect(escribir.mock.calls).toEqual([[{}], [{}]]);
    expect(perder).not.toHaveBeenCalled();
  });

  it('sin protección, un resultado vacío se devuelve tal cual (como hoy)', async () => {
    const perder = alPerder();
    expect(await escribirConGuardia(SIN_GUARDIA, async () => null, perder)).toBeNull();
    expect(perder).not.toHaveBeenCalled();
  });

  it('con protección la escritura lleva el updatedAt leído', async () => {
    const escribir = jest.fn(async (_donde: { updatedAt?: Date }) => ({ id: 1 }));
    expect(await escribirConGuardia(guardiaProtegida, escribir, alPerder())).toEqual({ id: 1 });
    expect(escribir).toHaveBeenCalledWith({ updatedAt: T0 });
  });

  it('con protección, si nadie encontró esa versión (null) se pierde: no se escribió', async () => {
    const perder = alPerder();
    await expect(escribirConGuardia(guardiaProtegida, async () => null, perder)).rejects.toThrow('perdida');
    expect(perder).toHaveBeenCalledTimes(1);
  });

  it('con protección, el P2025 de Prisma también es perder la versión', async () => {
    const perder = alPerder();
    const noEncontrado = Object.assign(new Error('Record to update not found.'), { code: 'P2025' });
    await expect(escribirConGuardia(guardiaProtegida, async () => { throw noEncontrado; }, perder)).rejects.toThrow('perdida');
    expect(perder).toHaveBeenCalledTimes(1);
  });

  it('cualquier otro error de la base se deja pasar', async () => {
    const perder = alPerder();
    const otro = Object.assign(new Error('timeout'), { code: 'P1008' });
    await expect(escribirConGuardia(guardiaProtegida, async () => { throw otro; }, perder)).rejects.toBe(otro);
    expect(perder).not.toHaveBeenCalled();
  });

  it('dentro de una transacción: perder la versión lanza EscrituraPerdida y quien abrió la transacción contesta el 409', async () => {
    const contexto: ContextoChoque = { tipo: 'VehicleAsset', registroId: 3, companyId: 7 };
    // Una «transacción» de mentira: lo que se lance dentro la deshace y se relanza igual.
    const transaccion = async <R>(cuerpo: () => Promise<R>) => cuerpo();
    const escribirPrimero = jest.fn(async () => null); // la escritura con versión no encontró nada
    const escribirDespues = jest.fn();
    const resultado = await transaccion(async () => {
      await escribirConGuardia(guardiaProtegida, escribirPrimero, alPerderEnTransaccion);
      return escribirDespues();
    }).catch(async (error) => {
      if (error instanceof EscrituraPerdida) throw await errorTrasEscrituraPerdida(contexto, async () => T1);
      throw error;
    }).catch((error) => error);
    expect(resultado).toBeInstanceOf(EdicionSimultaneaError);
    expect(escribirDespues).not.toHaveBeenCalled();
    // Lo que no es una versión perdida pasa tal cual.
    const otro = new Error('timeout');
    await expect(escribirConGuardia(guardiaProtegida, async () => { throw otro; }, alPerderEnTransaccion)).rejects.toBe(otro);
  });

  it('errorTrasEscrituraPerdida contesta con la hora de ahora, o 404 si el registro ya no está', async () => {
    const contexto: ContextoChoque = { tipo: 'VehicleAsset', registroId: 3, companyId: 7 };
    const choque = await errorTrasEscrituraPerdida(contexto, async () => T1);
    expect(choque).toBeInstanceOf(EdicionSimultaneaError);
    expect((choque as EdicionSimultaneaError).cuerpo.actual.updatedAt).toBe(T1.toISOString());
    expect(await errorTrasEscrituraPerdida(contexto, async () => null)).toBeInstanceOf(NotFoundException);
  });
});
