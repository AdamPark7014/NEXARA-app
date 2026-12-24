import { IsIn, IsInt, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { GRUPOS } from '../partidas-grupos.js';

export class CotizacionItemDto {
  /** Solo al editar: la partida que ya estaba. Lo que no venga en ella se conserva (`conservar-partidas.ts`). */
  @IsOptional()
  @IsInt()
  id?: number;

  @IsOptional()
  @IsInt()
  productId?: number;

  /** Grupo en la propuesta técnica. Si no viene se deduce del concepto. */
  @IsOptional()
  @IsIn([...GRUPOS])
  grupo?: string;

  /** Paquete que generó la partida («camara-bala-instalada»). */
  @IsOptional()
  @IsString()
  paqueteClave?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  paqueteCantidad?: number;

  @IsOptional()
  @IsString()
  category?: string;

  @IsString()
  name!: string;

  /** Etiqueta impresa («1», «1.1»). Vacío = el orden de captura. */
  @IsOptional()
  @IsString()
  partida?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  scope?: string;

  @IsOptional()
  @IsString()
  brand?: string;

  @IsOptional()
  @IsString()
  model?: string;

  /** Imagen del producto (columna opcional «Imagen» del PDF). */
  @IsOptional()
  @IsString()
  imagenUrl?: string;

  @IsOptional()
  @IsString()
  sku?: string;

  @IsOptional()
  @IsString()
  partNumber?: string;

  @IsOptional()
  @IsString()
  batchReference?: string;

  @IsOptional()
  @IsString()
  unit?: string;

  @IsInt()
  @Min(1)
  qty!: number;

  @IsNumber()
  @Min(0)
  unitPrice!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  unitCost?: number;

  @IsOptional()
  @IsInt()
  supplierId?: number;

  @IsOptional()
  @IsString()
  supplierSku?: string;

  @IsOptional()
  @IsInt()
  productCtId?: number;

  /** Mayorista homologado (CT, SYSCOM…). Sin él, una partida con `productCtId` se toma por CT. */
  @IsOptional()
  @IsString()
  supplierCode?: string;

  @IsOptional()
  @IsString()
  supplierWarehouseCode?: string;

  @IsOptional()
  @IsNumber()
  marginPercent?: number;

  @IsOptional()
  @IsInt()
  stockSnapshot?: number;

  @IsOptional()
  @IsInt()
  leadTimeDays?: number;

  @IsOptional()
  @IsString()
  scoreReason?: string;

  @IsOptional()
  @IsString()
  optimizationMode?: string;

  @IsInt()
  @Min(0)
  @Max(100)
  discount!: number;

  @IsInt()
  @Min(0)
  @Max(100)
  tax!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  ieps?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  retention?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  laborHours?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  laborRate?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  warrantyMonths?: number;

  @IsOptional()
  @IsString()
  deliveryTime?: string;

  @IsOptional()
  @IsString()
  countryOrigin?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
