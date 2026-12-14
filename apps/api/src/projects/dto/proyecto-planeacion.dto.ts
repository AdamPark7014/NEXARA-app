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
