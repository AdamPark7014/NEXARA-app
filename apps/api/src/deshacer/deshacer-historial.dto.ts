import { IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Cuerpo de `POST /api/expediente/:tipo/:id/entradas/:entradaId/deshacer`. Todo es opcional: sin cuerpo también vale.
 * El `ValidationPipe` global usa `whitelist` y `forbidNonWhitelisted`: un campo que no esté aquí responde 400.
 */
export class DeshacerEntradaDto {
  /** Por qué se deshace (hasta 500 caracteres). Queda como la nota de la entrada nueva del Historial. */
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'El motivo no puede pasar de 500 caracteres' })
  motivo?: string;
}
