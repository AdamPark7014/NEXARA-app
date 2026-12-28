import { claseDeAdjunto, filtroCompartido, linksDelMensaje } from './compartido.js';

describe('lo compartido en una conversación', () => {
  it('separa fotos, videos y archivos', () => {
    expect(claseDeAdjunto('tablero.JPG', '/uploads/chat/a.jpg')).toBe('foto');
    expect(claseDeAdjunto(null, '/uploads/chat/a.mp4')).toBe('video');
    expect(claseDeAdjunto('plano.dwg', '/uploads/chat/x')).toBe('archivo');
    expect(claseDeAdjunto('x.pdf', null)).toBeNull();
  });

  it('una nota de voz no sale ni en fotos ni en archivos, tampoco la que graba el navegador (.webm)', () => {
    const fotos = JSON.stringify(filtroCompartido('fotos'));
    const archivos = JSON.stringify(filtroCompartido('archivos'));
    for (const ext of ['.webm', '.m4a', '.caf', '.3gp']) {
      expect(fotos).not.toContain(ext);
      expect(archivos).toContain(ext);
    }
  });

  it('saca las ligas del sistema con su nombre y las direcciones sueltas, sin repetir ni contar menciones', () => {
    const body = '[@Luis](user:3) mira [OP-001](/erp/quotes/8) y https://www.nexara.com.mx/catalogo. Otra vez https://www.nexara.com.mx/catalogo';
    expect(linksDelMensaje(body)).toEqual([
      { texto: 'OP-001', href: '/erp/quotes/8' },
      { texto: 'nexara.com.mx/catalogo', href: 'https://www.nexara.com.mx/catalogo' },
    ]);
  });
});
