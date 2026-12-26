import { randomBytes } from 'node:crypto';
import { cifrarContrasena } from '../credential-vault/credential-vault-crypto.js';
import { aadSecreto } from './boveda-reglas.js';
import { esperaRespuesta, revisarMensajes, textoRevision, type MensajeRevisado } from './revision-salas-reglas.js';
import { RevisionSalasService } from './revision-salas.service.js';

const ahora = new Date('2026-12-26T14:05:00Z');
const hace = (h: number) => new Date(ahora.getTime() - h * 3_600_000);
const msg = (p: Partial<MensajeRevisado> = {}): MensajeRevisado => ({ audienciaId: 1, externa: true, portalAutor: null, body: 'Ya quedó.', attachmentUrl: null, padre: null, ...p });
const claves = (m: MensajeRevisado[], existe = true) => revisarMensajes(m, () => existe).map((h) => h.clave);

describe('autorrevisión de salas: reglas', () => {
  it('espera respuesta solo si lo último es del cliente y ya pasaron 12 horas', () => {
    expect(esperaRespuesta({ portalAutor: 'Tienda', createdAt: hace(13) }, ahora)).toBe(true);
    expect(esperaRespuesta({ portalAutor: 'Tienda', createdAt: hace(3) }, ahora)).toBe(false);
    expect(esperaRespuesta({ portalAutor: null, createdAt: hace(40) }, ahora)).toBe(false);
    expect(esperaRespuesta({ portalAutor: 'Tienda', createdAt: hace(24 * 40) }, ahora)).toBe(false);
    expect(esperaRespuesta(null, ahora)).toBe(false);
  });

  it('una sala sana no reporta nada', () => {
    expect(claves([msg(), msg({ portalAutor: 'Tienda', body: 'Gracias' }), msg({ attachmentUrl: '/uploads/chat/a.pdf' })])).toEqual([]);
    expect(textoRevision('Tienda', [])).toBeNull();
  });

  it('costos y notas internas solo cuentan si le llegaron al cliente', () => {
    expect(claves([msg({ body: 'El margen es de 30 %' })])).toEqual(['delicado']);
    expect(claves([msg({ externa: false, body: 'El margen es de 30 %' })])).toEqual([]);
    expect(claves([msg({ portalAutor: 'Tienda', body: '¿Cuál es su utilidad?' })])).toEqual([]);
    expect(claves([msg({ body: 'Son $500 de la visita' })])).toEqual([]);
  });

  it('una contraseña cuenta en cualquier carril, y el aviso no la repite', () => {
    const h = revisarMensajes([msg({ externa: false, body: 'contraseña: Prueba-1234' })], () => true);
    expect(h).toEqual([{ clave: 'contrasena', cuantos: 1 }]);
    expect(JSON.stringify(textoRevision('Tienda', h))).not.toContain('Prueba-1234');
  });

  it('mensaje sin carril, respuesta en otro carril y archivo que no abre', () => {
    expect(claves([msg({ audienciaId: null, externa: false })])).toEqual(['sin_carril']);
    expect(claves([msg({ audienciaId: 1, padre: { audienciaId: 2 } })])).toEqual(['sin_carril']);
    expect(claves([msg({ audienciaId: 1, padre: { audienciaId: 1 } })])).toEqual([]);
    expect(claves([msg({ attachmentUrl: '/uploads/chat/a.pdf' })], false)).toEqual(['archivo']);
  });

  it('junta todo en una frase, primero lo más grave', () => {
    expect(textoRevision('Tienda', [{ clave: 'sin_respuesta', cuantos: 1 }, { clave: 'delicado', cuantos: 2 }])).toEqual({
      title: 'Revisa la sala de Tienda',
      message: 'Al cliente le llegaron 2 mensajes con costos o notas internas; el cliente espera respuesta.',
    });
  });
});

describe('autorrevisión de salas: servicio', () => {
  const llave = randomBytes(32);
  const antes = process.env['VAULT_ENCRYPTION_KEY'];
  beforeAll(() => { process.env['VAULT_ENCRYPTION_KEY'] = llave.toString('base64'); });
  afterAll(() => {
    if (antes === undefined) delete process.env['VAULT_ENCRYPTION_KEY'];
    else process.env['VAULT_ENCRYPTION_KEY'] = antes;
  });

  function armar(opts: { ultimo: { portalAutor: string | null; createdAt: Date }; archivado?: boolean; secretos?: Array<{ ref: string; cifrado: string }>; falla?: boolean }) {
    const avisos: any[] = [];
    const prisma: any = {
      chatChannel: { findMany: jest.fn().mockResolvedValue([
        { id: 50, companyId: 1, slug: 'servicio-7', name: 'Tienda', createdById: 1 },
        { id: 51, companyId: 1, slug: 'servicio-interno', name: 'No es sala', createdById: 1 },
      ]) },
      servicioCliente: { findMany: jest.fn().mockResolvedValue(opts.archivado ? [] : [{ id: 7, companyId: 1, encargadoId: 9 }]) },
      operationalProject: { findMany: jest.fn().mockResolvedValue([]) },
      chatAudiencia: { findMany: jest.fn().mockResolvedValue([{ id: 1 }]) },
      chatMessage: { findMany: jest.fn(async (q: any) => { if (opts.falla) throw new Error('base'); return q.distinct ? [opts.ultimo] : []; }) },
      servicioSecreto: { findMany: jest.fn().mockResolvedValue(opts.secretos ?? []) },
    };
    const notifications: any = { createNotification: jest.fn(async (x) => avisos.push(x)) };
    return { avisos, prisma, servicio: new RevisionSalasService(prisma, notifications) };
  }

  it('avisa al encargado con la liga a la sala', async () => {
    const { avisos, servicio } = armar({ ultimo: { portalAutor: 'Tienda', createdAt: hace(20) } });
    expect(await servicio.revisar(ahora)).toEqual({ salas: 1, avisos: 1 });
    expect(avisos[0]).toMatchObject({ userId: 9, relatedUrl: '/erp/chat?channel=50', message: 'El cliente espera respuesta.', companyId: 1 });
  });

  it('si todo está bien no manda nada; un cliente archivado ni se revisa', async () => {
    const sana = armar({ ultimo: { portalAutor: null, createdAt: hace(20) } });
    expect(await sana.servicio.revisar(ahora)).toEqual({ salas: 1, avisos: 0 });
    const vieja = armar({ ultimo: { portalAutor: 'Tienda', createdAt: hace(20) }, archivado: true });
    expect(await vieja.servicio.revisar(ahora)).toEqual({ salas: 0, avisos: 0 });
  });

  it('detecta la contraseña guardada que ya no se puede leer', async () => {
    const buena = { ref: 'a', cifrado: cifrarContrasena('Prueba-1234', llave, aadSecreto(1, 7, 'a')) };
    const ajena = { ref: 'b', cifrado: cifrarContrasena('Prueba-1234', randomBytes(32), aadSecreto(1, 7, 'b')) };
    const { avisos, servicio } = armar({ ultimo: { portalAutor: null, createdAt: hace(1) }, secretos: [buena, ajena] });
    await servicio.revisar(ahora);
    expect(avisos).toHaveLength(1);
    expect(avisos[0].message).toContain('Una contraseña de su caja fuerte no se puede leer');
    expect(JSON.stringify(avisos)).not.toContain('Prueba-1234');
  });

  it('una sala que falla no tumba la revisión', async () => {
    const { servicio } = armar({ ultimo: { portalAutor: null, createdAt: hace(1) }, falla: true });
    expect(await servicio.revisar(ahora)).toEqual({ salas: 1, avisos: 0 });
  });
});
