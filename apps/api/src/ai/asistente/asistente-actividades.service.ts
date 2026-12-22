import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { UsersService } from '../../users/users.service.js';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { ClaudeService, type UsoClaude } from '../claude/claude.service.js';
import { ComplejidadService } from '../complejidad/complejidad.service.js';
import { ParametrosService } from '../../parametros/parametros.service.js';
import { TRAMO_MAX_FABRICA_M } from './elementos.js';
import {
  CONFIG_ASISTENTE,
  construirPropuestas,
  preguntasDe,
  peticionAsistente,
  planDeSalida,
  tiposQueCrea,
  tiposQueRecibe,
  type CatalogosNexara,
  type PropuestaActividad,
  type SalidaIA,
} from './asistente-actividades.js';
import { EstandarService } from '../estandar/estandar.service.js';
import { tiposDeTecnico } from './cliente-y-tipo.js';
import { mensajesDePersona, pedidoParaIa, respuestaDeAppAnterior, type MensajeChat, type PedidoReciente } from './conversacion.js';
import { mensajeDePreguntas, type Pregunta } from './preguntas.js';
import { sectoresDelCliente } from '../../ventas/client-sectors.js';
import { normalizar, nombresPropiosDe, palabrasUtiles } from './nombres.js';
import { alcanceDeAsignarConIa, type AlcanceAsignarConIa } from './quien-asigna.js';
import { accionesParaMi, soloParaQuienEscribe, tiposParaMi } from './para-mi.js';
import { horarioDePersona } from '../../me/kpis-equipo.js';
import { resolveAccessScheduleKey } from '../../integra/access-schedule-defaults.js';
import { ESTATUS_CERRADOS } from '../../activities/rellenar-tiempos.js';
import { fechaLocalISO } from './asistente-actividades.js';
import type { Ausencia, CargaDia } from './disponibilidad.js';
import { ENTIDAD_PROPUESTA_IA, bloqueLecciones, correcciones, guardable, reporteAprendizaje, type ActividadCreada, type PropuestaGuardada, type ReporteAprendizaje } from './aprendizaje.js';

/** Las lecciones se recalculan a lo más cada 6 h por empresa: el bloque queda igual entre llamadas y la caché sirve. */
const VIGENCIA_LECCIONES_MS = 6 * 60 * 60_000;
const DIAS_LECCIONES = 60;

/** Actividades recientes de las que se toman los nombres ya usados («Toks») y quién hace qué. */
const ACTIVIDADES_PARA_NOMBRES = 400;

/** Días hacia adelante de los que se leen permisos y carga. */
const VENTANA_DIAS = 21;

/** Las apps ya instaladas contestan sin el pedido original: se recuerda este rato para volver a leerlo completo. */
const RECORDAR_PEDIDO_MS = 20 * 60_000;
const TOPE_PEDIDOS = 300;
/** Si la ruta no contesta en este tiempo, la propuesta sale sin los minutos de traslado. */
const ESPERA_RUTA_MS = 2_500;

/** Lo que lee quien ya puede usar «Asignar con IA» cuando la IA no está: qué hacer en su lugar. */
export const MENSAJE_ASIGNAR_SIN_IA = '«Asignar con IA» no está disponible por ahora: usa «＋ Asignar» en Mi equipo.';

export type RespuestaAsistente = {
  propuestas: PropuestaActividad[];
  aclaracion: string | null;
  /** Lo que falta, junto y sin repetir: se contesta escribiendo en el chat. */
  preguntas: Pregunta[];
  /** Las mismas preguntas en un solo mensaje; null si no falta nada. */
  mensaje: string | null;
  uso: UsoClaude;
  /** Solo cuando la propuesta es para quien escribe (fila 3.17): quién es y a qué hora entra, para la tarjeta. */
  yo?: { id: number; nombre: string; email: string | null; horaEntrada: string | null };
  /**
   * Clientes y proyectos activos para que la tarjeta pueda cambiar el tipo (un servicio pide
   * cliente; una obra, proyecto) sin otra llamada. No van a la IA: no cuestan tokens.
   */
  opciones: {
    /** Qué tipos puede recibir cada quien, por su id. La pantalla ya no repite la lista. */
    recibe: Record<string, string[]>;
    clientes: Array<{ id: number; nombre: string; sectores?: string[] }>;
    proyectos: Array<{ id: number; nombre: string; clientId: number }>;
    /** Sucursales activas: el lugar de la tarjeta se elige de aquí o se escribe. */
    sucursales: Array<{
      id: number;
      nombre: string;
      clientId: number;
      branchNumber: string | null;
      city: string | null;
      state: string | null;
      address: string | null;
    }>;
  };
};

/**
 * Lo que se le puede asignar a cada quien aquí: la lista por correo y, para un técnico que nadie agregó a la lista, lo de
 * su puesto. Una app anterior revisa con su propia lista y bloquearía la tarjeta, así que a ella se le respeta la vieja.
 */
export function recibeEnAsistente(p: { email?: string | null; roleKey?: string | null; puesto?: string | null }, rolDeQuienAsigna: string | null | undefined, conChat: boolean) {
  const lista = tiposQueRecibe(p.email, rolDeQuienAsigna);
  if (!conChat || lista.some((t) => t === 'proyecto' || t === 'comercial')) return lista;
  return [...new Set([...lista, ...tiposDeTecnico(p.roleKey, p.puesto)])];
}

/** La app anterior contesta por tarjeta y agrega lo demás como nuevo: solo se le regresa la que contestó. */
export function laQueContesto(propuestas: PropuestaActividad[], r: { persona: string | null; titulo: string; cual: number; de: number }): PropuestaActividad[] {
  if (propuestas.length < 2) return propuestas;
  const deEsa = r.persona ? propuestas.filter((p) => normalizar(p.responsable?.nombre ?? p.textoResponsable) === normalizar(r.persona)) : [];
  const lista = deEsa.length ? deEsa : propuestas;
  const palabras = new Set(palabrasUtiles(r.titulo));
  const parecido = (p: PropuestaActividad) => palabrasUtiles(p.titulo).filter((w) => palabras.has(w)).length;
  const mismoLugar = propuestas.length === r.de ? propuestas[r.cual] : null;
  if (mismoLugar && lista.includes(mismoLugar) && lista.every((p) => parecido(p) <= parecido(mismoLugar))) return [mismoLugar];
  return [lista.reduce((m, p) => (parecido(p) > parecido(m) ? p : m))];
}

/** Para una app anterior, lo que impide crear va en `duda` (la única pregunta que sabe enseñar) y lo demás, en avisos. */
export function conPreguntaEnTarjeta(p: PropuestaActividad): PropuestaActividad {
  const faltan = p.preguntas.filter((q) => q.obligatoria && q.clave !== 'que' && q.clave !== 'quien');
  const otras = p.preguntas.filter((q) => !q.obligatoria && q.clave !== 'quien' && !p.avisos.includes(q.texto));
  if (!faltan.length && !otras.length) return p;
  const duda = p.duda ?? (faltan.length ? faltan.map((q) => q.texto).join(' ') : null);
  return {
    ...p,
    duda,
    faltantes: duda && !p.faltantes.includes('aclaración') ? ['aclaración', ...p.faltantes] : p.faltantes,
    avisos: [...p.avisos, ...otras.map((q) => q.texto)],
  };
}

/** Interpreta instrucciones en lenguaje natural y propone actividades (no crea nada). */
@Injectable()
export class AsistenteActividadesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly claude: ClaudeService,
    private readonly complejidad: ComplejidadService,
    @Optional() private readonly parametros?: ParametrosService,
    @Optional() private readonly estandar?: EstandarService,
  ) {}

  /** Lo último que pidió cada quien (`respuestaDeAppAnterior`). Solo en memoria: si el servidor reinicia, se pierde y ya. */
  private readonly pedidos = new Map<string, PedidoReciente>();

  private readonly leccionesPorEmpresa = new Map<number, { hasta: number; texto: string }>();

  /** Lo que la empresa corrigió a las propuestas en los últimos 60 días, listo para el prompt. Nunca tumba la llamada. */
  private async lecciones(tenantId: number): Promise<string> {
    const guardado = this.leccionesPorEmpresa.get(tenantId);
    if (guardado && guardado.hasta > Date.now()) return guardado.texto;
    let texto = '';
    try {
      const { lotes, porUsuario } = await this.propuestasYCreadas(tenantId, DIAS_LECCIONES);
      const lista = correcciones(lotes, porUsuario);
      const ids = [...new Set(lista.map((c) => c.creada.responsableId).filter((x): x is number => x != null))];
      const personas = ids.length
        ? await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true } })
        : [];
      texto = bloqueLecciones(lista, new Map(personas.map((p) => [p.id, p.nombre ?? ''] as [number, string]).filter(([, n]) => n)));
    } catch {
      texto = guardado?.texto ?? '';
    }
    this.leccionesPorEmpresa.set(tenantId, { hasta: Date.now() + VIGENCIA_LECCIONES_MS, texto });
    return texto;
  }

  /** Para su equipo, solo para sí (quien no tiene gente a cargo; fila 3.17) o nada (`quien-asigna.ts`). */
  alcance(user: Parameters<typeof alcanceDeAsignarConIa>[1]): Promise<AlcanceAsignarConIa> {
    return alcanceDeAsignarConIa(this.prisma, user);
  }

  /**
   * ¿Hay IA ahora? Si no, trae el motivo y una frase para la pantalla: la web ya no esconde el panel en silencio. Los
   * campos `motivo` y `mensaje` son nuevos y opcionales (una web vieja solo lee `disponible`).
   */
  estado(): { disponible: boolean; modelo: string; motivo?: 'ia_no_disponible'; mensaje?: string } {
    const disponible = this.claude.disponible();
    return {
      disponible,
      modelo: process.env.ANTHROPIC_ASSISTANT_MODEL || CONFIG_ASISTENTE.modelo,
      ...(disponible ? {} : { motivo: 'ia_no_disponible' as const, mensaje: MENSAJE_ASIGNAR_SIN_IA }),
    };
  }

  /**
   * `soloParaMi`: quien no tiene gente a cargo se autoasigna. La única persona del catálogo es quien escribe y toda
   * propuesta sale a su nombre (`para-mi.ts`); el prompt y la interpretación son los mismos.
   */
  async interpretar(
    texto: string,
    user: any,
    companyId: number | null,
    opciones: { soloParaMi?: boolean; conversacion?: readonly MensajeChat[]; version?: number } = {},
  ): Promise<RespuestaAsistente> {
    const tenantId = requireCompanyId(companyId);
    if (!(texto || '').trim()) throw new BadRequestException('Escribe qué necesitas.');
    // `version` 2: la pantalla pregunta en el chat. Sin ella es una app anterior, que solo entiende `duda` y su lista de tipos.
    const conChat = Number(opciones.version ?? 0) >= 2;
    const llave = `${tenantId}|${user?.id}`;
    const respuesta = conChat ? null : respuestaDeAppAnterior(texto, this.pedidos.get(llave), Date.now());
    const mensajes = respuesta?.mensajes ?? mensajesDePersona(texto, opciones.conversacion);
    const instruccion = mensajes.join('. ');
    const paraIa = respuesta
      ? pedidoParaIa('', mensajes.map((m) => ({ de: 'persona' as const, texto: m })))
      : pedidoParaIa(texto, opciones.conversacion);

    const soloParaMi = Boolean(opciones.soloParaMi);
    const catalogos = await this.catalogos(user, tenantId, soloParaMi, conChat);
    const yo = soloParaMi ? catalogos.personas[0] : null;
    const ahora = new Date();
    const lecciones = await this.lecciones(tenantId);
    const peticion = peticionAsistente(paraIa, catalogos, ahora, user?.nombre ?? null, lecciones, instruccion);
    const { datos: salida, uso } = await this.claude.json<SalidaIA>({
      ...peticion,
      proceso: 'asistente-actividades',
      companyId: tenantId,
      modelo: process.env.ANTHROPIC_ASSISTANT_MODEL || peticion.modelo,
    });

    const datos = planDeSalida(salida);
    // Sin las medianas la tabla sigue dando un tiempo: no vale la pena fallar por eso.
    const medianas = await this.complejidad.medianas(tenantId).catch(() => new Map<string, number>());
    // El tramo de cable y tubería es regla de la empresa (Parámetros › Evidencias); si no se puede leer, el de fábrica.
    const tramoMaxM = this.parametros
      ? await this.parametros.numero('evidencias.tramo_max_m', tenantId).catch(() => TRAMO_MAX_FABRICA_M)
      : TRAMO_MAX_FABRICA_M;
    const crea = tiposQueCrea(user?.email, user?.roleKey);
    const armadas = construirPropuestas(yo ? accionesParaMi(datos.acciones, yo) : datos.acciones, catalogos, {
      creadoPorId: Number(user.id),
      ahora,
      instruccion,
      mensajes,
      medianas,
      tramoMaxM,
      tiposPermitidos: yo ? tiposParaMi(crea, yo.recibe ?? crea) : crea,
    });
    let propuestas = yo ? soloParaQuienEscribe(armadas, yo) : armadas;
    if (!conChat) this.recordarPedido(llave, mensajes, propuestas);
    if (respuesta) propuestas = laQueContesto(propuestas, respuesta);
    propuestas = await this.conTraslado(propuestas);
    const preguntas = preguntasDe(propuestas);
    if (!conChat) {
      propuestas = propuestas.map((p) => conPreguntaEnTarjeta(p));
    }
    // Se guarda lo propuesto para comparar con lo que de verdad se crea (`aprendizaje.ts`). Si falla no estorba.
    void this.registrarPropuestas(propuestas, Number(user?.id) || null, tenantId).catch(() => undefined);
    return {
      propuestas,
      aclaracion: datos?.aclaracion ?? (propuestas.length ? null : 'No encontré ninguna actividad en el texto: ¿qué hay que hacer y quién?'),
      preguntas,
      mensaje: mensajeDePreguntas(preguntas),
      uso,
      ...(yo ? { yo: { id: yo.id, nombre: yo.nombre, email: yo.email ?? null, horaEntrada: yo.horaEntrada ?? null } } : {}),
      opciones: {
        recibe: Object.fromEntries(catalogos.personas.map((p) => [String(p.id), [...(p.recibe ?? [])]])),
        clientes: catalogos.clientes
          .map((c) => ({ id: c.id, nombre: c.name, sectores: [...(c.sectores ?? [])] }))
          .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
        // Con el nombre del cliente: «Gestión de vigilancia» sola no dice de quién es (Adam, 18-12-2026).
        proyectos: catalogos.proyectos.map((p) => ({ id: p.id, nombre: p.title, clientId: p.clientId, clienteNombre: p.clientName || null })),
        sucursales: catalogos.sucursales.map((s) => ({
          id: s.id,
          nombre: s.name,
          clientId: s.clientId,
          branchNumber: s.branchNumber ?? null,
          city: s.city ?? null,
          state: s.state ?? null,
          address: s.address ?? null,
        })),
      },
    };
  }

  /** Los minutos de ida y vuelta de la oficina a la sucursal, para que la tarjeta los diga y la actividad los guarde. */
  private async conTraslado(propuestas: PropuestaActividad[]): Promise<PropuestaActividad[]> {
    const rutas = new Map<string, Promise<number | null>>();
    const minutosA = (lat: number, lng: number) => {
      const k = `${lat},${lng}`;
      if (!rutas.has(k)) {
        const ruta = this.estandar!.ruta({ lat, lng }).then((r) => Math.round(r.idaMin + r.vueltaMin)).catch(() => null);
        rutas.set(k, Promise.race([ruta, new Promise<null>((ok) => setTimeout(() => ok(null), ESPERA_RUTA_MS).unref?.())]));
      }
      return rutas.get(k)!;
    };
    return Promise.all(
      propuestas.map(async (p) => {
        const t = p.traslado;
        if (!this.estandar || !t || t.lat == null || t.lng == null) return p;
        const minutos = await minutosA(t.lat, t.lng);
        return minutos == null || minutos > 1440 ? p : { ...p, traslado: { ...t, minutos }, payload: { ...p.payload, trasladoMin: minutos } };
      }),
    );
  }

  private recordarPedido(llave: string, mensajes: string[], propuestas: PropuestaActividad[]) {
    this.pedidos.delete(llave);
    this.pedidos.set(llave, { mensajes, titulos: propuestas.map((p) => p.titulo), hasta: Date.now() + RECORDAR_PEDIDO_MS });
    while (this.pedidos.size > TOPE_PEDIDOS) this.pedidos.delete(this.pedidos.keys().next().value as string);
  }

  private async registrarPropuestas(propuestas: PropuestaActividad[], userId: number | null, companyId: number) {
    if (!propuestas.length) return;
    await this.prisma.auditLog.create({
      data: {
        entityType: ENTIDAD_PROPUESTA_IA,
        entityId: 0,
        action: 'PROPUESTA',
        source: 'ia',
        userId,
        companyId,
        changes: { propuestas: propuestas.map((p) => guardable(p.payload, p.responsableOrigen)) } as any,
      },
    });
  }

  /**
   * Qué tanto se corrige lo que propone el asistente, campo por campo, en los últimos `dias`. Solo lectura.
   * Empata cada propuesta con la actividad que la misma persona creó minutos después.
   */
  async aprendizaje(companyId: number | null, dias = 30): Promise<ReporteAprendizaje & { dias: number }> {
    const tenantId = requireCompanyId(companyId);
    const d = Math.min(180, Math.max(1, Math.round(dias) || 30));
    const { lotes, porUsuario } = await this.propuestasYCreadas(tenantId, d);
    const r = reporteAprendizaje(lotes, porUsuario);
    return { ...r, dias: d };
  }

  /** Propuestas guardadas y actividades creadas por las mismas personas en los últimos `dias` (para empatarlas). */
  private async propuestasYCreadas(tenantId: number, dias: number) {
    const desde = new Date(Date.now() - dias * 86_400_000);
    const lotes = await this.prisma.auditLog.findMany({
      where: { companyId: tenantId, entityType: ENTIDAD_PROPUESTA_IA, createdAt: { gte: desde } },
      select: { createdAt: true, userId: true, changes: true },
      orderBy: { createdAt: 'asc' },
      take: 5000,
    });
    const usuarios = [...new Set(lotes.map((l) => l.userId).filter((u): u is number => u != null))];
    const filas = usuarios.length
      ? await this.prisma.activity.findMany({
          where: { companyId: tenantId, creadoPorId: { in: usuarios }, fechaAsignacion: { gte: desde }, deletedAt: null },
          select: {
            id: true, fechaAsignacion: true, creadoPorId: true, titulo: true, coreKind: true, ticketType: true, ticketTypeCustom: true,
            responsableId: true, clientId: true, projectId: true, fechaInicio: true, tiempoEstimadoMin: true, prioridad: true,
          },
          take: 20000,
        })
      : [];
    const porUsuario = new Map<number, ActividadCreada[]>();
    for (const f of filas) {
      if (f.creadoPorId == null) continue;
      const lista = porUsuario.get(f.creadoPorId) ?? [];
      lista.push({ ...guardable(f as unknown as Record<string, unknown>), id: f.id, creadaEn: f.fechaAsignacion });
      porUsuario.set(f.creadoPorId, lista);
    }
    return {
      porUsuario,
      lotes: lotes.map((l) => ({
        en: l.createdAt,
        userId: l.userId,
        propuestas: ((l.changes as { propuestas?: PropuestaGuardada[] } | null)?.propuestas ?? []).filter((p) => p && typeof p.titulo === 'string'),
      })),
    };
  }

  /** Quien escribe, con la forma de una persona asignable (su horario decide la hora de inicio y el final del día). */
  private async yoComoPersona(user: any, conRol: any): Promise<Record<string, unknown>> {
    const id = Number(user.id);
    const propio = await Promise.resolve()
      .then(() => this.prisma.user.findUnique({ where: { id }, select: { horario: { select: { horaEntrada: true, horaSalida: true, dias: true, graciaMin: true, jornadaOrdinariaMin: true } } } }))
      .catch(() => null);
    const horario = horarioDePersona(
      resolveAccessScheduleKey({ isActive: true, roleKey: conRol?.roleKey ?? user?.roleKey ?? null, orgRoleKey: conRol?.role?.orgRoleKey ?? null, tipoContrato: conRol?.tipoContrato ?? null }),
      propio?.horario ?? null,
    );
    return {
      id,
      nombre: conRol?.nombre ?? user?.nombre ?? 'Yo',
      puesto: conRol?.puesto ?? null,
      email: conRol?.email ?? user?.email ?? null,
      horaEntrada: horario.entrada,
      horaSalida: horario.salida,
    };
  }

  private async catalogos(user: any, companyId: number, soloParaMi = false, conChat = false): Promise<CatalogosNexara> {
    const conRol = await this.users.findOne(user.id, companyId);
    const [personas, clientes, sucursales, proyectos, recientes, comerciales] = await Promise.all([
      soloParaMi ? this.yoComoPersona(user, conRol).then((yo) => [yo]) : this.users.findAssignableUsers({ ...user, role: conRol?.role }, companyId),
      this.prisma.serviceClient.findMany({
        where: { companyId, isActive: true },
        // El tipo del cliente (de proyecto, de servicio o comercial) decide el tipo de la actividad.
        select: { id: true, name: true, salesClients: { select: { tipo: true, sectors: { select: { sector: true } } } } },
      }),
      this.prisma.serviceClientBranch.findMany({
        where: { companyId, isActive: true },
        select: {
          id: true,
          clientId: true,
          name: true,
          branchNumber: true,
          address: true,
          city: true,
          state: true,
          latitud: true,
          longitud: true,
          client: { select: { name: true } },
        },
      }),
      this.prisma.operationalProject.findMany({
        where: { companyId, deletedAt: null, status: { in: ['ACTIVE', 'PLANNED', 'ON_HOLD'] } },
        select: { id: true, title: true, clientId: true, client: { select: { name: true } } },
      }),
      this.prisma.activity.findMany({
        where: { companyId, deletedAt: null },
        orderBy: { id: 'desc' },
        take: ACTIVIDADES_PARA_NOMBRES,
        select: { titulo: true, branchName: true, responsableId: true, coreKind: true, ticketType: true, ticketTypeCustom: true, clientId: true, projectId: true },
      }),
      // Clientes comerciales (Operativo › Clientes): si falla, el asistente sigue con los de servicio.
      Promise.resolve()
        .then(() => this.prisma.clienteFinal.findMany({ where: { companyId, archivadoAt: null }, select: { id: true, nombre: true }, take: 2000 }))
        .catch(() => [] as Array<{ id: number; nombre: string }>),
    ]);
    return {
      personas: (personas as any[]).map((p) => ({
        id: p.id,
        nombre: p.nombre,
        puesto: p.puesto ?? null,
        email: p.email,
        roleKey: p.roleKey ?? null,
        horaEntrada: p.horaEntrada ?? null,
        horaSalida: p.horaSalida ?? null,
        recibe: recibeEnAsistente(p, user?.roleKey, conChat),
      })),
      ...(await this.disponibilidad(companyId, (personas as any[]).map((p) => Number(p.id)))),
      clientes: clientes.map(({ salesClients, ...c }) => ({ ...c, sectores: [...new Set((salesClients ?? []).flatMap((x) => sectoresDelCliente(x)))] })),
      clientesComerciales: comerciales.map((c) => ({ id: c.id, name: c.nombre })),
      sucursales: sucursales.map(({ client, latitud, longitud, ...s }) => ({
        ...s,
        clientName: client?.name ?? '',
        lat: latitud == null ? null : Number(latitud),
        lng: longitud == null ? null : Number(longitud),
      })),
      proyectos: proyectos.map(({ client, ...p }) => ({ ...p, clientName: client?.name ?? '' })),
      nombresUsados: nombresPropiosDe(recientes.map((a) => ({ titulo: a.titulo, lugar: a.branchName }))),
      actividades: recientes.map((a) => ({
        responsableId: a.responsableId,
        coreKind: a.coreKind,
        ticketType: a.ticketType,
        ticketTypeCustom: a.ticketTypeCustom,
        clientId: a.clientId,
        // Sin esto «el último proyecto en que se trabajó con el cliente» nunca se encontraba en producción.
        projectId: a.projectId,
        titulo: a.titulo,
      })),
    };
  }

  /**
   * Quién falta y cuánto trae cada quien en las próximas 3 semanas (lo que la tarjeta necesita para
   * no sugerir a alguien de vacaciones ni llenarle el día). Si falla, se asigna como antes.
   */
  private async disponibilidad(companyId: number, ids: number[]): Promise<{ ausencias: Ausencia[]; cargas: CargaDia[] }> {
    if (!ids.length) return { ausencias: [], cargas: [] };
    const desde = new Date(`${fechaLocalISO(new Date())}T00:00:00-06:00`);
    const hasta = new Date(desde.getTime() + VENTANA_DIAS * 86_400_000);
    try {
      const [permisos, abiertas] = await Promise.all([
        this.prisma.leaveRequest.findMany({
          where: { companyId, userId: { in: ids }, status: 'APPROVED', endDate: { gte: desde }, startDate: { lte: hasta } },
          select: { userId: true, startDate: true, endDate: true, type: true },
        }),
        this.prisma.activity.findMany({
          where: {
            companyId,
            deletedAt: null,
            responsableId: { in: ids },
            estatus: { notIn: ESTATUS_CERRADOS },
            fechaInicio: { gte: desde, lt: hasta },
          },
          select: { responsableId: true, fechaInicio: true, tiempoEstimadoMin: true },
          take: 3000,
        }),
      ]);
      const ausencias = permisos.map((p) => ({
        userId: p.userId,
        desde: p.startDate.toISOString().slice(0, 10),
        hasta: p.endDate.toISOString().slice(0, 10),
        tipo: p.type,
      }));
      const porDia = new Map<string, CargaDia>();
      for (const a of abiertas) {
        if (!a.fechaInicio) continue;
        const dia = fechaLocalISO(a.fechaInicio);
        const clave = `${a.responsableId}|${dia}`;
        const c = porDia.get(clave) ?? { userId: a.responsableId, dia, minutos: 0, actividades: 0 };
        c.minutos += a.tiempoEstimadoMin ?? 60;
        c.actividades += 1;
        porDia.set(clave, c);
      }
      return { ausencias, cargas: [...porDia.values()] };
    } catch {
      return { ausencias: [], cargas: [] };
    }
  }
}
