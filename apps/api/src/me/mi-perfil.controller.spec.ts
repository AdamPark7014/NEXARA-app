import { INestApplication } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { RequestMethod } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import sharp from 'sharp';
import { AvisosPerfilService } from './avisos-perfil.service.js';
import { ContrasenaPropiaService } from './contrasena-propia.service.js';
import { DispositivosService } from './dispositivos.service.js';
import { FotoPerfilService } from './foto-perfil.service.js';
import { MiPerfilController } from './mi-perfil.controller.js';
import { ResumenMesService } from './resumen-mes.service.js';

/**
 * Las rutas de «Perfil» de las apps con el servidor HTTP real de Nest (sin base): la ruta, el método, la forma del
 * archivo, el id numérico y que el portal del cliente no entre. Lo que hace cada servicio lo prueba su propio spec.
 */

let usuario: Record<string, unknown> | null;
const servicios = {
  resumen: { resumen: jest.fn() },
  avisos: { leer: jest.fn(), guardar: jest.fn() },
  dispositivos: { listar: jest.fn(), cerrar: jest.fn() },
  foto: { cambiar: jest.fn() },
  contrasena: { cambiar: jest.fn() },
};

const PERSONAL = { id: 9, jti: 'jti-9', roleKey: 'ing_campo', email: 'ana@nexara.com.mx' };

let app: INestApplication;
let base: string;

beforeAll(async () => {
  const modulo = await Test.createTestingModule({
    controllers: [MiPerfilController],
    providers: [
      { provide: ResumenMesService, useValue: servicios.resumen },
      { provide: AvisosPerfilService, useValue: servicios.avisos },
      { provide: DispositivosService, useValue: servicios.dispositivos },
      { provide: FotoPerfilService, useValue: servicios.foto },
      { provide: ContrasenaPropiaService, useValue: servicios.contrasena },
    ],
  })
    .overrideGuard(AuthGuard('jwt'))
    .useValue({
      canActivate: (ctx: any) => {
        const req = ctx.switchToHttp().getRequest();
        req.user = usuario;
        req.companyId = 7;
        return usuario != null;
      },
    })
    .compile();
  app = modulo.createNestApplication();
  await app.listen(0, '127.0.0.1');
  base = `${await app.getUrl()}/me`.replace('[::1]', '127.0.0.1');
});

afterAll(async () => {
  await app.close();
});

beforeEach(() => {
  usuario = { ...PERSONAL };
  for (const grupo of Object.values(servicios)) for (const fn of Object.values(grupo)) (fn as jest.Mock).mockReset();
});

const json = (cuerpo: unknown) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) });

describe('MiPerfilController · rutas', () => {
  it('cada endpoint del Perfil está en su ruta y su método', () => {
    const proto = MiPerfilController.prototype as any;
    const tabla = Object.getOwnPropertyNames(proto)
      .filter((n) => n !== 'constructor' && Reflect.getMetadata(PATH_METADATA, proto[n]) !== undefined)
      .map((n) => `${RequestMethod[Reflect.getMetadata(METHOD_METADATA, proto[n])]} me/${Reflect.getMetadata(PATH_METADATA, proto[n])}`)
      .sort();
    expect(Reflect.getMetadata(PATH_METADATA, MiPerfilController)).toBe('me');
    expect(tabla).toEqual(
      [
        'GET me/resumen-mes',
        'GET me/avisos',
        'PATCH me/avisos',
        'GET me/dispositivos',
        'DELETE me/dispositivos/:id',
        'POST me/foto',
        'POST me/contrasena',
      ].sort(),
    );
  });
});

describe('MiPerfilController · HTTP', () => {
  it('GET resumen-mes pasa el mes, la empresa activa y solo a la persona de la sesión', async () => {
    servicios.resumen.resumen.mockResolvedValue({ mes: '2026-11' });
    const r = await fetch(`${base}/resumen-mes?mes=2026-11`);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ mes: '2026-11' });
    expect(servicios.resumen.resumen).toHaveBeenCalledWith({ id: 9, jti: 'jti-9', roleKey: 'ing_campo', email: 'ana@nexara.com.mx', isSuperAdmin: false }, 7, '2026-11');
    // Nada de la petición puede cambiar a quién se mira: el endpoint no lee ningún id.
    await fetch(`${base}/resumen-mes?userId=1&id=2`);
    expect(servicios.resumen.resumen.mock.calls[1][0].id).toBe(9);
  });

  it('GET y PATCH avisos', async () => {
    servicios.avisos.leer.mockResolvedValue({ version: 1 });
    servicios.avisos.guardar.mockResolvedValue({ version: 1, guardado: true });
    expect(await (await fetch(`${base}/avisos`)).json()).toEqual({ version: 1 });
    expect(servicios.avisos.leer).toHaveBeenCalledWith(9);

    const parche = { categorias: { chat_canal: false }, noMolestar: { activo: true } };
    const r = await fetch(`${base}/avisos`, { ...json(parche), method: 'PATCH' });
    expect(r.status).toBe(200);
    expect(servicios.avisos.guardar).toHaveBeenCalledWith(9, parche);
  });

  it('GET dispositivos conoce la sesión actual y DELETE cierra por id numérico', async () => {
    servicios.dispositivos.listar.mockResolvedValue({ dispositivos: [] });
    servicios.dispositivos.cerrar.mockResolvedValue({ ok: true, yaCerrada: false, avisosQuitados: 1 });
    await fetch(`${base}/dispositivos`);
    expect(servicios.dispositivos.listar).toHaveBeenCalledWith(9, 'jti-9');

    const r = await fetch(`${base}/dispositivos/42`, { method: 'DELETE', headers: { 'user-agent': 'NexaraApp/1.4', 'x-forwarded-for': '189.203.14.77, 10.0.0.1' } });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, yaCerrada: false, avisosQuitados: 1 });
    expect(servicios.dispositivos.cerrar).toHaveBeenCalledWith(9, 'jti-9', 42, { ip: '189.203.14.77', userAgent: 'NexaraApp/1.4' });

    expect((await fetch(`${base}/dispositivos/abc`, { method: 'DELETE' })).status).toBe(400);
    expect(servicios.dispositivos.cerrar).toHaveBeenCalledTimes(1);
  });

  it('POST contrasena entrega el cuerpo al servicio con la sesión actual', async () => {
    servicios.contrasena.cambiar.mockResolvedValue({ ok: true, sesionesCerradas: 1 });
    const r = await fetch(`${base}/contrasena`, json({ actual: 'a', nueva: 'b' }));
    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({ ok: true, sesionesCerradas: 1 });
    expect(servicios.contrasena.cambiar).toHaveBeenCalledWith(9, 'jti-9', { actual: 'a', nueva: 'b' }, expect.objectContaining({ ip: expect.any(String) }));
  });

  it('POST foto: acepta el campo «foto» y también «avatar», y entrega los bytes al servicio', async () => {
    servicios.foto.cambiar.mockResolvedValue({ avatarUrl: '/uploads/users/1-abc.jpg' });
    const imagen = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#0a78c8' } }).png().toBuffer();
    for (const campo of ['foto', 'avatar']) {
      servicios.foto.cambiar.mockClear();
      const form = new FormData();
      form.append(campo, new Blob([new Uint8Array(imagen)], { type: 'image/png' }), 'yo.png');
      const r = await fetch(`${base}/foto`, { method: 'POST', body: form });
      expect(r.status).toBe(201);
      expect(await r.json()).toEqual({ avatarUrl: '/uploads/users/1-abc.jpg' });
      const [id, archivo] = servicios.foto.cambiar.mock.calls[0];
      expect(id).toBe(9);
      expect(Buffer.compare(archivo.buffer, imagen)).toBe(0);
    }
  });

  it('POST foto: un archivo que declara no ser imagen se rechaza antes de llegar al servicio', async () => {
    const form = new FormData();
    form.append('foto', new Blob(['hola'], { type: 'text/plain' }), 'nota.txt');
    const r = await fetch(`${base}/foto`, { method: 'POST', body: form });
    expect(r.status).toBe(400);
    expect(servicios.foto.cambiar).not.toHaveBeenCalled();
  });

  it('POST foto: más de 8 MB es 413, y un campo con otro nombre no cuela', async () => {
    const grande = new FormData();
    grande.append('foto', new Blob([new Uint8Array(8 * 1024 * 1024 + 10)], { type: 'image/jpeg' }), 'enorme.jpg');
    expect((await fetch(`${base}/foto`, { method: 'POST', body: grande })).status).toBe(413);
    expect(servicios.foto.cambiar).not.toHaveBeenCalled();

    // Con otro nombre de campo Multer corta la petición (campo inesperado).
    const raro = new FormData();
    raro.append('documento', new Blob(['x'], { type: 'image/png' }), 'x.png');
    const r = await fetch(`${base}/foto`, { method: 'POST', body: raro });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(servicios.foto.cambiar).not.toHaveBeenCalled();
  });

  it('POST foto sin archivo llega al servicio sin archivo (él responde «Falta la foto»)', async () => {
    servicios.foto.cambiar.mockRejectedValue(new Error('Falta la foto'));
    const form = new FormData();
    form.append('nota', 'sin archivo');
    await fetch(`${base}/foto`, { method: 'POST', body: form });
    expect(servicios.foto.cambiar.mock.calls[0][1]).toBeUndefined();
  });
});

describe('MiPerfilController · quién pasa', () => {
  const rutas: Array<[string, RequestInit]> = [
    [`/resumen-mes`, {}],
    [`/avisos`, {}],
    [`/avisos`, { ...json({ categorias: { pagos: false } }), method: 'PATCH' }],
    [`/dispositivos`, {}],
    [`/dispositivos/3`, { method: 'DELETE' }],
    [`/contrasena`, json({ actual: 'a', nueva: 'b' })],
  ];

  it.each([
    ['el portal del cliente', { id: 50, isClient: true, jti: 'x' }],
    ['una cuenta de sucursal', { id: 51, isBranchUser: true, jti: 'x' }],
    ['un token sin id', { jti: 'x' }],
  ])('%s no usa nada del Perfil de personal (401)', async (_quien, u) => {
    usuario = u;
    for (const [ruta, init] of rutas) {
      const r = await fetch(`${base}${ruta}`, init);
      expect({ ruta, status: r.status }).toEqual({ ruta, status: 401 });
    }
    for (const grupo of Object.values(servicios)) for (const fn of Object.values(grupo)) expect(fn).not.toHaveBeenCalled();
  });

  it('sin sesión el guard lo corta (403 del guard de pruebas, no llega a ningún servicio)', async () => {
    usuario = null;
    const r = await fetch(`${base}/avisos`);
    expect(r.status).toBe(403);
    expect(servicios.avisos.leer).not.toHaveBeenCalled();
  });
});
