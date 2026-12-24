import { mkdtempSync, readFileSync, readdirSync } from 'fs';
import { tmpdir } from 'os';
import * as path from 'path';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { ArchivosRhService } from './archivos-rh.service.js';

const servicio = (roleKey = 'rh') =>
  new ArchivosRhService({ user: { findFirst: jest.fn(async () => ({ id: 2, roleKey, isActive: true })) } } as any);
const foto = () => sharp({ create: { width: 300, height: 400, channels: 3, background: '#335577' } }).png().toBuffer();

describe('Archivos de Recursos Humanos', () => {
  let dir: string;
  const previo = process.env.UPLOADS_ROOT;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'rh-'));
    process.env.UPLOADS_ROOT = dir;
  });
  afterAll(() => {
    if (previo === undefined) delete process.env.UPLOADS_ROOT;
    else process.env.UPLOADS_ROOT = previo;
  });

  it('la foto de la hoja firmada queda en un PDF de una página', async () => {
    const r = await servicio().subir({ id: 2 }, 7, { buffer: await foto() }, true);
    expect(r.url).toMatch(/^\/uploads\/user-docs\/rh-[0-9a-f-]{36}\.pdf$/);
    const pdf = await PDFDocument.load(readFileSync(path.join(dir, 'user-docs', path.basename(r.url))));
    expect(pdf.getPageCount()).toBe(1);
  });
  it('la evidencia sigue siendo foto y un PDF se guarda tal cual', async () => {
    expect((await servicio().subir({ id: 2 }, 7, { buffer: await foto() }, false)).url).toMatch(/\.jpg$/);
    const pdf = Buffer.from('%PDF-1.4\n%%EOF');
    const r = await servicio().subir({ id: 2 }, 7, { buffer: pdf }, false);
    expect(readFileSync(path.join(dir, 'user-docs', path.basename(r.url)))).toEqual(pdf);
  });
  it('no guarda lo que no es foto ni PDF, ni sin archivo, ni de quien no es RH', async () => {
    await expect(servicio().subir({ id: 2 }, 7, { buffer: Buffer.from('<html>') }, false)).rejects.toThrow('no se pudo leer');
    await expect(servicio().subir({ id: 2 }, 7, undefined, true)).rejects.toThrow('Elige la foto');
    await expect(servicio('ing_campo').subir({ id: 2 }, 7, { buffer: await foto() }, true)).rejects.toThrow('Solo RH');
    expect(readdirSync(dir)).toEqual([]);
  });
});
