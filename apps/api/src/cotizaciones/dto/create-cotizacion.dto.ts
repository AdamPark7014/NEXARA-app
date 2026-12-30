import { Transform } from 'class-transformer';
import { IsArray, IsBoolean, IsDateString, IsEmail, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, Max, Min } from 'class-validator';
import { MARGEN_MODOS, margenDeEntrada, margenModoDeEntrada, type MargenModo } from '../cotizacion-totals.js';
import { CotizacionItemDto } from './cotizacion-item.dto.js';
import { SEGMENTOS } from '../terminos-segmento.js';
import { DESTINOS_COTIZACION } from '../destino-cotizacion.js';

export class CreateCotizacionDto {
  /**
   * Folio. En Core **no se manda**: lo fija el servidor con la nomenclatura de quien cotiza y su
   * contador. Sigue siendo aceptado para no romper a quien ya lo enviaba (CRM legacy, importaciones).
   */
  @IsOptional()
  @IsString()
  quoteNumber?: string;

  /** Segmento del contrato: decide plantillas y términos. Obligatorio al crear desde Core. */
  @IsOptional()
  @IsIn([...SEGMENTOS])
  segmento?: string;

  /** 01 Objetivo del proyecto. */
  @IsOptional()
  @IsString()
  objetivo?: string;

  /** 02 Alcance: bloques reutilizables con sus parámetros. */
  @IsOptional()
  @IsArray()
  alcanceBloques?: unknown[];

  /** 03 Planos: anexos de la propuesta. */
  @IsOptional()
  @IsArray()
  planos?: unknown[];

  /** Personalización del PDF (`cotizaciones/personalizacion.ts`); se normaliza al guardar. */
  @IsOptional()
  @IsObject()
  opciones?: Record<string, unknown>;

  /** Actividad comercial que origina la cotización (queda ligada en los dos sentidos). */
  @IsOptional()
  @IsInt()
  activityId?: number;

  @IsOptional()
  @IsDateString()
  issueDate?: string;

  @IsOptional()
  @IsDateString()
  validUntil?: string;

  @IsOptional()
  @IsString()
  clientName?: string;

  @IsOptional()
  @IsString()
  clientCompany?: string;

  @IsOptional()
  @IsEmail()
  clientEmail?: string;

  @IsOptional()
  @IsString()
  clientPhone?: string;

  @IsOptional()
  @IsString()
  clientAddress?: string;

  @IsOptional()
  @IsString()
  atencion?: string;

  @IsOptional()
  @IsString()
  trabajo?: string;

  @IsOptional()
  @IsInt()
  salesClientId?: number;

  /**
   * El nombre todavía no es un cliente del padrón: se guarda como texto y no se da de alta. El editor
   * autoguarda mientras se escribe, y así nacieron clientes como «Benemer» o «Bodega de».
   */
  @IsOptional()
  @IsBoolean()
  clienteSinAlta?: boolean;

  /** PROYECTO | SERVICIO | OPERATIVO. Sin él, la que toca por el puesto de quien cotiza. */
  @IsOptional()
  @IsIn(DESTINOS_COTIZACION)
  area?: string;

  @IsOptional()
  @IsInt()
  opportunityId?: number;

  @IsOptional()
  @IsString()
  projectName?: string;

  @IsOptional()
  @IsString()
  scope?: string;

  @IsOptional()
  @IsString()
  paymentTerms?: string;

  @IsOptional()
  @IsString()
  deliveryTime?: string;

  @IsOptional()
  @IsString()
  preparedBy?: string;

  @IsOptional()
  @IsString()
  preparedRole?: string;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  depositPercent?: number;

  /** Porcentaje sobre el total ya con IVA. 20 → total × 1.20. Null lo quita. */
  @IsOptional()
  @Transform(({ value }) => margenDeEntrada(value))
  @IsNumber()
  @Min(-100)
  @Max(1000)
  marginPercent?: number | null;

  /** Lleva IVA (el cliente requiere factura). false = sin IVA ni retenciones. Por omisión, true. */
  @IsOptional()
  @IsBoolean()
  conIva?: boolean;

  /**
   * Dónde se aplica `marginPercent`: `ANTES_IVA` (el margen sube el subtotal y los impuestos se calculan sobre lo
   * ya con margen) o `DESPUES_IVA` (el total ya con IVA × (1 + margen/100), la forma de siempre).
   * Por omisión, `ANTES_IVA`: así nace una cotización nueva.
   */
  @IsOptional()
  @Transform(({ value }) => margenModoDeEntrada(value))
  @IsIn(MARGEN_MODOS)
  marginMode?: MargenModo;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsArray()
  items!: CotizacionItemDto[];
}
