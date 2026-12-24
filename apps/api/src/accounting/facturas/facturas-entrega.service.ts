import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { enviarPorBrevo } from '../../common/email/brevo-envio.js';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { remitenteDeCotizacion, responderAQuienEnvia } from '../../cotizaciones/correo-cotizacion.js';
import type { ConexionPac } from '../../pac/pac.types.js';
import { PacService } from '../../pac/pac.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AccountingService } from '../accounting.service.js';
import { FACTURA_NO_SALIO, correoDeFactura } from './correo-factura.js';

/** Series con las que Core timbra: A en facturas y notas de crédito, P en complementos de pago. */
const SERIES = [
  { serie: 'A', descripcion: 'Facturas de Core' },
  { serie: 'P', descripcion: 'Complementos de pago de Core' },
] as const;

const CORREO = /^[^\s<>"@,;]+@[^\s<>"@,;]+\.[^\s<>"@,;]+$/;

export interface EnviarFacturaPedido {
  email?: string;
  cc?: string[];
  mensaje?: string;
}

/** Lo que pasa alrededor del timbrado: mandarle la factura al cliente y saber si el proveedor contesta. */
@Injectable()
export class FacturasEntregaService {
  private readonly logger = new Logger(FacturasEntregaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounting: AccountingService,
    private readonly pac: PacService,
  ) {}

  /** Manda PDF y XML al cliente. Sin los dos archivos no sale: una factura sin XML no le sirve. */
  async enviarFactura(id: number, pedido: EnviarFacturaPedido, userId: number, companyId?: number | null) {
    const factura = await this.accounting.getInvoice(id, companyId);
    if (!factura.cfdiUuid) throw new BadRequestException('Primero hay que timbrar la factura');
    if (factura.isCancelled) throw new BadRequestException('La factura está cancelada: no se envía');
    const { para, copias } = destinatarios(pedido, factura.client?.billingEmail);
    const [pdf, xml] = await Promise.all([
      this.accounting.getInvoicePdf(id, companyId),
      this.accounting.getInvoiceXml(id, companyId),
    ]);
    if (!('body' in pdf) || !pdf.body) {
      throw new BadRequestException('Esta factura no tiene un PDF que se pueda adjuntar: descárgalo y mándalo por fuera.');
    }
    const correo = correoDeFactura({
      que: factura.cfdiRelationType === '01' ? 'nota' : 'factura',
      cliente: factura.receptorName || factura.client?.name,
      folio: factura.invoiceNumber,
      uuid: factura.cfdiUuid,
      total: dinero(Number(factura.totalAmount), factura.currency),
      vence: factura.satPaymentMethod === 'PPD' ? fecha(factura.dueDate) : null,
      mensaje: pedido.mensaje,
    });
    await this.mandar(`Factura ${id}`, para, copias, correo, [pdf, xml], userId);
    const enviadaEl = new Date();
    const emailSentTo = [para, ...copias].join(', ').slice(0, 400);
    await this.prisma.invoice.update({ where: { id }, data: { emailSentAt: enviadaEl, emailSentTo } });
    return { enviadaA: para, copias, enviadaEl };
  }

  async enviarComplemento(paymentId: number, pedido: EnviarFacturaPedido, userId: number, companyId?: number | null) {
    const [pdf, xml] = await Promise.all([
      this.accounting.getComplementPdf(paymentId, companyId),
      this.accounting.getComplementXml(paymentId, companyId),
    ]);
    const pago = await this.prisma.payment.findFirstOrThrow({
      where: { id: paymentId, companyId: requireCompanyId(companyId) },
      include: { invoice: { include: { client: true } } },
    });
    const { para, copias } = destinatarios(pedido, pago.invoice.client?.billingEmail);
    const correo = correoDeFactura({
      que: 'complemento',
      cliente: pago.invoice.receptorName || pago.invoice.client?.name,
      folio: pago.invoice.invoiceNumber,
      uuid: pago.cfdiPaymentUuid as string,
      total: dinero(Number(pago.amount), pago.invoice.currency),
      mensaje: pedido.mensaje,
    });
    await this.mandar(`Complemento ${paymentId}`, para, copias, correo, [pdf, xml], userId);
    return { enviadaA: para, copias, enviadaEl: new Date() };
  }

  private async mandar(
    que: string,
    para: string,
    copias: string[],
    correo: { subject: string; html: string; text: string },
    archivos: Array<{ filename: string; body?: Buffer | string }>,
    userId: number,
  ) {
    const remitente = remitenteDeCotizacion();
    const quien = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, nombre: true } });
    const envio = await enviarPorBrevo({
      remitente,
      para,
      copias,
      responderA: responderAQuienEnvia(quien, remitente.email),
      asunto: correo.subject,
      html: correo.html,
      texto: correo.text,
      adjuntos: archivos.map((a) => ({ nombre: a.filename, contenido: Buffer.from(a.body ?? '') })),
      etiqueta: 'factura',
    });
    if (envio.ok) return;
    this.logger.error(`${que}: el correo no salió [${envio.motivo}] ${envio.detalle}`);
    const mensaje = FACTURA_NO_SALIO[envio.motivo];
    if (envio.motivo === 'DIRECCION' || envio.motivo === 'TAMANO') throw new BadRequestException(mensaje);
    throw new ServiceUnavailableException(mensaje);
  }

  /** ¿Se puede timbrar en este momento? Lo que lee quien factura, sin credenciales ni variables de entorno. */
  async conexion(companyId?: number | null, forzar = false) {
    const info = this.accounting.getPacInfo();
    const base = { proveedor: info.provider, ambiente: info.ambiente, seriesFaltantes: [] as string[], puedeCrearSeries: false };
    if (!info.configured || info.productionWarning) {
      return { ...base, estado: 'sin_configurar' as const, mensaje: info.productionWarning ?? 'Falta conectar el servicio de timbrado.' };
    }
    const c = await this.pac.conexion(forzar);
    if (!c) return { ...base, estado: 'conectado' as const, mensaje: null };
    if (c.estado === 'credenciales') {
      return {
        ...base,
        estado: 'credenciales' as const,
        mensaje:
          'Facturama no deja entrar a Core: hay que revisar en su portal que la API esté contratada y que la contraseña no haya cambiado. Puedes preparar facturas; timbrarlas hasta que se resuelva.',
      };
    }
    if (c.estado === 'sin_respuesta') {
      return { ...base, estado: 'sin_respuesta' as const, mensaje: 'Facturama no está contestando. Reintenta en unos minutos.' };
    }
    const sucursal = await this.sucursalDeExpedicion(c, companyId);
    const seriesFaltantes = sucursal ? SERIES.filter((s) => !sucursal.series.includes(s.serie)).map((s) => s.serie) : [];
    if (!sucursal) {
      return {
        ...base,
        estado: 'falta_sucursal' as const,
        mensaje: 'En Facturama no hay un lugar de expedición con el código postal fiscal de la empresa. Dalo de alta en su portal, en Perfil.',
      };
    }
    if (seriesFaltantes.length) {
      return {
        ...base,
        estado: 'faltan_series' as const,
        seriesFaltantes,
        puedeCrearSeries: true,
        mensaje: `Falta dar de alta en Facturama ${seriesFaltantes.length > 1 ? 'las series' : 'la serie'} ${seriesFaltantes.join(' y ')}.`,
      };
    }
    return { ...base, estado: 'conectado' as const, mensaje: null };
  }

  /** Da de alta en Facturama las series que falten. No timbra ni gasta folios. */
  async crearSeries(companyId?: number | null) {
    const c = await this.pac.conexion(true);
    const sucursal = c?.estado === 'conectado' ? await this.sucursalDeExpedicion(c, companyId) : null;
    if (!sucursal) throw new BadRequestException('No se pudieron revisar las sucursales de Facturama. Reintenta en unos minutos.');
    for (const s of SERIES) {
      if (!sucursal.series.includes(s.serie)) await this.pac.crearSerie(sucursal.id, s.serie, s.descripcion);
    }
    return this.conexion(companyId, true);
  }

  private async sucursalDeExpedicion(c: ConexionPac, companyId?: number | null) {
    if (c.sucursales.length === 1 && !c.sucursales[0].codigoPostal) return c.sucursales[0];
    const cp = (await this.accounting.getInvoiceIssuerProfile(companyId ?? undefined)).emisorZipCode?.trim();
    return c.sucursales.find((s) => s.codigoPostal === cp) ?? null;
  }
}

function destinatarios(pedido: EnviarFacturaPedido, sugerido?: string | null) {
  const para = pedido.email?.trim() || sugerido?.trim() || '';
  if (!para) throw new BadRequestException('Falta el correo del cliente');
  const copias = [...new Set((pedido.cc ?? []).map((c) => c.trim().toLowerCase()).filter(Boolean))].filter(
    (c) => c !== para.toLowerCase(),
  );
  for (const correo of [para, ...copias]) {
    if (!CORREO.test(correo)) throw new BadRequestException(`El correo «${correo}» no es válido`);
  }
  return { para, copias };
}

function dinero(n: number, moneda?: string | null): string {
  return `$${n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${moneda || 'MXN'}`;
}

function fecha(d: Date): string {
  return new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: 'UTC' }).format(d);
}
