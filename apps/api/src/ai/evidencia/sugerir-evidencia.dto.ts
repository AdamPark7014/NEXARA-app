import { IsOptional, IsString, MaxLength } from 'class-validator';

export class SugerirEvidenciaDto {
  @IsOptional()
  @IsString()
  @MaxLength(48)
  tipoClave?: string;

  @IsString()
  @MaxLength(200)
  titulo!: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  descripcion?: string;
}
