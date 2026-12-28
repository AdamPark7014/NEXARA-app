import { claseDeAdjunto, filtroCompartido } from './compartido.js';
import { archivoDeVideo, cuadroEnPixeles, esSticker, etiquetaDeMedio, extensionDeVideo, leerRecorte, sinNombreDeMedio } from './medios-chat.js';
import { duracionParaGuardar } from './nota-de-voz.js';

const V = '/uploads/chat/videos/1-ab.webm';
const S = '/uploads/chat/stickers/1-ab.webp';

describe('mensajes de video y stickers', () => {
  it('los reconoce por su carpeta, y nunca una ruta que se salga de ella', () => {
    expect([etiquetaDeMedio(V), etiquetaDeMedio(S), etiquetaDeMedio('/uploads/chat/1-ab-foto.webp'), etiquetaDeMedio(null)]).toEqual(['Mensaje de video', 'Sticker', null, null]);
    for (const mala of ['/uploads/chat/videos/../secreto.mp4', '/uploads/chat/videos/a/b.mp4', '/uploads/chat/videos/.oculto.mp4', 'https://otro.mx/uploads/chat/videos/a.mp4', '/uploads/chat/videos/a%2f..mp4']) {
      expect(archivoDeVideo(mala)).toBeNull();
    }
    expect(esSticker('/uploads/chat/videos/a.webp')).toBe(false);
  });

  it('el tipo sale del contenido, no del nombre', () => {
    const mp4 = (marca: string) => Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from(`ftyp${marca}`), Buffer.alloc(8)]);
    expect(extensionDeVideo(mp4('isom'))).toBe('.mp4');
    expect(extensionDeVideo(mp4('qt  '))).toBe('.mov');
    expect(extensionDeVideo(Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(12)]))).toBe('.webm');
    expect(extensionDeVideo(Buffer.from('<html><script>alert(1)</script>'))).toBeNull();
    expect(extensionDeVideo(Buffer.alloc(3))).toBeNull();
  });

  it('en la lista se lee lo que es, también con el autor delante', () => {
    expect(sinNombreDeMedio('Mariana: Archivo: mensaje-de-video.webm')).toBe('Mariana: Mensaje de video');
    expect(sinNombreDeMedio('Archivo: sticker.webp')).toBe('Sticker');
    expect(sinNombreDeMedio('Archivo: plano.webp')).toBe('Archivo: plano.webp');
  });

  it('guarda la duración del mensaje de video, no la de un sticker', () => {
    expect(duracionParaGuardar(9000, { attachmentUrl: V, attachmentName: 'mensaje-de-video.webm' })).toBe(9000);
    expect(duracionParaGuardar(9000, { attachmentUrl: S, attachmentName: 'sticker.webp' })).toBeNull();
  });

  it('en lo compartido el video sale con las fotos y el sticker en ningún lado', () => {
    expect(claseDeAdjunto('mensaje-de-video.webm', V)).toBe('video');
    expect(claseDeAdjunto('sticker.webp', S)).toBeNull();
    expect(filtroCompartido('fotos')).toMatchObject({ NOT: { attachmentUrl: { startsWith: '/uploads/chat/stickers/' } } });
  });

  it('el recorte siempre cae dentro de la foto', () => {
    expect(leerRecorte({})).toEqual({ x: 0.5, y: 0.5, lado: 1, forma: 'cuadro' });
    expect(leerRecorte({ x: '0', y: '1', lado: '0.5', forma: 'circulo' })).toEqual({ x: 0, y: 1, lado: 0.5, forma: 'circulo' });
    for (const malo of [{ x: 'hola' }, { x: 2 }, { lado: 0 }, { forma: 'estrella' }]) expect(leerRecorte(malo)).toBeNull();
    expect(cuadroEnPixeles({ x: 0, y: 1, lado: 0.5, forma: 'cuadro' }, 1000, 600)).toEqual({ left: 0, top: 300, width: 300, height: 300 });
    expect(cuadroEnPixeles({ x: 0.5, y: 0.5, lado: 1, forma: 'cuadro' }, 1000, 600)).toEqual({ left: 200, top: 0, width: 600, height: 600 });
  });
});
