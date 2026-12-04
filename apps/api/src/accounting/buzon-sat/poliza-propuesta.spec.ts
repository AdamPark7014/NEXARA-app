import { proponerPolizaRecibido, renglonesConCuenta } from './poliza-propuesta';
import { CUENTAS } from '../mesa-contable/polizas-mesa';

describe('proponerPolizaRecibido', () => {
  it('usa historial con confianza alta', () => {
    const p = proponerPolizaRecibido({
      total: 116, iva: 16, cuentaGastoCodigo: '601.02', cuentaDesdeHistorial: true,
    });
    expect(p.confianza).toBe('alta');
    expect(p.cuentaGastoCodigo).toBe('601.02');
    expect(p.renglones.some((r) => r.codigo === CUENTAS.proveedores && r.haber > 0)).toBe(true);
  });
  it('sin historial usa gastos admin', () => {
    const p = proponerPolizaRecibido({ total: 116, iva: 16 });
    expect(p.cuentaGastoCodigo).toBe(CUENTAS.gastosAdministracion);
    expect(p.confianza).toBe('baja');
  });
});
describe('renglonesConCuenta (FIN-03)', () => {
  const renglones = [
    { codigo: '601.01', debe: 100, haber: 0, etiqueta: 'Gasto / costo' },
    { codigo: '119.01', debe: 16, haber: 0, etiqueta: 'IVA acreditable' },
    { codigo: '201.01', debe: 0, haber: 116, etiqueta: 'Proveedor por pagar' },
  ];
  it('cambia solo el cargo de gasto a la cuenta nueva', () => {
    const r = renglonesConCuenta(renglones, '601.01', '601.84');
    expect(r.map((x) => x.codigo)).toEqual(['601.84', '119.01', '201.01']);
    expect(r[0].debe).toBe(100);
  });
  it('sin cuenta nueva o la misma deja todo igual', () => {
    expect(renglonesConCuenta(renglones, '601.01', '')).toBe(renglones);
    expect(renglonesConCuenta(renglones, '601.01', '601.01')).toBe(renglones);
  });
});
