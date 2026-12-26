import { adjuntoDeChat, esCarpetaDelChat, portalProyectosPuedeVerAdjunto, portalServicioPuedeVerAdjunto } from './uploads-chat-portal';

const CLIENTE = { tipo: 'cliente', companyId: 1, clienteId: 7 };

describe('adjuntos del chat en los portales', () => {
  const buscar = jest.fn();
  beforeEach(() => buscar.mockReset().mockResolvedValue({ channel: { slug: 'proyecto-12' } }));

  it('solo reconoce un archivo directo de la carpeta del chat', () => {
    expect(adjuntoDeChat('/chat/1-ab-plano.pdf?x=1')).toBe('/uploads/chat/1-ab-plano.pdf');
    for (const mala of ['/chat/../cvs/x.pdf', '/chat/%2e%2e/x', '/chat/a%2Fb.pdf', '/chat/', '/user-docs/x.pdf', '/chat/%zz']) {
      expect(adjuntoDeChat(mala)).toBeNull();
    }
  });

  it('la carpeta del chat se reconoce escrita de cualquier forma', () => {
    for (const r of ['/chat/a.pdf', '//chat/a.pdf', '/CHAT/a.pdf', '/%63hat/a.pdf', '/./chat/a.pdf', '/x/../chat/a.pdf', '/%zz']) {
      expect(esCarpetaDelChat(r)).toBe(true);
    }
    expect(esCarpetaDelChat('/servicio-evidencias/chat.jpg')).toBe(false);
  });

  it('el cliente abre lo de los carriles que ve, en su sala y su empresa', async () => {
    expect(await portalServicioPuedeVerAdjunto('/chat/a.pdf', CLIENTE, buscar)).toBe(true);
    expect(buscar).toHaveBeenCalledWith({
      attachmentUrl: '/uploads/chat/a.pdf',
      deletedAt: null,
      companyId: 1,
      audiencia: { externa: true },
      channel: { slug: 'servicio-7' },
    });
  });

  it('la sucursal solo lo de su hilo', async () => {
    await portalServicioPuedeVerAdjunto('/chat/a.pdf', { ...CLIENTE, tipo: 'sucursal', sucursalId: 3 }, buscar);
    expect(buscar).toHaveBeenCalledWith(expect.objectContaining({ audiencia: { externa: true, clave: 'sucursal:3' } }));
  });

  it('sin mensaje que lo lleve, sin datos o sin sucursal, no abre', async () => {
    expect(await portalServicioPuedeVerAdjunto('/chat/a.pdf', { ...CLIENTE, tipo: 'sucursal' }, buscar)).toBe(false);
    expect(await portalServicioPuedeVerAdjunto('/chat/a.pdf', { ...CLIENTE, tipo: 'otro' }, buscar)).toBe(false);
    expect(await portalServicioPuedeVerAdjunto('/chat/a.pdf', { tipo: 'cliente', companyId: 1 }, buscar)).toBe(false);
    expect(buscar).not.toHaveBeenCalled();
    buscar.mockResolvedValue(null);
    expect(await portalServicioPuedeVerAdjunto('/chat/a.pdf', CLIENTE, buscar)).toBe(false);
  });

  it('el portal de proyectos solo abre los de un proyecto de ese cliente', async () => {
    const suyo = jest.fn(async (proyecto: number, cliente: number) => proyecto === 12 && cliente === 4);
    expect(await portalProyectosPuedeVerAdjunto('/chat/a.pdf', 4, buscar, suyo)).toBe(true);
    expect(await portalProyectosPuedeVerAdjunto('/chat/a.pdf', 5, buscar, suyo)).toBe(false);
    expect(await portalProyectosPuedeVerAdjunto('/chat/a.pdf', undefined, buscar, suyo)).toBe(false);
    buscar.mockResolvedValue(null);
    expect(await portalProyectosPuedeVerAdjunto('/chat/a.pdf', 4, buscar, suyo)).toBe(false);
  });
});
