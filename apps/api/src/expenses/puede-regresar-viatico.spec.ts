import { PLATFORM_OWNER_EMAIL } from '../common/platform-accounts.js';
import { puedeRegresarGasto, puedeRegresarViatico } from './autorizacion-gasto.js';

const conta = { id: 5, email: 'conta@x.mx', permissions: ['contabilidad.manage'] };
const tecnico = { id: 9, email: 'tec@x.mx', permissions: ['viatics.create'] };
const dueno = { id: 1, email: PLATFORM_OWNER_EMAIL, isSuperAdmin: true, permissions: [] };
const v = (estatus: string, extra: Record<string, unknown> = {}) => ({ estatus, usuarioId: 20, asignadoPorId: null, montoSolicitado: 800, ...extra });

describe('puedeRegresarViatico (botón «Regresar» en web y apps)', () => {
  it('contabilidad regresa un aprobado o un rechazado de otra persona', () => {
    expect(puedeRegresarViatico(v('Aprobado'), conta, 0)).toEqual({ regresar: true, reabrirPago: false, motivo: null });
    expect(puedeRegresarViatico(v('Rechazado'), conta, 0).regresar).toBe(true);
  });

  it('quien no administra viáticos ni contabilidad no lo ve', () => {
    const r = puedeRegresarViatico(v('Aprobado'), tecnico, 0);
    expect(r.regresar).toBe(false);
    expect(r.motivo).toMatch(/permiso/);
  });

  it('nadie regresa lo suyo, salvo dirección', () => {
    expect(puedeRegresarViatico(v('Aprobado', { usuarioId: 5 }), conta, 0).regresar).toBe(false);
    expect(puedeRegresarViatico(v('Aprobado', { usuarioId: 1 }), dueno, 0).regresar).toBe(true);
  });

  it('lo pagado solo lo reabre el dueño', () => {
    expect(puedeRegresarViatico(v('Pagado'), conta, 0).regresar).toBe(false);
    expect(puedeRegresarViatico(v('Pagado'), dueno, 0)).toEqual({ regresar: true, reabrirPago: true, motivo: null });
  });

  it('con comprobantes cargados solo se regresa un rechazado', () => {
    expect(puedeRegresarViatico(v('Aprobado'), conta, 2).regresar).toBe(false);
    expect(puedeRegresarViatico(v('Rechazado'), conta, 2).regresar).toBe(true);
  });

  it('pendiente o cancelado no se regresa', () => {
    expect(puedeRegresarViatico(v('Pendiente'), dueno, 0).regresar).toBe(false);
  });
});

describe('puedeRegresarGasto (botón «Regresar» de gastos en apps)', () => {
  const g = (estatusPago: string, extra: Record<string, unknown> = {}) => ({ estatusPago, usuarioId: 20, createdById: 21, montoSolicitado: 900, ...extra });
  const coordinador = { id: 7, email: 'coord@x.mx', permissions: ['viatics.manage'] };

  it('contabilidad regresa un autorizado; quien solo administra viáticos no', () => {
    expect(puedeRegresarGasto(g('Aprobado'), conta).regresar).toBe(true);
    expect(puedeRegresarGasto(g('Aprobado'), coordinador).regresar).toBe(false);
  });

  it('nadie regresa lo que registró; lo pagado solo el dueño', () => {
    expect(puedeRegresarGasto(g('Rechazado', { createdById: 5 }), conta).regresar).toBe(false);
    expect(puedeRegresarGasto(g('Pagado'), conta).regresar).toBe(false);
    expect(puedeRegresarGasto(g('Pagado'), dueno)).toEqual({ regresar: true, reabrirPago: true, motivo: null });
  });

  it('un gasto no administrativo no se regresa', () => {
    expect(puedeRegresarGasto(g('Aprobado', { isAdministrative: false }), conta).regresar).toBe(false);
  });
});
