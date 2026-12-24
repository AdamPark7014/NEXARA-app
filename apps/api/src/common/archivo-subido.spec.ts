import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { miniaturaDe, rutaDeArchivoSubido } from './archivo-subido.js';

describe('archivos subidos', () => {
  const antes = process.env.UPLOADS_ROOT;
  let raiz: string;
  beforeAll(() => {
    raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'subidas-'));
    fs.mkdirSync(path.join(raiz, 'activities'));
    fs.writeFileSync(path.join(raiz, 'activities', 'foto 1.jpg'), 'x');
    process.env.UPLOADS_ROOT = raiz;
  });
  afterAll(() => {
    if (antes === undefined) delete process.env.UPLOADS_ROOT;
    else process.env.UPLOADS_ROOT = antes;
    fs.rmSync(raiz, { recursive: true, force: true });
  });

  it.each(['/uploads/activities/foto 1.jpg', '/api/uploads/activities/foto%201.jpg', 'activities/foto 1.jpg', 'https://app.example.test/uploads/activities/foto%201.jpg?v=2'])('encuentra %s', (url) => {
    expect(rutaDeArchivoSubido(url)).toBe(path.join(raiz, 'activities', 'foto 1.jpg'));
  });

  it.each(['', null, '/uploads/activities/no-esta.jpg', '/uploads/../../etc/passwd', '/uploads/%2e%2e/%2e%2e/etc/passwd', '/etc/passwd', 'https://app.example.test/otra/foto.jpg'])('no entrega %s', (url) => {
    expect(rutaDeArchivoSubido(url)).toBeNull();
  });

  it('lo que no es una imagen no truena', async () => {
    expect(await miniaturaDe(path.join(raiz, 'activities', 'foto 1.jpg'))).toBeNull();
  });
});
