import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { motivoParaNoRegresarRh } from '../../common/aprobaciones/solicitud-aprobacion.service.js';
import { workDateKey } from '../../common/time/workday.js';
import { AusenciasService } from '../../hr/ausencias/ausencias.service.js';
import { fechasDeRango, puedeConAusenciaDe } from '../../hr/ausencias/ausencias-reglas.js';
import { HrService } from '../../hr/hr.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { diaCorto, type ActorCorreccion, type AplicarCorreccion, type ModuloCorregible, type OpcionInterna } from '../correcciones-reglas.js';
import { PersonasCorreccionService } from '../personas.service.js';

const dia = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Vacaciones o permiso ya decidido (`registro` = su id). Quien lo decidió (24 h), Recursos Humanos o dirección lo regresa
 * a pendiente. La persona avisa que ya no va a faltar y Recursos Humanos quita los días que faltan.
 */
@Injectable()
export class PermisoCorregible implements ModuloCorregible {
  readonly modulo = 'permiso';

  constructor(
    private readonly prisma: PrismaService,
    private readonly hr: HrService,
    private readonly ausencias: AusenciasService,
    private readonly personas: PersonasCorreccionService,
  ) {}

  private async buscar(registro: string, companyId: number) {
    const id = Number(registro);
    const fila = Number.isSafeInteger(id) && id > 0 ? await this.prisma.leaveRequest.findFirst({ where: { id, companyId } }) : null;
    if (!fila) throw new NotFoundException('Ese permiso no existe');
    return fila;
  }

  async leer(registro: string, actor: ActorCorreccion, companyId: number) {
    const permiso = await this.buscar(registro, companyId);
    const gente = await this.personas.activas(companyId);
    const propio = permiso.userId === actor.id;
    const alcanza = propio || puedeConAusenciaDe(actor, permiso.userId) || this.personas.mandaSobre(actor, permiso.userId, gente);
    const solicitud = await this.prisma.solicitudAprobacionRh.findFirst({ where: { companyId, leaveRequestId: permiso.id } });
    if (!alcanza && solicitud?.decididoPorId !== actor.id) throw new NotFoundException('Ese permiso no existe');

    const desde = dia(permiso.startDate);
    const hasta = dia(permiso.endDate);
    const cuando = desde === hasta ? `del ${diaCorto(desde)}` : `del ${diaCorto(desde)} al ${diaCorto(hasta)}`;
    const que = permiso.type === 'VACATION' ? 'vacaciones' : 'permiso';
    const opciones: OpcionInterna[] = [];

    if (solicitud && !motivoParaNoRegresarRh(solicitud, actor, new Date())) {
      opciones.push(
        this.personas.directa({
          clave: 'regresar',
          titulo: 'Regresar a pendiente',
          detalle: `Se quita la respuesta (${solicitud.estado === 'APROBADA' ? 'autorizado' : 'no autorizado'}) y se vuelve a decidir.`,
          boton: 'Regresar a pendiente',
        }),
      );
    }
    if (propio && permiso.status === 'APPROVED' && hasta >= workDateKey(new Date())) {
      const base = {
        clave: 'ya-no',
        titulo: 'Ya no voy a faltar',
        detalle: 'Se quitan los días que faltan y vuelves a tu horario de siempre.',
        destructiva: true,
      };
      opciones.push(
        puedeConAusenciaDe(actor, actor.id)
          ? this.personas.directa({ ...base, boton: 'Quitar días' })
          : this.personas.pedida(
              { ...base, tituloParaQuienDecide: `Quitar su ${que} ${cuando}: ya no va a faltar`, decidenIds: this.personas.conRol(['rh'], gente, actor.id) },
              gente,
            ),
      );
    }
    return { titulo: `${que === 'permiso' ? 'Permiso' : 'Vacaciones'} ${cuando}`, personaId: permiso.userId, opciones };
  }

  async aplicar(p: AplicarCorreccion): Promise<string> {
    const permiso = await this.buscar(p.registro, p.companyId);
    if (p.clave === 'regresar') {
      await this.hr.regresarLeave(permiso.id, p.actor.id, p.datos.motivo, p.companyId);
      return 'Volvió a pendiente';
    }
    if (p.clave !== 'ya-no') throw new BadRequestException('Esa corrección no existe');
    if (permiso.status !== 'APPROVED') throw new BadRequestException('Ese permiso ya no está autorizado');
    const hoy = workDateKey(new Date());
    // Los días que ya pasaron se quedan como estuvieron.
    const fechas = fechasDeRango({ desde: dia(permiso.startDate), hasta: dia(permiso.endDate) }).filter((f) => f >= hoy);
    if (!fechas.length) throw new BadRequestException('Esos días ya pasaron');
    await this.ausencias.quitar(p.actor, { userId: permiso.userId, fechas, motivo: p.datos.motivo }, p.companyId);
    return 'Se quitaron los días que faltaban';
  }
}
