import { OmitType, PartialType } from '@nestjs/mapped-types';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { VersionEsperada } from '../../common/edicion-simultanea/version-esperada.js';
import { CreateActivityDto } from './create-activity.dto.js';

export class UpdateActivityDto extends PartialType(OmitType(CreateActivityDto, ['trasladoDe'] as const)) {
  /**
   * El `updatedAt` de la actividad tal como lo cargó quien edita (texto ISO). Opcional: sin él no se comprueba
   * nada. Nunca se guarda (ver `common/edicion-simultanea`).
   */
  @VersionEsperada()
  versionEsperada?: string | null;

  /**
   * Motivo obligatorio (mín. 10 caracteres) cuando `estatus` pasa a «Cancelada». Solo lo aceptan
   * los superiores de quien la ejecuta; en cualquier otro cambio se ignora.
   */
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  cancelReason?: string;
}
