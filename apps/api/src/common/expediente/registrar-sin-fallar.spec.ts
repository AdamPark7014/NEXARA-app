import { TIPOS_REGISTRO } from '../registros/tipos-registro';
import { tituloDeEntrada } from './historial-contrato';
import { registrarSinFallar } from './registrar-sin-fallar';

const CAMBIO = { tipo: 'ServiceClient', registroId: 5, companyId: 7, autorId: 44, antes: { name: 'A' }, despues: { name: 'B' } };

describe('registrarSinFallar', () => {
  it('le pasa el cambio tal cual al historial y no espera su respuesta', () => {
    const registrar = jest.fn().mockReturnValue(new Promise(() => undefined));
    expect(registrarSinFallar({ registrar }, CAMBIO)).toBeUndefined();
    expect(registrar).toHaveBeenCalledWith(CAMBIO);
  });

  it('sin historial no hace nada', () => {
    expect(() => registrarSinFallar(undefined, CAMBIO)).not.toThrow();
    expect(() => registrarSinFallar(null, CAMBIO)).not.toThrow();
  });

  it('un error síncrono no sale', () => {
    const registrar = () => {
      throw new Error('revienta de golpe');
    };
    expect(() => registrarSinFallar({ registrar }, CAMBIO)).not.toThrow();
  });

  it('una promesa rechazada no queda como «rechazo sin manejar»', async () => {
    const sinManejar: unknown[] = [];
    const escucha = (e: unknown) => sinManejar.push(e);
    process.on('unhandledRejection', escucha);
    try {
      registrarSinFallar({ registrar: () => Promise.reject(new Error('revienta después')) }, CAMBIO);
      await new Promise((r) => setImmediate(r));
      await new Promise((r) => setImmediate(r));
      expect(sinManejar).toEqual([]);
    } finally {
      process.off('unhandledRejection', escucha);
    }
  });

  it('acepta un historial que contesta sin promesa', () => {
    expect(() => registrarSinFallar({ registrar: () => 1 }, CAMBIO)).not.toThrow();
    expect(() => registrarSinFallar({ registrar: () => undefined }, CAMBIO)).not.toThrow();
  });
});

describe('títulos del historial de viáticos y gastos', () => {
  const titulo = (tipo: 'Viatico' | 'Expense', campo: string, despues: string) =>
    tituloDeEntrada(
      tipo,
      { clase: 'cambio', origen: 'web', autor: { id: 1 } },
      [{ campo, def: TIPOS_REGISTRO[tipo].campos[campo], crudoDespues: despues }],
    );

  it('un viático se autoriza, se rechaza o se paga', () => {
    expect(titulo('Viatico', 'estatus', 'Aprobado')).toBe('lo aprobó');
    expect(titulo('Viatico', 'estatus', 'Rechazado')).toBe('lo rechazó');
    expect(titulo('Viatico', 'estatus', 'Pagado')).toBe('lo pagó');
    expect(titulo('Viatico', 'estatus', 'Pendiente')).toBe('cambió el estado');
  });

  it('un gasto igual, con su campo «estado del pago»', () => {
    expect(titulo('Expense', 'estatusPago', 'Aprobado')).toBe('lo aprobó');
    expect(titulo('Expense', 'estatusPago', 'Rechazado')).toBe('lo rechazó');
    expect(titulo('Expense', 'estatusPago', 'Pagado')).toBe('lo pagó');
    expect(titulo('Expense', 'categoria', 'Servicios')).toBe('cambió la categoría');
  });

  it('los demás cambios dicen qué cambió, y el monto se llama por su nombre', () => {
    expect(titulo('Viatico', 'montoComprobado', '950')).toBe('cambió el monto comprobado');
    expect(titulo('Viatico', 'approvalStep', '1')).toBe('cambió el paso de aprobación');
    expect(titulo('Expense', 'montoSolicitado', '5200')).toBe('cambió el monto solicitado');
  });
});
