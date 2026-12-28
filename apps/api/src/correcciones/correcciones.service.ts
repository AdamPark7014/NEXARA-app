import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, type SolicitudCorreccion } from '@prisma/client';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  fechaValida,
  horaValida,
  limpiarMotivo,
  MOTIVO_MIN,
  motivoAlcanza,
  publica,
  puedeDecidirSolicitud,
  type ActorCorreccion,
  type DatosCorreccion,
  type ModuloCorregible,
  type OpcionInterna,
} from './correcciones-reglas.js';
import { AltasService, loQueFalta, MODULO_ALTA } from './altas.service.js';
import { ActividadCorregible } from './modulos/actividad.js';
import { AsistenciaCorregible } from './modulos/asistencia.js';
import { ComidaCorregible } from './modulos/comida.js';
import { DocumentoCorregible } from './modulos/documento.js';
import { ExtraCorregible } from './modulos/extra.js';
import { HerramientaCorregible } from './modulos/herramienta.js';
import { KitCorregible } from './modulos/kit.js';
import { PermisoCorregible } from './modulos/permiso.js';
import { RecepcionCorregible } from './modulos/recepcion.js';
import { ReunionCorregible } from './modulos/reunion.js';
import { TicketCorregible } from './modulos/ticket.js';
import { VehiculoCorregible } from './modulos/vehiculo.js';

/** A dónde lleva el aviso de cada módulo a quien pidió la corrección. */
const URL_DE: Record<string, (registro: string) => string> = {
  asistencia: () => '/erp/asistencias',
  comida: () => '/erp/hr/lunch-breaks',
  actividad: (id) => `/erp/actividades/${id}`,
  vehiculo: () => '/erp/vehiculos',
  herramienta: () => '/erp/almacen/herramientas',
  kit: () => '/erp/almacen/herramientas?tab=mykit',
  ticket: (id) => `/erp/servicios/tickets/${id}`,
  permiso: () => '/erp/ausencias',
  extra: (id) => `/erp/asistencias/indicadores/${id.split(':')[0]}`,
  reunion: (id) => `/erp/reuniones?reunion=${id}`,
  documento: (id) => `/erp/documentos/${id}`,
  recepcion: () => '/erp/almacen?tab=por-recibir',
  [MODULO_ALTA]: () => '/erp/pizarra',
};

export type SolicitudDto = {
  id: number;
  clave: string;
  titulo: string;
  estado: 'pendiente' | 'aplicada' | 'rechazada' | 'cancelada' | 'vencida';
  motivo: string;
  respuesta: string | null;
  creada: string;
};

@Injectable()
export class CorreccionesService {
  private readonly logger = new Logger(CorreccionesService.name);
  private readonly modulos: Map<string, ModuloCorregible>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly avisos: NotificationsService,
    asistencia: AsistenciaCorregible,
    comida: ComidaCorregible,
    actividad: ActividadCorregible,
    vehiculo: VehiculoCorregible,
    herramienta: HerramientaCorregible,
    ticket: TicketCorregible,
    reunion: ReunionCorregible,
    permiso: PermisoCorregible,
    extra: ExtraCorregible,
    kit: KitCorregible,
    documento: DocumentoCorregible,
    recepcion: RecepcionCorregible,
    private readonly altas: AltasService,
  ) {
    this.modulos = new Map<string, ModuloCorregible>(
      [asistencia, comida, actividad, vehiculo, herramienta, ticket, reunion, permiso, extra, kit, documento, recepcion].map((m) => [m.modulo, m]),
    );
  }

  private modulo(clave: string): ModuloCorregible {
    const m = this.modulos.get(clave);
    if (!m) throw new NotFoundException('Ese módulo no tiene correcciones');
    return m;
  }

  /** Lo que se puede arreglar en un registro y lo que ya se pidió. Sin opciones ni solicitudes, el botón no sale. */
  async opciones(modulo: string, registro: string, actor: ActorCorreccion, companyId: number | null) {
    const empresa = requireCompanyId(companyId);
    const ahora = new Date();
    const leido = await this.modulo(modulo).leer(registro, actor, empresa);
    const solicitudes = await this.prisma.solicitudCorreccion.findMany({
      where: { companyId: empresa, personaId: actor.id, modulo, registro },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
    const vivas = new Set(solicitudes.filter((s) => estadoDe(s, ahora) === 'pendiente').map((s) => s.clave));
    return {
      titulo: leido.titulo,
      motivoMinimo: MOTIVO_MIN,
      // Lo que ya está pedido se ve como solicitud, no como botón otra vez.
      opciones: leido.opciones.filter((o) => !(o.modo === 'pedir' && vivas.has(o.clave))).map(publica),
      solicitudes: solicitudes.filter((s) => estadoDe(s, ahora) !== 'cancelada').map((s) => aDto(s, ahora)),
    };
  }

  private datos(opcion: OpcionInterna, body: Record<string, unknown>): DatosCorreccion {
    const motivo = limpiarMotivo(body?.motivo);
    if (opcion.pideMotivo && !motivoAlcanza(motivo)) throw new BadRequestException(`Escribe qué pasó (mínimo ${MOTIVO_MIN} letras)`);
    const datos: DatosCorreccion = { motivo, hora: null, fecha: null, regreso: null };
    for (const c of opcion.campos) {
      const valor = c.tipo === 'hora' ? horaValida(body?.[c.clave]) : fechaValida(body?.[c.clave]);
      if (!valor && c.obligatorio) throw new BadRequestException(`Falta: ${c.etiqueta.toLowerCase()}`);
      datos[c.clave] = valor;
    }
    return datos;
  }

  /** La hace en el momento o la pide, según lo que el servidor diga ahora (no lo que traía la pantalla). */
  async corregir(modulo: string, registro: string, body: Record<string, unknown>, actor: ActorCorreccion, companyId: number | null) {
    const empresa = requireCompanyId(companyId);
    const m = this.modulo(modulo);
    const leido = await m.leer(registro, actor, empresa);
    const opcion = leido.opciones.find((o) => o.clave === body?.clave);
    if (!opcion) throw new ConflictException('Eso ya no se puede corregir así: actualiza la pantalla.');
    const datos = this.datos(opcion, body);
    await m.validar?.({ registro, clave: opcion.clave, datos, actor, companyId: empresa });

    if (opcion.modo === 'directo') {
      const mensaje = await m.aplicar({ registro, clave: opcion.clave, datos, actor, personaId: null, companyId: empresa });
      // Quien ve cambiar algo suyo se entera de quién y por qué, aunque no lo haya pedido.
      if (leido.personaId && leido.personaId !== actor.id) {
        await this.avisar(
          [leido.personaId],
          {
            type: 'CORRECCION_RESUELTA',
            title: `${primer(actor.nombre) || 'Tu jefe'} corrigió algo tuyo`,
            message: [leido.titulo, mensaje, datos.motivo].filter(Boolean).join(' · ').slice(0, 300),
            relatedUrl: (URL_DE[modulo] ?? (() => '/erp'))(registro),
            entidad: Number.parseInt(registro, 10) || 0,
            entidadTipo: 'Correccion',
            quien: actor.id,
          },
          empresa,
        );
      }
      return { estado: 'hecho' as const, mensaje };
    }

    let fila: SolicitudCorreccion;
    try {
      fila = await this.prisma.solicitudCorreccion.create({
        data: {
          companyId: empresa,
          personaId: actor.id,
          modulo,
          registro,
          clave: opcion.clave,
          titulo: opcion.tituloParaQuienDecide.slice(0, 200),
          datos: { hora: datos.hora, fecha: datos.fecha, regreso: datos.regreso },
          motivo: datos.motivo,
          decidenIds: opcion.decidenIds,
          venceAt: opcion.venceAt,
        },
      });
    } catch (e) {
      // Doble toque: la primera ya quedó.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return { estado: 'pedida' as const, mensaje: `Ya se lo pediste a ${opcion.aQuien}` };
      }
      throw e;
    }
    await this.avisar(
      opcion.decidenIds.filter((id) => id !== actor.id),
      {
        type: 'CORRECCION_SOLICITADA',
        title: `${primer(actor.nombre) || 'Alguien de tu equipo'} pide una corrección`,
        message: `${fila.titulo}${enPalabras(datos)} · ${datos.motivo}`.slice(0, 300),
        relatedUrl: '/erp/approvals',
        entidad: fila.id,
        quien: actor.id,
      },
      empresa,
    );
    return { estado: 'pedida' as const, mensaje: `Se lo pediste a ${opcion.aQuien}. Te avisamos en cuanto conteste.` };
  }

  /** «Solicitar»: falta el cliente o el proyecto y quien asigna no puede darlo de alta. */
  async pedirAlta(body: { actividades?: unknown; extras?: unknown }, actor: ActorCorreccion, companyId: number | null) {
    const { fila, datos, aQuien } = await this.altas.pedir(body, actor, companyId);
    if (!fila) return { estado: 'pedida' as const, mensaje: `Ya se lo pediste a ${aQuien.nombre}` };
    await this.avisar(
      [aQuien.id],
      {
        type: 'CORRECCION_SOLICITADA',
        title: `${primer(actor.nombre) || 'Alguien de tu equipo'} solicita ${datos.clienteNuevo ? 'un cliente nuevo' : 'un proyecto nuevo'}`,
        message: `Pide abrir ${loQueFalta(datos)} porque no existe, para: ${fila.motivo}. Revísalo y, si hace falta, créalo.`.slice(0, 300),
        relatedUrl: '/erp/approvals',
        entidad: fila.id,
        quien: actor.id,
      },
      requireCompanyId(companyId),
    );
    return { estado: 'pedida' as const, mensaje: `Se lo solicitaste a ${aQuien.nombre}. Te avisamos en cuanto conteste.` };
  }

  /** Aprobarla la aplica con los permisos de quien aprueba. Si no se puede aplicar, sigue pendiente y se dice por qué. */
  async decidir(id: number, body: { aprobar?: unknown; nota?: unknown }, actor: ActorCorreccion, companyId: number | null) {
    const empresa = requireCompanyId(companyId);
    if (typeof body?.aprobar !== 'boolean') throw new BadRequestException('Di si la apruebas o la rechazas');
    const s = await this.prisma.solicitudCorreccion.findFirst({ where: { id, companyId: empresa } });
    if (!s) throw new NotFoundException('Solicitud no encontrada');
    if (!puedeDecidirSolicitud(actor, s)) throw new ForbiddenException('Esta corrección no te toca decidirla');
    if (s.estado !== 'PENDIENTE') throw new ConflictException('Esta corrección ya se decidió');
    const nota = limpiarMotivo(body.nota);
    const ahora = new Date();

    if (!body.aprobar) {
      if (nota.length < 3) throw new BadRequestException('Escribe por qué no');
      await this.cambiar(s.id, 'PENDIENTE', { estado: 'RECHAZADA', decididoPorId: actor.id, decididoAt: ahora, respuesta: nota });
      await this.responder(s, actor, `${s.modulo === MODULO_ALTA ? 'No se creó' : 'No se corrigió'}: ${nota}`, empresa);
      return { estado: 'rechazada' as const, mensaje: 'Se rechazó y se le avisó' };
    }

    if (s.venceAt && s.venceAt.getTime() < ahora.getTime()) {
      throw new BadRequestException('Ya pasó el día: ahora corrige la hora de salida desde Asistencias.');
    }
    // Se aparta antes de aplicarla: dos personas que la aprueban a la vez no la aplican dos veces.
    await this.cambiar(s.id, 'PENDIENTE', { estado: 'APLICADA', decididoPorId: actor.id, decididoAt: ahora, respuesta: nota || null });
    const d = (s.datos ?? {}) as { hora?: string | null; fecha?: string | null; regreso?: string | null };
    let mensaje: string;
    try {
      mensaje = s.modulo === MODULO_ALTA ? await this.altas.crear(s, actor, empresa) : await this.modulo(s.modulo).aplicar({
        registro: s.registro,
        clave: s.clave,
        datos: { hora: d.hora ?? null, fecha: d.fecha ?? null, regreso: d.regreso ?? null, motivo: s.motivo },
        actor,
        personaId: s.personaId,
        companyId: empresa,
      });
    } catch (e) {
      await this.prisma.solicitudCorreccion
        .updateMany({ where: { id: s.id, estado: 'APLICADA' }, data: { estado: 'PENDIENTE', decididoPorId: null, decididoAt: null, respuesta: null } })
        .catch((err: unknown) => this.logger.error(`Corrección ${s.id}: no se pudo regresar a pendiente (${String(err)})`));
      throw e;
    }
    await this.responder(s, actor, mensaje, empresa);
    return { estado: 'aplicada' as const, mensaje };
  }

  async cancelar(id: number, actor: ActorCorreccion, companyId: number | null) {
    const empresa = requireCompanyId(companyId);
    const r = await this.prisma.solicitudCorreccion.updateMany({
      where: { id, companyId: empresa, personaId: actor.id, estado: 'PENDIENTE' },
      data: { estado: 'CANCELADA', decididoAt: new Date(), decididoPorId: actor.id },
    });
    if (!r.count) throw new ConflictException('Esa solicitud ya se contestó');
    return { mensaje: 'Solicitud cancelada' };
  }

  private async cambiar(id: number, de: string, data: Prisma.SolicitudCorreccionUncheckedUpdateManyInput) {
    const r = await this.prisma.solicitudCorreccion.updateMany({ where: { id, estado: de }, data });
    if (!r.count) throw new ConflictException('Esta corrección ya se decidió');
  }

  private responder(s: SolicitudCorreccion, actor: ActorCorreccion, texto: string, companyId: number) {
    return this.avisar(
      [s.personaId],
      {
        type: 'CORRECCION_RESUELTA',
        title: `${primer(actor.nombre) || 'Tu jefe'} contestó tu ${s.modulo === MODULO_ALTA ? 'solicitud' : 'corrección'}`,
        message: `${deTu(s.titulo)} · ${texto}`.slice(0, 300),
        relatedUrl: (URL_DE[s.modulo] ?? (() => '/erp'))(s.registro),
        entidad: s.id,
        quien: actor.id,
      },
      companyId,
    );
  }

  /** Un aviso que falla no tumba la corrección. */
  private async avisar(
    ids: number[],
    a: { type: string; title: string; message: string; relatedUrl: string; entidad: number; entidadTipo?: string; quien: number },
    companyId: number,
  ) {
    for (const userId of new Set(ids)) {
      await this.avisos
        .createNotification({
          userId,
          type: a.type,
          category: 'correcciones',
          title: a.title,
          message: a.message,
          relatedEntityId: a.entidad,
          entityType: a.entidadTipo ?? 'SolicitudCorreccion',
          triggerUserId: a.quien,
          relatedUrl: a.relatedUrl,
          priority: 'high',
          companyId,
        })
        .catch((e: unknown) => this.logger.warn(`Aviso de corrección ${a.entidad} a u${userId}: ${String(e)}`));
    }
  }
}

/** «Reabrir su salida…» → «Reabrir tu salida…», sin tocar lo que va entre comillas (el título de una actividad). */
export function deTu(titulo: string): string {
  const [antes, ...resto] = titulo.split('«');
  return [antes!.replace(/\bsu\b/g, 'tu'), ...resto].join('«');
}

function enPalabras(d: DatosCorreccion): string {
  if (d.hora && d.regreso) return ` · de ${d.hora} a ${d.regreso}`;
  return d.hora ? ` · a las ${d.hora}` : '';
}

function primer(nombre: string | null | undefined): string {
  return String(nombre ?? '').trim().split(/\s+/)[0] ?? '';
}

export function estadoDe(s: { estado: string; venceAt: Date | null }, ahora: Date): SolicitudDto['estado'] {
  if (s.estado === 'PENDIENTE') return s.venceAt && s.venceAt.getTime() < ahora.getTime() ? 'vencida' : 'pendiente';
  return s.estado === 'APLICADA' ? 'aplicada' : s.estado === 'RECHAZADA' ? 'rechazada' : 'cancelada';
}

function aDto(s: SolicitudCorreccion, ahora: Date): SolicitudDto {
  return {
    id: s.id,
    clave: s.clave,
    titulo: deTu(s.titulo),
    estado: estadoDe(s, ahora),
    motivo: s.motivo,
    respuesta: s.respuesta,
    creada: s.createdAt.toISOString(),
  };
}
