import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ViaticoParteDto } from './viatico-reparto.dto.js';

/**
 * Asignación de viático a un beneficiario, sin evidencia previa.
 *
 * Mismo motivo que en el alta: sin validadores, `whitelist` rechazaba todas las
 * propiedades y la asignación nunca llegaba al servicio.
 */
export class AssignViaticoDto {
  /** Beneficiario del viático (obligatorio). */
  @Type(() => Number)
  @IsInt()
  usuarioId!: number | string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  actividadId?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  projectId?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  vehicleId?: number | null;

  /** COMBUSTIBLE | CASETA | HOSPEDAJE | ALIMENTACION | TRANSPORTE | OTROS */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  categoria?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  montoSolicitado!: number | string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  motivo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  concepto?: string;

  /** Reparto del anticipo entre varias actividades (opcional). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ViaticoParteDto)
  partes?: ViaticoParteDto[];

  /** A qué se carga: PROYECTO | SERVICIO | OPERATIVO (paquete G, 14-12-2026). */
  @IsOptional()
  @IsString()
  @MaxLength(12)
  destino?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  proyectoId?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  servicioClienteId?: number | null;

  /** Fuera de la ciudad: habilita hospedaje y casetas. Viene como texto en multipart. */
  @IsOptional()
  foraneo?: boolean | string;
}
