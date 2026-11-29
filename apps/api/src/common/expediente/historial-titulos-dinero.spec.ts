import type { ClaveTipo } from '../registros/tipos-registro';
import { TIPOS_REGISTRO } from '../registros/tipos-registro';
import { leerFilaExpediente } from './expediente';
import { armarEntrada, tituloDeEntrada } from './historial-contrato';

/**
 * El título de un viático o un gasto que se autoriza, se rechaza o se paga. Al autorizar un viático se mueven juntos el
 * estado, el paso de aprobación y el monto aprobado: el título dice «lo aprobó» y no «cambió tres datos». Y dice lo
 * mismo a quien ve los montos y a quien no.
 */
type Cambios = Record<string, { antes: unknown; despues: unknown }>;

const NOMBRES = { persona: new Map<number, string>(), proyecto: new Map<number, string>(), cliente: new Map<number, string>() };

function entrada(tipo: ClaveTipo, cambios: Cambios, extra: { origen?: string; autor?: { id: number; nombre: string } | null } = {}) {
  const e = leerFilaExpediente({
    id: 1,
    createdAt: new Date('2026-11-29T20:00:00.000Z'),
    entityType: tipo,
    entityId: 50,
    changes: { v: 1, clase: 'cambio', origen: extra.origen ?? 'web', campos: cambios },
    user: extra.autor === undefined ? { id: 8, nombre: 'Luis García' } : extra.autor,
  });
  if (!e) throw new Error('la fila de prueba no es válida');
  return e;
}

/** El título tal como lo arma el contrato para quien consulta (con o sin montos). */
const titulo = (tipo: ClaveTipo, cambios: Cambios, verMontos = true, extra: Parameters<typeof entrada>[2] = {}) =>
  armarEntrada(entrada(tipo, cambios, extra), { tipo, nombres: NOMBRES, verMontos })?.titulo;

const AUTORIZAR_ULTIMO_PASO: Cambios = {
  estatus: { antes: 'Pendiente', despues: 'Aprobado' },
  approvalStep: { antes: 2, despues: 3 },
  montoAprobado: { antes: null, despues: 1200 },
};

describe('viático autorizado: el verbo del estado se queda con sus acompañantes', () => {
  it('estado + paso + monto aprobado dice «lo aprobó», con o sin ver los montos', () => {
    expect(titulo('Viatico', AUTORIZAR_ULTIMO_PASO, true)).toBe('lo aprobó');
    expect(titulo('Viatico', AUTORIZAR_ULTIMO_PASO, false)).toBe('lo aprobó');
  });

  it('lo que aprueba el flujo (estado + monto aprobado) también dice «lo aprobó»', () => {
    const delFlujo: Cambios = { estatus: { antes: 'Pendiente', despues: 'Aprobado' }, montoAprobado: { antes: null, despues: 1200 } };
    expect(titulo('Viatico', delFlujo, true)).toBe('lo aprobó');
    expect(titulo('Viatico', delFlujo, false)).toBe('lo aprobó');
  });

  it('rechazar y pagar siguen diciendo «lo rechazó» y «lo pagó»', () => {
    expect(titulo('Viatico', { estatus: { antes: 'Pendiente', despues: 'Rechazado' } })).toBe('lo rechazó');
    expect(titulo('Viatico', { estatus: { antes: 'Aprobado', despues: 'Pagado' } })).toBe('lo pagó');
    expect(titulo('Expense', { estatusPago: { antes: 'Pendiente', despues: 'Aprobado' } })).toBe('lo aprobó');
    expect(titulo('Expense', { estatusPago: { antes: 'Aprobado', despues: 'Pagado' } })).toBe('lo pagó');
  });

  it('los acompañantes del campo de estado solo cuentan juntos con el estado', () => {
    // Sin estado, el paso y el monto aprobado son dos datos.
    expect(titulo('Viatico', { approvalStep: { antes: 0, despues: 1 }, montoAprobado: { antes: null, despues: 900 } })).toBe('cambió dos datos');
    // Un paso intermedio: solo el paso.
    expect(titulo('Viatico', { approvalStep: { antes: 0, despues: 1 } })).toBe('cambió el paso de aprobación');
  });

  it('si junto con el estado cambió otra cosa (el monto pedido, la persona), son varios datos y no «lo aprobó»', () => {
    expect(titulo('Viatico', { ...AUTORIZAR_ULTIMO_PASO, montoSolicitado: { antes: 1000, despues: 1200 } }, true)).toBe('cambió cuatro datos');
    expect(
      titulo('Viatico', { estatus: { antes: 'Pendiente', despues: 'Aprobado' }, usuarioId: { antes: 3, despues: 5 } }),
    ).toBe('cambió dos datos');
  });

  it('un estado sin verbo conocido, con sus acompañantes, sigue siendo «cambió dos datos»', () => {
    expect(titulo('Viatico', { estatus: { antes: 'Aprobado', despues: 'Pendiente' }, approvalStep: { antes: 3, despues: 0 } })).toBe('cambió dos datos');
  });

  it('una regla o la IA sin autor sigue diciendo «lo cambió solo»', () => {
    expect(titulo('Viatico', AUTORIZAR_ULTIMO_PASO, true, { origen: 'regla', autor: null })).toBe('lo cambió solo');
  });

  it('lo aprobado por el flujo (origen sistema, sin autor) dice «lo aprobó», no «lo cambió solo»', () => {
    expect(titulo('Viatico', { estatus: { antes: 'Pendiente', despues: 'Aprobado' }, montoAprobado: { antes: null, despues: 1200 } }, true, { origen: 'sistema', autor: null })).toBe('lo aprobó');
  });
});

describe('el cambio solo alcanza a viáticos', () => {
  it('en el resto de los tipos un estado con otro dato sigue diciendo «cambió dos datos»', () => {
    const conAcompanante = (campoEstado: string, valor: unknown, otro: string): Cambios => ({
      [campoEstado]: { antes: 'x', despues: valor },
      [otro]: { antes: 1, despues: 2 },
    });
    expect(titulo('Activity', conAcompanante('estatus', 'En Proceso', 'tiempoEstimadoMin'))).toBe('cambió dos datos');
    expect(titulo('Expense', conAcompanante('estatusPago', 'Aprobado', 'montoSolicitado'))).toBe('cambió dos datos');
    // Un gasto aprobado con un «paso de aprobación» no existe, pero si llegara, no se toma como acompañante.
    expect(titulo('Expense', { estatusPago: { antes: 'Pendiente', despues: 'Aprobado' }, approvalStep: { antes: 0, despues: 1 } })).toBe('cambió dos datos');
  });

  it('tituloDeEntrada recibe los campos tal como los arma el contrato y no necesita la entrada completa', () => {
    const def = TIPOS_REGISTRO.Viatico.campos;
    const campos = [
      { campo: 'estatus', def: def['estatus'], crudoDespues: 'Aprobado' },
      { campo: 'approvalStep', def: def['approvalStep'], crudoDespues: 3 },
    ];
    expect(tituloDeEntrada('Viatico', { clase: 'cambio', origen: 'web', autor: { id: 1 } }, campos)).toBe('lo aprobó');
  });
});
