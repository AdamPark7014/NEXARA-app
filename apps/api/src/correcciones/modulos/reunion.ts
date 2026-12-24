import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { esDireccion } from '../../me/equipo-alcance.js';
import { MeetingsService } from '../../meetings/meetings.service.js';
import { organigrama, veReunion } from '../../meetings/visibilidad.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { esReciente, type ActorCorreccion, type AplicarCorreccion, type ModuloCorregible, type OpcionInterna } from '../correcciones-reglas.js';
import { PersonasCorreccionService } from '../personas.service.js';

/** Una junta cerrada por error (`registro` = su id). La reabre quien la conduce o dirección; quien estuvo, lo pide. */
@Injectable()
export class ReunionCorregible implements ModuloCorregible {
  readonly modulo = 'reunion';

  constructor(
    private readonly prisma: PrismaService,
    private readonly reuniones: MeetingsService,
    private readonly personas: PersonasCorreccionService,
  ) {}

  async leer(registro: string, actor: ActorCorreccion, companyId: number) {
    const id = Number(registro);
    const r = Number.isInteger(id) && id > 0
      ? await this.prisma.operationalMeeting.findFirst({ where: { id, companyId }, include: { asistentes: { select: { userId: true } } } })
      : null;
    if (!r || !veReunion(actor, r, await organigrama(this.prisma))) throw new NotFoundException('Reunión no encontrada');
    const opciones: OpcionInterna[] = [];
    if (r.estado === 'REALIZADA' && esReciente(r.realizadaAt, new Date())) {
      const base = { clave: 'reabrir', titulo: 'Se cerró por error', detalle: 'Vuelve a estar programada, con su minuta y sus acuerdos.' };
      if (esDireccion(actor) || r.facilitadorId === actor.id) opciones.push(this.personas.directa({ ...base, boton: 'Reabrir junta' }));
      else {
        const gente = await this.personas.activas(companyId);
        const quien = r.facilitadorId && gente.some((g) => g.id === r.facilitadorId) ? [r.facilitadorId] : this.personas.jefeDe(actor.id, gente);
        opciones.push(this.personas.pedida({ ...base, tituloParaQuienDecide: `Reabrir la junta «${r.titulo}»`, decidenIds: quien }, gente));
      }
    }
    return { titulo: r.titulo, personaId: r.facilitadorId, opciones };
  }

  async aplicar({ registro, clave, datos, actor, companyId }: AplicarCorreccion): Promise<string> {
    if (clave !== 'reabrir') throw new BadRequestException('Esa corrección no existe');
    await this.reuniones.reabrir(Number(registro), { motivo: datos.motivo, porId: actor.id }, companyId);
    return 'Junta reabierta';
  }
}
