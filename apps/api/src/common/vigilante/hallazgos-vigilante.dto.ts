import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';
import { ESTADOS_HALLAZGO, NOTA_HALLAZGO_MAX, type EstadoHallazgo } from './hallazgos-vigilante.js';

/** Filtros de `GET /api/vigilante/hallazgos`. Todos opcionales; el pipe global rechaza cualquier otro parámetro. */
export class ListarHallazgosDto {
  /** Número de la regla del catálogo: `R3`, `R26a`. */
  @IsOptional()
  @IsString()
  @Matches(/^R\d{1,2}[a-c]?$/, { message: 'La regla va como R3 o R26a.' })
  regla?: string;

  @IsOptional()
  @IsIn([...ESTADOS_HALLAZGO], { message: 'El estado es abierto, resuelto o descartado.' })
  estado?: EstadoHallazgo;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'El límite es un número entero.' })
  @Min(1, { message: 'El límite mínimo es 1.' })
  @Max(200, { message: 'El límite máximo es 200.' })
  limite?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'La página es un número entero.' })
  @Min(1, { message: 'La primera página es la 1.' })
  @Max(1000, { message: 'La página máxima es la 1000.' })
  pagina?: number;
}

/** Cuerpo de `POST /api/vigilante/hallazgos/:id/descartar`: por qué es un falso positivo (1 a 300 caracteres). */
export class DescartarHallazgoDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Escribe por qué se descarta.' })
  @Length(1, NOTA_HALLAZGO_MAX, { message: `La nota debe tener de 1 a ${NOTA_HALLAZGO_MAX} caracteres.` })
  nota!: string;
}
