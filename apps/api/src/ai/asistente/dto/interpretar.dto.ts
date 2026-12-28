import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';

/** Un mensaje del chat de «Asignar con IA»: lo que escribió la persona o lo que se le preguntó. */
export class MensajeChatDto {
  @IsIn(['persona', 'ia'])
  de!: 'persona' | 'ia';

  @IsString()
  @MaxLength(2000, { message: 'Un mensaje no puede pasar de 2000 caracteres.' })
  texto!: string;
}

export class InterpretarInstruccionDto {
  @IsNotEmpty({ message: 'Escribe qué necesitas.' })
  @IsString()
  @MaxLength(2000, { message: 'La instrucción no puede pasar de 2000 caracteres.' })
  texto!: string;

  /** Lo que ya se dijo en este pedido, en orden y sin contar `texto`: se interpreta todo junto. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(24, { message: 'El pedido ya es muy largo: empieza uno nuevo.' })
  @ValidateNested({ each: true })
  @Type(() => MensajeChatDto)
  conversacion?: MensajeChatDto[];

  /**
   * 2 = la pantalla enseña las preguntas en el chat y usa los tipos que manda la API. 3 = además pinta cada pregunta como un
   * módulo (sistema, cantidad, falla, cuándo). 4 = además enseña el proyecto y el cliente que se dan de alta al confirmar. Sin dato: una app anterior.
   */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(9)
  version?: number;
}
