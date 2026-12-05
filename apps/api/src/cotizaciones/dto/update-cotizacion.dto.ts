import { Transform } from 'class-transformer';
import { IsArray, IsBoolean, IsDateString, IsEmail, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, Max, Min } from 'class-validator';
import { MARGEN_MODOS, margenDeEntrada, margenModoDeEntrada, type MargenModo } from '../cotizacion-totals.js';
import { CotizacionItemDto } from './cotizacion-item.dto.js';
import { SEGMENTOS } from '../terminos-segmento.js';
import { VersionEsperada } from '../../common/edicion-simultanea/version-esperada.js';

export class UpdateCotizacionDto {
  /**
   * El `updatedAt` de la cotización tal como lo cargó quien edita (texto ISO). Opcional: sin él no se comprueba
   * nada. Nunca se guarda (ver `common/edicion-simultanea`).
   */
  @VersionEsperada()
  versionEsperada?: string | null;

  /** El folio no se reescribe desde el cliente: se conserva el que emitió el servidor. */
  @IsOptional()
  @IsString()
  quoteNumber?: string;

  @IsOptional()
  @IsIn([...SEGMENTOS])
  segmento?: string;

  @IsOptional()
  @IsString()
  objetivo?: string;

  @IsOptional()
  @IsArray()
  alcanceBloques?: unknown[];

  @IsOptional()
  @IsArray()
  planos?: unknown[];

  /** Personalización del PDF (`cotizaciones/personalizacion.ts`); se normaliza al guardar. */
  @IsOptional()
  @IsObject()
  opciones?: Record<string, unknown>;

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

  /** Lleva IVA (el cliente requiere factura). false = sin IVA ni retenciones. */
  @IsOptional()
  @IsBoolean()
  conIva?: boolean;

  /**
   * Dónde se aplica `marginPercent`: `ANTES_IVA` (el margen sube el subtotal y los impuestos se calculan sobre lo
   * ya con margen) o `DESPUES_IVA` (el total ya con IVA × (1 + margen/100), la forma de siempre).
   * Sin el campo (o en `null`) se conserva el modo guardado: un PATCH parcial no lo borra.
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

  @IsOptional()
  @IsArray()
  items?: CotizacionItemDto[];
}
