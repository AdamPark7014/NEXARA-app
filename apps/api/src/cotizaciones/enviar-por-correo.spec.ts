import 'reflect-metadata';
import { BadRequestException, Logger, ServiceUnavailableException } from '@nestjs/common';
import { enviarPorBrevo } from '../common/email/brevo-envio.js';
import { CotizacionesService } from './cotizaciones.service.js';
import { MENSAJE_SI_NO_SALE, remitenteDeCotizacion, responderAQuienEnvia } from './correo-cotizacion.js';

// Ningún correo sale de aquí: Brevo está simulado.
jest.mock('../common/email/brevo-envio.js', () => ({ enviarPorBrevo: jest.fn() }));
const brevo = enviarPorBrevo as jest.MockedFunction<typeof enviarPorBrevo>;

const borrador = {
  id: 4, companyId: 1, status: 'DRAFT', quoteNumber: 'NEX-LJ-0007', folioNomenclatura: 'LJ', sentAt: null, revision: 1,
  publicToken: 'token-de-prueba', salesClientId: 8, total: 1000, createdById: 15, clientName: 'Hotel Sol', clientEmail: null,
  items: [{ id: 1 }], destino: 'OPERATIVO', clienteFinalId: 3,
};

function armar(usuario: unknown = { email: 'ana@nexara.com.mx', nombre: 'Ana Ruiz' }) {
  const update = jest.fn(async ({ data }: any) => ({ ...borrador, ...data }));
  const findUnique = jest.fn(async () => {
    if (usuario instanceof Error) throw usuario;
    return usuario;
  });
  const prisma: any = {
    cotizacion: { findFirst: jest.fn(async () => borrador), update },
    user: { findUnique },
    salesOpportunityQuote: { findMany: jest.fn(async () => []) },
    activity: { findMany: jest.fn(async () => []), updateMany: jest.fn(async () => ({ count: 0 })) },
  };
  const core = {
    registrarParticipante: jest.fn().mockResolvedValue(undefined),
    folioParaEnvio: jest.fn().mockResolvedValue('NEX-LJ-0007-LJ'),
    avisar: jest.fn().mockResolvedValue(undefined),
  };
  const service = new CotizacionesService(
    prisma,
    { requestAutoApproval: jest.fn(), publishEntityLifecycle: jest.fn() } as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    core as any,
    { exigir: jest.fn().mockResolvedValue(undefined), umbrales: jest.fn().mockResolvedValue({}) } as any,
  );
  jest.spyOn(service as any, 'buildPdf').mockResolvedValue(Buffer.from('%PDF-1.7'));
  return { service, update, core };
}

const envio = { email: 'compras@example.org', cc: ['Jefe@example.org', 'compras@example.org'], message: 'Va la propuesta.' };

describe('enviar la cotización por correo', () => {
  const variables = ['PUBLIC_WEB_URL', 'BREVO_SENDER_EMAIL'] as const;
  const antes = Object.fromEntries(variables.map((v) => [v, process.env[v]]));
  let error: jest.SpyInstance;

  beforeEach(() => {
    process.env['PUBLIC_WEB_URL'] = 'https://app.example.com/';
    delete process.env['BREVO_SENDER_EMAIL'];
    brevo.mockReset();
    error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => {
    for (const v of variables) {
      if (antes[v] === undefined) delete process.env[v];
      else process.env[v] = antes[v];
    }
  });

  it('sale por Brevo con PDF, copia, mensaje, liga para firmar y respuesta a quien la envía; después queda enviada', async () => {
    const { service, update } = armar();
    brevo.mockImplementation(async () => {
      expect(update).not.toHaveBeenCalled(); // el correo va antes de marcarla
      return { ok: true, messageId: '<1@relay>' };
    });
    await service.send(4, envio, 15, 1);
    expect(brevo).toHaveBeenCalledTimes(1);
    const mandado = brevo.mock.calls[0][0];
    expect(mandado).toMatchObject({
      remitente: { email: 'ventas@nexara.com.mx', name: 'NEXARA' },
      para: 'compras@example.org',
      copias: ['jefe@example.org'],
      responderA: { email: 'ana@nexara.com.mx', name: 'Ana Ruiz' },
      asunto: 'Cotización NEX-LJ-0007-LJ',
      adjuntos: [{ nombre: 'cotizacion-NEX-LJ-0007-LJ.pdf', contenido: Buffer.from('%PDF-1.7') }],
    });
    for (const contenido of [mandado.html, mandado.texto]) {
      expect(contenido).toContain('Va la propuesta.');
      expect(contenido).toContain('https://app.example.com/cotizaciones/firmar/token-de-prueba');
    }
    expect(update.mock.calls[0][0].data).toMatchObject({
      status: 'SENT',
      sentToEmail: 'compras@example.org',
      enviadaPor: 'CORREO_CORE',
    });
  });

  it('si no sale, se queda en borrador, la causa va al log y a la persona se le dice qué hacer', async () => {
    const { service, update, core } = armar();
    brevo.mockResolvedValue({ ok: false, motivo: 'SERVICIO', detalle: 'Brevo respondió 401 unauthorized: IP no autorizada' });
    const falla = await service.send(4, envio, 15, 1).catch((e) => e);
    expect(falla).toBeInstanceOf(ServiceUnavailableException);
    expect(falla.message).toBe(MENSAJE_SI_NO_SALE.SERVICIO);
    expect(falla.message).not.toMatch(/401|Brevo/);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('401 unauthorized: IP no autorizada'));
    expect(update).not.toHaveBeenCalled();
    expect(core.avisar).not.toHaveBeenCalled();
  });

  it('un correo mal escrito es algo que la persona corrige (400)', async () => {
    const { service, update } = armar();
    brevo.mockResolvedValue({ ok: false, motivo: 'DIRECCION', detalle: 'x' });
    await expect(service.send(4, envio, 15, 1)).rejects.toThrow(BadRequestException);
    expect(update).not.toHaveBeenCalled();
  });

  it('si no se puede leer a quién responder, sale igual', async () => {
    const { service, update } = armar(new Error('base ocupada'));
    brevo.mockResolvedValue({ ok: true, messageId: null });
    await service.send(4, envio, 15, 1);
    expect(brevo.mock.calls[0][0].responderA).toBeNull();
    expect(update).toHaveBeenCalled();
  });
});

describe('a quién le contesta el cliente', () => {
  it('a quien la envió, solo si su correo es de la empresa', () => {
    const de = 'ventas@nexara.com.mx';
    expect(responderAQuienEnvia({ email: 'ana@Nexara.com.mx', nombre: ' Ana ' }, de)).toEqual({ email: 'ana@Nexara.com.mx', name: 'Ana' });
    expect(responderAQuienEnvia({ email: 'ana@nexara.com.mx', nombre: '' }, de)).toEqual({ email: 'ana@nexara.com.mx' });
    expect(responderAQuienEnvia({ email: 'ana@gmail.com', nombre: 'Ana' }, de)).toBeNull();
    expect(responderAQuienEnvia({ email: 'ana@plataforma.nexara.local', nombre: 'Ana' }, de)).toBeNull();
    expect(responderAQuienEnvia(null, de)).toBeNull();
  });

  it('el remitente sale de la configuración y una variable vacía no lo borra', () => {
    const antes = process.env['BREVO_SENDER_EMAIL'];
    process.env['BREVO_SENDER_EMAIL'] = '';
    expect(remitenteDeCotizacion().email).toBe('ventas@nexara.com.mx');
    process.env['BREVO_SENDER_EMAIL'] = 'propuestas@nexara.com.mx';
    expect(remitenteDeCotizacion().email).toBe('propuestas@nexara.com.mx');
    if (antes === undefined) delete process.env['BREVO_SENDER_EMAIL'];
    else process.env['BREVO_SENDER_EMAIL'] = antes;
  });
});

describe('lo que se lee en pantalla', () => {
  it('cada motivo dice cómo quedó la cotización y cabe completo en la web (240 caracteres)', () => {
    for (const mensaje of Object.values(MENSAJE_SI_NO_SALE)) {
      expect(mensaje).toContain('sigue en borrador');
      expect(mensaje.length).toBeLessThanOrEqual(240);
    }
  });
});
