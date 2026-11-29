import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';

/** Largo de una nota del historial, ya recortada. */
export const NOTA_MIN = 1;
export const NOTA_MAX = 500;

/** Cuerpo de `POST /api/expediente/:tipo/:id/notas`. */
export class NotaExpedienteDto {
  /** La nota de la persona: de 1 a 500 caracteres después de quitar los espacios de los lados. */
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Escribe la nota.' })
  @Length(NOTA_MIN, NOTA_MAX, { message: `La nota debe tener de ${NOTA_MIN} a ${NOTA_MAX} caracteres.` })
  nota!: string;
}
