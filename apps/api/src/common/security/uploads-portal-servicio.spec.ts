import { esTokenDelPortalServicio, portalServicioPuedeVer } from './uploads-portal-servicio';

describe('fotos del portal de servicio en /uploads', () => {
  const buscar = jest.fn();
  beforeEach(() => buscar.mockReset().mockResolvedValue({ id: 1 }));

  it('reconoce el token del portal', () => {
    expect(esTokenDelPortalServicio({ aud: 'nexara-servicio-portal' })).toBe(true);
    expect(esTokenDelPortalServicio({ aud: ['x', 'nexara-servicio-portal'] })).toBe(true);
    expect(esTokenDelPortalServicio({})).toBe(false);
  });

  it('el cliente ve la foto de su ticket', async () => {
    const ok = await portalServicioPuedeVer('/servicio-evidencias/a.jpg', { tipo: 'cliente', companyId: 1, clienteId: 7 }, buscar);
    expect(ok).toBe(true);
    expect(buscar).toHaveBeenCalledWith({ url: '/uploads/servicio-evidencias/a.jpg', companyId: 1, ticket: { clienteId: 7 } });
  });

  it('la sucursal solo ve las de su sucursal', async () => {
    await portalServicioPuedeVer('/servicio-evidencias/a.jpg', { tipo: 'sucursal', companyId: 1, clienteId: 7, sucursalId: 3 }, buscar);
    expect(buscar).toHaveBeenCalledWith(expect.objectContaining({ ticket: { clienteId: 7, sucursalId: 3 } }));
  });

  it('nada fuera de servicio-evidencias ni de otro cliente', async () => {
    expect(await portalServicioPuedeVer('/user-docs/x.pdf', { tipo: 'cliente', companyId: 1, clienteId: 7 }, buscar)).toBe(false);
    expect(await portalServicioPuedeVer('/servicio-evidencias/../cvs/x.pdf', { tipo: 'cliente', companyId: 1, clienteId: 7 }, buscar)).toBe(false);
    buscar.mockResolvedValue(null);
    expect(await portalServicioPuedeVer('/servicio-evidencias/b.jpg', { tipo: 'cliente', companyId: 1, clienteId: 8 }, buscar)).toBe(false);
  });
});
