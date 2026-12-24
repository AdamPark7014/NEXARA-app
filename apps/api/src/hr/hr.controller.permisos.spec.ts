import { describe, expect, it, jest } from '@jest/globals';
import { HrController } from './hr.controller.js';

/** Los botones de «Permisos» salen de la misma regla que revisa la decisión (`puedeConAusenciaDe`). */
describe('HrController.listLeaves: quién decide cada permiso', () => {
  const filas = [
    { id: 1, userId: 10, status: 'PENDING' },
    { id: 2, userId: 7, status: 'PENDING' },
    { id: 3, userId: 10, status: 'APPROVED' },
    { id: 4, userId: 10, status: 'CANCELLED' },
  ];
  const abrir = (respuesta: unknown, user: Record<string, unknown>) =>
    new HrController({ listLeaves: jest.fn(async () => respuesta) } as never).listLeaves({} as never, { permissions: ['hr.view'], ...user }, 2);
  const resumen = (r: any[]) => r.map((l) => [l.id, l.puedeDecidir, l.puedeRegresar]);

  it('Recursos Humanos decide y regresa los de los demás, nunca el suyo', async () => {
    const r = (await abrir(filas, { id: 7, roleKey: 'rh' })) as any[];
    expect(resumen(r)).toEqual([[1, true, false], [2, false, false], [3, false, true], [4, false, false]]);
  });

  it('dirección decide cualquiera, también con la lista por páginas', async () => {
    const r = (await abrir({ data: filas, meta: { total: 4 } }, { id: 7, roleKey: 'ceo' })) as any;
    expect(resumen(r.data)).toEqual([[1, true, false], [2, true, false], [3, false, true], [4, false, false]]);
    expect(r.meta).toEqual({ total: 4 });
  });

  it('quien solo consulta no ve botones', async () => {
    const r = (await abrir(filas, { id: 7, roleKey: 'coord_admin' })) as any[];
    expect(r.every((l) => !l.puedeDecidir && !l.puedeRegresar)).toBe(true);
  });
});
