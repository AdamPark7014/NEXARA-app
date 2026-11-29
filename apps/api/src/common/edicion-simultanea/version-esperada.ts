import { applyDecorators } from '@nestjs/common';
import { IsDateString, IsOptional, MaxLength } from 'class-validator';

/**
 * `versionEsperada` en el cuerpo de una edición: el `updatedAt` del registro tal como lo cargó quien edita.
 * Opcional (las apps viejas no lo mandan) y siempre una fecha ISO. El `ValidationPipe` global trabaja con
 * `whitelist` y `forbidNonWhitelisted`: sin este decorador el campo se rechazaría con 400.
 *
 * El campo NUNCA se guarda: los servicios lo separan del cuerpo con `separarVersionEsperada` antes de escribir.
 */
export function VersionEsperada(): PropertyDecorator {
  return applyDecorators(
    IsOptional(),
    IsDateString({}, { message: 'La versión del registro no es una fecha válida.' }),
    MaxLength(40, { message: 'La versión del registro es demasiado larga.' }),
  );
}
