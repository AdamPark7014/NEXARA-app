import { PERMISSIONS } from '../common/permissions.js';
import { TraspasoCotizacionesController } from './traspaso-cotizaciones.controller.js';

describe('TraspasoCotizacionesController', () => {
  const svc = { abiertas: jest.fn().mockResolvedValue({ cotizaciones: [] }), pasar: jest.fn().mockResolvedValue({ pasadas: 3 }) };
  const ctrl = new TraspasoCotizacionesController(svc as any);

  it('solo quien administra usuarios ve y pasa las cotizaciones de otra persona', () => {
    for (const handler of [ctrl.abiertas, ctrl.pasar]) {
      expect(Reflect.getMetadata('rbac', handler)).toEqual({ permissions: [PERMISSIONS.USERS_MANAGE] });
    }
  });

  it('pide las abiertas en la empresa activa', async () => {
    await ctrl.abiertas(5, 2);
    expect(svc.abiertas).toHaveBeenCalledWith(5, 2);
  });

  it('pasa las abiertas a quien se eligió, con quién lo hizo', async () => {
    await expect(ctrl.pasar({ id: 1, nombre: 'Christian' }, 5, { aUserId: 9 }, 2)).resolves.toEqual({ pasadas: 3 });
    expect(svc.pasar).toHaveBeenCalledWith(5, 9, { id: 1, nombre: 'Christian' }, 2);
  });

  it('sin empresa activa no hace nada', async () => {
    await expect(ctrl.abiertas(5, null)).rejects.toThrow('No se pudo determinar la empresa activa.');
  });
});
