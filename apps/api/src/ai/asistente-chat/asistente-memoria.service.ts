import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Turno } from './conversacion.js';

/** Lo que una conversación vieja ya no aporta como contexto de una pregunta nueva. */
const VENTANA_DE_CONTEXTO_MS = 3 * 3600 * 1000;

export type MensajeAsistente = {
  id: number;
  rol: 'persona' | 'asistente';
  texto: string;
  fuente: string | null;
  intencion: string | null;
  /** La respuesta se pidió con una mención en este grupo y se contestó en privado. */
  canalId: number | null;
  createdAt: Date;
};

/**
 * La conversación privada de cada persona con el Asistente (tabla `asistente_mensajes`). No es un canal del chat:
 * un jefe lee los canales de su equipo por supervisión, y esto es solo de quien pregunta. Todas las consultas
 * llevan `{ companyId, userId }` de la sesión; no hay ruta que lea la conversación de otra persona.
 */
@Injectable()
export class AsistenteMemoriaService {
  constructor(private readonly prisma: PrismaService) {}

  /** Los últimos turnos (de las últimas horas), del más viejo al más nuevo, para dar contexto a la IA. */
  async recientes(companyId: number, userId: number, turnos: number): Promise<Turno[]> {
    const filas = await this.prisma.asistenteMensaje.findMany({
      where: { companyId, userId, createdAt: { gte: new Date(Date.now() - VENTANA_DE_CONTEXTO_MS) } },
      orderBy: { id: 'desc' },
      take: Math.max(0, turnos),
      select: { rol: true, texto: true },
    });
    return filas.reverse().map((f) => ({ rol: f.rol === 'asistente' ? 'asistente' : 'persona', texto: f.texto }));
  }

  /** Guarda la pregunta y su respuesta juntas (o ninguna). */
  async guardarIntercambio(
    companyId: number,
    userId: number,
    d: { pregunta: string; respuesta: string; fuente: string; intencion: string; canalId: number | null },
  ): Promise<{ preguntaId: number; respuestaId: number }> {
    const [pregunta, respuesta] = await this.prisma.$transaction([
      this.prisma.asistenteMensaje.create({
        data: { companyId, userId, rol: 'persona', texto: d.pregunta, canalId: d.canalId },
        select: { id: true },
      }),
      this.prisma.asistenteMensaje.create({
        data: { companyId, userId, rol: 'asistente', texto: d.respuesta, fuente: d.fuente, intencion: d.intencion, canalId: d.canalId },
        select: { id: true },
      }),
    ]);
    return { preguntaId: pregunta.id, respuestaId: respuesta.id };
  }

  /** Una página de la conversación, del más viejo al más nuevo. `antesDe`: id del mensaje más viejo ya cargado. */
  async pagina(
    companyId: number,
    userId: number,
    opts: { antesDe?: number | null; limite?: number | null } = {},
  ): Promise<{ mensajes: MensajeAsistente[]; hayMas: boolean }> {
    const limite = Math.min(100, Math.max(1, Math.trunc(Number(opts.limite)) || 40));
    const antesDe = Number.isInteger(Number(opts.antesDe)) && Number(opts.antesDe) > 0 ? Number(opts.antesDe) : null;
    const filas = await this.prisma.asistenteMensaje.findMany({
      where: { companyId, userId, ...(antesDe ? { id: { lt: antesDe } } : {}) },
      orderBy: { id: 'desc' },
      take: limite + 1,
      select: { id: true, rol: true, texto: true, fuente: true, intencion: true, canalId: true, createdAt: true },
    });
    const hayMas = filas.length > limite;
    const mensajes = filas
      .slice(0, limite)
      .reverse()
      .map((f) => ({ ...f, rol: f.rol === 'asistente' ? ('asistente' as const) : ('persona' as const) }));
    return { mensajes, hayMas };
  }

  /** «Borrar conversación»: borra de verdad, no archiva. */
  async borrar(companyId: number, userId: number): Promise<{ borrados: number }> {
    const r = await this.prisma.asistenteMensaje.deleteMany({ where: { companyId, userId } });
    return { borrados: r.count };
  }
}
