import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AttendanceService } from '../../attendance/attendance.service.js';
import { sinChecador } from '../../common/platform-accounts.js';
import { horaAviso } from '../../notifications/notification-push-meta.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { workDateKey } from '../../common/time/workday.js';
import {
  dentroDeLaVentana,
  diaCorto,
  DIAS_PARA_PEDIR,
  fechaValida,
  finDeHoy,
  horaDe,
  instanteDe,
  salidaDeLaJornada,
  type ActorCorreccion,
  type AplicarCorreccion,
  type CampoCorreccion,
  type DatosCorreccion,
  type ModuloCorregible,
  type OpcionInterna,
} from '../correcciones-reglas.js';
import { PersonasCorreccionService } from '../personas.service.js';

const ROLES_RH = ['rh'] as const;

/**
 * Mi jornada de un día (`registro` = `AAAA-MM-DD`, siempre la propia). La salida de hoy se reabre sola en 10 minutos;
 * después, y para una hora mal o una checada que faltó, se le pide a quien ya podía hacerlo: el jefe reabre la salida y
 * pone la checada que faltó; la hora y quitar una entrada, Recursos Humanos o dirección.
 */
@Injectable()
export class AsistenciaCorregible implements ModuloCorregible {
  readonly modulo = 'asistencia';

  constructor(
    private readonly prisma: PrismaService,
    private readonly asistencia: AttendanceService,
    private readonly personas: PersonasCorreccionService,
  ) {}

  private async jornada(personaId: number, dia: string, companyId: number) {
    const filas = await this.prisma.attendance.findMany({
      where: { userId: personaId, companyId, workDate: new Date(`${dia}T00:00:00.000Z`) },
      select: { id: true, type: true, timestamp: true },
      orderBy: { timestamp: 'asc' },
    });
    return {
      entrada: filas.find((f) => f.type === 'entrada') ?? null,
      salida: [...filas].reverse().find((f) => f.type === 'salida') ?? null,
    };
  }

  async leer(registro: string, actor: ActorCorreccion, companyId: number) {
    const dia = fechaValida(registro);
    if (!dia) throw new NotFoundException('Ese día no existe');
    const ahora = new Date();
    const hoy = workDateKey(ahora);
    const vacio = { titulo: 'Mi jornada', personaId: actor.id, opciones: [] as OpcionInterna[] };
    const limite = workDateKey(new Date(ahora.getTime() - DIAS_PARA_PEDIR * 86_400_000));
    if (sinChecador(actor) || dia > hoy || dia < limite) return vacio;

    const [{ entrada, salida }, gente] = await Promise.all([this.jornada(actor.id, dia, companyId), this.personas.activas(companyId)]);
    const jefe = this.personas.jefeDeAsistencia(actor.id, gente);
    const rh = this.personas.conRol(ROLES_RH, gente, actor.id);
    const cuando = dia === hoy ? 'de hoy' : `del ${diaCorto(dia)}`;
    const hora = (etiqueta: string, valor: Date | null): CampoCorreccion[] => [
      { clave: 'hora', tipo: 'hora', etiqueta, obligatorio: true, valor: valor ? horaDe(valor) : null },
    ];
    const opciones: OpcionInterna[] = [];

    if (salida && dia === hoy) {
      const base = { clave: 'reabrir-salida', titulo: 'Reabrir mi jornada', detalle: 'Se quita tu salida y sigues trabajando.' };
      opciones.push(
        dentroDeLaVentana(salida.timestamp, ahora)
          ? this.personas.directa({ ...base, boton: 'Reabrir', pideMotivo: false })
          : this.personas.pedida(
              { ...base, tituloParaQuienDecide: `Reabrir su salida de las ${horaAviso(salida.timestamp)}`, decidenIds: jefe, venceAt: finDeHoy(ahora) },
              gente,
            ),
      );
    }
    if (!entrada) {
      opciones.push(
        this.personas.pedida(
          {
            clave: 'poner-entrada',
            titulo: 'Olvidé registrar mi entrada',
            detalle: 'Di a qué hora llegaste.',
            tituloParaQuienDecide: `Poner su entrada ${cuando}`,
            campos: hora('Hora en que llegaste', null),
            decidenIds: jefe,
          },
          gente,
        ),
      );
    }
    if (entrada && !salida && dia < hoy) {
      opciones.push(
        this.personas.pedida(
          {
            clave: 'poner-salida',
            titulo: 'Olvidé registrar mi salida',
            detalle: 'Di a qué hora saliste.',
            tituloParaQuienDecide: `Poner su salida ${cuando}`,
            campos: hora('Hora en que saliste', null),
            decidenIds: jefe,
          },
          gente,
        ),
      );
    }
    if (entrada) {
      opciones.push(
        this.personas.pedida(
          {
            clave: 'hora-entrada',
            titulo: 'Mi hora de entrada está mal',
            detalle: `Quedó a las ${horaAviso(entrada.timestamp)}`,
            tituloParaQuienDecide: `Cambiar su entrada ${cuando}, que quedó a las ${horaAviso(entrada.timestamp)}`,
            campos: hora('Hora correcta', entrada.timestamp),
            decidenIds: rh,
          },
          gente,
        ),
      );
    }
    if (salida) {
      opciones.push(
        this.personas.pedida(
          {
            clave: 'hora-salida',
            titulo: 'Mi hora de salida está mal',
            detalle: `Quedó a las ${horaAviso(salida.timestamp)}`,
            tituloParaQuienDecide: `Cambiar su salida ${cuando}, que quedó a las ${horaAviso(salida.timestamp)}`,
            campos: hora('Hora correcta', salida.timestamp),
            decidenIds: rh,
          },
          gente,
        ),
      );
    }
    if (entrada) {
      opciones.push(
        this.personas.pedida(
          {
            clave: 'quitar-entrada',
            titulo: dia === hoy ? 'Hoy no trabajo' : 'Ese día no trabajé',
            detalle: 'Se quitan tu entrada y tu salida de ese día.',
            destructiva: true,
            tituloParaQuienDecide: `Quitar su jornada ${cuando}`,
            decidenIds: rh,
          },
          gente,
        ),
      );
    }
    return { titulo: dia === hoy ? 'Mi jornada de hoy' : `Mi jornada del ${diaCorto(dia)}`, personaId: actor.id, opciones };
  }

  /** La hora que se pide, ya revisada: que exista la checada, que no sea futura y que la entrada vaya antes de la salida. */
  private async horaPedida(dueno: number, dia: string, clave: string, datos: DatosCorreccion, companyId: number) {
    if (!datos.hora) throw new BadRequestException('Escribe la hora');
    const { entrada, salida } = await this.jornada(dueno, dia, companyId);
    const deEntrada = clave === 'poner-entrada' || clave === 'hora-entrada';
    const checada = clave === 'hora-entrada' ? entrada : clave === 'hora-salida' ? salida : null;
    if (clave.startsWith('hora-') && !checada) throw new BadRequestException('Esa checada ya no existe');
    const at = deEntrada ? instanteDe(dia, datos.hora) : salidaDeLaJornada(dia, datos.hora, entrada?.timestamp ?? null);
    if (at.getTime() > Date.now() + 60_000) throw new BadRequestException('Esa hora todavía no llega');
    if (deEntrada && salida && at.getTime() >= salida.timestamp.getTime()) {
      throw new BadRequestException(`La entrada va antes de la salida, que está a las ${horaAviso(salida.timestamp)}`);
    }
    if (checada && Math.abs(at.getTime() - checada.timestamp.getTime()) < 60_000 && horaDe(at) === horaDe(checada.timestamp)) {
      throw new BadRequestException('Es la misma hora que ya tiene');
    }
    return { at, checada };
  }

  async validar(p: { registro: string; clave: string; datos: DatosCorreccion; actor: ActorCorreccion; companyId: number }) {
    const dia = fechaValida(p.registro);
    if (dia && /^(poner|hora)-/.test(p.clave)) await this.horaPedida(p.actor.id, dia, p.clave, p.datos, p.companyId);
  }

  async aplicar({ registro, clave, datos, actor, personaId, companyId }: AplicarCorreccion): Promise<string> {
    const dia = fechaValida(registro);
    if (!dia) throw new NotFoundException('Ese día no existe');
    const dueno = personaId ?? actor.id;
    const { motivo } = datos;
    switch (clave) {
      case 'reabrir-salida': {
        if (dueno === actor.id) {
          await this.asistencia.deshacerMiSalida(actor.id, companyId);
          return 'Tu jornada sigue abierta';
        }
        const { salida } = await this.jornada(dueno, dia, companyId);
        if (!salida) throw new BadRequestException('Esa salida ya no existe: quizá ya se reabrió.');
        await this.asistencia.deshacerSalidaDe(actor, salida.id, { motivo }, companyId);
        return 'Jornada reabierta';
      }
      case 'poner-entrada':
      case 'poner-salida': {
        const type = clave === 'poner-entrada' ? 'entrada' : 'salida';
        const { at } = await this.horaPedida(dueno, dia, clave, datos, companyId);
        await this.asistencia.registrarPorJefe(actor, { userId: dueno, type, timestamp: at.toISOString(), motivo }, companyId);
        return type === 'entrada' ? 'Entrada registrada' : 'Salida registrada';
      }
      case 'hora-entrada':
      case 'hora-salida': {
        const { at, checada } = await this.horaPedida(dueno, dia, clave, datos, companyId);
        await this.asistencia.corregirChecada(actor, checada!.id, { timestamp: at.toISOString(), motivo }, companyId);
        return 'Hora corregida';
      }
      case 'quitar-entrada': {
        const { entrada } = await this.jornada(dueno, dia, companyId);
        if (!entrada) throw new BadRequestException('Esa entrada ya no existe');
        await this.asistencia.quitarEntrada(actor, entrada.id, { motivo, conSalida: true }, companyId);
        return 'Jornada quitada';
      }
      default:
        throw new BadRequestException('Esa corrección no existe');
    }
  }
}
