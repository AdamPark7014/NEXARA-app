import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';

class PerfilActualDto {
  @IsOptional() @IsString() @MaxLength(40) roleKey?: string | null;
  @IsOptional() @IsString() @MaxLength(120) puesto?: string | null;
  @IsOptional() @IsInt() departmentId?: number | null;
  @IsOptional() @IsInt() managerId?: number | null;
  @IsOptional() @IsArray() @ArrayMaxSize(60) @IsString({ each: true }) ocultas?: string[];
}

export class ProponerPerfilDto {
  @IsString()
  @MaxLength(2000)
  texto!: string;

  /** El formulario como está, para corregirlo con otra frase. */
  @IsOptional()
  @ValidateNested()
  @Type(() => PerfilActualDto)
  actual?: PerfilActualDto;
}
