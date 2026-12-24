import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { workDateKey } from '../../common/time/workday.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { diaCorto, fechaValida, type ActorCorreccion, type AplicarCorreccion, type ModuloCorregible } from '../correcciones-reglas.js';
import { PersonasCorreccionService } from '../personas.service.js';

/** Hasta cuántos días atrás se enseñan las decisiones de una persona: dos quincenas. */
const DIAS_ATRAS = 31;
const CLAVE = 'regresar-';
const columna = (dia: string) => new Date(`${dia}T00:00:00.000Z`);
const enHoras = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h ? `${h} h` : '', m || !h ? `${m} min` : ''].filter(Boolean).join(' ');
};

/**
 * Tiempo extra ya decidido de una persona. `registro` = `42` (sus decisiones recientes) o `42:AAAA-MM-DD` (la de ese día).
 * Lo regresa a pendiente quien podía decidirlo: su jefe o dirección, nunca la propia persona ni Recursos Humanos sin ser su
 * jefe. Lo que ya se pagó, o está en una semana cerrada, no se mueve desde aquí.
 */
@Injectable()
export class ExtraCorregible implements ModuloCorregible {
  readonly modulo = 'extra';

  constructor(
    private readonly prisma: PrismaService,
    private readonly personas: PersonasCorreccionService,
  ) {}

  private async partes(registro: string, actor: ActorCorreccion, companyId: number) {
    const [persona, dia] = registro.split(':');
    const personaId = Number(persona);
    const fecha = dia === undefined ? null : fechaValida(dia);
    const mal = !Number.isSafeInteger(personaId) || personaId <= 0 || (dia !== undefined && !fecha);
    const gente = mal ? [] : await this.personas.activas(companyId);
    if (mal || personaId === actor.id || !this.personas.mandaSobre(actor, personaId, gente)) {
      throw new NotFoundException('Ese tiempo extra no existe');
    }
    return { personaId, fecha };
  }

  /** `null` si se puede mover. */
  private async porQueNo(personaId: number, dia: string, companyId: number): Promise<string | null> {
    const d = columna(dia);
    const [pago, periodo, semana] = await Promise.all([
      this.prisma.employeePayment.findFirst({
        where: { companyId, userId: personaId, status: 'Pagado', deletedAt: null, periodFrom: { lte: d }, periodTo: { gte: d } },
        select: { id: true },
      }),
      this.prisma.nominaPagoPeriodo.findFirst({
        where: { companyId, userId: personaId, anuladoAt: null, desde: { lte: d }, hasta: { gte: d } },
        select: { id: true },
      }),
      this.prisma.nominaSemana.findFirst({ where: { companyId, estado: 'CERRADA', inicio: { lte: d }, fin: { gte: d } }, select: { id: true } }),
    ]);
    if (pago || periodo) return 'ya se pagó';
    return semana ? 'su semana de nómina está cerrada' : null;
  }

  async leer(registro: string, actor: ActorCorreccion, companyId: number) {
    const { personaId, fecha } = await this.partes(registro, actor, companyId);
    const desde = workDateKey(new Date(Date.now() - DIAS_ATRAS * 86_400_000));
    const filas = await this.prisma.overtimeApproval.findMany({
      where: {
        companyId,
        userId: personaId,
        estado: { in: ['APROBADO', 'RECHAZADO'] },
        fecha: fecha ? columna(fecha) : { gte: columna(desde) },
      },
      orderBy: { fecha: 'desc' },
      take: 31,
    });
    const conMotivo = await Promise.all(
      filas.map(async (f) => {
        const dia = f.fecha.toISOString().slice(0, 10);
        return { f, dia, no: await this.porQueNo(personaId, dia, companyId) };
      }),
    );
    const bloqueo = fecha ? conMotivo[0]?.no : null;
    return {
      titulo: fecha ? `Tiempo extra del ${diaCorto(fecha)}${bloqueo ? `: ${bloqueo}` : ''}` : 'Tiempo extra ya decidido',
      personaId,
      opciones: conMotivo
        .filter((x) => !x.no)
        .map(({ f, dia }) =>
          this.personas.directa({
            clave: `${CLAVE}${dia}`,
            titulo: fecha ? 'Regresar a pendiente' : `Regresar a pendiente el ${diaCorto(dia)}`,
            detalle: f.estado === 'APROBADO' ? `${enHoras(f.minutos)} aprobado. Deja de contar para la nómina hasta que se decida otra vez.` : `${enHoras(f.minutos)} rechazado. Se vuelve a decidir.`,
            boton: 'Regresar a pendiente',
          }),
        ),
    };
  }

  async aplicar(p: AplicarCorreccion): Promise<string> {
    const { personaId } = await this.partes(p.registro, p.actor, p.companyId);
    const dia = p.clave.startsWith(CLAVE) ? fechaValida(p.clave.slice(CLAVE.length)) : null;
    if (!dia) throw new BadRequestException('Esa corrección no existe');
    const no = await this.porQueNo(personaId, dia, p.companyId);
    if (no) throw new ForbiddenException(`Ese día ya no se mueve desde aquí: ${no}.`);
    await this.prisma.$transaction(async (tx) => {
      const antes = await tx.overtimeApproval.findFirst({ where: { companyId: p.companyId, userId: personaId, fecha: columna(dia) } });
      if (!antes || antes.estado === 'PENDIENTE') throw new ConflictException('Ese día ya está pendiente: actualiza la pantalla.');
      const r = await tx.overtimeApproval.updateMany({
        where: { id: antes.id, estado: antes.estado },
        data: { estado: 'PENDIENTE', aprobadoPorId: null, nota: null },
      });
      if (!r.count) throw new ConflictException('Alguien lo cambió antes: actualiza la pantalla.');
      await tx.auditLog.create({
        data: {
          entityType: 'overtime_approval',
          entityId: antes.id,
          action: 'extra_a_pendiente',
          previousData: JSON.parse(JSON.stringify(antes)),
          changes: { motivo: p.datos.motivo, de: antes.estado, a: 'PENDIENTE' },
          userId: p.actor.id,
          companyId: p.companyId,
          source: 'correccion',
        },
      });
    });
    return 'Volvió a pendiente';
  }
}
