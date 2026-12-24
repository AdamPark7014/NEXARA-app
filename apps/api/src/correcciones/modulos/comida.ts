import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { LunchBreaksService } from '../../attendance/lunch/lunch-breaks.service.js';
import { horaAviso } from '../../notifications/notification-push-meta.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { workDateKey } from '../../common/time/workday.js';
import {
  dentroDeLaVentana,
  diaCorto,
  DIAS_PARA_PEDIR,
  fechaValida,
  horaDe,
  instanteDe,
  type ActorCorreccion,
  type AplicarCorreccion,
  type CampoCorreccion,
  type DatosCorreccion,
  type ModuloCorregible,
  type OpcionInterna,
} from '../correcciones-reglas.js';
import { PersonasCorreccionService, type PersonaCorta } from '../personas.service.js';

const QUE: Record<string, 'no-sali' | 'no-regrese' | 'hora-salida' | 'hora-regreso'> = {
  'no-sali': 'no-sali',
  'no-regrese': 'no-regrese',
  'hora-salida': 'hora-salida',
  'hora-regreso': 'hora-regreso',
};

/**
 * La comida de un día. `registro` = `AAAA-MM-DD` (la propia) o `AAAA-MM-DD:42` (la de la persona 42, para su jefe).
 * Los primeros 10 minutos uno la arregla solo; después la pide a su jefe. El jefe y dirección la arreglan directo.
 */
@Injectable()
export class ComidaCorregible implements ModuloCorregible {
  readonly modulo = 'comida';

  constructor(
    private readonly prisma: PrismaService,
    private readonly comidas: LunchBreaksService,
    private readonly personas: PersonasCorreccionService,
  ) {}

  private partes(registro: string, actorId: number) {
    const [dia, persona] = registro.split(':');
    const fecha = fechaValida(dia);
    const personaId = persona ? Number(persona) : actorId;
    if (!fecha || !Number.isInteger(personaId) || personaId <= 0) throw new NotFoundException('Esa comida no existe');
    return { dia: fecha, personaId };
  }

  private buscar(personaId: number, dia: string, companyId: number) {
    return this.prisma.lunchBreak.findFirst({
      where: { userId: personaId, companyId, date: new Date(`${dia}T00:00:00.000Z`) },
      select: { id: true, checkinTime: true, checkoutTime: true },
    });
  }

  async leer(registro: string, actor: ActorCorreccion, companyId: number) {
    const { dia, personaId } = this.partes(registro, actor.id);
    const propia = personaId === actor.id;
    const gente = await this.personas.activas(companyId);
    if (!propia && !this.personas.mandaSobre(actor, personaId, gente)) throw new NotFoundException('Esa comida no existe');
    const comida = await this.buscar(personaId, dia, companyId);
    const ahora = new Date();
    const hoy = workDateKey(ahora);
    const titulo = dia === hoy ? 'Comida de hoy' : `Comida del ${diaCorto(dia)}`;
    const limite = workDateKey(new Date(ahora.getTime() - DIAS_PARA_PEDIR * 86_400_000));
    if (!comida || dia < limite || dia > hoy) return { titulo, personaId, opciones: [] };

    const cuando = dia === hoy ? 'de hoy' : `del ${diaCorto(dia)}`;
    const campo = (etiqueta: string, valor: Date | null): CampoCorreccion[] => [
      { clave: 'hora', tipo: 'hora', etiqueta, obligatorio: true, valor: valor ? horaDe(valor) : null },
    ];
    const una = (o: { clave: string; titulo: string; detalle: string; boton: string; bandeja: string; reciente?: boolean; destructiva?: boolean; campos?: CampoCorreccion[] }) =>
      this.opcion(o, { propia, manda: this.personas.mandaSobre(actor, personaId, gente), personaId, gente });

    const opciones: OpcionInterna[] = [];
    if (comida.checkoutTime) {
      if (dia === hoy) {
        opciones.push(
          una({
            clave: 'no-regrese',
            titulo: propia ? 'Todavía no regreso de comer' : 'Todavía no regresa de comer',
            detalle: `Se quita el regreso de las ${horaAviso(comida.checkoutTime)}.`,
            boton: 'Quitar regreso',
            bandeja: `Quitar su regreso de comida de las ${horaAviso(comida.checkoutTime)}`,
            reciente: dentroDeLaVentana(comida.checkoutTime, ahora),
          }),
        );
      }
    } else {
      opciones.push(
        una({
          clave: 'no-sali',
          titulo: propia ? 'No salí a comer' : 'No salió a comer',
          detalle: `Se quita la salida a comer de las ${horaAviso(comida.checkinTime)}.`,
          boton: 'Quitar salida',
          bandeja: `Quitar su salida a comer ${cuando}`,
          reciente: dentroDeLaVentana(comida.checkinTime, ahora),
          destructiva: true,
        }),
      );
    }
    opciones.push(
      una({
        clave: 'hora-salida',
        titulo: 'La hora de salida está mal',
        detalle: `Quedó a las ${horaAviso(comida.checkinTime)}`,
        boton: 'Corregir',
        bandeja: `Cambiar su salida a comer ${cuando}, que quedó a las ${horaAviso(comida.checkinTime)}`,
        campos: campo('Hora en que salió a comer', comida.checkinTime),
      }),
    );
    if (comida.checkoutTime || dia < hoy) {
      opciones.push(
        una({
          clave: 'hora-regreso',
          titulo: comida.checkoutTime ? 'La hora de regreso está mal' : 'Falta el regreso',
          detalle: comida.checkoutTime ? `Quedó a las ${horaAviso(comida.checkoutTime)}` : 'No se registró el regreso ese día.',
          boton: 'Corregir',
          bandeja: comida.checkoutTime
            ? `Cambiar su regreso de comida ${cuando}, que quedó a las ${horaAviso(comida.checkoutTime)}`
            : `Poner su regreso de comida ${cuando}`,
          campos: campo('Hora en que regresó', comida.checkoutTime),
        }),
      );
    }
    return { titulo, personaId, opciones };
  }

  private opcion(
    o: { clave: string; titulo: string; detalle: string; boton: string; bandeja: string; reciente?: boolean; destructiva?: boolean; campos?: CampoCorreccion[] },
    q: { propia: boolean; manda: boolean; personaId: number; gente: PersonaCorta[] },
  ): OpcionInterna {
    const base = { clave: o.clave, titulo: o.titulo, detalle: o.detalle, destructiva: Boolean(o.destructiva), campos: o.campos ?? [] };
    if (q.propia && o.reciente) return this.personas.directa({ ...base, boton: o.boton, pideMotivo: false });
    if (q.manda) return this.personas.directa({ ...base, boton: o.boton });
    return this.personas.pedida({ ...base, tituloParaQuienDecide: o.bandeja, decidenIds: this.personas.jefeDe(q.personaId, q.gente) }, q.gente);
  }

  private hora(dia: string, clave: string, datos: DatosCorreccion): Date | undefined {
    if (!clave.startsWith('hora-')) return undefined;
    if (!datos.hora) throw new BadRequestException('Escribe la hora');
    const at = instanteDe(dia, datos.hora);
    if (at.getTime() > Date.now() + 60_000) throw new BadRequestException('Esa hora todavía no llega');
    return at;
  }

  async validar(p: { registro: string; clave: string; datos: DatosCorreccion; actor: ActorCorreccion; companyId: number }) {
    const { dia, personaId } = this.partes(p.registro, p.actor.id);
    const at = this.hora(dia, p.clave, p.datos);
    if (!at) return;
    const comida = await this.buscar(personaId, dia, p.companyId);
    if (!comida) throw new NotFoundException('Esa comida ya no está registrada');
    const mal =
      (p.clave === 'hora-regreso' && at.getTime() <= comida.checkinTime.getTime()) ||
      (p.clave === 'hora-salida' && comida.checkoutTime && at.getTime() >= comida.checkoutTime.getTime());
    if (mal) throw new BadRequestException('El regreso va después de la salida a comer');
  }

  async aplicar(p: AplicarCorreccion): Promise<string> {
    const { dia, personaId } = this.partes(p.registro, p.personaId ?? p.actor.id);
    const que = QUE[p.clave];
    if (!que) throw new BadRequestException('Esa corrección no existe');
    const comida = await this.buscar(personaId, dia, p.companyId);
    if (!comida) throw new NotFoundException('Esa comida ya no está registrada');
    if (personaId === p.actor.id) {
      const cuando = que === 'no-regrese' ? comida.checkoutTime : que === 'no-sali' ? comida.checkinTime : null;
      const gente = await this.personas.activas(p.companyId);
      if (!dentroDeLaVentana(cuando, new Date()) && !this.personas.mandaSobre(p.actor, personaId, gente)) {
        throw new ForbiddenException('Ya pasaron los 10 minutos: pídeselo a tu jefe.');
      }
    }
    await this.comidas.corregir(
      { lunchId: comida.id, que, at: this.hora(dia, p.clave, p.datos), motivo: p.datos.motivo || 'Lo deshizo la propia persona', porId: p.actor.id },
      p.companyId,
    );
    return que === 'no-sali' ? 'Se quitó la salida a comer' : que === 'no-regrese' ? 'Sigue en comida' : 'Hora corregida';
  }
}
