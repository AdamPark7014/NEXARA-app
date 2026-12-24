import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DocumentosService } from '../../documentos/documentos.service.js';
import { esDireccion } from '../../me/equipo-alcance.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { dentroDeLaVentana, esReciente, type ActorCorreccion, type AplicarCorreccion, type ModuloCorregible } from '../correcciones-reglas.js';
import { PersonasCorreccionService } from '../personas.service.js';

/** Un documento emitido por error (`registro` = su id): vuelve a ser borrador. Lo hace quien lo escribió o dirección. */
@Injectable()
export class DocumentoCorregible implements ModuloCorregible {
  readonly modulo = 'documento';

  constructor(
    private readonly prisma: PrismaService,
    private readonly documentos: DocumentosService,
    private readonly personas: PersonasCorreccionService,
  ) {}

  async leer(registro: string, actor: ActorCorreccion, companyId: number) {
    const id = Number(registro);
    const d =
      Number.isInteger(id) && id > 0
        ? await this.prisma.documento.findFirst({
            where: { id, companyId, deletedAt: null },
            select: { folio: true, estado: true, emitidoAt: true, createdById: true },
          })
        : null;
    const suyo = d?.createdById === actor.id;
    if (!d || (!suyo && !esDireccion(actor))) {
      throw new NotFoundException('Documento no encontrado');
    }
    const ahora = new Date();
    const opciones =
      d.estado === 'EMITIDO' && esReciente(d.emitidoAt, ahora)
        ? [
            this.personas.directa({
              clave: 'regresar-a-borrador',
              titulo: 'Se emitió por error',
              detalle: 'Vuelve a ser borrador con el mismo folio. Si ya lo mandaste, mejor haz otro a partir de este.',
              boton: 'Regresar a borrador',
              pideMotivo: !(suyo && dentroDeLaVentana(d.emitidoAt, ahora)),
            }),
          ]
        : [];
    return { titulo: d.folio, personaId: d.createdById, opciones };
  }

  async aplicar({ registro, clave, datos, actor, companyId }: AplicarCorreccion): Promise<string> {
    if (clave !== 'regresar-a-borrador') throw new BadRequestException('Esa corrección no existe');
    await this.documentos.regresarABorrador(companyId, Number(registro), { motivo: datos.motivo || 'Lo deshizo quien lo emitió', porId: actor.id });
    return 'El documento vuelve a ser borrador';
  }
}
