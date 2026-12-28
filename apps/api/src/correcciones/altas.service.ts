/**
 * «Solicitar» de «Asignar con IA» (Adam, 27-12-2026: «Genaro solicitó abrir este nuevo cliente porque no existe… puedes
 * revisar y si es necesario crearlo»). Quien no da de alta clientes ni proyectos manda la actividad completa a quien sí;
 * al aprobarla se crean el cliente, el proyecto y las actividades con los permisos de quien aprueba.
 *
 * Vive en `solicitudes_correccion` con módulo «alta»: misma bandeja, mismos avisos y misma ruta para decidir.
 */
import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Prisma, type SolicitudCorreccion } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { createHash } from 'node:crypto';
import { ActivityTeamService } from '../activities/activity-team.service.js';
import { ActivityEvidenceFieldsService } from '../activities/evidence/activity-evidence-fields.service.js';
import { ActivityToolsService } from '../activities/tools/activity-tools.service.js';
import { ActivitiesService } from '../activities/activities.service.js';
import { CreateActivityDto } from '../activities/dto/create-activity.dto.js';
import { PropuestaAlCrearService } from '../activities/propuesta-al-crear.service.js';
import { leerQuienDaDeAlta } from '../activities/quien-da-de-alta.js';
import { tipoPorClave } from '../activities/tipos-actividad.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { workDateKey } from '../common/time/workday.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { puedeAltaRapidaDeProyecto } from '../projects/alta-rapida-access.js';
import { UsersService } from '../users/users.service.js';
import { gestionaElPadron } from '../ventas/client-access.js';
import type { ActorCorreccion } from './correcciones-reglas.js';

export const MODULO_ALTA = 'alta';
const MAX_ACTIVIDADES = 30;
type Payload = Record<string, unknown>;
/** Lo que la pantalla guarda después de crear: quién acompaña, qué se fotografía y qué herramienta llevan. */
type Extras = { equipo?: Array<{ userId: number; rol?: string; horasPlan?: number; indicaciones?: string }>; campos?: unknown[]; herramientas?: Array<{ descripcion: string; cantidad: number }> };
type DatosAlta = { clienteNuevo: string | null; proyectoNuevo: string | null; actividades: Payload[]; extras?: Extras[]; hechas: number };

const comparable = (t: unknown) => String(t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

function leerExtras(crudo: unknown): Extras {
  const x = (crudo && typeof crudo === 'object' ? crudo : {}) as Record<string, unknown>;
  const lista = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : []) as Array<Record<string, unknown>>;
  const equipo = lista(x.equipo, 20)
    .filter((m) => Number(m?.userId) > 0)
    .map((m) => ({
      userId: Number(m.userId),
      rol: m.rol === 'LEAD' ? 'LEAD' : 'TECNICO',
      ...(Number(m.horasPlan) > 0 ? { horasPlan: Number(m.horasPlan) } : {}),
      ...(texto(m.indicaciones) ? { indicaciones: texto(m.indicaciones)!.slice(0, 500) } : {}),
    }));
  const herramientas = lista(x.herramientas, 50)
    .filter((h) => texto(h?.descripcion))
    .map((h) => ({ descripcion: texto(h.descripcion)!.slice(0, 200), cantidad: Math.max(1, Math.round(Number(h.cantidad) || 1)) }));
  return { equipo, campos: lista(x.campos, 60), herramientas };
}

/** «el cliente «X» y su proyecto «Y»» */
export function loQueFalta(d: Pick<DatosAlta, 'clienteNuevo' | 'proyectoNuevo'>): string {
  if (d.clienteNuevo && d.proyectoNuevo) return `el cliente «${d.clienteNuevo}» y su proyecto «${d.proyectoNuevo}»`;
  return d.clienteNuevo ? `el cliente «${d.clienteNuevo}»` : `el proyecto «${d.proyectoNuevo}»`;
}

/** Si el día ya pasó mientras la revisaban, se recorre a hoy completa, con su misma duración. */
export function alDiaDeHoy(p: Payload, ahora: Date): Payload {
  const inicio = texto(p.fechaInicio) ?? texto(p.periodoInicio);
  if (!inicio) return p;
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(inicio) ? inicio : workDateKey(new Date(inicio));
  const dias = Math.round((Date.parse(workDateKey(ahora)) - Date.parse(dia)) / 86_400_000);
  if (!(dias > 0)) return p;
  const r = { ...p };
  for (const c of ['fechaInicio', 'fechaMaxima', 'fechaEntregaEsperada', 'periodoInicio', 'periodoFin']) {
    const v = texto(p[c]);
    if (!v) continue;
    const soloDia = /^\d{4}-\d{2}-\d{2}$/.test(v);
    const nuevo = new Date(new Date(v).getTime() + dias * 86_400_000).toISOString();
    r[c] = soloDia ? nuevo.slice(0, 10) : nuevo;
  }
  return r;
}

@Injectable()
export class AltasService {
  private readonly logger = new Logger(AltasService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly propuesta: PropuestaAlCrearService,
    private readonly actividades: ActivitiesService,
    private readonly moduleRef: ModuleRef,
  ) {}

  /** Guarda la solicitud. Devuelve a quién avisar, o `null` en `fila` si ya estaba pedida. */
  async pedir(body: { actividades?: unknown; extras?: unknown }, actor: ActorCorreccion & { departmentId?: number }, companyId: number | null) {
    const empresa = requireCompanyId(companyId);
    const lista = Array.isArray(body?.actividades) ? (body.actividades as Payload[]) : [];
    if (!lista.length || lista.length > MAX_ACTIVIDADES) throw new BadRequestException('No llegó ninguna actividad para solicitar');
    const limpias: Payload[] = [];
    for (const a of lista) limpias.push(await this.valida(a, actor.id));

    const extras = limpias.map((_, i) => leerExtras(Array.isArray(body.extras) ? body.extras[i] : null));

    const [primera] = limpias;
    const area = tipoPorClave(primera!.tipoClave)?.area;
    if (!area || area === 'operativo') throw new BadRequestException('Una actividad de Operativo no lleva cliente ni proyecto: asígnala directo.');
    const datos: DatosAlta = { clienteNuevo: texto(primera!.clienteNuevo), proyectoNuevo: texto(primera!.proyectoNuevo), actividades: limpias, extras, hechas: 0 };
    const llave = (p: Payload) => [comparable(p.clienteNuevo) || p.clientId || `f${p.proyectoNuevoClienteFinalId ?? ''}`, comparable(p.proyectoNuevo)].join('|');
    if (limpias.some((p) => llave(p) !== llave(primera!))) throw new BadRequestException('Solicita por separado lo que es de clientes o proyectos distintos');

    const faltaCliente = Boolean(datos.clienteNuevo) && !(await gestionaElPadron(this.prisma, actor));
    const faltaProyecto = Boolean(datos.proyectoNuevo) && !puedeAltaRapidaDeProyecto(actor);
    if (!faltaCliente && !faltaProyecto) throw new BadRequestException('Tú puedes crearlo: asígnala directo');
    await this.soloASuGente([...limpias.map((p) => Number(p.responsableId)), ...extras.flatMap((x) => (x.equipo ?? []).map((m) => m.userId))], actor, empresa);

    const aQuien = (await leerQuienDaDeAlta(this.prisma, Number(actor.id), empresa))[area];
    if (!aQuien) throw new BadRequestException('No hay a quién mandárselo: pídelo a dirección');
    const registro = createHash('sha1').update(`${area}|${llave(primera!)}`).digest('hex');
    const clave = datos.clienteNuevo ? 'cliente' : 'proyecto';
    try {
      const fila = await this.prisma.solicitudCorreccion.create({
        data: {
          companyId: empresa,
          personaId: actor.id,
          modulo: MODULO_ALTA,
          registro,
          clave,
          titulo: `Crear ${loQueFalta(datos)}`.slice(0, 200),
          datos: datos as unknown as Prisma.InputJsonValue,
          motivo: limpias.map((p) => String(p.titulo)).join(', ').slice(0, 400),
          decidenIds: [aQuien.id],
          venceAt: null,
        },
      });
      return { fila, datos, aQuien };
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
      await this.sumar(empresa, Number(actor.id), registro, clave, limpias, extras);
      return { fila: null, datos, aQuien };
    }
  }

  /** Ya la había pedido: lo nuevo se junta y un doble toque no repite nada. */
  private async sumar(companyId: number, personaId: number, registro: string, clave: string, nuevas: Payload[], extras: Extras[]) {
    const donde = { companyId, personaId, modulo: MODULO_ALTA, registro, clave, estado: 'PENDIENTE' };
    const fila = await this.prisma.solicitudCorreccion.findFirst({ where: donde });
    if (!fila) return;
    const d = fila.datos as unknown as DatosAlta;
    const ya = new Set(d.actividades.map((a) => JSON.stringify(a)));
    const cuales = nuevas.map((a, i) => ({ a, x: extras[i] ?? {} })).filter(({ a }) => !ya.has(JSON.stringify(a)));
    const faltan = cuales.map((c) => c.a);
    if (!faltan.length) return;
    if (d.actividades.length + faltan.length > MAX_ACTIVIDADES) throw new BadRequestException('Esa solicitud ya trae muchas actividades: espera a que la contesten');
    const actividades = [...d.actividades, ...faltan];
    await this.prisma.solicitudCorreccion.updateMany({
      where: { ...donde, id: fila.id },
      data: { datos: { ...d, actividades, extras: [...d.actividades.map((_, i) => d.extras?.[i] ?? {}), ...cuales.map((c) => c.x)] } as unknown as Prisma.InputJsonValue, motivo: actividades.map((p) => String(p.titulo)).join(', ').slice(0, 400) },
    });
  }

  /** Las mismas reglas que `POST /activities`: lo que no pasaría al crear no se manda a revisar. */
  private async valida(cruda: Payload, creadoPorId: number): Promise<Payload> {
    const plana = { ...cruda, creadoPorId };
    const dto = plainToInstance(CreateActivityDto, plana);
    const errores = await validate(dto as object, { whitelist: true, forbidNonWhitelisted: true });
    if (errores.length) {
      const motivo = errores.flatMap((e) => Object.values(e.constraints ?? {}))[0];
      throw new BadRequestException(motivo ?? 'La actividad no está completa');
    }
    if (!Number(dto.responsableId)) throw new BadRequestException('Elige quién la hace antes de solicitar');
    if (!texto(dto.clienteNuevo) && !texto(dto.proyectoNuevo)) throw new BadRequestException('Esa actividad ya tiene su cliente y su proyecto: asígnala directo');
    return JSON.parse(JSON.stringify(dto)) as Payload;
  }

  private async soloASuGente(ids: number[], actor: ActorCorreccion & { departmentId?: number }, companyId: number) {
    const otros = ids.filter((id) => id !== Number(actor.id));
    if (!otros.length) return;
    const gente = await this.moduleRef.get(UsersService, { strict: false }).findAssignableUsers(actor as never, companyId);
    const suyos = new Set(gente.map((g: { id: number }) => g.id));
    if (otros.some((id) => !suyos.has(id))) throw new ForbiddenException('Solo puedes pedir actividades para ti o para tu gente');
  }

  /** Crea lo que falta y asigna. Va guardando el avance: si algo falla a la mitad, al reintentar no se repite. */
  async crear(s: SolicitudCorreccion, actor: ActorCorreccion, companyId: number): Promise<string> {
    const d = s.datos as unknown as DatosAlta;
    for (let i = d.hechas; i < d.actividades.length; i++) {
      const p = { ...alDiaDeHoy(d.actividades[i]!, new Date()), creadoPorId: Number(actor.id) } as unknown as CreateActivityDto;
      const creada = await this.actividades.create(await this.propuesta.resolver(p, actor as never, companyId), companyId);
      await this.prisma.solicitudCorreccion.updateMany({ where: { id: s.id, companyId }, data: { datos: { ...d, hechas: i + 1 } as unknown as Prisma.InputJsonValue } });
      await this.completar(creada.id, d.extras?.[i] ?? {}, p, actor, companyId);
    }
    const n = d.actividades.length;
    return `Se creó ${loQueFalta(d)} y ${n === 1 ? 'se asignó la actividad' : `se asignaron ${n} actividades`}`;
  }

  /** La actividad ya quedó: si algo de esto falla no se deshace, se completa desde la actividad. */
  private async completar(id: number, x: Extras, p: CreateActivityDto, actor: ActorCorreccion, companyId: number) {
    const intenta = (que: string, hacer: () => Promise<unknown>) => hacer().catch((e: unknown) => this.logger.warn(`Alta: actividad ${id} sin ${que}: ${String(e)}`));
    for (const m of x.equipo ?? []) await intenta('equipo', () => this.moduleRef.get(ActivityTeamService, { strict: false }).addMember(id, m as never, companyId, Number(actor.id)));
    if (x.campos?.length) await intenta('campos de evidencia', () => this.moduleRef.get(ActivityEvidenceFieldsService, { strict: false }).definirCampos(id, x.campos, companyId));
    if (x.herramientas?.length) {
      const allowedKitUserIds = [Number(p.responsableId), ...(x.equipo ?? []).map((m) => m.userId)];
      await intenta('herramientas', () => this.moduleRef.get(ActivityToolsService, { strict: false }).definirRequisitos(id, { requisitos: x.herramientas, allowedKitUserIds }, companyId));
    }
  }
}
