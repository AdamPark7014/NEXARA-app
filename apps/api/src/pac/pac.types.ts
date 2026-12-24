/**
 * Tipos compartidos del módulo PAC (Proveedor Autorizado de Certificación).
 * Cada adapter (Facturama, SW Sapien, Finkok, Mock) implementa `IPacAdapter`.
 */

export type PacProvider = 'mock' | 'facturama' | 'sw' | 'finkok';

export interface PacStampInput {
  /** Folio interno del ERP — se mapea a `Folio` en CFDI 4.0. */
  invoiceNumber: string;
  /** Serie del CFDI (ej. "A"). */
  serie?: string | null;
  /** Folio del CFDI (numérico). Si se omite, se usa el sufijo numérico del invoiceNumber. */
  folio?: string | null;
  total: number;
  subtotal: number;
  taxTotal: number;
  currency: string;
  exchangeRate?: number | null;
  paymentForm?: string | null;
  paymentMethod?: string | null;
  cfdiUsage?: string | null;
  /** Tipo de comprobante: I = Ingreso (factura), E = Egreso (nota de crédito). */
  tipoComprobante?: 'I' | 'E';
  /** UUIDs relacionados (para notas de crédito / sustituciones). */
  relatedUuids?: string[];
  /** Tipo de relación SAT (01 = nota de crédito, 04 = sustitución, etc.). */
  relationType?: string;
  emisor: {
    rfc: string;
    name: string;
    regime?: string | null;
    zipCode?: string | null;
  };
  receptor: {
    rfc: string;
    name: string;
    zipCode?: string | null;
    regime?: string | null;
  };
  items: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    discount?: number;
    taxRate?: number;
    satProductKey?: string | null;
    satUnitKey?: string | null;
    zipCode?: string | null;
    unitName?: string | null;
    ivaRetAmount?: number;
    isrRetAmount?: number;
    iepsAmount?: number;
    iepsRate?: number;
  }>;
}

/** Entrada para timbrar un Complemento de Pago (CFDI tipo P, Pagos 2.0). */
export interface PacPaymentComplementInput {
  invoiceNumber: string;
  serie?: string | null;
  folio?: string | null;
  emisor: { rfc: string; name: string; regime?: string | null; zipCode?: string | null };
  receptor: { rfc: string; name: string; zipCode?: string | null; regime?: string | null };
  payment: {
    date: string; // ISO
    paymentForm: string; // FP01, FP03...
    amount: number;
    currency: string;
    exchangeRate?: number | null;
    operationNumber?: string | null;
  };
  /** Documentos relacionados que este pago liquida. */
  relatedDocs: Array<{
    uuid: string;
    serie?: string | null;
    folio?: string | null;
    currency: string;
    paymentMethod: string; // PPD
    partialityNumber: number; // NumParcialidad
    previousBalance: number; // ImpSaldoAnt
    amountPaid: number; // ImpPagado
    remainingBalance: number; // ImpSaldoInsoluto
    /** Tasa de IVA de la factura pagada, en porcentaje (16, 8, 0). Si falta se asume 16. */
    ivaRate?: number | null;
    /**
     * Impuestos de lo pagado, ya en proporción. Va cuando la factura mezcla tasas o lleva retenciones; sin él se
     * calcula un solo traslado con `ivaRate`.
     */
    impuestos?: ImpuestoDocumentoPagado[];
  }>;
}

export interface ImpuestoDocumentoPagado {
  nombre: 'IVA' | 'ISR';
  /** Fracción (0.16), no porcentaje. */
  tasa: number;
  base: number;
  importe: number;
  retencion: boolean;
}

export interface PacStampResult {
  /** Folio fiscal CFDI 4.0 (UUID). */
  uuid: string;
  /** Fecha oficial de timbrado en hora local SAT. */
  stampedAt: Date;
  /** Número de certificado SAT (20 dígitos). */
  satCertNumber: string;
  /** XML CFDI 4.0 timbrado (raw). */
  xml: string;
  /** Selo digital del CFDI. */
  satSignature?: string | null;
  /** PDF URL si el PAC también genera la representación impresa. */
  pdfUrl?: string | null;
  /** Provider que efectuó el timbrado. */
  provider: PacProvider;
  /** Identificador interno del CFDI en el PAC (Facturama lo pide para cancelar y descargar). */
  pacDocumentId?: string | null;
}

export interface PacCancelInput {
  uuid: string;
  emisorRfc: string;
  /** Motivo SAT 4.0: 01, 02, 03 o 04. */
  cancelReason: '01' | '02' | '03' | '04';
  /** UUID sustituto cuando cancelReason = 01. */
  substitutionUuid?: string | null;
  /** Identificador interno del CFDI en el PAC, si se guardó al timbrar. */
  pacDocumentId?: string | null;
  /** Serie y folio del CFDI: ayudan a encontrarlo en el PAC cuando no hay `pacDocumentId`. */
  serie?: string | null;
  folio?: string | null;
}

export interface PacCancelResult {
  /** `true` solo si ante el SAT ya quedó cancelado. */
  accepted: boolean;
  /** El SAT recibió la solicitud y falta que el cliente la acepte: el CFDI sigue vigente. */
  pendiente?: boolean;
  /** Hasta cuándo puede contestar el cliente, como lo dice el PAC. */
  plazo?: string | null;
  acuse?: string | null;
  cancelledAt: Date;
  provider: PacProvider;
}

/** Cómo está hoy un CFDI en el PAC. */
export type EstadoCfdiPac = 'vigente' | 'cancelado' | 'pendiente' | 'desconocido';

export interface SucursalPac {
  id: string;
  nombre: string;
  codigoPostal: string | null;
  series: string[];
}

/** Resultado de tocar la puerta del PAC sin gastar folios. */
export interface ConexionPac {
  estado: 'conectado' | 'credenciales' | 'sin_respuesta';
  sucursales: SucursalPac[];
}

export interface IPacAdapter {
  readonly provider: PacProvider;
  stamp(input: PacStampInput): Promise<PacStampResult>;
  cancel(input: PacCancelInput): Promise<PacCancelResult>;
  /** Timbra un Complemento de Pago (CFDI tipo P). Opcional por adapter. */
  stampPayment?(input: PacPaymentComplementInput): Promise<PacStampResult>;
  /** PDF del CFDI que generó el PAC, por su `pacDocumentId`. Opcional por adapter. */
  downloadPdf?(pacDocumentId: string): Promise<Buffer>;
  /** XML del CFDI, por su `pacDocumentId`. Opcional por adapter. */
  downloadXml?(pacDocumentId: string): Promise<string>;
  /** Cómo está el CFDI en el PAC, sin cambiar nada. Opcional por adapter. */
  estadoCfdi?(pacDocumentId: string): Promise<EstadoCfdiPac>;
  /** ¿Contesta el PAC, y qué sucursales y series tiene? Opcional por adapter. */
  conexion?(): Promise<ConexionPac>;
  /** Da de alta una serie en una sucursal. Opcional por adapter. */
  crearSerie?(sucursalId: string, serie: string, descripcion: string): Promise<void>;
  /**
   * Reintentar no duplica: antes de timbrar busca un CFDI vigente con la misma serie y folio. Solo así se puede
   * retomar una factura que se quedó en «timbrando».
   */
  readonly reintentoSeguro?: boolean;
}
