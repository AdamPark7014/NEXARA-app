import { IsOptional } from 'class-validator';
import { CreateActivityDto } from '../../activities/dto/create-activity.dto.js';

/**
 * Autoasignarse una actividad (`POST me/activities`). Responsable y creador son siempre quien la pide: los pone la
 * sesión, así que no se exigen. Las apps no los mandan al crear la actividad de una cotización y recibían un 400
 * (24-12-2026): desde el teléfono no se podía empezar una cotización sin tener ya una actividad.
 */
export class CreateMyActivityDto extends CreateActivityDto {
  @IsOptional()
  override creadoPorId!: number;

  @IsOptional()
  override responsableId!: number;
}
