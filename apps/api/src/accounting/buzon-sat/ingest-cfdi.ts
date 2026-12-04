/**
 * Reglas puras para ingerir un CFDI del buzón SAT como Invoice (idempotente por UUID).
 */
import type { CfdiLeido } from '../mesa-contable/cfdi-xml.js';

export type SentidoCfdi = 'recibido' | 'emitido';

export function sentidoCfdi(cfdi: CfdiLeido, rfcEmpresa: string): SentidoCfdi {
  const emp = rfcEmpresa.trim().toUpperCase();
  if (cfdi.emisor.rfc === emp) return 'emitido';
  return 'recibido';
}

export function coincideImporte(a: number, b: number, pct = 0.01): boolean {
  const base = Math.max(Math.abs(a), Math.abs(b), 0.01);
  return Math.abs(a - b) / base <= pct;
}

export function dentroDeDias(fechaA: string, fechaB: string, dias = 7): boolean {
  const a = Date.parse(`${fechaA.slice(0, 10)}T12:00:00Z`);
  const b = Date.parse(`${fechaB.slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.abs(a - b) <= dias * 86_400_000;
}

export type DatosSatCfdi = {
  uuid: string;
  rfcEmisor: string;
  nombreEmisor: string | null;
  rfcReceptor: string;
  nombreReceptor: string | null;
  total: number;
  subtotal: number;
  ivaTrasladado: number;
  ivaRetenido: number;
  isrRetenido: number;
  tipo: 'I' | 'E' | 'P' | 'N';
  metodoPago: string;
  formaPago: string | null;
  usoCfdi: string | null;
  sentido: SentidoCfdi;
  estatusSat: string;
  fecha: Date;
  xml: string;
  serie: string | null;
  folio: string | null;
  moneda: string;
};

export function datosSatCfdiDesdeCfdi(
  cfdi: CfdiLeido,
  xml: string,
  sentido: SentidoCfdi,
  cancelado = false,
): DatosSatCfdi {
  const fecha = new Date(`${cfdi.fecha || '1970-01-01'}T12:00:00Z`);
  const ivaTrasladado = (cfdi.iva + cfdi.otrosTraslados);

  return {
    uuid: cfdi.uuid,
    rfcEmisor: cfdi.emisor.rfc,
    nombreEmisor: cfdi.emisor.nombre,
    rfcReceptor: cfdi.receptor.rfc,
    nombreReceptor: cfdi.receptor.nombre,
    total: cfdi.total,
    subtotal: cfdi.subtotal - cfdi.descuento,
    ivaTrasladado: Math.round(ivaTrasladado * 100) / 100,
    ivaRetenido: cfdi.ivaRetenido,
    isrRetenido: cfdi.isrRetenido,
    tipo: cfdi.tipo.toUpperCase() as 'I' | 'E' | 'P' | 'N',
    metodoPago: cfdi.metodoPago || 'PUE',
    formaPago: cfdi.formaPago,
    usoCfdi: cfdi.receptor.uso,
    sentido: sentido,
    estatusSat: cancelado ? 'cancelado' : 'vigente',
    fecha: fecha,
    xml: xml,
    serie: cfdi.serie,
    folio: cfdi.folio,
    moneda: cfdi.moneda || 'MXN',
  };
}

export type DatosInvoiceDesdeCfdi = {
  invoiceNumber: string;
  type: 'ACCOUNTS_PAYABLE' | 'ACCOUNTS_RECEIVABLE';
  status: 'SENT' | 'PAID' | 'CANCELLED';
  issueDate: Date;
  dueDate: Date;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  currency: string;
  cfdiUuid: string;
  cfdiXml: string;
  cfdiVersion: string;
  cfdiSerie: string | null;
  cfdiFolio: string | null;
  emisorRfc: string;
  emisorName: string | null;
  receptorRfc: string;
  receptorName: string | null;
  receptorZipCode: string | null;
  ivaRetenido: number;
  isrRetenido: number;
  origenSat: boolean;
  satEstatus: 'vigente' | 'cancelado';
  isCancelled: boolean;
  notes: string;
};

export function datosInvoiceDesdeCfdi(
  cfdi: CfdiLeido,
  xml: string,
  sentido: SentidoCfdi,
  cancelado = false,
): DatosInvoiceDesdeCfdi {
  const fecha = new Date(`${cfdi.fecha || '1970-01-01'}T12:00:00Z`);
  const recibido = sentido === 'recibido';
  return {
    invoiceNumber: `SAT-${cfdi.uuid.slice(0, 8)}`,
    type: recibido ? 'ACCOUNTS_PAYABLE' : 'ACCOUNTS_RECEIVABLE',
    status: cancelado ? 'CANCELLED' : 'SENT',
    issueDate: fecha,
    dueDate: new Date(fecha.getTime() + 30 * 86_400_000),
    subtotal: Math.round((cfdi.subtotal - cfdi.descuento) * 100) / 100,
    taxAmount: Math.round((cfdi.iva + cfdi.otrosTraslados) * 100) / 100,
    totalAmount: cfdi.total,
    paidAmount: 0,
    currency: cfdi.moneda || 'MXN',
    cfdiUuid: cfdi.uuid,
    cfdiXml: xml,
    cfdiVersion: cfdi.version || '4.0',
    cfdiSerie: cfdi.serie,
    cfdiFolio: cfdi.folio,
    emisorRfc: cfdi.emisor.rfc,
    emisorName: cfdi.emisor.nombre,
    receptorRfc: cfdi.receptor.rfc,
    receptorName: cfdi.receptor.nombre,
    receptorZipCode: cfdi.receptor.cp,
    ivaRetenido: cfdi.ivaRetenido,
    isrRetenido: cfdi.isrRetenido,
    origenSat: true,
    satEstatus: cancelado ? 'cancelado' : 'vigente',
    isCancelled: cancelado,
    notes: `Buzón SAT · ${sentido} · ${cfdi.tipo}`,
  };
}
/**
 * ¿Este CFDI entra a la cartera (`Invoice`)? Solo ingreso (I). Un complemento de pago (P) no es
 * deuda ni cobro nuevo; una nómina (N) timbrada fuera no es «por cobrar»; y una nota de crédito (E)
 * resta, no suma: como `Invoice` positiva inflaba la cuenta por pagar. Los tres se quedan en el
 * buzón (`SatCfdi`) y la nota de crédito la aplica la contadora contra su factura. FIN-02.
 */
export function entraACartera(tipo: string | null | undefined): boolean {
  return String(tipo ?? '').trim().toUpperCase() === 'I';
}
