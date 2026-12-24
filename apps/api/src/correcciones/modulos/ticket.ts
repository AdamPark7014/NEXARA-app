import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { esDireccion } from '../../me/equipo-alcance.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { nivelServicio } from '../../servicios/servicios-reglas.js';
import { ServiciosService } from '../../servicios/servicios.service.js';
import {
  dentroDeLaVentana,
  esDeHoy,
  esReciente,
  type ActorCorreccion,
  type AplicarCorreccion,
  type ModuloCorregible,
  type OpcionInterna,
} from '../correcciones-reglas.js';
import { PersonasCorreccionService } from '../personas.service.js';

const QUE: Record<string, 'entrada' | 'salida' | 'resuelto' | 'cierre'> = {
  'quitar-entrada': 'entrada',
  'seguir-en-sitio': 'salida',
  'no-resuelto': 'resuelto',
  'reabrir-ticket': 'cierre',
};

/** Un ticket de servicio (`registro` = su id): entrada, salida, resuelto o cierre por error. */
@Injectable()
export class TicketCorregible implements ModuloCorregible {
  readonly modulo = 'ticket';

  constructor(
    private readonly prisma: PrismaService,
    private readonly servicios: ServiciosService,
    private readonly personas: PersonasCorreccionService,
  ) {}

  private async ticket(registro: string, companyId: number) {
    const id = Number(registro);
    const t = Number.isInteger(id) && id > 0 ? await this.prisma.servicioTicket.findFirst({ where: { id, companyId } }) : null;
    if (!t) throw new NotFoundException('Ticket no encontrado');
    return t;
  }

  async leer(registro: string, actor: ActorCorreccion, companyId: number) {
    const t = await this.ticket(registro, companyId);
    const gestion = nivelServicio(actor) === 'gestion';
    const atiende = t.atiendeId === actor.id;
    if (!gestion && !atiende) throw new NotFoundException('Ticket no encontrado');
    const ahora = new Date();
    const [gente, visita] = await Promise.all([
      this.personas.activas(companyId),
      t.atiendeId
        ? this.prisma.servicioVisita.findFirst({ where: { ticketId: t.id, usuarioId: t.atiendeId }, orderBy: { entradaEn: 'desc' } })
        : null,
    ]);
    // Lo propio, solo en los primeros 10 minutos; después lo hace otro de gestión. Dirección, siempre.
    const manda = gestion && (!atiende || esDireccion(actor));
    const decidenIds = this.personas.jefeDe(actor.id, gente);
    const una = (o: { clave: string; titulo: string; detalle: string; boton: string; bandeja: string; cuando: Date | null; siempreSolo?: boolean }): OpcionInterna[] => {
      const base = { clave: o.clave, titulo: o.titulo, detalle: o.detalle };
      const ahorita = dentroDeLaVentana(o.cuando, ahora);
      if (atiende && (ahorita || o.siempreSolo)) return [this.personas.directa({ ...base, boton: o.boton, pideMotivo: !ahorita })];
      if (manda) return [this.personas.directa({ ...base, boton: o.boton })];
      if (!atiende || !esReciente(o.cuando, ahora)) return [];
      return [this.personas.pedida({ ...base, tituloParaQuienDecide: `${o.bandeja} ${t.folioTexto}`, decidenIds }, gente)];
    };

    const opciones: OpcionInterna[] = [];
    if (t.estado === 'EN_SITIO' && visita && !visita.salidaEn) {
      opciones.push(
        ...una({
          clave: 'quitar-entrada',
          titulo: 'La entrada se registró por error',
          detalle: 'Se quita esa entrada; las fotos se conservan.',
          boton: 'Quitar entrada',
          bandeja: 'Quitar su entrada en',
          cuando: visita.entradaEn,
          // Todavía no hay nada entregado que esconder: la quita sola el mismo día.
          siempreSolo: esDeHoy(visita.entradaEn, ahora),
        }),
      );
    }
    if (t.estado === 'ASIGNADO' && visita?.salidaEn && esDeHoy(visita.salidaEn, ahora)) {
      opciones.push(
        ...una({
          clave: 'seguir-en-sitio',
          titulo: 'La salida se registró por error',
          detalle: 'La visita sigue abierta desde su entrada.',
          boton: 'Quitar salida',
          bandeja: 'Quitar su salida de',
          cuando: visita.salidaEn,
        }),
      );
    }
    if (t.estado === 'RESUELTO') {
      opciones.push(
        ...una({
          clave: 'no-resuelto',
          titulo: 'Todavía no está resuelto',
          detalle: 'El ticket vuelve a quedar abierto con quien lo atiende.',
          boton: 'Volver a abrir',
          bandeja: 'Volver a abrir',
          cuando: t.resueltoEn,
        }),
      );
    }
    if (t.estado === 'CERRADO' || t.estado === 'CANCELADO') {
      opciones.push(
        ...una({
          clave: 'reabrir-ticket',
          titulo: t.estado === 'CERRADO' ? 'Se cerró por error' : 'Se canceló por error',
          detalle: 'El ticket vuelve a quedar abierto.',
          boton: 'Reabrir ticket',
          bandeja: 'Reabrir',
          cuando: t.cerradoEn,
        }),
      );
    }
    return { titulo: t.folioTexto, personaId: t.atiendeId, opciones };
  }

  async aplicar({ registro, clave, datos, actor, companyId }: AplicarCorreccion): Promise<string> {
    const que = QUE[clave];
    if (!que) throw new BadRequestException('Esa corrección no existe');
    const t = await this.ticket(registro, companyId);
    // Una solicitud la puede aprobar el jefe directo, que no siempre es de gestión de servicios.
    if (nivelServicio(actor) === 'ninguno') {
      const gente = await this.personas.activas(companyId);
      if (!t.atiendeId || !this.personas.mandaSobre(actor, t.atiendeId, gente)) throw new ForbiddenException('No puedes corregir este ticket');
    }
    await this.servicios.deshacer(actor, companyId, t.id, que, { motivo: datos.motivo || 'Lo deshizo quien lo atiende', tecnicoId: t.atiendeId });
    return que === 'entrada' ? 'Entrada quitada' : que === 'salida' ? 'La visita sigue abierta' : 'Ticket abierto otra vez';
  }
}
