import express from 'express';
import * as fs from 'node:fs';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { AlmacenS3, configDelAlmacen, firmar } from '../common/almacen/almacen-s3';
import { VideosChatService } from './videos-chat.service';

const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.from('0123456789')]);
const CFG = { endpoint: 's3.us-east-005.backblazeb2.com', region: 'us-east-005', bucket: 'prueba', llaveId: 'id', llave: 'secreta' };

/** Un Backblaze de mentiras: guarda en memoria y entiende `Range`. */
function almacenFalso() {
  const guardado = new Map<string, Buffer>();
  let caido = false;
  const pedir = (async (url: string, init: RequestInit) => {
    if (caido) return new Response(null, { status: 503 });
    const clave = new URL(url).pathname;
    if (init.method === 'PUT') {
      guardado.set(clave, Buffer.from(init.body as Buffer));
      return new Response(null, { status: 200 });
    }
    const b = guardado.get(clave);
    if (!b) return new Response(null, { status: 404 });
    if (init.method === 'HEAD') return new Response(null, { status: 200, headers: { 'content-length': String(b.length) } });
    const rango = /bytes=(\d+)-(\d+)/.exec((init.headers as Record<string, string>).range ?? '');
    if (!rango) return new Response(new Uint8Array(b), { status: 200, headers: { 'content-length': String(b.length) } });
    const trozo = b.subarray(Number(rango[1]), Number(rango[2]) + 1);
    return new Response(new Uint8Array(trozo), { status: 206, headers: { 'content-length': String(trozo.length), 'content-range': `bytes ${rango[1]}-${rango[2]}/${b.length}` } });
  }) as unknown as typeof fetch;
  return { guardado, pedir, caer: (v: boolean) => (caido = v) };
}

describe('videos del chat', () => {
  let raiz: string;
  let servidor: http.Server | null = null;
  const antes = process.env.UPLOADS_ROOT;
  beforeEach(() => {
    raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'nx-videos-'));
    process.env.UPLOADS_ROOT = raiz;
  });
  afterEach(async () => {
    await new Promise<void>((r) => (servidor ? servidor.close(() => r()) : r()));
    servidor = null;
    if (antes == null) delete process.env.UPLOADS_ROOT;
    else process.env.UPLOADS_ROOT = antes;
    fs.rmSync(raiz, { recursive: true, force: true });
  });

  const armar = (pedir?: typeof fetch) => {
    const s = new VideosChatService();
    (s as any).almacen = pedir ? new AlmacenS3(CFG, pedir) : null;
    (s as any).logger = { warn: jest.fn(), debug: jest.fn(), error: jest.fn(), log: jest.fn() };
    return s;
  };
  const enDisco = () => fs.readdirSync(path.join(raiz, 'chat', 'videos'));
  const abrir = async (s: VideosChatService) => {
    const app = express();
    app.use('/uploads/chat/videos', (req, res, next) => void s.entregar(req.path.replace(/^\/+/, ''), req, res).catch(next));
    servidor = app.listen(0, '127.0.0.1');
    await new Promise((r) => servidor!.once('listening', r));
    return `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  };

  it('sin Backblaze el video se queda en el servidor y se puede adelantar', async () => {
    const s = armar();
    const v = await s.guardar({ buffer: MP4, size: MP4.length });
    expect(v).toMatchObject({ nombre: 'mensaje-de-video.mp4', mime: 'video/mp4' });
    const base = await abrir(s);
    const r = await fetch(base + v.url, { headers: { range: 'bytes=4-7' } });
    expect([r.status, r.headers.get('content-type'), await r.text()]).toEqual([206, 'video/mp4', 'ftyp']);
    expect((await fetch(`${base}/uploads/chat/videos/no-existe.mp4`)).status).toBe(404);
  });

  it('con Backblaze: pasa allá, se borra de aquí y se ve por la misma dirección', async () => {
    const b2 = almacenFalso();
    b2.caer(true);
    const s = armar(b2.pedir);
    const v = await s.guardar({ buffer: MP4, size: MP4.length });
    await s.moverPendientes();
    expect(enDisco()).toHaveLength(1);
    b2.caer(false);
    await s.moverPendientes();
    expect(enDisco()).toHaveLength(0);
    expect([...b2.guardado.keys()]).toEqual([`/prueba/chat/videos/${v.url.split('/').pop()}`]);

    const base = await abrir(s);
    const entero = await fetch(base + v.url);
    expect([entero.status, entero.headers.get('content-type')]).toEqual([200, 'video/mp4']);
    expect(Buffer.from(await entero.arrayBuffer()).equals(MP4)).toBe(true);
    const trozo = await fetch(base + v.url, { headers: { range: 'bytes=4-7' } });
    expect([trozo.status, trozo.headers.get('content-range'), await trozo.text()]).toEqual([206, `bytes 4-7/${MP4.length}`, 'ftyp']);
    b2.caer(true);
    expect((await fetch(base + v.url)).status).toBe(502);
  });

  it('no acepta algo que no es video ni uno de más de 20 MB', async () => {
    const s = armar();
    await expect(s.guardar({ buffer: Buffer.from('<html></html>........'), size: 21 })).rejects.toThrow(/no es un video/);
    await expect(s.guardar({ buffer: MP4, size: 21 * 1024 * 1024 })).rejects.toThrow(/20 MB/);
  });

  it('la configuración pide todos los datos y saca la región de la dirección', () => {
    const env = { V_ENDPOINT: 'https://s3.us-east-005.backblazeb2.com/', V_BUCKET: 'b', V_KEY_ID: 'i', V_KEY: 'k' } as NodeJS.ProcessEnv;
    expect(configDelAlmacen(env, 'V')).toMatchObject({ endpoint: 's3.us-east-005.backblazeb2.com', region: 'us-east-005' });
    expect(configDelAlmacen({ ...env, V_KEY: '' }, 'V')).toBeNull();
  });

  it('firma como el ejemplo público de AWS (GET con Range)', () => {
    const { headers } = firmar(
      { endpoint: 'examplebucket.s3.amazonaws.com', region: 'us-east-1', bucket: '', llaveId: 'AKIAIOSFODNN7EXAMPLE', llave: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' },
      { metodo: 'GET', clave: 'test.txt', cabeceras: { range: 'bytes=0-9' } },
      new Date('2013-05-24T00:00:00.000Z'),
    );
    expect(headers['x-amz-date']).toBe('20130524T000000Z');
    expect(headers.authorization).toMatch(/SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/);
    expect(headers).not.toHaveProperty('host');
  });
});
