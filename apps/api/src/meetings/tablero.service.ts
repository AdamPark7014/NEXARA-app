import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { workDateColumn, workDateKey } from '../common/time/workday.js';
import { esDireccion } from '../me/equipo-alcance.js';
import { OPEN_AGREEMENT_STATUSES } from './meeting-rhythm.js';
import { SELECT_VISIBILIDAD, conduceReuniones, organigrama, veReunion, visorDe } from './visibilidad.js';
import { MeetingsService, type FilaReunion } from './meetings.service.js';
import { LLAMADA_VIVA, cumplidoPorActividad } from './tablero.js';

/** Hasta dónde se asoma la agenda. */
const DIAS_AGENDA = 45;

type Quien = { id: number; nombre: string; avatarUrl: string | null };

export type AhoraReunion = {
  id: number;
  titulo: string;
  horaInicio: string | null;
  convoco: string | null;
  medio: FilaReunion['medio'];
  /** Desde cuándo está en curso; `null` mientras solo suena. */
  desde: Date | null;
  llamadaId: number | null;
  sonando: boolean;
  grabando: boolean;
  dentro: Quien[];
  /** Convocados que no han entrado. `sonando`: le está sonando ahora. */
  faltan: Array<Quien & { sonando: boolean }>;
  /** Invitados con link en la sala de espera. */
  esperando: Array<{ participanteId: number; nombre: string; empresa: string | null }>;
  salaCodigo: string | null;
  yoDentro: boolean;
  puede: { entrar: boolean; timbrar: boolean; admitir: boolean };
};

/**
 * El tablero de Reuniones (maqueta del 24-12-2026): las cifras del día, lo que está pasando ahora y la agenda. Todo
 * pasa por la misma regla de siempre (`veReunion`): cada quien ve donde estuvo y lo de su gente; dirección, todo.
 */
@Injectable()
export class TableroReunionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly meetings: MeetingsService,
  ) {}

  async tablero(user: any, companyId?: number | null, ahora: Date = new Date()) {
    const tenantId = requireCompanyId(companyId);
    const hoy = workDateColumn(ahora);
    const hasta = new Date(hoy.getTime() + DIAS_AGENDA * 24 * 3600_000);
    const [agenda, porAprobar, abiertos, llamadas, enVivo] = await Promise.all([
      this.meetings.list(tenantId, { desde: hoy.toISOString(), hasta: hasta.toISOString() }, user),
      this.minutasPorAprobar(tenantId, user),
      this.acuerdosAbiertos(user, tenantId),
      this.llamadasAtendidas(tenantId, user, ahora),
      this.ahora(tenantId, user),
    ]);
    const dia = workDateKey(ahora);
    return {
      hoy: dia,
      acceso: { convocar: conduceReuniones(user) },
      cifras: {
        reunionesHoy: agenda.filter((r) => esDelDia(r, dia) && r.estado !== 'CANCELADA' && r.medio !== 'LLAMADA').length,
        llamadasAtendidasHoy: llamadas,
        minutasPorAprobar: porAprobar,
        acuerdosAbiertos: abiertos.total,
      },
      ahora: enVivo,
      // La lista viene de la más nueva a la más vieja; la agenda se lee al revés, por día y hora.
      agenda: [...agenda].sort((a, b) => +new Date(a.fecha) - +new Date(b.fecha) || (a.horaInicio ?? '99').localeCompare(b.horaInicio ?? '99') || a.id - b.id),
    };
  }

  /** Las que quien pregunta puede aprobar. Quien no conduce reuniones no aprueba ninguna. */
  private async minutasPorAprobar(tenantId: number, user: any): Promise<number> {
    if (!conduceReuniones(user)) return 0;
    const filas = await this.prisma.meetingRecording.findMany({
      where: { companyId: tenantId, estado: 'LISTA', acuerdosConfirmadosAt: null, repartirAt: null, meeting: { estado: { not: 'CANCELADA' } } },
      select: { meeting: { select: SELECT_VISIBILIDAD } },
    });
    const usuarios = await organigrama(this.prisma);
    const visor = visorDe(user);
    return filas.filter((f) => veReunion(visor, f.meeting, usuarios)).length;
  }

  /** Llamadas de hoy que alguien contestó: las propias; dirección, todas (como el historial). */
  private llamadasAtendidas(tenantId: number, user: any, ahora: Date): Promise<number> {
    const visor = visorDe(user);
    return this.prisma.llamada.count({
      where: {
        companyId: tenantId,
        origen: { in: ['INTERNA', 'CLIENTE'] },
        contestadaAt: { not: null },
        meeting: { fecha: workDateColumn(ahora) },
        ...(esDireccion(visor) ? {} : { participantes: { some: { userId: visor.id } } }),
      },
    });
  }

  /**
   * Acuerdos sin cumplir: los propios y los de las reuniones que quien pregunta puede ver. Uno cuya actividad ya se
   * terminó no cuenta como abierto.
   */
  async acuerdosAbiertos(user: any, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const visor = visorDe(user);
    const filas = await this.prisma.meetingAgreement.findMany({
      where: { tipo: 'ACUERDO', estado: { in: OPEN_AGREEMENT_STATUSES }, meeting: { estado: { not: 'CANCELADA' } }, ...companyWhere(tenantId) },
      include: {
        responsable: { select: { id: true, nombre: true, avatarUrl: true } },
        activity: { select: { id: true, anNumber: true, titulo: true, estatus: true } },
        meeting: { select: { id: true, titulo: true, tipo: true, fecha: true, ...SELECT_VISIBILIDAD } },
      },
      orderBy: [{ fechaCompromiso: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      take: 500,
    });
    const usuarios = await organigrama(this.prisma);
    const conduce = conduceReuniones(user);
    const acuerdos = filas
      .filter((a) => !cumplidoPorActividad(a))
      .map((a) => ({ a, ve: veReunion(visor, a.meeting, usuarios), mio: a.responsableId === visor.id }))
      .filter(({ ve, mio }) => ve || mio)
      .map(({ a, ve, mio }) => ({
        ...this.meetings.decorar(a),
        // Quien solo es responsable no abre una reunión que no le toca: ve su acuerdo, sin la liga.
        meeting: { id: a.meeting.id, titulo: a.meeting.titulo, tipo: a.meeting.tipo, fecha: a.meeting.fecha },
        mio,
        puede: { mover: mio || (conduce && ve), abrirReunion: ve, crearActividad: conduce && ve && !a.activityId && Boolean(a.responsableId) },
      }));
    return { total: acuerdos.length, vencidos: acuerdos.filter((a) => a.vencido).length, acuerdos };
  }

  /** Lo que está pasando: juntas grabándose, videollamadas abiertas y las llamadas en las que uno está. */
  private async ahora(tenantId: number, user: any): Promise<AhoraReunion[]> {
    const visor = visorDe(user);
    const direccion = esDireccion(visor);
    const candidatas = await this.prisma.operationalMeeting.findMany({
      where: {
        ...companyWhere(tenantId),
        OR: [{ llamada: { estado: { in: LLAMADA_VIVA } } }, { grabacion: { estado: 'GRABANDO' } }],
      },
      select: { id: true },
      orderBy: { id: 'desc' },
      take: 40,
    });
    if (!candidatas.length) return [];
    const filas = (await this.meetings.listarPorIds(tenantId, candidatas.map((c) => c.id), user)).filter((f) => f.enCurso);
    if (!filas.length) return [];
    const detalle = new Map(
      (
        await this.prisma.operationalMeeting.findMany({
          where: { id: { in: filas.map((f) => f.id) } },
          select: {
            id: true,
            facilitadorId: true,
            salaCodigo: true,
            facilitador: { select: { id: true, nombre: true, avatarUrl: true } },
            asistentes: { select: { user: { select: { id: true, nombre: true, avatarUrl: true } } } },
            grabacion: { select: { iniciadaAt: true } },
            llamada: {
              select: {
                id: true, estado: true, origen: true, contestadaAt: true,
                participantes: { select: { id: true, userId: true, nombre: true, empresa: true, rol: true, estado: true }, orderBy: { id: 'asc' } },
              },
            },
          },
        })
      ).map((d) => [d.id, d]),
    );
    const salida: AhoraReunion[] = [];
    for (const f of filas) {
      const d = detalle.get(f.id);
      if (!d) continue;
      const viva = d.llamada && LLAMADA_VIVA.includes(d.llamada.estado) ? d.llamada : null;
      const convocados = new Map<number, Quien>();
      if (d.facilitador) convocados.set(d.facilitador.id, d.facilitador);
      for (const a of d.asistentes) convocados.set(a.user.id, a.user);
      const partes = viva?.participantes ?? [];
      const estadoDe = new Map<number, string>();
      for (const p of partes) if (p.userId) estadoDe.set(p.userId, p.estado);
      const yoDentro = estadoDe.get(visor.id) === 'DENTRO';
      const participo = estadoDe.has(visor.id);
      // Una llamada entre dos personas es suya: solo la ven aquí quienes están en ella (y las de clientes, dirección).
      if (viva && viva.origen !== 'REUNION' && !participo && !(direccion && viva.origen === 'CLIENTE')) continue;
      // Ya colgaron y la grabación está por cerrarse: no sigue «en curso».
      if (!viva && f.medio === 'LLAMADA') continue;
      const personas = [...convocados.values()];
      const sumados = partes.filter((p) => p.userId && !convocados.has(p.userId) && p.estado === 'DENTRO').map((p) => p.userId!);
      if (sumados.length) {
        personas.push(...(await this.prisma.user.findMany({ where: { id: { in: sumados } }, select: { id: true, nombre: true, avatarUrl: true } })));
      }
      const deFuera = partes
        .filter((p) => !p.userId && p.estado === 'DENTRO')
        .map((p) => ({ id: -p.id, nombre: p.empresa ? `${p.nombre ?? 'Invitado'}, de ${p.empresa}` : p.nombre ?? 'Invitado', avatarUrl: null }));
      const dentro = viva ? [...personas.filter((p) => estadoDe.get(p.id) === 'DENTRO'), ...deFuera] : personas;
      const esReunion = viva?.origen === 'REUNION';
      const personalDentro = [...estadoDe.values()].includes('DENTRO');
      const conduce = d.facilitadorId === visor.id || direccion;
      const convocado = convocados.has(visor.id);
      salida.push({
        id: f.id,
        titulo: f.titulo,
        horaInicio: f.horaInicio,
        convoco: d.facilitador?.nombre ?? null,
        medio: f.medio,
        desde: viva ? viva.contestadaAt : d.grabacion?.iniciadaAt ?? null,
        llamadaId: viva?.id ?? null,
        sonando: viva?.estado === 'SONANDO',
        grabando: f.minuta === 'GRABANDO',
        dentro,
        faltan: esReunion ? personas.filter((p) => estadoDe.get(p.id) !== 'DENTRO').map((p) => ({ ...p, sonando: estadoDe.get(p.id) === 'SONANDO' })) : [],
        esperando: partes.filter((p) => p.rol === 'INVITADO' && p.estado === 'ESPERANDO').map((p) => ({ participanteId: p.id, nombre: p.nombre ?? 'Invitado', empresa: p.empresa })),
        salaCodigo: esReunion ? d.salaCodigo : null,
        yoDentro,
        puede: {
          entrar: Boolean(esReunion && !yoDentro && (convocado || direccion)),
          timbrar: Boolean(esReunion && personalDentro && (yoDentro || conduce)),
          admitir: Boolean(esReunion && personalDentro && (yoDentro || conduce)),
        },
      });
    }
    return salida;
  }
}

const esDelDia = (r: { fecha: Date | string }, dia: string) => new Date(r.fecha).toISOString().slice(0, 10) === dia;
