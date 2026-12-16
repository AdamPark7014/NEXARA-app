import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateNested,
} from 'class-validator';

export class PartidaPlanDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  concepto!: string;

  @IsNumber()
  @Min(0)
  @Max(1_000_000)
  cantidad!: number;

  @IsNumber()
  @Min(0)
  @Max(1_000)
  horasPorUnidad!: number;
}

export class GuardarPlaneacionDto {
  @IsBoolean()
  foraneo!: boolean;

  @IsIn(['DIA', 'NOCHE'])
  turno!: 'DIA' | 'NOCHE';

  @IsInt()
  @Min(1)
  @Max(12)
  horasPorDia!: number;

  @IsInt()
  @Min(1)
  @Max(200)
  personas!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(7)
  diasPorSemana?: number;

  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => PartidaPlanDto)
  partidas!: PartidaPlanDto[];
}

export class RepartoPersonaDto {
  @IsInt()
  @Min(1)
  userId!: number;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  concepto!: string;

  @IsNumber()
  @Min(0)
  @Max(1_000_000)
  cantidad!: number;
}

/** Ajuste del plan por persona (punto 3.5). `parejo: true` quita el ajuste y vuelve al reparto parejo. */
export class GuardarRepartoDto {
  @IsOptional()
  @IsBoolean()
  parejo?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(2000)
  @ValidateNested({ each: true })
  @Type(() => RepartoPersonaDto)
  reparto?: RepartoPersonaDto[];
}
