import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Max,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class InvoiceItemDto {
  @IsString()
  @MinLength(1)
  description!: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  quantity!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unitPrice!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  taxRate?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  productId?: number;

  @IsOptional()
  @IsString()
  satProductKey?: string;

  @IsOptional()
  @IsString()
  satUnitKey?: string;

  @IsOptional()
  @IsString()
  unitName?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  discount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  ivaRate?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  iepsRate?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  isrRetRate?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  ivaRetRate?: number;
}

export class CreateInvoiceDto {
  @IsString()
  @IsIn(['ACCOUNTS_RECEIVABLE', 'ACCOUNTS_PAYABLE'])
  type!: string;

  @IsDateString()
  issueDate!: string;

  @IsDateString()
  dueDate!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  clientId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  supplierId?: number;

  /** Proyecto de la vertiente Proyectos al que pertenece la factura. */
  @IsOptional()
  @IsInt()
  @Min(1)
  proyectoId?: number;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  cfdiUsage?: string;

  @IsOptional()
  @IsString()
  satPaymentForm?: string;

  @IsOptional()
  @IsString()
  satPaymentMethod?: string;

  @IsOptional()
  @IsString()
  emisorRfc?: string;

  @IsOptional()
  @IsString()
  emisorName?: string;

  @IsOptional()
  @IsString()
  emisorRegime?: string;

  @IsOptional()
  @IsString()
  receptorRfc?: string;

  @IsOptional()
  @IsString()
  receptorName?: string;

  @IsOptional()
  @IsString()
  receptorRegime?: string;

  @IsOptional()
  @IsString()
  receptorZipCode?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  exchangeRate?: number;

  @IsOptional()
  @IsString()
  cfdiSerie?: string;

  @IsOptional()
  @IsString()
  cfdiRelationType?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  cfdiRelatedUuids?: string[];

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => InvoiceItemDto)
  items!: InvoiceItemDto[];
}

export class UpdateInvoiceDraftDto {
  @IsOptional()
  @IsDateString()
  issueDate?: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsString()
  receptorRfc?: string;

  @IsOptional()
  @IsString()
  receptorName?: string;

  @IsOptional()
  @IsString()
  receptorRegime?: string;

  @IsOptional()
  @IsString()
  receptorZipCode?: string;

  @IsOptional()
  @IsString()
  cfdiUsage?: string;

  /** PUE | PPD (Mesa contable: se elige al preparar el CFDI). */
  @IsOptional()
  @IsString()
  satPaymentMethod?: string;

  /** Clave de forma de pago del SAT («03», «99»…). */
  @IsOptional()
  @IsString()
  satPaymentForm?: string;

  /** Pesos por unidad de la moneda de la factura, como lo publica el DOF (4 decimales). Solo si no va en pesos. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 }, { message: 'El tipo de cambio lleva hasta 4 decimales.' })
  @Min(0.0001, { message: 'El tipo de cambio debe ser mayor a cero.' })
  @Max(99999, { message: 'El tipo de cambio es demasiado grande.' })
  exchangeRate?: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InvoiceItemDto)
  items?: InvoiceItemDto[];
}

export class RegisterPaymentDto {
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsDateString()
  paymentDate!: string;

  @IsOptional()
  @IsString()
  method?: string;

  @IsOptional()
  @IsString()
  reference?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  bankAccountId?: number;

  /**
   * FIN-05: el depósito ya está en el estado de cuenta. El cobro se liga a ese movimiento y no se
   * crea otro (que luego salía dos veces).
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  movimientoExistenteId?: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  satPaymentForm?: string;

  @IsOptional()
  @IsString()
  speiTrackingKey?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  exchangeRate?: number;

  @IsOptional()
  @IsString()
  operationNumber?: string;

  @IsOptional()
  @IsBoolean()
  stampComplement?: boolean;
}

export class CancelInvoiceDto {
  @IsString()
  @MinLength(1)
  cancelReason!: string;

  @IsOptional()
  @IsString()
  substitutionUuid?: string;
}

export class CancelComplementDto {
  @IsOptional()
  @IsString()
  cancelReason?: string;

  @IsOptional()
  @IsString()
  substitutionUuid?: string;
}

/** Enviar la factura o el complemento por correo. Sin correo se usa el de facturación del cliente. */
export class EnviarFacturaDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  email?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  cc?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  mensaje?: string;
}

export class CreateCreditNoteDto {
  /** Cómo se le regresa al cliente («03», «15»…). Sin ella, la de la factura o 15 · Condonación. */
  @IsOptional()
  @IsString()
  satPaymentForm?: string;

  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  amount?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InvoiceItemDto)
  items?: InvoiceItemDto[];
}
