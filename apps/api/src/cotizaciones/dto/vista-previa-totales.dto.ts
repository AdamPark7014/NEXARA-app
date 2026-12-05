import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator';
import { MARGEN_MODOS, margenDeEntrada, margenModoDeEntrada, type MargenModo } from '../cotizacion-totals.js';
import { VISTA_PREVIA_MAX_PARTIDAS } from '../totales-vista-previa.js';

/**
 * Cuerpo de `POST /api/cotizaciones/vista-previa`. Los límites de margen, anticipo e IVA son los de
 * `CreateCotizacionDto`; las partidas se aceptan igual que al guardar (cada número se normaliza, lo demás se ignora).
 */
export class VistaPreviaTotalesDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(VISTA_PREVIA_MAX_PARTIDAS, { message: `Máximo ${VISTA_PREVIA_MAX_PARTIDAS} partidas` })
  items?: unknown[];

  /** Porcentaje sobre el total ya con IVA. 20 → total × 1.20. Null lo quita. */
  @IsOptional()
  @Transform(({ value }) => margenDeEntrada(value))
  @IsNumber()
  @Min(-100)
  @Max(1000)
  marginPercent?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  depositPercent?: number;

  /** Lleva IVA (el cliente requiere factura). false = sin IVA ni retenciones. Por omisión, true. */
  @IsOptional()
  @IsBoolean()
  conIva?: boolean;

  /**
   * Dónde se aplica `marginPercent`: `ANTES_IVA` (el margen sube el subtotal y los impuestos se calculan sobre lo
   * ya con margen) o `DESPUES_IVA` (el total ya con IVA × (1 + margen/100), la forma de siempre).
   * Por omisión, `ANTES_IVA`, como al guardar una cotización nueva.
   */
  @IsOptional()
  @Transform(({ value }) => margenModoDeEntrada(value))
  @IsIn(MARGEN_MODOS)
  marginMode?: MargenModo;
}
