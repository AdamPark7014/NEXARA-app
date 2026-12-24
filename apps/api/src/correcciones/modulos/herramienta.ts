import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { esDireccion } from '../../me/equipo-alcance.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ToolRequestsService } from '../../tool-requests/tool-requests.service.js';
import { canManageTools, TOOLS_MANAGE_EMAILS } from '../../tool-requests/tools-access.js';
import { esReciente, type ActorCorreccion, type AplicarCorreccion, type ModuloCorregible, type OpcionInterna } from '../correcciones-reglas.js';
import { PersonasCorreccionService } from '../personas.service.js';

const QUE: Record<string, 'entrega' | 'devolucion' | 'rechazo'> = {
  'deshacer-entrega': 'entrega',
  'deshacer-devolucion': 'devolucion',
  'reabrir-rechazada': 'rechazo',
};

/** Un préstamo de herramienta (`registro` = id de la solicitud). Lo corrige quien administra herramientas; quien la pidió, lo pide. */
@Injectable()
export class HerramientaCorregible implements ModuloCorregible {
  readonly modulo = 'herramienta';

  constructor(
    private readonly prisma: PrismaService,
    private readonly herramientas: ToolRequestsService,
    private readonly personas: PersonasCorreccionService,
  ) {}

  async leer(registro: string, actor: ActorCorreccion, companyId: number) {
    const id = Number(registro);
    const p = Number.isInteger(id) && id > 0 ? await this.prisma.toolRequest.findFirst({ where: { id, companyId } }) : null;
    const suyo = p?.usuarioId === actor.id;
    const administra = canManageTools(actor.email);
    if (!p || (!suyo && !administra)) throw new NotFoundException('Préstamo no encontrado');
    const ahora = new Date();
    const gente = await this.personas.activas(companyId);
    const directo = administra && (!suyo || esDireccion(actor));
    const decidenIds = this.personas.conCorreo(TOOLS_MANAGE_EMAILS.slice(1), gente, actor.id);
    const opcion = (clave: string, titulo: string, detalle: string, boton: string, bandeja: string, cuando: Date | null): OpcionInterna[] => {
      if (directo) return [this.personas.directa({ clave, titulo, detalle, boton })];
      if (cuando && !esReciente(cuando, ahora)) return [];
      return [this.personas.pedida({ clave, titulo, detalle, tituloParaQuienDecide: bandeja, decidenIds }, gente)];
    };
    const opciones =
      p.status === 'IN_USE'
        ? opcion('deshacer-entrega', 'La entrega se registró por error', 'Vuelve a quedar lista para entregar.', 'Quitar entrega', `Quitar la entrega de ${p.toolName}`, p.deliveryDate)
        : p.status === 'RETURNED' || p.status === 'DAMAGED'
          ? opcion('deshacer-devolucion', 'La devolución se registró por error', 'La herramienta sigue en uso.', 'Quitar devolución', `Quitar la devolución de ${p.toolName}`, p.returnDate)
          : p.status === 'REJECTED'
            ? opcion('reabrir-rechazada', 'Se rechazó por error', 'La solicitud vuelve a esperar respuesta.', 'Reabrir solicitud', `Reabrir su solicitud de ${p.toolName}`, p.updatedAt)
            : [];
    return { titulo: p.toolName, personaId: p.usuarioId, opciones };
  }

  async aplicar({ registro, clave, datos, actor, companyId }: AplicarCorreccion): Promise<string> {
    const que = QUE[clave];
    if (!que) throw new BadRequestException('Esa corrección no existe');
    await this.herramientas.deshacerMovimiento(Number(registro), que, actor, datos.motivo, companyId);
    return que === 'entrega' ? 'Entrega quitada' : que === 'devolucion' ? 'Devolución quitada: sigue en uso' : 'Solicitud reabierta';
  }
}
