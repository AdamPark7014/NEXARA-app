import { EventEmitter } from 'node:events';
import { enviarPorBrevo, pedirPorIpv4, type CorreoPorBrevo, type RespuestaHttp } from './brevo-envio.js';

const mockRequest = jest.fn();
jest.mock('node:https', () => ({ request: (...args: unknown[]) => mockRequest(...args) }));

const LLAVE = 'llave-de-prueba-no-real';
const correo = (extra: Partial<CorreoPorBrevo> = {}): CorreoPorBrevo => ({
  remitente: { email: 'ventas@example.com', name: 'NEXARA' },
  para: 'cliente@example.org',
  asunto: 'Cotización X-1',
  html: '<p>Hola</p>',
  texto: 'Hola',
  ...extra,
});
const responde = (estado: number, cuerpo: unknown) =>
  jest.fn(async (): Promise<RespuestaHttp> => ({ estado, cuerpo: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo) }));

describe('enviar por Brevo', () => {
  const antes = process.env['BREVO_API_KEY'];
  beforeEach(() => {
    process.env['BREVO_API_KEY'] = LLAVE;
  });
  afterAll(() => {
    if (antes === undefined) delete process.env['BREVO_API_KEY'];
    else process.env['BREVO_API_KEY'] = antes;
  });

  it('manda destinatario, copias, a quién responder, asunto, HTML, texto y el PDF en base64', async () => {
    const pedir = responde(201, { messageId: '<1@relay>' });
    const r = await enviarPorBrevo(
      correo({
        copias: ['jefe@example.org', 'ana@example.com'],
        responderA: { email: 'ana@example.com', name: 'Ana' },
        adjuntos: [{ nombre: 'cotizacion-X-1.pdf', contenido: Buffer.from('%PDF-1.7') }],
        etiqueta: 'cotizacion',
      }),
      pedir,
    );
    expect(r).toEqual({ ok: true, messageId: '<1@relay>' });
    const [cuerpo, llave] = pedir.mock.calls[0] as unknown as [string, string];
    expect(llave).toBe(LLAVE);
    expect(JSON.parse(cuerpo)).toEqual({
      sender: { email: 'ventas@example.com', name: 'NEXARA' },
      to: [{ email: 'cliente@example.org' }],
      cc: [{ email: 'jefe@example.org' }, { email: 'ana@example.com' }],
      replyTo: { email: 'ana@example.com', name: 'Ana' },
      subject: 'Cotización X-1',
      htmlContent: '<p>Hola</p>',
      textContent: 'Hola',
      attachment: [{ name: 'cotizacion-X-1.pdf', content: Buffer.from('%PDF-1.7').toString('base64') }],
      tags: ['cotizacion'],
    });
  });

  it('sin copias, respuesta ni adjuntos no manda esos campos vacíos (Brevo los rechaza)', async () => {
    const pedir = responde(201, {});
    expect(await enviarPorBrevo(correo({ copias: [], responderA: null }), pedir)).toEqual({ ok: true, messageId: null });
    const cuerpo = JSON.parse((pedir.mock.calls[0] as unknown as [string])[0]);
    for (const campo of ['cc', 'replyTo', 'attachment', 'tags']) expect(cuerpo).not.toHaveProperty(campo);
  });

  it('sin llave no llama a nadie', async () => {
    process.env['BREVO_API_KEY'] = '  ';
    const pedir = responde(201, {});
    expect(await enviarPorBrevo(correo(), pedir)).toMatchObject({ ok: false, motivo: 'SIN_CONFIGURAR' });
    expect(pedir).not.toHaveBeenCalled();
  });

  it('guarda la causa que da Brevo, sin la llave ni correos', async () => {
    const r = await enviarPorBrevo(
      correo(),
      responde(401, { code: 'unauthorized', message: `IP no autorizada; llave ${LLAVE}; cuenta dueno@example.com` }),
    );
    expect(r).toMatchObject({ ok: false, motivo: 'SERVICIO' });
    const detalle = (r as { detalle: string }).detalle;
    expect(detalle).toContain('401 unauthorized: IP no autorizada');
    expect(detalle).not.toContain(LLAVE);
    expect(detalle).not.toContain('dueno@example.com');
  });

  it('separa el correo mal escrito, que la persona corrige, de una falla del remitente o del servicio', async () => {
    const motivo = async (estado: number, cuerpo: unknown) =>
      ((await enviarPorBrevo(correo(), responde(estado, cuerpo))) as { motivo: string }).motivo;
    expect(await motivo(400, { code: 'invalid_parameter', message: 'email is not valid in to' })).toBe('DIRECCION');
    expect(await motivo(400, { code: 'invalid_parameter', message: 'email is not valid in cc' })).toBe('DIRECCION');
    expect(await motivo(400, { code: 'invalid_parameter', message: 'valid sender email required to send' })).toBe('SERVICIO');
    expect(await motivo(402, { code: 'not_enough_credits', message: 'sin cupo' })).toBe('SERVICIO');
    expect(await motivo(413, 'muy grande')).toBe('TAMANO');
    expect(await motivo(502, '<html>Bad gateway</html>')).toBe('SERVICIO');
  });

  it('lo que pasa del tope de Brevo ni se intenta', async () => {
    const pedir = responde(201, {});
    const r = await enviarPorBrevo(
      correo({ adjuntos: [{ nombre: 'a.pdf', contenido: Buffer.alloc(16 * 1024 * 1024) }] }),
      pedir,
    );
    expect(r).toMatchObject({ ok: false, motivo: 'TAMANO' });
    expect(pedir).not.toHaveBeenCalled();
  });

  it('distingue «no llegó a salir» de «se entregó y no contestó»', async () => {
    const falla = (entregada: boolean) =>
      jest.fn(async () => {
        throw Object.assign(new Error('se cortó'), { code: 'ECONNRESET', entregada });
      });
    expect(await enviarPorBrevo(correo(), falla(false))).toMatchObject({ motivo: 'SERVICIO', detalle: expect.stringContaining('ECONNRESET') });
    expect(await enviarPorBrevo(correo(), falla(true))).toMatchObject({ motivo: 'SIN_RESPUESTA' });
  });
});

describe('la petición a Brevo', () => {
  it('va por IPv4, con la llave en el encabezado y tope de espera', async () => {
    const enviado: Buffer[] = [];
    mockRequest.mockImplementation((_opciones: unknown, alResponder: (r: unknown) => void) => {
      const peticion = Object.assign(new EventEmitter(), {
        writableFinished: true,
        end: (datos: Buffer) => {
          enviado.push(datos);
          const respuesta = Object.assign(new EventEmitter(), { statusCode: 201 });
          alResponder(respuesta);
          respuesta.emit('data', Buffer.from('{"messageId":'));
          respuesta.emit('data', Buffer.from('"ñ"}'));
          respuesta.emit('end');
        },
      });
      return peticion;
    });
    expect(await pedirPorIpv4('{"a":"ñ"}', LLAVE)).toEqual({ estado: 201, cuerpo: '{"messageId":"ñ"}' });
    const opciones = mockRequest.mock.calls[0][0];
    expect(opciones).toMatchObject({ host: 'api.brevo.com', path: '/v3/smtp/email', method: 'POST', family: 4 });
    expect(opciones.signal).toBeInstanceOf(AbortSignal);
    expect(opciones.headers).toMatchObject({ 'api-key': LLAVE, 'content-length': 10 });
    expect(enviado[0].toString('utf8')).toBe('{"a":"ñ"}');
  });

  it('si la red falla dice si ya se había entregado', async () => {
    mockRequest.mockImplementation(() => {
      const peticion = Object.assign(new EventEmitter(), {
        writableFinished: false,
        end: () => setImmediate(() => peticion.emit('error', Object.assign(new Error('x'), { code: 'ECONNREFUSED' }))),
      });
      return peticion;
    });
    await expect(pedirPorIpv4('{}', LLAVE)).rejects.toMatchObject({ code: 'ECONNREFUSED', entregada: false });
  });
});
