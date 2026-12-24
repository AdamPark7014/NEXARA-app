import { Injectable } from '@nestjs/common';
import type { IncidenciaPersonal } from '@prisma/client';
import { categoriaDe, type AvisoConMotivo } from '../../attendance/motivos-aviso.js';
import { ENTIDAD_RECORDATORIO } from '../../attendance/recordatorio-entrada.service.js';
import { WORKDAY_TIMEZONE, addDaysToKey, parseWorkDate, workDateKey, workDayStart } from '../../common/time/workday.js';
import { KpisEquipoService } from '../../me/kpis-equipo.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { diaDePrestamo, diasTarde } from '../../tool-requests/plazo-prestamo.js';

/** Un renglón de «Qué pasó, según los registros». `at`: instante exacto; `dia`: solo se sabe el día. */
export type HechoRegistrado = { at: string | null; dia: string; titulo: string; texto: string | null };

const hora = (d: Date) => new Intl.DateTimeFormat('es-MX', { timeZone: WORKDAY_TIMEZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
const contar = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const leido = (n: { isRead: boolean }) => (n.isRead ? 'Lo abrió.' : 'No lo ha abierto.');

const CONDICION: Record<string, string> = {
  BIEN: 'La regresó en buen estado.',
  DESGASTE: 'La regresó con desgaste.',
  DANADA: 'La regresó dañada.',
  INCOMPLETA: 'La regresó incompleta.',
  EXTRAVIADA: 'La reportó extraviada.',
};
const ESTADO_MOTIVO: Record<string, string> = { pendiente: 'Su jefe no lo ha revisado.', aceptado: 'Su jefe lo aceptó.', objetado: 'Su jefe no lo aceptó.' };

/** Lee en cada módulo qué quedó registrado de lo que pasó: nada se escribe a mano ni se copia. */
@Injectable()
export class IncidenciasHechosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly kpis: KpisEquipoService,
  ) {}

  async de(f: IncidenciaPersonal): Promise<HechoRegistrado[]> {
    const fecha = f.fecha.toISOString().slice(0, 10);
    const hechos =
      f.asunto === 'HERRAMIENTA_TARDE'
        ? await this.deHerramienta(f)
        : f.asunto === 'NO_CUMPLIDA'
          ? await this.deActividades(f, fecha)
          : f.asunto
            ? await this.deAsistencia(f, fecha)
            : this.deRh(f, fecha);
    return hechos.sort((a, b) => a.dia.localeCompare(b.dia) || (a.at ?? '').localeCompare(b.at ?? ''));
  }

  private deRh(f: IncidenciaPersonal, fecha: string): HechoRegistrado[] {
    const cantidad = f.cantidad == null ? null : Number(f.cantidad);
    return [
      {
        at: null,
        dia: fecha,
        titulo: `${f.concepto}.`,
        texto: [cantidad ? `Cantidad: ${cantidad}.` : null, f.justificanteUrl ? 'Tiene un justificante adjunto.' : null].filter(Boolean).join(' ') || null,
      },
    ];
  }

  private async deAsistencia(f: IncidenciaPersonal, fecha: string): Promise<HechoRegistrado[]> {
    const inicio = workDayStart(parseWorkDate(fecha));
    const fin = workDayStart(parseWorkDate(addDaysToKey(fecha, 1)));
    const columna = new Date(`${fecha}T00:00:00.000Z`);
    const [dia, checadas, motivos, avisos] = await Promise.all([
      this.kpis
        .getEquipo({ id: 0, isSuperAdmin: true }, f.companyId, { desde: fecha, hasta: fecha }, f.userId, { conDias: true })
        .then((r) => r.personas[0]?.dias?.find((d) => d.fecha === fecha) ?? null)
        // Una cuenta desactivada ya no se mide: el resto de lo que pasó se enseña igual.
        .catch(() => null),
      this.prisma.attendance.findMany({
        where: { companyId: f.companyId, userId: f.userId, workDate: columna },
        orderBy: { timestamp: 'asc' },
        select: {
          type: true, timestamp: true, fueraDeSitio: true, sitioNombre: true, uniformeOk: true, uniformeRevisadoAt: true,
          uniformeRevisadoPor: { select: { nombre: true } }, registradaPor: { select: { nombre: true } }, motivoRegistro: true,
        },
      }),
      this.prisma.motivoAviso.findMany({ where: { companyId: f.companyId, userId: f.userId, fecha: columna, aviso: 'sin_entrada' }, orderBy: { createdAt: 'asc' } }),
      // El recordatorio de entrada deja un solo aviso en la campana, aunque suene varias veces.
      this.prisma.notification.findMany({
        where: { userId: f.userId, category: 'attendance', entityType: ENTIDAD_RECORDATORIO, relatedEntityId: f.userId, createdAt: { gte: inicio, lt: fin } },
        orderBy: { createdAt: 'asc' },
        take: 1,
        select: { createdAt: true, isRead: true },
      }),
    ]);
    const salida: HechoRegistrado[] = [];
    const entrada = checadas.find((c) => c.type === 'entrada');
    if (dia?.citado?.entrada) salida.push({ at: null, dia: fecha, titulo: `Su entrada era a las ${dia.citado.entrada}.`, texto: null });
    if (avisos.length) {
      salida.push({
        at: avisos[0]!.createdAt.toISOString(),
        dia: fecha,
        titulo: 'Se le recordó en su teléfono.',
        texto: leido(avisos[0]!),
      });
    }
    for (const m of motivos) {
      salida.push({
        at: m.createdAt.toISOString(),
        dia: fecha,
        titulo: `Avisó: ${(categoriaDe(m.aviso as AvisoConMotivo, m.categoria)?.etiqueta ?? m.categoria).toLowerCase()}.`,
        texto: [m.detalle, ESTADO_MOTIVO[m.estado]].filter(Boolean).join(' '),
      });
    }
    if (entrada) {
      salida.push({
        at: entrada.timestamp.toISOString(),
        dia: fecha,
        titulo: `Checó su entrada a las ${hora(entrada.timestamp)}.`,
        texto:
          [
            entrada.registradaPor ? `La registró ${entrada.registradaPor.nombre}${entrada.motivoRegistro ? `: ${entrada.motivoRegistro}` : ''}.` : null,
            entrada.fueraDeSitio ? 'Fuera de su sitio.' : entrada.sitioNombre ? `En ${entrada.sitioNombre}.` : null,
          ].filter(Boolean).join(' ') || null,
      });
      if (f.asunto === 'UNIFORME' && entrada.uniformeOk === false) {
        salida.push({
          at: entrada.uniformeRevisadoAt?.toISOString() ?? null,
          dia: entrada.uniformeRevisadoAt ? workDateKey(entrada.uniformeRevisadoAt) : fecha,
          titulo: 'Uniforme incompleto en su foto de entrada.',
          texto: entrada.uniformeRevisadoPor ? `Lo marcó ${entrada.uniformeRevisadoPor.nombre}.` : null,
        });
      }
    } else if (f.asunto === 'SIN_CHECADA') {
      salida.push({ at: null, dia: fecha, titulo: 'No registró su entrada.', texto: motivos.length ? null : 'Tampoco avisó por qué.' });
    }
    return salida;
  }

  private async deHerramienta(f: IncidenciaPersonal): Promise<HechoRegistrado[]> {
    if (!f.referenciaId) return [];
    const p = await this.prisma.toolRequest.findFirst({
      where: { id: f.referenciaId, companyId: f.companyId },
      select: {
        toolName: true, reason: true, status: true, pickedUpAt: true, deliveryDate: true, startDate: true, expectedReturnDate: true, returnDate: true,
        returnCondition: true, damageDescription: true, returnNotes: true, renewalCount: true, deliveredBy: { select: { nombre: true } },
      },
    });
    if (!p) return [];
    const vencio = diaDePrestamo(p.expectedReturnDate);
    const avisos = await this.prisma.notification.findMany({
      where: { userId: f.userId, entityType: 'ToolRequest', relatedEntityId: f.referenciaId, type: { in: ['TOOL_EXPIRATION_WARNING', 'TOOL_EXPIRATION_DUE'] } },
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true, isRead: true },
    });
    const salida: HechoRegistrado[] = [];
    const entrega = p.pickedUpAt ?? p.deliveryDate ?? p.startDate;
    salida.push({
      at: entrega.toISOString(),
      dia: workDateKey(entrega),
      titulo: `Se llevó ${p.toolName}.`,
      texto: [p.deliveredBy ? `Se la entregó ${p.deliveredBy.nombre}.` : null, p.renewalCount ? `Pidió ${contar(p.renewalCount, 'renovación', 'renovaciones')}.` : null].filter(Boolean).join(' ') || null,
    });
    if (vencio) salida.push({ at: null, dia: vencio, titulo: 'Ese día la tenía que regresar.', texto: null });
    if (avisos.length) {
      const primero = avisos[0]!.createdAt;
      salida.push({
        at: primero.toISOString(),
        dia: workDateKey(primero),
        titulo: `${contar(avisos.length, 'recordatorio', 'recordatorios')} en su teléfono.`,
        texto: avisos.length === 1 ? leido(avisos[0]!) : avisos.some((a) => a.isRead) ? 'Abrió al menos uno.' : 'No ha abierto ninguno.',
      });
    }
    if (p.returnDate) {
      const tarde = diasTarde(p.expectedReturnDate, workDateKey(p.returnDate));
      salida.push({
        at: p.returnDate.toISOString(),
        dia: workDateKey(p.returnDate),
        titulo: tarde > 0 ? `La regresó con ${contar(tarde, 'día', 'días')} de atraso.` : 'La regresó.',
        texto: [CONDICION[p.returnCondition ?? ''], p.damageDescription ?? p.returnNotes].filter(Boolean).join(' ') || null,
      });
    } else {
      const hoy = workDateKey(new Date());
      const tarde = diasTarde(p.expectedReturnDate, hoy);
      salida.push({ at: null, dia: hoy, titulo: 'No la ha regresado.', texto: tarde > 0 ? `Lleva ${contar(tarde, 'día', 'días')} de atraso.` : 'Se le amplió el plazo.' });
    }
    return salida;
  }

  private async deActividades(f: IncidenciaPersonal, fecha: string): Promise<HechoRegistrado[]> {
    const filas = await this.prisma.activityNonCompliance.findMany({
      where: { companyId: f.companyId, pendientesIds: { has: f.userId }, registradoAt: { gte: workDayStart(parseWorkDate(fecha)), lt: workDayStart(parseWorkDate(addDaysToKey(fecha, 3))) } },
      orderBy: { registradoAt: 'asc' },
      select: { activityId: true, limite: true, registradoAt: true, observaciones: true, reprogramadaPara: true, activity: { select: { titulo: true, anNumber: true } } },
    });
    const vistas = new Set<number>();
    return filas
      .filter((x) => workDateKey(x.limite ?? x.registradoAt) === fecha && !vistas.has(x.activityId) && vistas.add(x.activityId))
      .map((x) => ({
        at: (x.limite ?? x.registradoAt).toISOString(),
        dia: fecha,
        titulo: `${x.activity?.titulo || x.activity?.anNumber || `Actividad ${x.activityId}`}.`,
        texto:
          [
            x.limite ? `Se debía entregar a las ${hora(x.limite)}.` : 'No se entregó ese día.',
            x.observaciones,
            x.reprogramadaPara ? `Se reprogramó para el ${workDateKey(x.reprogramadaPara).split('-').reverse().slice(0, 2).join('/')}.` : null,
          ].filter(Boolean).join(' ') || null,
      }));
  }
}
