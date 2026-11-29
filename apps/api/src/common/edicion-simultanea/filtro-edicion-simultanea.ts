import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { EdicionSimultaneaError, cuerpoDeRespuesta } from './edicion-simultanea.js';

/**
 * Responde el 409 de edición simultánea con su cuerpo completo (`codigo`, `message`, `actual`).
 *
 * Va con `@UseFilters` en cada ruta de edición, no como filtro global: el filtro global de errores
 * (`common/errors/all-exception.filter.ts`) solo contesta `statusCode`, `errorCode`, `code`, `message`, `suggestions`,
 * `timestamp` y `path`, y `actual` (la hora nueva y quién cambió el registro) no llegaría al cliente. Un filtro de
 * ruta se aplica antes que el global.
 */
@Catch(EdicionSimultaneaError)
export class FiltroEdicionSimultanea implements ExceptionFilter {
  private readonly logger = new Logger('EdicionSimultanea');

  catch(error: EdicionSimultaneaError, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const respuesta = http.getResponse<Response>();
    const peticion = http.getRequest<Request>();
    // Solo el método y el patrón de la ruta: nada del cuerpo ni de la persona.
    this.logger.warn(`409 ${peticion?.method ?? ''} ${typeof peticion?.route?.path === 'string' ? peticion.route.path : ''}`.trim());
    respuesta.status(HttpStatus.CONFLICT).json(cuerpoDeRespuesta(error.cuerpo));
  }
}
