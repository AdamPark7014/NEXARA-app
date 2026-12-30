import { conservarPartidas } from './conservar-partidas.js';
import { sinMargenAjeno } from '../common/rbac/solo-lo-suyo.js';
import { COTIZACION_AJENA, esSuyaLaCotizacion, sinCostoAjeno, sinSuMargen } from './margen-ajeno.js';
import { reglasActivas, veTodasLasCotizaciones, whereCotizacionesVisibles, type Actor } from '../common/visibilidad/visibilidad.js';
import { inicioDeMesMx } from '../crm/crm-reglas.js';
import { seccionesDelCliente } from '../activities/seccion-del-cliente.js';
import { areaDeQuienCotiza, areaValida, seccionDe } from './seccion-cotizacion.js';
import { MENSAJE_FALTA_DESTINO, SOLO_SIN_DESTINO, faltaDestinoPara, tieneDestino, vaASuClienteFinal, type ClienteDeLaCotizacion } from './destino-cotizacion.js';
import {
  BadRequestException,
  ForbiddenException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  forwardRef,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ExpedienteService } from '../common/expediente/expediente.service.js';
import { ReglasNuevasService } from '../common/reglas-nuevas/reglas-nuevas.service.js';
import { ParametrosService } from '../parametros/parametros.service.js';
import {
  EscrituraPerdida,
  alPerderEnTransaccion,
  errorDeChoque,
  errorTrasEscrituraPerdida,
  escribirConGuardia,
  evaluarEdicion,
  type ContextoChoque,
} from '../common/edicion-simultanea/edicion-simultanea.js';
import { ApprovalThresholdService, type EstadoDeAutorizacion } from '../workflow/approval-thresholds.service.js';
import { ENTITY_TYPE_DE_TOPE, margenDeCotizacion } from '../workflow/approval-thresholds.js';
type PartidaMargen = Parameters<typeof margenDeCotizacion>[0][number];
import { PaginationQueryDto, buildPaginatedResponse } from '../common/dto/pagination.dto.js';
import { CotizacionStatus, Prisma } from '@prisma/client';
import { CreateCotizacionDto } from './dto/create-cotizacion.dto.js';
import { UpdateCotizacionDto } from './dto/update-cotizacion.dto.js';
import { SendCotizacionDto } from './dto/send-cotizacion.dto.js';
import { SignCotizacionDto } from './dto/sign-cotizacion.dto.js';
import { getTenantStore, runWithTenantAsync, withTenantBypassAsync } from '../common/tenant/tenant-context.js';
import { EN_REVISION, vistaPublica } from './cotizacion-publica.js';
import { generateCotizacionPdf } from './cotizacion-pdf.js';
import {
  formatoDesdeCotizacion,
  generarCotizacionNexaraPdf,
  pagoDeCotizacion,
  type SeccionesPropuesta,
} from './cotizacion-formato-nexara.js';
import type { PlanoArchivo } from '../common/pdf/planos-pdf.js';
import { DomainEventBusService } from '../domain-events/domain-event-bus.service.js';
import { DOMAIN_EVENTS } from '../domain-events/domain-event.types.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { NotificationHierarchyService } from '../notifications/notification-hierarchy.service.js';
import { VentasService } from '../ventas/ventas.service.js';
import { resolveRequiredCompanyId, companyWhere, assertCompanyAccess } from '../common/tenant/tenant-scope.js';
import { appUrls } from '../common/app-urls.js';
import { randomBytes } from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import {
  calculateLine,
  calculateTotals,
  MARGEN_MODO_HEREDADA,
  margenModoGuardado,
  maxDiscountPercent,
  normalizeItems,
  porcentajeMargen,
  type MargenModo,
  type NormalizedCotizacionItem,
  type RawCotizacionItem,
} from './cotizacion-totals.js';
import { CtPurchaseOrderService } from '../smart-quote/orders/ct-purchase-order.service.js';
import { CotizacionesCoreService } from './cotizaciones-core.service.js';
import { ActividadDeCotizacionService, hojaDeCotizacion } from './actividad-de-cotizacion.js';
import {
  ESTADO,
  ETIQUETA_ESTADO,
  esFinal,
  estaBloqueada,
  estadoADb,
  estadoDesdeDb,
  motivoTransicionInvalida,
  puedeFirmarse,
  transicionPermitida,
} from './estado-cotizacion.js';
import { agruparPartidas, incluyeInstalacion, totalesPorGrupo } from './partidas-grupos.js';
import {
  DIAS_BORRADOR_VIEJO,
  META_MARGEN,
  margenMedio,
  margenParaPantalla,
  montosPorMoneda,
  personasQueLaVen,
  type ListaDeCotizaciones,
} from './tablero-cotizaciones.js';
import { reglasSeguimientoDesde } from './seguimiento-cotizacion.js';
import { MAX_FILAS_A_LEER, filtroDePartidas, partidasFrecuentes } from './partidas-frecuentes.js';
import { leerCatalogoDeHoy } from './costo-de-hoy.consulta.js';
import { conCostoDeHoy, modelosComparables, umbralAvisoDesde, type CostoDeHoy } from './costo-de-hoy.js';
import {
  ETIQUETA_SEGMENTO,
  diasDeVigencia,
  normalizarSegmento,
  terminosDeCotizacion,
  type Segmento,
} from './terminos-segmento.js';
import { avanceActividadPorEstado } from './estado-cotizacion.js';
import { FACTURACION_VACIA, facturacionDe } from './hilo-negocio.js';
import { isPdfUrl, pasoCubiertoPorCotizacion } from '../activities/evidence/evidence-flow.helpers.js';
import { LIMITES_VISTA_PREVIA, borradorSobreGuardada } from './propuesta-vista-previa.js';
import {
  condicionesPorOmision,
  contenidoDesdeCotizacion,
  normalizarContenidoPlantilla,
  normalizarOpciones,
  opcionesAlGuardar,
} from './personalizacion.js';
import { leerObjetivo, objetivoDePropuesta } from './objetivo-plantilla.js';
import { puntosPorOmision } from './alcance-por-omision.js';
import { normalizarBloques, plantillasDeCotizacion } from './alcance-bloques.js';
import { ordenarPlanos } from './planos-cotizacion.js';
import {
  folioSinCadena,
  necesitaRefolio,
  nomenclaturaParaFolio,
  siglasDeNomenclatura,
  tieneNomenclatura,
} from './folio-core.js';
import {
  PAQUETES,
  bloqueAlcanceDePaquete,
  buscarPaquete,
  mezclarBloqueAlcance,
  partidasDePaquete,
} from './paquetes.js';
import { getUploadSubdir } from '../common/upload-paths.js';
import { enviarPorBrevo } from '../common/email/brevo-envio.js';
import { MENSAJE_SI_NO_SALE, correoDeCotizacion, remitenteDeCotizacion, responderAQuienEnvia } from './correo-cotizacion.js';
import { ROLES_QUE_COTIZAN, ROLE_LABELS, type RoleKey } from '../common/rbac/roles.v2.js';
import {
  MENSAJE_PROBLEMA,
  avisoDeTraspaso,
  limpiarNota,
  revisarEnvioInterno,
} from './envio-interno.js';

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Lo que hace falta de una partida para medir su margen. */
export const SELECT_PARTIDA_MARGEN = { unitPrice: true, unitCost: true, qty: true, discount: true, marginPercent: true } as const;

/** El proyecto, cliente de servicio o cliente final donde quedó. */
export function aDondeSeMando(quote: any): { tipo: 'PROYECTO' | 'SERVICIO' | 'OPERATIVO'; id: number; nombre: string } | null {
  if (quote.servicioCliente) return { tipo: 'SERVICIO', id: quote.servicioCliente.id, nombre: quote.servicioCliente.nombre };
  if (quote.clienteFinal) return { tipo: 'OPERATIVO', id: quote.clienteFinal.id, nombre: quote.clienteFinal.nombre };
  const proyecto = quote.proyecto ?? quote.proyectos?.[0] ?? null;
  return proyecto ? { tipo: 'PROYECTO', id: proyecto.id, nombre: proyecto.title } : null;
}

const normalizeStatus = (status?: string) => {
  if (!status) return undefined;
  const normalized = status.trim().toLowerCase();
  if (normalized === 'draft') return CotizacionStatus.DRAFT;
  if (normalized === 'sent') return CotizacionStatus.SENT;
  if (normalized === 'approved') return CotizacionStatus.APPROVED;
  if (normalized === 'rejected') return CotizacionStatus.REJECTED;
  if (normalized === 'expired') return CotizacionStatus.EXPIRED;
  // Los clientes de Core hablan en español (BORRADOR, ENVIADA, …).
  const enEspanol = status.trim().toUpperCase();
  if (['BORRADOR', 'ENVIADA', 'APROBADA', 'RECHAZADA', 'VENCIDA'].includes(enEspanol)) {
    return estadoADb(enEspanol) as CotizacionStatus;
  }
  return undefined;
};

/** Cuántas cotizaciones sirve `listaCore` cuando nadie pide un `limit`. */
const TOPE_LISTA_CORE = 200;
/** El módulo entero junta lo que falta mandar y lo mandado: el tope de las dos listas. */
const TOPE_LISTA_TODAS = 400;

@Injectable()
export class CotizacionesService {
  private readonly logger = new Logger(CotizacionesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly domainEvents: DomainEventBusService,
    private readonly notificationsService: NotificationsService,
    private readonly notificationHierarchy: NotificationHierarchyService,
    @Inject(forwardRef(() => VentasService)) private readonly ventasService: VentasService,
    @Inject(forwardRef(() => CtPurchaseOrderService))
    private readonly ctPurchaseOrders: CtPurchaseOrderService,
    private readonly core: CotizacionesCoreService,
    // Topes de aprobación por monto (política de empresa). Opcional: sin él, o sin tope configurado, no se exige nada.
    @Optional() private readonly aprobacionPorMonto?: ApprovalThresholdService,
    @Optional() private readonly expediente?: ExpedienteService,
    /** Regla `edicion_simultanea`. Sin ella, `versionEsperada` no se comprueba. */
    @Optional() private readonly reglasNuevas?: ReglasNuevasService,
    /** Parámetros › Cotizaciones (desde qué diferencia se avisa del costo). Sin él, o si falla, el 3 % de fábrica. */
    @Optional() private readonly parametros?: ParametrosService,
    /** Toda cotización es una actividad (Adam, 18-12-2026). Sin él, como antes. */
    @Optional() private readonly actividadDeCotizacion?: ActividadDeCotizacionService,
  ) {}

  /** Desde qué diferencia contra CT avisa esta empresa, como fracción. */
  private async umbralDeCosto(companyId?: number | null): Promise<number> {
    const reglas = await this.parametros?.cotizaciones(companyId ?? null).catch(() => null);
    return umbralAvisoDesde(reglas?.alertaCostoPct);
  }

  /**
   * ¿Esta empresa exige decir para qué es la cotización antes de que salga? (Parámetros › Cotizaciones, punto 8.2).
   * De fábrica sí; si Parámetros no está o falla, también.
   */
  async exigeDestino(companyId?: number | null): Promise<boolean> {
    const reglas = await this.parametros?.cotizaciones(companyId ?? null).catch(() => null);
    return reglas ? Number(reglas.exigirDestino) !== 0 : true;
  }

  /**
   * No sale al cliente ni se aprueba sin destino: un proyecto, un cliente de servicio o un cliente final. La que
   * dio origen a un proyecto ya lo tiene aunque no lo lleve escrito (el alta de proyecto desde la cotización no lo
   * escribe). El borrador sigue libre en Cotizaciones.
   */
  private async exigirDestinoParaSalir(quote: { id: number; destino?: unknown; companyId?: number | null; salesClientId?: number | null }) {
    if (tieneDestino(quote)) return;
    if (!(await this.exigeDestino(quote.companyId ?? null))) return;
    const nacidos = await this.db.operationalProject.count({ where: { cotizacionId: quote.id, deletedAt: null } });
    if (nacidos > 0) return;
    // Solo comercial: sale, y al quedar enviada o aprobada se le pone su cliente final (`ponerSuDestino`).
    if (vaASuClienteFinal(await this.clienteDeLaCotizacion(quote))) return;
    throw new BadRequestException(MENSAJE_FALTA_DESTINO);
  }

  /** Ya salió (o se aprobó) sin destino escrito: si su cliente solo es comercial, queda en su propio cliente final. */
  private async ponerSuDestino(quote: { id: number; destino?: unknown; companyId?: number | null; salesClientId?: number | null }, actorId?: number | null) {
    try {
      if (tieneDestino(quote) || !quote.companyId) return;
      const cliente = await this.clienteDeLaCotizacion(quote);
      if (!cliente || !vaASuClienteFinal(cliente)) return;
      if ((await this.db.operationalProject.count({ where: { cotizacionId: quote.id, deletedAt: null } })) > 0) return;
      await this.mandarASuClienteFinal(quote.id, Number(quote.companyId), cliente, actorId ?? null);
    } catch (error) {
      // Ya salió al cliente: que falle su liga no la regresa; se puede mandar a mano con «Mandar a…».
      console.error('La cotización quedó sin su cliente final:', error);
    }
  }

  /** El cliente del padrón de la cotización y si solo es comercial. null: sin cliente, o no se pudo saber (se pregunta). */
  private async clienteDeLaCotizacion(quote: { companyId?: number | null; salesClientId?: number | null }): Promise<ClienteDeLaCotizacion | null> {
    const companyId = Number(quote.companyId) || 0;
    if (!quote.salesClientId || !companyId) return null;
    try {
      const c = await this.db.salesClient.findFirst({
        where: { id: quote.salesClientId, companyId },
        select: { id: true, name: true, tipo: true, serviceClientId: true, sectors: { select: { sector: true } } },
      });
      if (!c) return null;
      const tipos = [String(c.tipo), ...(c.sectors ?? []).map((x) => String(x.sector))];
      const secciones = c.serviceClientId ? await seccionesDelCliente(this.db, c.serviceClientId, companyId) : null;
      const soloComercial = tipos.every((t) => t === 'COMERCIAL') && !secciones?.servicios && !secciones?.proyectos;
      return { id: c.id, nombre: c.name, soloComercial };
    } catch {
      return null;
    }
  }

  /** Lo mismo que «Mandar a… cliente final», con el cliente de la propia cotización (el suyo si ya existe; si no, se crea). */
  private async mandarASuClienteFinal(id: number, companyId: number, cliente: ClienteDeLaCotizacion, actorId: number | null) {
    const suyo = await this.db.clienteFinal.findFirst({
      where: { companyId, origenSalesClientId: cliente.id },
      orderBy: { id: 'asc' },
      select: { id: true, archivadoAt: true },
    });
    const final =
      suyo ??
      (await this.db.clienteFinal.create({
        data: { companyId, nombre: cliente.nombre.trim().slice(0, 200) || 'Cliente', origenSalesClientId: cliente.id, createdById: actorId },
        select: { id: true, archivadoAt: true },
      }));
    if (final.archivadoAt) await this.db.clienteFinal.update({ where: { id: final.id }, data: { archivadoAt: null } });
    await this.db.cotizacion.update({
      where: { id },
      data: { destino: 'OPERATIVO', clienteFinalId: final.id, proyectoId: null, servicioClienteId: null, destinoAt: new Date(), destinoPorId: actorId },
    });
    await this.actividadDeCotizacion?.moverConSuCotizacion(id).catch(() => 0);
  }

  private get db() {
    return this.prisma;
  }

  /**
   * Devuelve el descuento máximo (en %) entre todas las líneas de una cotización.
   * Sirve para evaluar la política de descuentos: si supera 15% se dispara el
   * workflow "Aprobación de descuento en cotización".
   */
  private maxDiscountPercent(items: Array<{ discount: number }>): number {
    return maxDiscountPercent(items);
  }

  private parseDate(value?: string) {
    if (!value) return undefined;
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return undefined;
    return parsed;
  }

  private normalizeItems(items: RawCotizacionItem[] | CreateCotizacionDto['items']) {
    return normalizeItems(items as RawCotizacionItem[]);
  }

  /** Porcentaje de margen (20 = 20 %). Null si no hay. No lo multiplica por 100. */
  private margenGeneralDe(valor: number | null | undefined): number | null {
    return porcentajeMargen(valor);
  }

  /**
   * `conIva` false: el cliente no requiere factura, sin IVA ni retenciones. `margenModo`: dónde se aplica el
   * margen general; sin él, la forma de siempre (después del IVA).
   */
  private calculateTotals(
    items: NormalizedCotizacionItem[],
    margen?: number | null,
    conIva = true,
    margenModo?: MargenModo | null,
  ) {
    return calculateTotals(items, margen, { conIva, margenModo });
  }

  private buildItemData(items: ReturnType<CotizacionesService['normalizeItems']>, conIva = true) {
    // Mismo cálculo que los totales de la cotización: antes estaba duplicado
    // aquí y cualquier cambio en uno dejaba al otro descuadrado.
    return items.map((item) => ({
      ...item,
      lineTotal: round2(calculateLine(item, { conIva }).total),
    }));
  }

  private async ensureUniqueQuoteNumber(base: string, companyId: number) {
    let candidate = base;
    let counter = 1;
    while (
      await this.db.cotizacion.findFirst({
        where: { quoteNumber: candidate, ...companyWhere(companyId) },
      })
    ) {
      candidate = `${base}-${String(counter).padStart(3, '0')}`;
      counter += 1;
      if (counter > 999) {
        throw new BadRequestException('No se pudo generar un folio único');
      }
    }
    return candidate;
  }

  /**
   * Si el nombre no está en los clientes comerciales de esta empresa, lo da de alta
   * como COMERCIAL (coordinación y gerencia sí; un ingeniero no). Solo hace falta
   * el nombre: RFC y razón social se completan después, desde la misma cotización.
   */
  private async clientePorNombreOAlta(
    nombre: string,
    datos: {
      legalName?: string | null;
      billingEmail?: string | null;
      billingPhone?: string | null;
      fiscalAddress?: string | null;
    },
    companyId: number,
    actor?: { id?: number; email?: string | null; roleKey?: string | null; nombre?: string | null } | null,
    actorId?: number,
  ) {
    const existente = await this.db.salesClient.findFirst({
      where: { companyId, name: nombre, tipo: 'COMERCIAL' },
    });
    if (existente) return existente;
    const id = actor?.id ?? actorId;
    const quien =
      actor?.roleKey || actor?.email
        ? actor
        : id
          ? await this.db.user.findUnique({
              where: { id },
              select: { id: true, email: true, roleKey: true, nombre: true },
            })
          : null;
    return this.ventasService.createClient(
      {
        name: nombre,
        legalName: datos.legalName || undefined,
        billingEmail: datos.billingEmail || undefined,
        billingPhone: datos.billingPhone || undefined,
        fiscalAddress: datos.fiscalAddress || undefined,
        status: 'Activo',
        tipo: 'COMERCIAL',
        sectors: ['COMERCIAL'],
        // Esta vía no tiene dónde preguntar «¿es este?»: la decide quien llama.
        confirmarNuevo: true,
      },
      quien ?? undefined,
      companyId,
    );
  }

  async create(
    dto: CreateCotizacionDto,
    createdById?: number,
    companyId?: number | null,
    actor?: { id?: number; email?: string | null; roleKey?: string | null; nombre?: string | null } | null,
  ) {
    // El editor de Core guarda el borrador en cuanto hay cliente, antes de la primera partida: una
    // cotización sin partidas es un borrador válido (lo que no puede es enviarse así).
    const margenGeneral = this.margenGeneralDe(dto.marginPercent);
    const conIva = dto.conIva !== false;
    // La web y las apps nuevas siempre mandan el modo (por omisión, antes del IVA: `valores-por-omision`). Sin
    // el campo, el cliente es una versión vieja que no sabe de modos: se guarda como siempre, después del IVA,
    // para que su desglose cuadre y la API se pueda desplegar sin esperar a las tiendas (06-12-2026).
    const marginMode = margenModoGuardado(dto.marginMode ?? MARGEN_MODO_HEREDADA);
    const items = dto.items?.length ? this.normalizeItems(dto.items) : [];
    const totals = this.calculateTotals(items, margenGeneral, conIva, marginMode);
    const status = normalizeStatus(dto.status) || CotizacionStatus.DRAFT;
    const segmento = normalizarSegmento(dto.segmento);

    /**
     * Folio del servidor. El cliente ya no lo arma: se emite con la nomenclatura de quien cotiza y
     * su propio contador, en transacción. `dto.quoteNumber` se sigue aceptando para importaciones y
     * para el CRM viejo, que lo mandaba hecho.
     */
    const folioManual = dto.quoteNumber?.trim();
    const emitido = folioManual
      ? null
      : createdById
        ? await this.core.siguienteFolio(createdById)
        : null;
    const baseQuoteNumber = folioManual || emitido?.folio;
    if (!baseQuoteNumber) {
      throw new BadRequestException('No se pudo emitir el folio: la cotización necesita un autor.');
    }

    let salesClientId = dto.salesClientId ? Number(dto.salesClientId) : null;
    let opportunityId = dto.opportunityId ? Number(dto.opportunityId) : null;
    let clientName = dto.clientName?.trim() || null;
    let clientCompany = dto.clientCompany?.trim() || null;
    let clientEmail = dto.clientEmail?.trim() || null;
    let clientPhone = dto.clientPhone?.trim() || null;
    let clientAddress = dto.clientAddress?.trim() || null;

    const resolvedCompanyId = await resolveRequiredCompanyId(this.db, companyId);
    // Para cotizar se inicia primero la actividad de la cotización (Adam, 18-12-2026).
    if (dto.activityId) await this.actividadDeCotizacion?.exigirIniciada(Number(dto.activityId), resolvedCompanyId);

    if (opportunityId) {
      const opportunity = await this.db.salesOpportunity.findFirst({
        where: { id: opportunityId, ...companyWhere(resolvedCompanyId) },
        include: { client: true },
      });
      assertCompanyAccess(opportunity, resolvedCompanyId, 'Oportunidad');
      if (!salesClientId && opportunity.clientId) salesClientId = opportunity.clientId;
      if (!clientName && opportunity.client) {
        clientName = opportunity.client.name;
        clientCompany = clientCompany || opportunity.client.legalName || opportunity.client.name;
        clientEmail = clientEmail || opportunity.client.billingEmail;
        clientPhone = clientPhone || opportunity.client.billingPhone;
        clientAddress = clientAddress || opportunity.client.fiscalAddress;
      }
    }

    if (salesClientId) {
      const salesClient = await this.db.salesClient.findFirst({
        where: { id: salesClientId, ...companyWhere(resolvedCompanyId) },
      });
      assertCompanyAccess(salesClient, resolvedCompanyId, 'Cliente comercial');
      clientName = clientName || salesClient.name;
      clientCompany = clientCompany || salesClient.legalName || salesClient.name;
      clientEmail = clientEmail || salesClient.billingEmail;
      clientPhone = clientPhone || salesClient.billingPhone;
      clientAddress = clientAddress || salesClient.fiscalAddress;
    }

    const quoteNumber = await this.ensureUniqueQuoteNumber(baseQuoteNumber, resolvedCompanyId);

    // Toda cotización debe quedar ligada a un cliente comercial (maestro CRM),
    // no solo a texto libre: si no vino salesClientId ni oportunidad, se
    // busca o crea el SalesClient a partir del nombre capturado. El editor de Core lo pide a
    // mano (`clienteSinAlta`): autoguarda mientras se escribe y no debe crear nombres a medias.
    if (!salesClientId && !clientName) {
      throw new BadRequestException('La cotización requiere un cliente: selecciona uno existente o captura al menos el nombre.');
    }
    if (!salesClientId && clientName && !dto.clienteSinAlta) {
      const salesClient = await this.clientePorNombreOAlta(
        clientName,
        {
          legalName: clientCompany,
          billingEmail: clientEmail,
          billingPhone: clientPhone,
          fiscalAddress: clientAddress,
        },
        resolvedCompanyId,
        actor,
        createdById,
      );
      salesClientId = salesClient.id;
    }

    const data: Prisma.CotizacionUncheckedCreateInput = {
      quoteNumber,
      issueDate: this.parseDate(dto.issueDate) || new Date(),
      validUntil: this.parseDate(dto.validUntil),
      status,
      segmento: segmento as any,
      area: areaValida(dto.area) ?? areaDeQuienCotiza(actor?.roleKey),
      folioNomenclatura: emitido?.nomenclatura ?? null,
      folioConsecutivo: emitido?.consecutivo ?? null,
      objetivo: dto.objetivo?.trim() || null,
      alcanceBloques: dto.alcanceBloques
        ? (normalizarBloques(dto.alcanceBloques) as unknown as Prisma.InputJsonValue)
        : Prisma.DbNull,
      planos: (dto.planos as Prisma.InputJsonValue) ?? Prisma.DbNull,
      salesClientId,
      opportunityId,
      clientName,
      clientCompany,
      clientEmail,
      clientPhone,
      clientAddress,
      atencion: dto.atencion?.trim() || null,
      trabajo: dto.trabajo?.trim() || null,
      projectName: dto.projectName?.trim() || null,
      scope: dto.scope?.trim() || null,
      paymentTerms: dto.paymentTerms?.trim() || null,
      deliveryTime: dto.deliveryTime?.trim() || null,
      preparedBy: dto.preparedBy?.trim() || null,
      preparedRole: dto.preparedRole?.trim() || null,
      currency: dto.currency?.trim() || 'MXN',
      depositPercent: dto.depositPercent ?? 0,
      marginPercent: margenGeneral,
      marginMode,
      conIva,
      note: dto.note?.trim() || null,
      subtotal: round2(totals.subtotal),
      discountTotal: round2(totals.discountTotal),
      taxTotal: round2(totals.taxTotal),
      iepsTotal: round2(totals.iepsTotal),
      retentionTotal: round2(totals.retentionTotal),
      total: round2(totals.total),
      createdById: createdById || null,
      companyId: resolvedCompanyId,
      items: { create: this.buildItemData(items, conIva) },
    };
    // `opciones` es JSON nuevo (migración 20260918180000): sin él, el PDF de siempre.
    if (dto.opciones) {
      (data as Record<string, unknown>)['opciones'] = normalizarOpciones(dto.opciones) as unknown as Prisma.InputJsonValue;
    }

    let created: Awaited<ReturnType<typeof this.db.cotizacion.create>>;
    try {
      created = await this.db.cotizacion.create({
        data,
        include: { items: true, salesClient: true, opportunity: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const fallback = await this.ensureUniqueQuoteNumber(
          `${baseQuoteNumber}-${String(Date.now()).slice(-4)}`,
          resolvedCompanyId,
        );
        created = await this.db.cotizacion.create({
          data: { ...data, quoteNumber: fallback },
          include: { items: true, salesClient: true, opportunity: true },
        });
      } else {
        throw error;
      }
    }

    // Quien la hizo queda registrado solo: de aquí sale la cadena de siglas del folio al enviar.
    await this.core.registrarParticipante(created.id, createdById, 'ELABORO');

    if (dto.activityId) {
      await this.ligarActividad(created.id, Number(dto.activityId), resolvedCompanyId).catch((error) => {
        console.error('No se pudo ligar la actividad a la cotización:', error);
      });
      // La actividad va a la parte de su cliente si todavía no vive en ninguna.
      await this.actividadDeCotizacion?.ubicar(created.id).catch(() => undefined);
    } else if (createdById) {
      // Sin actividad de origen, la cotización crea la suya (Adam, 18-12-2026: «siempre tiene que ser una actividad»).
      await this.actividadDeCotizacion?.crearParaCotizacion(created, createdById);
    }

    if (opportunityId && createdById) {
      await this.db.salesOpportunityQuote.create({
        data: {
          opportunityId,
          cotizacionId: created.id,
          versionLabel: created.quoteNumber,
          createdById,
        },
      }).catch(() => undefined);
    }

    if (createdById) {
      const maxDiscount = this.maxDiscountPercent(items);
      this.domainEvents.requestAutoApproval({
          entityType: 'COTIZACION',
          entityId: created.id,
          userId: createdById,
          companyId: created.companyId,
          payload: { maxDiscountPercent: maxDiscount, total: created.total },
        });
    }

    this.domainEvents.publishEntityLifecycle('created', {
      entityType: 'COTIZACION',
      entityId: created.id,
      companyId: created.companyId,
      userId: createdById ?? undefined,
      payload: {
        status: created.status,
        quoteNumber: created.quoteNumber,
        total: Number(created.total),
        clientName: created.clientName,
      },
    });

    return created;
  }

  /** La de otra persona, sin su margen, a quien no le toca verlo. */
  private comoLaVe<T extends { createdById?: number | null; asignadoAId?: number | null }>(q: T, actor?: Actor): T {
    return sinMargenAjeno(actor) && !esSuyaLaCotizacion(q, actor?.id) ? sinSuMargen(q) : q;
  }

  async findAll(query?: PaginationQueryDto, companyId?: number | null, actor?: Actor) {
    const include = { items: true, createdBy: true };
    // Quién ve qué: con actor (petición HTTP), solo sus cotizaciones visibles, filtrado en la consulta.
    const tenant = actor
      ? { AND: [companyWhere(companyId ?? null), whereCotizacionesVisibles(actor)] }
      : companyWhere(companyId ?? null);
    if (query?.limit) {
      const where = {
        ...tenant,
        ...(query.search
          ? {
              OR: [
                { quoteNumber: { contains: query.search, mode: 'insensitive' as const } },
                { clientName: { contains: query.search, mode: 'insensitive' as const } },
              ],
            }
          : {}),
      };
      const [data, total] = await Promise.all([
        this.db.cotizacion.findMany({ where, orderBy: { createdAt: 'desc' }, include, skip: query.skip, take: query.take }),
        this.db.cotizacion.count({ where }),
      ]);
      return buildPaginatedResponse(data.map((q) => this.comoLaVe(q, actor)), total, query);
    }
    const todas = await this.db.cotizacion.findMany({
      where: tenant,
      orderBy: { createdAt: 'desc' },
      include,
    });
    return todas.map((q) => this.comoLaVe(q, actor));
  }

  async findOne(id: number, companyId?: number | null) {
    const quote = await this.db.cotizacion.findFirst({
      where: { id, ...companyWhere(companyId ?? null) },
      // Las partidas en el orden en que se capturaron: así salen en el editor y en el PDF.
      include: {
        items: { orderBy: { id: 'asc' } },
        createdBy: true,
        company: true,
        asignadoA: { select: { id: true, nombre: true, email: true, puesto: true, avatarUrl: true } },
        asignadoPor: { select: { id: true, nombre: true, email: true, puesto: true, avatarUrl: true } },
      },
    });
    assertCompanyAccess(quote, companyId, 'Cotizacion');
    return quote;
  }

  /** El `updatedAt` de ahora, para contestar el 409 de edición simultánea. `null` si la cotización ya no está. */
  private async versionActualDe(id: number, companyId?: number | null): Promise<Date | null> {
    const fila = await this.db.cotizacion.findFirst({
      where: { id, ...companyWhere(companyId ?? null) },
      select: { updatedAt: true },
    });
    return fila?.updatedAt ?? null;
  }

  /** Partidas en la forma que entienden los grupos de la propuesta técnica. */
  private partidasParaGrupos(items: any[]) {
    return (items ?? []).map((item) => ({
      grupo: item.grupo ?? null,
      category: item.category ?? null,
      name: item.name ?? null,
      description: item.description ?? null,
      unit: item.unit ?? null,
      qty: Number(item.qty ?? 0),
      unitPrice: Number(item.unitPrice ?? 0),
      laborHours: Number(item.laborHours ?? 0),
      laborRate: Number(item.laborRate ?? 0),
      lineTotal: Number(item.lineTotal ?? 0),
      paqueteClave: item.paqueteClave ?? null,
      paqueteCantidad: item.paqueteCantidad ?? null,
      id: item.id,
    }));
  }

  /**
   * Cotización como la leen Core y las apps: estado y segmento en español, folio con su cadena,
   * términos que corresponden a lo que se cobra y partidas agrupadas.
   */
  /** Lo que ya salió de esta cotización: su proyecto, su factura y su cobro. */
  private async hiloDe(cotizacionId: number) {
    const [proyecto, facturas] = await Promise.all([
      this.db.operationalProject.findFirst({
        where: { cotizacionId, deletedAt: null, status: { not: 'CANCELLED' } },
        orderBy: { id: 'desc' },
        select: { id: true, title: true, status: true },
      }),
      this.db.invoice.findMany({
        where: { cotizacionId, deletedAt: null },
        orderBy: { id: 'asc' },
        select: { id: true, status: true, isCancelled: true, invoiceNumber: true, cfdiSerie: true, cfdiFolio: true, paidAmount: true },
      }),
    ]);
    return { proyecto, ...facturacionDe(facturas) };
  }

  async presentar(quote: any) {
    const partidas = this.partidasParaGrupos(quote.items ?? []);
    const instalacion = incluyeInstalacion(partidas);
    const estado = estadoDesdeDb(quote.status);
    const segmento = normalizarSegmento(quote.segmento);

    const [participantes, actividades, cadena, planos, autor, hilo, exigeDestino] = await Promise.all([
      this.core.participantesParaApi(quote.id),
      this.actividadesLigadas(quote.id),
      this.core.cadenaDeParticipantes(quote.id, quote.createdById ?? null),
      this.planosDePropuesta(quote),
      quote.createdById ? this.core.claveDePersona(quote.createdById) : Promise.resolve(null),
      // La cadena adorna la pantalla: si falla, la cotización se abre igual.
      this.hiloDe(quote.id).catch(() => ({ proyecto: null, ...FACTURACION_VACIA })),
      this.exigeDestino(quote.companyId).catch(() => true),
    ]);
    const vigenciaDias = diasDeVigencia(quote.issueDate, quote.validUntil);
    const opciones = normalizarOpciones(quote.opciones);
    const conNomenclatura = Boolean(quote.folioNomenclatura) && tieneNomenclatura(quote.quoteNumber);
    const claveAutor = quote.folioNomenclatura || autor?.clave || null;

    const itemsNumericos = (quote.items ?? []).map((item: any) => ({
      ...item,
      qty: Number(item.qty ?? 0),
      unitPrice: Number(item.unitPrice ?? 0),
      unitCost: item.unitCost == null ? null : Number(item.unitCost),
      marginPercent: porcentajeMargen(item.marginPercent),
      lineTotal: Number(item.lineTotal ?? 0),
      laborHours: Number(item.laborHours ?? 0),
      laborRate: Number(item.laborRate ?? 0),
    }));

    return {
      ...quote,
      items: itemsNumericos,
      subtotal: Number(quote.subtotal ?? 0),
      discountTotal: Number(quote.discountTotal ?? 0),
      taxTotal: Number(quote.taxTotal ?? 0),
      iepsTotal: Number(quote.iepsTotal ?? 0),
      retentionTotal: Number(quote.retentionTotal ?? 0),
      total: Number(quote.total ?? 0),
      // Número plano: un Decimal `{ d: [2040000] }` en el input se leía como 204.
      marginPercent: porcentajeMargen(quote.marginPercent),
      folio: quote.quoteNumber,
      folioBase: conNomenclatura ? folioSinCadena(quote.quoteNumber) : quote.quoteNumber,
      conNomenclatura,
      // Borrador viejo (folio sin nomenclatura) que nunca salió: el editor ofrece darle folio.
      necesitaRefolio: necesitaRefolio(quote),
      elaboro: quote.createdById
        ? {
            id: quote.createdById,
            nombre: autor?.nombre ?? quote.createdBy?.nombre ?? '',
            avatarUrl: quote.createdBy?.avatarUrl ?? null,
            clave: claveAutor,
            siglas: claveAutor ? siglasDeNomenclatura(claveAutor) : null,
          }
        : null,
      cadenaParticipantes: cadena,
      hilo,
      /** En qué sección de Cotizaciones vive. */
      seccion: seccionDe({ ...quote, proyectos: hilo.proyecto ? [hilo.proyecto] : [] }),
      /** Punto 8.2: la empresa exige decir para qué es y esta todavía no lo dice. La web lo pone entre «lo que falta». */
      // Un cliente solo comercial no tiene a dónde elegir: al salir queda en su propio cliente final.
      faltaDestino: faltaDestinoPara(quote, exigeDestino, !!hilo?.proyecto) && !vaASuClienteFinal(await this.clienteDeLaCotizacion(quote)),
      // Envío interno: a quién le toca ahora, quién se la pasó y con qué nota. No va en el PDF.
      asignadoA: quote.asignadoA
        ? {
            id: quote.asignadoA.id,
            nombre: quote.asignadoA.nombre,
            puesto: quote.asignadoA.puesto ?? null,
            avatarUrl: quote.asignadoA.avatarUrl ?? null,
          }
        : null,
      asignadoPor: quote.asignadoPor
        ? { id: quote.asignadoPor.id, nombre: quote.asignadoPor.nombre, puesto: quote.asignadoPor.puesto ?? null }
        : null,
      asignadoNota: quote.asignadoNota ?? null,
      asignadoEn: quote.asignadoEn ?? null,
      // 01 Objetivo en sus tres partes (el texto guardado lleva marcas) y lo que el PDF pondría solo.
      objetivoPartes: leerObjetivo(quote.objetivo),
      objetivoSugerido: objetivoDePropuesta({
        segmento,
        partidas,
        proyecto: quote.projectName,
        objetivoLibre: null,
        vigenciaDias,
      }),
      alcanceBloques: normalizarBloques(quote.alcanceBloques),
      // Los puntos que el PDF y la portada llevan si no se escriben otros.
      alcanceSugerido: puntosPorOmision(partidas),
      estado,
      estadoEtiqueta: ETIQUETA_ESTADO[estado],
      bloqueada: estaBloqueada(quote.status),
      segmento,
      segmentoEtiqueta: ETIQUETA_SEGMENTO[segmento as Segmento],
      incluyeInstalacion: instalacion,
      // Los que salen en el PDF (con lo que reescribió quien cotiza, guardado en `note`)…
      terminos: terminosDeCotizacion({
        segmento,
        incluyeInstalacion: instalacion,
        anticipoPct: quote.depositPercent,
        vigenciaDias,
        personalizados: quote.note,
        condiciones: opciones.condiciones,
      }),
      // …y los del segmento sin tocar, para que el editor pueda «Restablecer».
      terminosBase: terminosDeCotizacion({
        segmento,
        incluyeInstalacion: instalacion,
        anticipoPct: quote.depositPercent,
        vigenciaDias,
        condiciones: opciones.condiciones,
      }),
      // Personalización (siempre completa: sin guardar, los valores de siempre) y lo que sugiere
      // el segmento para las condiciones comerciales.
      opciones,
      condicionesSugeridas: condicionesPorOmision(segmento),
      grupos: agruparPartidas(partidas),
      totalesPorGrupo: totalesPorGrupo(partidas),
      participantes,
      actividades,
      // 03 Planos: los propios más la evidencia de la actividad comercial ligada.
      planos,
    };
  }

  /**
   * Detalle para Core (lista/editor): igual que `findOne`, pero presentado. Con quien pregunta trae además lo que pinta
   * el panel de la lista: cuánto margen deja, si necesita la firma de dirección y quiénes la ven.
   */
  async detalleCore(id: number, companyId?: number | null, actor?: Actor) {
    const quote = await this.findOne(id, companyId);
    const ficha = await this.presentar(quote);
    if (!actor) return ficha;
    const umbrales = await this.aprobacionPorMonto?.umbrales(quote.companyId).catch(() => null);
    const margen = margenParaPantalla(ficha.items, quote.marginPercent, umbrales?.margenMinimoCotizacion);
    // Solo un borrador puede pedirla. Si no se pudo saber, el envío la exige de todos modos.
    const autorizacion: EstadoDeAutorizacion =
      ficha.estado === ESTADO.BORRADOR
        ? await (this.aprobacionPorMonto?.consultar(this.peticionDeAutorizacion(quote, actor.id)) ?? Promise.reject(new Error('sin topes'))).catch(
            () => ({ motivo: null, estado: null }),
          )
        : { motivo: null, estado: null };
    return { ...ficha, margen, autorizacion, laVen: { restringida: reglasActivas(), personas: personasQueLaVen(ficha) } };
  }

  /** La misma pregunta que se hace al enviarla: por monto o por margen debajo del mínimo. */
  private peticionDeAutorizacion(
    quote: { id: number; total: unknown; companyId: number; items?: PartidaMargen[]; marginPercent?: unknown },
    actorId?: number | null,
  ) {
    return {
      tipo: 'COTIZACION' as const,
      entityId: quote.id,
      monto: Number(quote.total),
      actorId,
      companyId: quote.companyId,
      margen: margenDeCotizacion(quote.items ?? [], quote.marginPercent).porcentaje,
    };
  }

  /** «Pedir aprobación»: le llega a dirección antes de intentar enviarla. La cotización sigue en borrador. */
  async pedirAprobacion(id: number, userId?: number, companyId?: number | null) {
    const quote = await this.findOne(id, companyId);
    if (estadoDesdeDb(quote.status) !== ESTADO.BORRADOR) {
      throw new BadRequestException('Solo un borrador pide aprobación: esta ya salió.');
    }
    if (!quote.items?.length) throw new BadRequestException('Agrega al menos una partida antes de pedir la aprobación.');
    if (!this.aprobacionPorMonto) throw new ServiceUnavailableException('No se pudo pedir la aprobación. Intenta de nuevo.');
    return this.aprobacionPorMonto.pedir(this.peticionDeAutorizacion(quote as never, userId));
  }

  /**
   * Las cuatro cifras de Cotizaciones, con lo que ve quien pregunta. «Cotizado» y el margen son de todo lo que se hizo
   * este mes, también lo que ya se mandó a su proyecto; los borradores viejos y lo que espera respuesta, de hoy.
   */
  async resumenCore(companyId?: number | null, actor?: Actor, ahora = new Date()) {
    const reglas = reglasSeguimientoDesde(await this.parametros?.cotizaciones(companyId ?? null).catch(() => null));
    const diasSeguimiento = reglas.diasSeguimiento[0]!;
    const haceDias = (n: number) => new Date(ahora.getTime() - n * 24 * 60 * 60 * 1000);
    const visibles = { ...companyWhere(companyId ?? null), ...(actor ? { AND: [whereCotizacionesVisibles(actor)] } : {}) };
    const esperan = { ...visibles, archivadaAt: null, status: CotizacionStatus.SENT, sentAt: { lte: haceDias(diasSeguimiento) } };
    const [delMes, borradoresViejos, esperanTrabajo, esperanTodas, umbrales] = await Promise.all([
      this.db.cotizacion.findMany({
        where: { ...visibles, createdAt: { gte: inicioDeMesMx(ahora) }, status: { not: CotizacionStatus.REJECTED } },
        select: { total: true, currency: true, marginPercent: true, createdById: true, asignadoAId: true, items: { select: SELECT_PARTIDA_MARGEN } },
      }),
      this.db.cotizacion.count({
        where: { ...visibles, archivadaAt: null, status: CotizacionStatus.DRAFT, updatedAt: { lt: haceDias(DIAS_BORRADOR_VIEJO) } },
      }),
      this.db.cotizacion.count({ where: { ...esperan, ...SOLO_SIN_DESTINO } }),
      this.db.cotizacion.count({ where: esperan }),
      this.aprobacionPorMonto?.umbrales(Number(companyId) || 0).catch(() => null),
    ]);
    return {
      mes: { cuantas: delMes.length, montos: montosPorMoneda(delMes) },
      margenMedio: margenMedio(sinMargenAjeno(actor) ? delMes.filter((q) => esSuyaLaCotizacion(q, actor?.id)) : delMes),
      meta: META_MARGEN,
      minimo: umbrales?.margenMinimoCotizacion ?? null,
      borradoresViejos,
      diasBorradorViejo: DIAS_BORRADOR_VIEJO,
      esperanSeguimiento: { trabajo: esperanTrabajo, mandadas: esperanTodas - esperanTrabajo },
      diasSeguimiento,
      /** Quien pregunta solo ve las suyas y a las que lo sumaron. */
      soloMias: reglasActivas() && !veTodasLasCotizaciones(actor),
    };
  }

  /** Lista para Core: folio, cliente, segmento, estado, total y quién intervino. */
  async listaCore(query: PaginationQueryDto | undefined, companyId?: number | null, actor?: Actor, cual: ListaDeCotizaciones = 'trabajo') {
    const where = {
      ...companyWhere(companyId ?? null),
      // Lo vencido vive en «Archivo» (`archivo-cotizaciones.ts`, Adam 18-12-2026): se ve y se reactiva, no se borra.
      archivadaAt: cual === 'archivo' ? { not: null } : null,
      // Solo borradores: lo mandado a un proyecto, servicio o cliente final vive allá (`destino-cotizacion.ts`). «Mandadas»
      // es para que quien las hizo les siga la pista: no las regresa a la lista de trabajo.
      // «Todas» es el módulo entero, dividido por sección (Adam, 30-12-2026).
      ...(cual === 'mandadas' || cual === 'todas' ? {} : SOLO_SIN_DESTINO),
      AND: [...(actor ? [whereCotizacionesVisibles(actor)] : []), ...(cual === 'mandadas' ? [{ NOT: SOLO_SIN_DESTINO }] : [])],
      ...(query?.search
        ? {
            OR: [
              { quoteNumber: { contains: query.search, mode: 'insensitive' as const } },
              { clientName: { contains: query.search, mode: 'insensitive' as const } },
              { clientCompany: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const filas = await this.db.cotizacion.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      // `query.take` es un *getter* (`this.limit ?? 20`) y el ValidationPipe
      // global tiene `transform: true`, así que `query` siempre llega como
      // instancia real del DTO: `query?.take` nunca es `undefined` y el
      // `?? 200` era código muerto. Esta lista llevaba meses cortada en 20 sin
      // decirlo, igual que las siete pantallas del tope de 100.
      //
      // Se lee `limit`, que sí es opcional. Quien no lo manda quiere la lista
      // de trabajo entera; `limit` está topado en 100 por el DTO, así que
      // pedir más desde el cliente daría 400. Si algún día 200 no alcanza, la
      // respuesta tiene que dejar de ser un arreglo pelado y empezar a decir
      // cuántas hay: un tope que no se anuncia es el mismo error otra vez.
      take: query?.limit ?? (cual === 'todas' ? TOPE_LISTA_TODAS : TOPE_LISTA_CORE),
      skip: query?.skip ?? 0,
      include: {
        createdBy: {
          select: {
            id: true,
            nombre: true,
            avatarUrl: true,
            employeeNumber: true,
            fechaIngreso: true,
            perfil: { select: { curp: true, fechaNacimiento: true } },
          },
        },
        participantes: {
          orderBy: { at: 'asc' },
          include: { user: { select: { id: true, nombre: true, avatarUrl: true } } },
        },
        actividades: { where: { deletedAt: null }, select: { id: true, anNumber: true }, take: 3 },
        proyectos: { where: { deletedAt: null, status: { not: 'CANCELLED' } }, select: { id: true, title: true }, take: 1 },
        items: { select: SELECT_PARTIDA_MARGEN },
        ...(cual === 'mandadas' || cual === 'todas'
          ? {
              proyecto: { select: { id: true, title: true } },
              servicioCliente: { select: { id: true, nombre: true } },
              clienteFinal: { select: { id: true, nombre: true } },
            }
          : {}),
      },
    });

    const reservado = sinMargenAjeno(actor);
    return filas.map((quote) => {
      const estado = estadoDesdeDb(quote.status);
      const margenReservado = reservado && !esSuyaLaCotizacion(quote, actor?.id);
      const segmento = normalizarSegmento(quote.segmento);
      // Clave de quien la hizo: la congelada en el folio o, en los borradores viejos, la que tendría
      // hoy (misma regla que al emitir). Así la lista dice de quién es aunque nadie más haya intervenido.
      const autor = quote.createdBy;
      const claveAutor =
        quote.folioNomenclatura ||
        (autor
          ? nomenclaturaParaFolio({
              nombre: autor.nombre,
              employeeNumber: autor.employeeNumber,
              curp: autor.perfil?.curp ?? null,
              fechaNacimiento: autor.perfil?.fechaNacimiento ?? null,
              fechaIngreso: autor.fechaIngreso ?? null,
            })
          : null);
      return {
        id: quote.id,
        folio: quote.quoteNumber,
        conNomenclatura: Boolean(quote.folioNomenclatura) && tieneNomenclatura(quote.quoteNumber),
        necesitaRefolio: necesitaRefolio(quote),
        folioNomenclatura: quote.folioNomenclatura,
        folioConsecutivo: quote.folioConsecutivo,
        projectName: quote.projectName,
        createdAt: quote.createdAt,
        updatedAt: quote.updatedAt,
        clienteNombre: quote.clientName,
        clienteEmpresa: quote.clientCompany,
        segmento,
        segmentoEtiqueta: ETIQUETA_SEGMENTO[segmento as Segmento],
        estado,
        estadoEtiqueta: ETIQUETA_ESTADO[estado],
        total: Number(quote.total),
        currency: quote.currency,
        issueDate: quote.issueDate,
        validUntil: quote.validUntil,
        sentAt: quote.sentAt,
        enviadaPor: quote.enviadaPor ?? null,
        aceptadaAt: quote.aceptadaAt ?? null,
        proyectoId: quote.proyectos?.[0]?.id ?? null,
        /** Cuánto deja sobre su costo, en %. `null` = no se puede medir (faltan costos). */
        margen: margenReservado ? null : margenDeCotizacion(quote.items ?? [], quote.marginPercent).porcentaje,
        ...(margenReservado ? { margenReservado } : {}),
        ...(cual === 'mandadas' || cual === 'todas' ? { mandadaA: aDondeSeMando(quote) } : {}),
        seccion: seccionDe(quote),
        revision: quote.revision,
        elaboro: autor
          ? {
              id: autor.id,
              nombre: autor.nombre,
              avatarUrl: autor.avatarUrl ?? null,
              clave: claveAutor,
              siglas: claveAutor ? siglasDeNomenclatura(claveAutor) : null,
            }
          : null,
        intervinieron: quote.participantes.map((p) => ({
          userId: p.userId,
          nombre: p.user?.nombre ?? '',
          siglas: p.siglas,
          rol: p.rol,
        })),
        actividades: quote.actividades,
      };
    });
  }

  async update(
    id: number,
    dto: UpdateCotizacionDto,
    updatedById?: number,
    companyId?: number | null,
    actor?: { id?: number; email?: string | null; roleKey?: string | null; nombre?: string | null } | null,
  ) {
    const existing = await this.db.cotizacion.findFirst({
      where: { id, ...companyWhere(companyId ?? null) },
      include: { items: true },
    });
    assertCompanyAccess(existing, companyId, 'Cotizacion');

    /**
     * Enviada = bloqueada. Editarla no reescribe lo que ya vio el cliente: se guarda la versión
     * enviada y la cotización vuelve a borrador, para salir después como -R2.
     * Una aprobada no se toca: es el compromiso firmado.
     */
    if (esFinal(existing.status)) {
      throw new BadRequestException(motivoTransicionInvalida(existing.status, ESTADO.BORRADOR));
    }

    // Salir al cliente o quedar aprobada pide destino también por esta puerta (punto 8.2), y antes de escribir nada.
    const estadoPedido = normalizeStatus(dto.status);
    if ((estadoPedido === CotizacionStatus.SENT || estadoPedido === CotizacionStatus.APPROVED) && estadoPedido !== existing.status) {
      await this.exigirDestinoParaSalir({ id, destino: (existing as { destino?: unknown }).destino, companyId: existing.companyId, salesClientId: existing.salesClientId });
    }

    // Desde el teléfono las partidas traen su `id` y solo lo que ahí se edita: lo demás se conserva.
    if (dto.items) dto.items = conservarPartidas(dto.items, existing.items as never) as typeof dto.items;

    // Edición simultánea: antes de escribir nada (ni la versión enviada ni el alta del cliente). `versionEsperada`
    // solo se compara: `updateData` se arma campo por campo y ese campo nunca llega a la base.
    const contextoChoque: ContextoChoque = {
      tipo: 'Cotizacion',
      registroId: id,
      companyId: existing.companyId ?? companyId ?? null,
      expediente: this.expediente,
    };
    const guardia = await evaluarEdicion(this.reglasNuevas, {
      versionEsperada: dto.versionEsperada,
      actualUpdatedAt: existing.updatedAt,
      companyId: contextoChoque.companyId,
    });
    if (guardia.rechazar) throw await errorDeChoque(contextoChoque, guardia.actual ?? new Date());
    /** Con la regla activa, la escritura protegida no encontró la versión leída: alguien guardó en medio. */
    const choqueAlEscribir = () => errorTrasEscrituraPerdida(contextoChoque, () => this.versionActualDe(id, companyId));

    const veniaBloqueada = estaBloqueada(existing.status);
    if (veniaBloqueada) {
      await this.guardarVersion(existing, updatedById, `Edición sobre ${ETIQUETA_ESTADO[estadoDesdeDb(existing.status)]}`);
    }

    const tenantId = existing.companyId ?? companyId ?? null;
    // Si cambia el cliente y no se manda su correo, no se queda el del anterior: la propuesta le llegaría a otro.
    const cambiaCliente = dto.salesClientId !== undefined && Number(dto.salesClientId || 0) !== Number(existing.salesClientId ?? 0);
    let correoDelClienteNuevo: string | null = null;

    if (dto.opportunityId) {
      const opportunity = await this.db.salesOpportunity.findFirst({
        where: { id: Number(dto.opportunityId), ...companyWhere(tenantId) },
      });
      assertCompanyAccess(opportunity, tenantId, 'Oportunidad');
    }
    if (dto.salesClientId) {
      const salesClient = await this.db.salesClient.findFirst({
        where: { id: Number(dto.salesClientId), ...companyWhere(tenantId) },
      });
      assertCompanyAccess(salesClient, tenantId, 'Cliente comercial');
      correoDelClienteNuevo = salesClient?.billingEmail?.trim() || null;
    }

    // Al EDITAR también hay que dejarla ligada a un cliente del padrón, igual
    // que al crear. Sin esto, cambiar el nombre a mano la desligaba en
    // silencio: el editor muestra «Cliente nuevo · se da de alta en el CRM al
    // guardar», y al guardar una edición eso no pasaba. La promesa era falsa y
    // así aparecieron cotizaciones con clientes que no existen en ningún lado.
    let salesClientIdResuelto: number | null | undefined =
      dto.salesClientId !== undefined ? (dto.salesClientId ? Number(dto.salesClientId) : null) : undefined;

    const nombreNuevo = dto.clientName?.trim();
    const quedaSinCliente =
      salesClientIdResuelto === null ||
      (salesClientIdResuelto === undefined && existing.salesClientId == null);

    if (quedaSinCliente && nombreNuevo && !dto.clienteSinAlta) {
      if (tenantId == null) {
        throw new BadRequestException('La cotización no tiene empresa; no se puede dar de alta el cliente.');
      }
      const cliente = await this.clientePorNombreOAlta(
        nombreNuevo,
        {
          legalName: dto.clientCompany?.trim(),
          billingEmail: dto.clientEmail?.trim(),
          billingPhone: dto.clientPhone?.trim(),
          fiscalAddress: dto.clientAddress?.trim(),
        },
        tenantId,
        actor,
        updatedById,
      );
      salesClientIdResuelto = cliente.id;
    }

    const updateData: Record<string, any> = {
      // El folio lo emite el servidor; solo se deja reescribir donde nunca lo emitió (CRM legacy).
      quoteNumber: existing.folioNomenclatura ? undefined : dto.quoteNumber?.trim(),
      segmento: dto.segmento ? (normalizarSegmento(dto.segmento) as any) : undefined,
      objetivo: dto.objetivo?.trim(),
      alcanceBloques: dto.alcanceBloques
        ? (normalizarBloques(dto.alcanceBloques) as unknown as Prisma.InputJsonValue)
        : undefined,
      // Solo reordena y renombra los planos que ya están (agregar = subir; quitar = su endpoint).
      planos: dto.planos
        ? (ordenarPlanos(existing.planos, dto.planos) as unknown as Prisma.InputJsonValue)
        : undefined,
      issueDate: this.parseDate(dto.issueDate),
      validUntil: this.parseDate(dto.validUntil),
      salesClientId: salesClientIdResuelto,
      opportunityId: dto.opportunityId !== undefined ? (dto.opportunityId ? Number(dto.opportunityId) : null) : undefined,
      clientName: dto.clientName?.trim(),
      clientCompany: dto.clientCompany?.trim(),
      clientEmail: dto.clientEmail?.trim() ?? (cambiaCliente ? correoDelClienteNuevo : undefined),
      clientPhone: dto.clientPhone?.trim(),
      clientAddress: dto.clientAddress?.trim(),
      atencion: dto.atencion?.trim(),
      trabajo: dto.trabajo?.trim(),
      projectName: dto.projectName?.trim(),
      scope: dto.scope?.trim(),
      paymentTerms: dto.paymentTerms?.trim(),
      deliveryTime: dto.deliveryTime?.trim(),
      preparedBy: dto.preparedBy?.trim(),
      preparedRole: dto.preparedRole?.trim(),
      currency: dto.currency?.trim(),
      depositPercent: dto.depositPercent,
      marginPercent: dto.marginPercent !== undefined ? this.margenGeneralDe(dto.marginPercent) : undefined,
      // Sin el campo no se toca: un PATCH parcial no cambia dónde se aplica el margen.
      marginMode: dto.marginMode != null ? margenModoGuardado(dto.marginMode) : undefined,
      conIva: dto.conIva !== undefined ? dto.conIva !== false : undefined,
      note: dto.note?.trim(),
      opciones: dto.opciones ? (opcionesAlGuardar(dto.opciones, existing?.opciones) as unknown as Prisma.InputJsonValue) : undefined,
    };

    const status = normalizeStatus(dto.status);
    if (status) {
      if (!transicionPermitida(existing.status, status)) {
        throw new BadRequestException(motivoTransicionInvalida(existing.status, status));
      }
      updateData['status'] = status;
    }
    // Salir o quedar aprobada por esta puerta exige lo mismo que «Enviar»: partidas, cliente del padrón, margen
    // capturado y la firma de dirección si rebasa el tope o deja poco margen (auditoría 19-12). Se mide con lo que
    // quedará guardado, no con lo de antes.
    if ((status === CotizacionStatus.SENT || status === CotizacionStatus.APPROVED) && status !== existing.status) {
      const partidas = dto.items ? (dto.items.length ? this.normalizeItems(dto.items) : []) : existing.items;
      const margenFinal =
        dto.marginPercent !== undefined ? this.margenGeneralDe(dto.marginPercent) : existing.marginPercent;
      const conIvaFinal = dto.conIva !== undefined ? dto.conIva !== false : (existing as { conIva?: boolean }).conIva !== false;
      const totalFinal = dto.items
        ? this.calculateTotals(
            partidas as ReturnType<typeof this.normalizeItems>,
            this.margenGeneralDe(margenFinal == null ? null : Number(margenFinal)),
            conIvaFinal,
            margenModoGuardado(dto.marginMode ?? (existing as { marginMode?: unknown }).marginMode),
          ).total
        : Number(existing.total);
      await this.validarParaEnviar(
        {
          ...existing,
          items: partidas,
          marginPercent: margenFinal,
          total: totalFinal,
          salesClientId: salesClientIdResuelto !== undefined ? salesClientIdResuelto : existing.salesClientId,
        },
        id,
        updatedById,
        status === CotizacionStatus.SENT ? ESTADO.ENVIADA : ESTADO.APROBADA,
      );
    }
    // Editar una enviada la devuelve a borrador: lo que sale al cliente siempre es una versión
    // cerrada, no el documento que alguien está tocando.
    if (veniaBloqueada && !status) updateData['status'] = CotizacionStatus.DRAFT;

    let result: Awaited<ReturnType<typeof this.db.cotizacion.update>>;
    let finalItems: Array<{ discount: number }>;

    const margenAlGuardar =
      dto.marginPercent !== undefined
        ? this.margenGeneralDe(dto.marginPercent)
        : this.margenGeneralDe(existing.marginPercent == null ? null : Number(existing.marginPercent));
    const conIvaAlGuardar = dto.conIva !== undefined ? dto.conIva !== false : (existing as { conIva?: boolean }).conIva !== false;
    // Una cotización sin el campo (o de antes de que existiera) sigue calculando como siempre.
    const modoAlGuardar = margenModoGuardado(dto.marginMode ?? (existing as { marginMode?: unknown }).marginMode);

    if (dto.items) {
      // Quitar la última partida deja el borrador sin partidas, no es un error.
      const items = dto.items.length ? this.normalizeItems(dto.items) : [];
      const totals = this.calculateTotals(items, margenAlGuardar, conIvaAlGuardar, modoAlGuardar);
      const itemData = this.buildItemData(items, conIvaAlGuardar);

      updateData['subtotal'] = round2(totals.subtotal);
      updateData['discountTotal'] = round2(totals.discountTotal);
      updateData['taxTotal'] = round2(totals.taxTotal);
      updateData['iepsTotal'] = round2(totals.iepsTotal);
      updateData['retentionTotal'] = round2(totals.retentionTotal);
      updateData['total'] = round2(totals.total);

      // El middleware de tenant convierte `cotizacion.update({ where: { id } })` en
      // `updateMany` (WhereUnique no admite companyId). `updateMany` no acepta
      // escrituras anidadas: `items: { create }` lanzaba PrismaClientValidationError
      // y el filtro lo devolvía como HTTP 400 INVALID_REQUEST. Las partidas se
      // escriben en su propia tabla; el padre solo recibe columnas.
      const scalars = Object.fromEntries(Object.entries(updateData).filter(([, value]) => value !== undefined));
      // Con la regla `edicion_simultanea` activa, lo primero que se escribe es la cotización con su versión en el
      // `where`: si alguien guardó antes, no encuentra nada, la transacción se deshace y no se toca ninguna partida.
      // En aprendizaje o sin versión el orden es el de siempre.
      const protegida = guardia.proteger && guardia.actual != null;
      try {
        result = await this.db.$transaction(async (tx) => {
          if (protegida) {
            await escribirConGuardia(guardia, (donde) => tx.cotizacion.update({ where: { id, ...donde }, data: scalars }), alPerderEnTransaccion);
          }
          await tx.cotizacionItem.deleteMany({ where: { cotizacionId: id } });
          if (itemData.length) {
            await tx.cotizacionItem.createMany({
              data: itemData.map((item) => ({ ...item, cotizacionId: id })),
            });
          }
          if (!protegida) await tx.cotizacion.update({ where: { id }, data: scalars });
          return tx.cotizacion.findFirstOrThrow({
            where: { id },
            include: { items: { orderBy: { id: 'asc' } }, createdBy: true },
          });
        });
      } catch (error) {
        if (error instanceof EscrituraPerdida) throw await choqueAlEscribir();
        throw error;
      }
      finalItems = items;
    } else if (
      (dto.marginPercent !== undefined || dto.conIva !== undefined || dto.marginMode != null) &&
      existing.items.length
    ) {
      // Solo cambió el porcentaje, el IVA o dónde se aplica el margen: las partidas se quedan y el total se recalcula.
      const items = this.normalizeItems(existing.items as unknown as RawCotizacionItem[]);
      const totals = this.calculateTotals(items, margenAlGuardar, conIvaAlGuardar, modoAlGuardar);
      updateData['subtotal'] = round2(totals.subtotal);
      updateData['discountTotal'] = round2(totals.discountTotal);
      updateData['taxTotal'] = round2(totals.taxTotal);
      updateData['iepsTotal'] = round2(totals.iepsTotal);
      updateData['retentionTotal'] = round2(totals.retentionTotal);
      updateData['total'] = round2(totals.total);
      const datos = Object.fromEntries(Object.entries(updateData).filter(([, value]) => value !== undefined));
      result = await escribirConGuardia(
        guardia,
        (donde) =>
          this.db.cotizacion.update({
            where: { id, ...donde },
            data: datos,
            include: { items: { orderBy: { id: 'asc' } }, createdBy: true },
          }),
        async () => {
          throw await choqueAlEscribir();
        },
      );
      finalItems = items;
    } else {
      const datos = Object.fromEntries(Object.entries(updateData).filter(([, value]) => value !== undefined));
      result = await escribirConGuardia(
        guardia,
        (donde) =>
          this.db.cotizacion.update({
            where: { id, ...donde },
            data: datos,
            include: { items: true, createdBy: true },
          }),
        async () => {
          throw await choqueAlEscribir();
        },
      );
      // Sin items en el payload reutilizamos los existentes para evaluar política
      // de descuentos: así detectamos si el descuento previo (1%) ya rebasaba
      // los umbrales aunque el PATCH actual sólo cambió status/cliente/etc.
      finalItems = existing.items.map((it) => ({ discount: Number(it.discount) }));
    }

    // La firma de dirección por monto o margen vale para lo que se firmó (auditoría 19-12): si cambian las partidas,
    // el total o el margen, se anula y al enviar se vuelve a pedir. Antes se firmaba chica y se mandaba grande.
    const cambioDinero =
      Boolean(dto.items) ||
      Number(result.total) !== Number(existing.total) ||
      String((result as { marginPercent?: unknown }).marginPercent ?? '') !== String(existing.marginPercent ?? '');
    if (cambioDinero) {
      await (this.db as { workflowInstance?: { updateMany: (a: unknown) => Promise<unknown> } }).workflowInstance
        ?.updateMany({
          where: {
            companyId: result.companyId ?? existing.companyId ?? undefined,
            entityType: ENTITY_TYPE_DE_TOPE.COTIZACION,
            entityId: id,
            isComplete: true,
            isCancelled: false,
          },
          data: { isCancelled: true },
        })
        .catch(() => undefined);
    }

    const requesterId = updatedById ?? existing.createdById ?? undefined;
    if (requesterId) {
      const maxDiscount = this.maxDiscountPercent(finalItems);
      // Siempre re-evaluamos en update (parcial o total). El servicio de
      // auto-approval es idempotente: no creará un workflow nuevo si ya hay
      // uno activo para la misma entidad.
      this.domainEvents.requestAutoApproval({
          entityType: 'COTIZACION',
          entityId: id,
          userId: requesterId,
          companyId: result.companyId ?? existing.companyId,
          payload: { maxDiscountPercent: maxDiscount, total: result.total },
        });
    }

    if (status !== existing.status && (status === CotizacionStatus.SENT || status === CotizacionStatus.APPROVED)) await this.ponerSuDestino(result, updatedById);
    if (status === CotizacionStatus.APPROVED) {
      void this.applyQuoteApprovedSideEffects({
        id,
        quoteNumber: result.quoteNumber,
        companyId: result.companyId,
      });
    }

    this.domainEvents.publishEntityLifecycle('updated', {
      entityType: 'COTIZACION',
      entityId: id,
      companyId: result.companyId ?? existing.companyId,
      userId: requesterId,
      payload: {
        status: result.status,
        quoteNumber: result.quoteNumber,
        total: Number(result.total),
        maxDiscountPercent: maxDiscountPercent(finalItems),
      },
    });

    // Expediente: estado, totales, vigencia y cliente, con su antes y su después. No espera ni falla.
    void this.expediente?.registrar({
      tipo: 'Cotizacion',
      registroId: id,
      companyId: (result as { companyId?: number | null }).companyId ?? companyId ?? null,
      autorId: updatedById ?? actor?.id ?? null,
      antes: existing as unknown as Record<string, unknown>,
      despues: result as unknown as Record<string, unknown>,
    });
    return result;
  }

  async getPdfBuffer(id: number, companyId?: number | null, internal = false) {
    const quote = await this.findOne(id, companyId);
    return this.buildPdf(quote, internal);
  }

  /**
   * Vista previa en vivo: el PDF del borrador que está en pantalla, sin guardarlo.
   *
   * Misma búsqueda (y el mismo candado de empresa) que la descarga; el borrador se mezcla en memoria
   * con `borradorSobreGuardada` y el PDF sale del mismo generador. No escribe nada: ni la cotización,
   * ni sus partidas, ni versiones. Devuelve también la página donde empieza cada sección.
   */
  async vistaPreviaPdf(
    id: number,
    borrador: UpdateCotizacionDto,
    companyId?: number | null,
    userId?: number | null,
  ): Promise<{ pdf: Buffer; secciones: SeccionesPropuesta }> {
    const clave = userId ?? 0;
    const enCurso = this.vistasEnCurso.get(clave) ?? 0;
    if (enCurso >= LIMITES_VISTA_PREVIA.enCursoPorPersona) {
      throw new HttpException('Demasiadas vistas previas a la vez: espera un momento.', HttpStatus.TOO_MANY_REQUESTS);
    }
    this.vistasEnCurso.set(clave, enCurso + 1);
    try {
      const guardada = await this.findOne(id, companyId);
      const quote = borradorSobreGuardada(guardada, borrador);
      // Lo que ve quien cotiza es el mismo PDF que se descarga: el formato de Christian, con planos.
      const planos = await this.planosDePropuesta(quote);
      const secciones: SeccionesPropuesta = {};
      const pdf = await generarCotizacionNexaraPdf(formatoDesdeCotizacion(quote), planos as PlanoArchivo[], secciones);
      return { pdf, secciones };
    } finally {
      const quedan = (this.vistasEnCurso.get(clave) ?? 1) - 1;
      if (quedan > 0) this.vistasEnCurso.set(clave, quedan);
      else this.vistasEnCurso.delete(clave);
    }
  }

  /** Vistas previas que se están armando, por persona (tope en `LIMITES_VISTA_PREVIA`). */
  private readonly vistasEnCurso = new Map<number, number>();

  async getInternalPdfBuffer(id: number, companyId?: number | null) {
    return this.getPdfBuffer(id, companyId, true);
  }

  async generatePdfFile(id: number, companyId?: number | null) {
    const quote = await this.findOne(id, companyId);
    const pdf = await this.buildPdf(quote);
    const dir = path.resolve(process.cwd(), 'uploads', 'cotizaciones');
    await fs.mkdir(dir, { recursive: true });
    const filename = `cotizacion-${quote.quoteNumber}-${Date.now()}.pdf`;
    const outPath = path.join(dir, filename);
    await fs.writeFile(outPath, pdf);
    return { pdfUrl: `/uploads/cotizaciones/${filename}` };
  }

  /**
   * Lo que se hace desde el enlace del cliente. Sin sesión, el filtro de empresa cae en la principal:
   * el token se busca sin ese filtro y lo demás corre con la empresa de la cotización, para que sus
   * avisos y su auditoría queden donde van.
   *
   * El `await` adentro hace falta: una consulta de Prisma no corre al crearla sino al esperarla, y
   * sin él correría ya fuera del contexto sin filtro.
   */
  private async desdeElEnlace<T>(
    token: string,
    trabajo: (quote: Prisma.CotizacionGetPayload<{ include: { items: true } }>) => Promise<T>,
  ) {
    const quote = await withTenantBypassAsync(async () => {
      return await this.db.cotizacion.findUnique({
        where: { publicToken: token },
        include: { items: { orderBy: { id: 'asc' } } },
      });
    });
    if (!quote) throw new NotFoundException('Cotización no encontrada');
    return runWithTenantAsync({ ...getTenantStore(), companyId: quote.companyId, bypass: false }, () => trabajo(quote));
  }

  async getPublicByToken(token: string) {
    return this.desdeElEnlace(token, async (quote) => {
      if (estadoDesdeDb(quote.status) === ESTADO.BORRADOR) throw new ConflictException(EN_REVISION);
      return vistaPublica(quote);
    });
  }

  async signByToken(token: string, dto: SignCotizacionDto) {
    return this.desdeElEnlace(token, async (quote) => {
      if (quote.status === CotizacionStatus.APPROVED) return { ok: true };

      /**
       * Antes bastaba con tener el enlace: se firmaba una cotización vencida, una rechazada o una que
       * nunca se envió. La vigencia y el estado se revisan aquí, que es donde el cliente aprieta.
       */
      const permiso = puedeFirmarse({ estado: quote.status, validUntil: quote.validUntil });
      if (!permiso.ok) throw new BadRequestException(permiso.motivo);

      const updated = await this.db.cotizacion.update({
        where: { id: quote.id },
        data: {
          status: CotizacionStatus.APPROVED,
          signedByName: dto.name.trim(),
          signedByEmail: dto.email.trim(),
          signedAt: new Date(),
        },
      });

      void this.applyQuoteSignedSideEffects(updated, dto).catch((error) => {
        console.error('Error applying quote signed side effects:', error);
      });
      void this.sincronizarActividad(updated.id, updated.status).catch(() => undefined);
      if (updated.companyId && updated.createdById) {
        // La firma del cliente nunca se cae por lo que pase después (abrir el proyecto).
        try {
          this.domainEvents?.publish?.(DOMAIN_EVENTS.COTIZACION_FIRMADA, {
            cotizacionId: updated.id,
            companyId: updated.companyId,
            autorId: updated.createdById,
          });
        } catch (error) {
          console.error('Error publicando cotizacion.firmada:', error);
        }
      }
      void this.core
        .avisar({
          cotizacionId: updated.id,
          quoteNumber: updated.quoteNumber,
          tipo: 'QUOTE_SIGNED',
          titulo: 'Cotización aprobada por el cliente',
          mensaje: `${updated.quoteNumber}: ${dto.name.trim()} la firmó.`,
          autorId: updated.createdById,
          companyId: updated.companyId,
        })
        .catch(() => undefined);

      return { ok: true };
    });
  }

  private async applyQuoteApprovedSideEffects(
    quote: { id: number; quoteNumber: string; companyId: number },
  ) {
    try {
      const draft = await this.ctPurchaseOrders.createDraftOnApproval(quote.id, quote.companyId);
      if (draft) {
        await this.notificationsService.notifyCtOrderDraftReady(quote.id, quote.quoteNumber);
      }
    } catch (error) {
      console.error('CT draft on approval:', error);
    }
  }

  /**
   * Workflow de descuento completado — la cotización puede enviarse al cliente.
   * No cambia el estatus (APPROVED = firma del cliente); publica evento de dominio.
   */
  async onWorkflowDiscountApproved(quoteId: number, companyId: number, actorId?: number) {
    const quote = await this.db.cotizacion.findFirst({
      where: { id: quoteId, ...companyWhere(companyId) },
    });
    if (!quote) return;

    const notifyUserId = actorId ?? quote.createdById;
    if (notifyUserId) {
      void this.notificationsService
        .createNotification({
          userId: notifyUserId,
          type: 'QUOTE_DISCOUNT_APPROVED',
          category: 'sales',
          title: '✅ Descuento aprobado',
          message: `La cotización ${quote.quoteNumber} tiene descuento autorizado. Ya puedes enviarla al cliente.`,
          entityType: 'COTIZACION',
          relatedEntityId: quote.id,
          relatedUrl: appUrls.crmQuote(quote.id),
        } as any)
        .catch(() => undefined);
    }

    this.domainEvents.publishEntityLifecycle('updated', {
      entityType: 'COTIZACION',
      entityId: quoteId,
      companyId,
      userId: actorId ?? quote.createdById ?? undefined,
      payload: {
        status: quote.status,
        quoteNumber: quote.quoteNumber,
        total: Number(quote.total),
        discountApproved: true,
      },
    });
  }

  /** Descuento rechazado en workflow — notifica al vendedor. */
  async onWorkflowDiscountRejected(
    quoteId: number,
    companyId: number,
    actorId?: number,
    comments?: string | null,
  ) {
    const quote = await this.db.cotizacion.findFirst({
      where: { id: quoteId, ...companyWhere(companyId) },
    });
    if (!quote) return;

    const notifyUserId = quote.createdById ?? actorId;
    if (notifyUserId) {
      void this.notificationsService
        .createNotification({
          userId: notifyUserId,
          type: 'QUOTE_DISCOUNT_REJECTED',
          category: 'sales',
          title: '❌ Descuento no autorizado',
          message: `La cotización ${quote.quoteNumber} no obtuvo aprobación de descuento.${comments ? ` Motivo: ${comments}` : ''}`,
          entityType: 'COTIZACION',
          relatedEntityId: quote.id,
          relatedUrl: appUrls.crmQuote(quote.id),
        } as any)
        .catch(() => undefined);
    }

    this.domainEvents.publishEntityLifecycle('updated', {
      entityType: 'COTIZACION',
      entityId: quoteId,
      companyId,
      userId: actorId ?? quote.createdById ?? undefined,
      payload: {
        status: quote.status,
        quoteNumber: quote.quoteNumber,
        discountRejected: true,
        comments: comments?.trim() || null,
      },
    });
  }

  /** Firma → notificar vendedor, marcar oportunidad vinculada como WON. */
  private async applyQuoteSignedSideEffects(
    quote: {
      id: number;
      quoteNumber: string;
      total: unknown;
      companyId: number;
      createdById?: number | null;
    },
    signer: SignCotizacionDto,
  ) {
    await this.notificationsService.notifyQuoteSigned(quote.id, signer.name.trim(), signer.email.trim());
    void this.applyQuoteApprovedSideEffects(quote);

    const links = await this.db.salesOpportunityQuote.findMany({
      where: { cotizacionId: quote.id },
      include: { opportunity: true },
    });

    const quoteTotal = Number(quote.total ?? 0);
    for (const link of links) {
      const opp = link.opportunity;
      if (!opp || opp.stage === 'WON' || opp.stage === 'LOST') continue;

      const prevStage = opp.stage;
      const actorId = quote.createdById || opp.ownerId || link.createdById;
      const closedAt = new Date();

      await this.db.salesOpportunity.update({
        where: { id: opp.id },
        data: {
          stage: 'WON',
          closedAt,
          probability: 100,
          ...(quoteTotal > 0 ? { value: quoteTotal } : {}),
        },
      });

      await this.db.salesOpportunityNote.create({
        data: {
          opportunityId: opp.id,
          message: `Cotización ${quote.quoteNumber} firmada por ${signer.name.trim()} (${signer.email.trim()}). Oportunidad marcada como ganada automáticamente.`,
          createdById: actorId,
        },
      });

      if (actorId) {
        void this.notificationHierarchy
          .notifySalesOpportunityStageChanged(
            actorId,
            opp.id,
            opp.title,
            String(prevStage),
            'WON',
            'Cliente',
          )
          .catch(() => undefined);
      }

      void this.ventasService
        .autoEnsureSalesProjectFromWonOpportunity(opp.id, actorId || undefined)
        .catch(() => undefined);
    }
  }

  /** Envío → mover oportunidad vinculada a etapa Cotización (PROPOSAL). */
  private async applyQuoteSentSideEffects(quoteId: number) {
    const links = await this.db.salesOpportunityQuote.findMany({
      where: { cotizacionId: quoteId },
      include: { opportunity: true },
    });

    const bumpFrom = new Set(['DISCOVERY', 'QUALIFICATION']);
    for (const link of links) {
      const opp = link.opportunity;
      if (!opp || opp.stage === 'WON' || opp.stage === 'LOST') continue;
      if (!bumpFrom.has(opp.stage)) continue;

      const prevStage = opp.stage;
      const actorId = opp.ownerId || link.createdById;
      await this.db.salesOpportunity.update({
        where: { id: opp.id },
        data: { stage: 'PROPOSAL' },
      });

      if (actorId) {
        void this.notificationHierarchy
          .notifySalesOpportunityStageChanged(
            actorId,
            opp.id,
            opp.title,
            String(prevStage),
            'PROPOSAL',
            'Sistema',
          )
          .catch(() => undefined);
      }
    }
  }

  async send(id: number, dto: SendCotizacionDto, senderId?: number, companyId?: number | null) {
    const quote = await this.db.cotizacion.findFirst({
      where: { id, ...companyWhere(companyId ?? null) },
      include: { items: { orderBy: { id: 'asc' } } },
    });
    assertCompanyAccess(quote, companyId, 'Cotizacion');

    const email = dto.email?.trim() || quote.clientEmail?.trim();
    if (!email) throw new BadRequestException('Email de cliente requerido');

    await this.validarParaEnviar(quote, id, senderId);

    // Copias: sin repetir al destinatario principal.
    const copias = [...new Set((dto.cc ?? []).map((c) => c.trim().toLowerCase()).filter(Boolean))].filter(
      (c) => c !== email.toLowerCase(),
    );

    const token = quote.publicToken || randomBytes(24).toString('hex');
    const { revision, folio } = await this.folioDeEnvio(quote, id, senderId);

    /**
     * El correo va **antes** de marcarla enviada.
     *
     * Antes se guardaba `SENT` y después se intentaba mandar el correo: si el envío fallaba, la
     * cotización quedaba bloqueada como enviada y el cliente nunca la recibió. Ahora, si el correo
     * no sale, el estado no se toca y se puede reintentar.
     */
    const pdf = await this.buildPdf({ ...quote, quoteNumber: folio, revision, status: CotizacionStatus.SENT });
    await this.sendEmail({ ...quote, quoteNumber: folio }, email, dto.message, pdf, token, copias, senderId);

    const updated = await this.db.cotizacion.update({
      where: { id },
      data: {
        status: CotizacionStatus.SENT,
        quoteNumber: folio,
        folioEnviado: folio,
        revision,
        publicToken: token,
        sentToEmail: email,
        enviadaPor: 'CORREO_CORE',
        seguimientoEtapa: 0,
        sentAt: new Date(),
        updatedAt: new Date(),
        createdBy: quote.createdById || senderId ? { connect: { id: quote.createdById || senderId! } } : undefined,
      },
      include: { items: true },
    });

    await this.ponerSuDestino(updated, senderId);
    this.alQuedarEnviada(updated, updated.clientName || email, senderId);
    return updated;
  }

  /**
   * «Ya la envié»: la cotización salió por WhatsApp, por correo propio o en persona, que es como salen
   * casi todas. Hace lo mismo que `send`, menos mandar el correo: folio, candado, actividad y avisos.
   */
  async marcarEnviada(id: number, dto: { medio: string }, senderId?: number, companyId?: number | null) {
    const quote = await this.db.cotizacion.findFirst({
      where: { id, ...companyWhere(companyId ?? null) },
      include: { items: { orderBy: { id: 'asc' } } },
    });
    assertCompanyAccess(quote, companyId, 'Cotizacion');
    // Un doble toque no es otra revisión: ya está enviada y se queda como está.
    if (estadoDesdeDb(quote.status) === ESTADO.ENVIADA) return quote;
    await this.validarParaEnviar(quote, id, senderId);
    const { revision, folio } = await this.folioDeEnvio(quote, id, senderId);

    const updated = await this.db.cotizacion.update({
      where: { id },
      data: {
        status: CotizacionStatus.SENT,
        quoteNumber: folio,
        folioEnviado: folio,
        revision,
        publicToken: quote.publicToken || randomBytes(24).toString('hex'),
        enviadaPor: dto.medio,
        seguimientoEtapa: 0,
        sentAt: new Date(),
        updatedAt: new Date(),
        createdBy: quote.createdById || senderId ? { connect: { id: quote.createdById || senderId! } } : undefined,
      },
      include: { items: true },
    });

    await this.ponerSuDestino(updated, senderId);
    this.alQuedarEnviada(updated, updated.clientCompany || updated.clientName || 'el cliente', senderId);
    return updated;
  }

  /** Lo que se exige para que salga (o quede aprobada), sea por correo, por fuera o por la edición. */
  private async validarParaEnviar(quote: any, id: number, senderId?: number, estado: string = ESTADO.ENVIADA) {
    if (!transicionPermitida(quote.status, estado as never)) {
      throw new BadRequestException(motivoTransicionInvalida(quote.status, estado as never));
    }
    if (!quote.items?.length) {
      throw new BadRequestException('Agrega al menos una partida antes de enviar la cotización.');
    }
    // El borrador puede llevar el cliente como texto (`clienteSinAlta`); enviada ya no.
    if (!quote.salesClientId) {
      throw new BadRequestException('Elige o crea el cliente antes de enviar la cotización.');
    }
    await this.exigirDestinoParaSalir({ id, destino: quote.destino, companyId: quote.companyId, salesClientId: quote.salesClientId });
    // Margen (decisión 2, 18-12-2026; Adam fijó 10 % por partida o general): sin margen capturado no sale y debajo del
    // mínimo pide la firma de dirección, igual que el tope por monto.
    const margen = margenDeCotizacion(quote.items ?? [], quote.marginPercent);
    const umbrales = await this.aprobacionPorMonto?.umbrales(quote.companyId);
    if (umbrales?.margenMinimoCotizacion != null && !margen.capturado) {
      throw new BadRequestException('Captura el costo o el margen de las partidas antes de enviar: sin margen no se sabe si la cotización deja ganancia.');
    }
    // Si la empresa fijó un tope y esta cotización lo supera, o deja menos margen del mínimo, sale solo con la
    // autorización de dirección.
    await this.aprobacionPorMonto?.exigir({ ...this.peticionDeAutorizacion(quote, senderId ?? quote.createdById), entityId: id });
  }

  private async folioDeEnvio(quote: any, id: number, senderId?: number) {
    // Quien envía queda registrado antes de armar el folio: su sigla tiene que aparecer en la cadena.
    await this.core.registrarParticipante(id, senderId ?? quote.createdById, 'ENVIO');

    // Primer envío = revisión 1; cada envío posterior agrega -R2, -R3 al folio.
    const revision = quote.sentAt ? (quote.revision || 1) + 1 : 1;
    // Al enviar, `quoteNumber` se queda con el folio con cadena: el reenvío parte de la base, o la
    // cadena se pegaría dos veces (`…-0007-JA-JA.CE-R2`). Los folios viejos se envían tal cual.
    const base = quote.folioNomenclatura ? folioSinCadena(quote.quoteNumber) : quote.quoteNumber;
    const folio: string = quote.folioNomenclatura
      ? await this.core.folioParaEnvio(id, base, quote.createdById, revision)
      : quote.quoteNumber;
    return { revision, folio };
  }

  private alQuedarEnviada(updated: any, destino: string, senderId?: number) {
    void this.applyQuoteSentSideEffects(updated.id).catch((error) => {
      console.error('Error applying quote sent side effects:', error);
    });
    void this.sincronizarActividad(updated.id, updated.status).catch(() => undefined);
    void this.core
      .avisar({
        cotizacionId: updated.id,
        quoteNumber: updated.quoteNumber,
        tipo: 'QUOTE_SENT',
        titulo: 'Cotización enviada',
        mensaje: `${updated.quoteNumber} salió a ${destino}.`,
        autorId: updated.createdById,
        actorId: senderId,
        companyId: updated.companyId,
      })
      .catch(() => undefined);
  }

  /**
   * Sube un plano o anexo a la cotización (03 Planos).
   *
   * Los que vienen de la actividad comercial no se suben: ya están. Esto es para el plano CAD o el
   * PDF que hace quien cotiza.
   */
  async agregarPlano(
    id: number,
    archivo: { buffer?: Buffer; originalname?: string; mimetype?: string; size?: number } | undefined,
    nombre: string | undefined,
    companyId?: number | null,
  ) {
    const quote = await this.findOne(id, companyId);
    if (estaBloqueada(quote.status)) {
      throw new BadRequestException(
        'Esta cotización ya salió al cliente: edítala para crear una versión nueva antes de cambiar sus anexos.',
      );
    }
    if (!archivo?.buffer?.length) throw new BadRequestException('Archivo requerido');

    const tipoMime = String(archivo.mimetype || '');
    const esImagen = tipoMime.startsWith('image/');
    const esPdf = tipoMime === 'application/pdf';
    if (!esImagen && !esPdf) {
      throw new BadRequestException('El anexo debe ser una imagen o un PDF.');
    }
    if (archivo.buffer.length > 20 * 1024 * 1024) {
      throw new BadRequestException('El anexo no puede pasar de 20 MB.');
    }

    const carpeta = getUploadSubdir(__dirname, 'cotizaciones-planos');
    const extension =
      path.extname(String(archivo.originalname || '')).toLowerCase() || (esPdf ? '.pdf' : '.png');
    const nombreArchivo = `${id}-${Date.now()}${extension}`;
    await fs.writeFile(path.join(carpeta, nombreArchivo), archivo.buffer);

    const plano = {
      url: `/uploads/cotizaciones-planos/${nombreArchivo}`,
      nombre: nombre?.trim() || archivo.originalname || 'Plano',
      tipo: esPdf ? 'pdf' : 'imagen',
      origen: 'cotizacion',
      at: new Date().toISOString(),
    };

    const previos = Array.isArray(quote.planos) ? (quote.planos as any[]) : [];
    await this.db.cotizacion.update({
      where: { id },
      data: { planos: [...previos, plano] as Prisma.InputJsonValue },
    });

    return this.detalleCore(id, companyId);
  }

  /** Quita un anexo propio de la cotización (los heredados de la actividad viven en la actividad). */
  async quitarPlano(id: number, url: string, companyId?: number | null) {
    const quote = await this.findOne(id, companyId);
    if (estaBloqueada(quote.status)) {
      throw new BadRequestException('Esta cotización ya salió al cliente: edítala para crear una versión nueva.');
    }
    const previos = Array.isArray(quote.planos) ? (quote.planos as any[]) : [];
    await this.db.cotizacion.update({
      where: { id },
      data: { planos: previos.filter((p: any) => String(p?.url ?? '') !== url) as Prisma.InputJsonValue },
    });
    return this.detalleCore(id, companyId);
  }

  /**
   * A quién se le puede pasar una cotización: el personal que cotiza.
   *
   * La lista sale de `ROLES_QUE_COTIZAN` —la misma con la que `AuthService` reparte
   * `cotizaciones.access`—, no de nombres ni correos escritos a mano. Fuera los inactivos: pasarle
   * el trabajo a alguien que ya no entra es perderlo en silencio.
   */
  /** «Pedir revisión»: cualquier persona activa de la empresa (menos quien pide y cuentas de cliente). */
  async revisoresPosibles(excluirUserId?: number | null, companyId?: number | null) {
    const filas = await this.db.user.findMany({
      where: {
        isActive: true,
        roleKey: { notIn: ['cliente'] },
        ...(excluirUserId ? { id: { not: excluirUserId } } : {}),
        ...(companyId != null ? { companyMemberships: { some: { companyId } } } : {}),
      },
      orderBy: [{ nombre: 'asc' }],
      select: { id: true, nombre: true, puesto: true, roleKey: true },
    });
    return filas.map((u) => ({
      id: u.id,
      nombre: u.nombre,
      puesto: u.puesto?.trim() || ROLE_LABELS[u.roleKey as RoleKey]?.es || null,
    }));
  }

  async companerosQueCotizan(excluirUserId?: number | null) {
    const filas = await this.db.user.findMany({
      where: {
        isActive: true,
        roleKey: { in: ROLES_QUE_COTIZAN as string[] },
        ...(excluirUserId ? { id: { not: excluirUserId } } : {}),
      },
      orderBy: [{ nombre: 'asc' }],
      select: { id: true, nombre: true, email: true, puesto: true, avatarUrl: true, roleKey: true },
    });

    return filas.map((u) => ({
      id: u.id,
      nombre: u.nombre,
      email: u.email,
      // `puesto` es texto libre de RH y cambia; si está vacío, la etiqueta del rol siempre está.
      puesto: u.puesto?.trim() || ROLE_LABELS[u.roleKey as RoleKey]?.es || null,
      avatarUrl: u.avatarUrl ?? null,
    }));
  }

  /**
   * «Enviar a un compañero»: la cotización pasa a ser de otra persona que también cotiza, con una
   * nota opcional, y le llega el aviso.
   *
   * No toca el folio ni el autor (`createdById`): quien la elaboró sigue siendo quien la elaboró y
   * su nomenclatura sigue en el folio. Esto solo dice a quién le toca ahora.
   *
   * El aviso va por `NotificationsService.createNotification`, que ya lleva campana, socket y push:
   * no hay un segundo mecanismo de avisos para esto. Tampoco se registra al destinatario en
   * `CotizacionParticipante`: ahí se anota **lo que alguien hizo** (revisó, aprobó, envió) y de ahí
   * sale la cadena de siglas del folio; recibirla todavía no es haber hecho nada.
   */
  async asignarACompanero(
    id: number,
    destinatarioId: number,
    nota: string | undefined,
    actor: { id?: number | null; nombre?: string | null } | undefined,
    companyId?: number | null,
  ) {
    const quote = await this.findOne(id, companyId);

    const destinatario = Number.isFinite(destinatarioId)
      ? await this.db.user.findUnique({
          where: { id: destinatarioId },
          select: { id: true, nombre: true, roleKey: true, isActive: true },
        })
      : null;

    const problema = revisarEnvioInterno({
      bloqueada: estaBloqueada(quote.status),
      actorId: actor?.id ?? null,
      companyId: null,
      destinatario,
    });
    if (problema) throw new BadRequestException(MENSAJE_PROBLEMA[problema]);

    const notaLimpia = limpiarNota(nota);
    await this.db.cotizacion.update({
      where: { id },
      data: {
        asignadoAId: destinatario!.id,
        asignadoPorId: actor?.id ?? null,
        asignadoNota: notaLimpia,
        asignadoEn: new Date(),
      },
    });

    const aviso = avisoDeTraspaso({
      folio: quote.quoteNumber,
      deNombre: actor?.nombre ?? null,
      nota: notaLimpia,
    });

    // El aviso es un extra: si el push falla, el traspaso ya está hecho y no se deshace.
    await this.notificationsService
      .createNotification({
        userId: destinatario!.id,
        type: 'QUOTE_ASSIGNED',
        category: 'sales',
        title: aviso.titulo,
        message: aviso.mensaje,
        entityType: 'COTIZACION',
        relatedEntityId: id,
        relatedUrl: appUrls.erpCotizaciones(id),
        triggerUserId: actor?.id ?? undefined,
        companyId: quote.companyId ?? undefined,
      } as any)
      .catch(() => undefined);

    return this.detalleCore(id, companyId);
  }

  /**
   * «Pedir revisión» (quién ve qué, 20-11-2026): suma a otra persona de la empresa como participante
   * con rol REVISION_PEDIDA para que pueda ver y revisar la cotización. No cambia el autor ni
   * «Mandar a» (asignadoA). Quien la pide ya la ve (lo comprueba el interceptor de visibilidad).
   */
  async pedirRevision(
    id: number,
    revisorId: number,
    nota: string | undefined,
    actor: { id?: number | null; nombre?: string | null } | undefined,
    companyId?: number | null,
  ) {
    const quote = await this.findOne(id, companyId);
    if (!Number.isSafeInteger(revisorId) || revisorId <= 0) throw new BadRequestException('Elige a quién pedirle la revisión.');
    if (actor?.id && revisorId === actor.id) throw new BadRequestException('No puedes pedirte la revisión a ti mismo.');
    const revisor = await this.db.user.findFirst({
      where: {
        id: revisorId,
        isActive: true,
        ...(quote.companyId != null ? { companyMemberships: { some: { companyId: quote.companyId } } } : {}),
      },
      select: { id: true, nombre: true },
    });
    if (!revisor) throw new BadRequestException('Esa persona no está activa en la empresa.');

    const registrado = await this.core.registrarParticipante(id, revisor.id, 'REVISION_PEDIDA');
    if (!registrado) throw new BadRequestException('No se pudo registrar la revisión. Intenta de nuevo.');

    const notaLimpia = limpiarNota(nota);
    const folio = quote.quoteNumber ?? `#${id}`;
    await this.notificationsService
      .createNotification({
        userId: revisor.id,
        type: 'QUOTE_ASSIGNED',
        category: 'sales',
        title: `Revisa la cotización ${folio}`,
        message: `${actor?.nombre ?? 'Alguien'} te pidió revisarla${notaLimpia ? `: ${notaLimpia}` : '.'}`,
        entityType: 'COTIZACION',
        relatedEntityId: id,
        relatedUrl: appUrls.erpCotizaciones(id),
        triggerUserId: actor?.id ?? undefined,
        companyId: quote.companyId ?? undefined,
      } as any)
      .catch(() => undefined);

    return this.detalleCore(id, companyId);
  }

  /** Catálogo de paquetes («Cámara bala instalada» = cámara + balún + adaptador + caja + instalación). */
  paquetes() {
    return PAQUETES.map((paquete) => ({
      clave: paquete.clave,
      titulo: paquete.titulo,
      descripcion: paquete.descripcion,
      bloqueAlcance: paquete.bloqueAlcance ?? null,
      partidas: paquete.partidas,
    }));
  }

  /**
   * Partidas que la empresa ya cotizó y coinciden con lo que se está escribiendo en «Nueva partida»:
   * cada una con sus datos de la última vez (sin margen: en la cotización nueva puede ser otro).
   *
   * Solo lee cotizaciones de la empresa activa y sin borrar; sin empresa, `companyWhere` no deja
   * pasar ninguna. `moneda` evita cargar un precio en dólares en una cotización en pesos, y
   * `excluir` saca la cotización que se está editando (lo que ya está en pantalla no es «usada antes»).
   */
  async partidasFrecuentes(
    q: string | undefined,
    companyId?: number | null,
    opciones: { moneda?: string | null; excluir?: number | null; actor?: Actor } = {},
  ) {
    const filtro = filtroDePartidas(q);
    if (!filtro) return [];
    const moneda = String(opciones.moneda ?? '').trim().toUpperCase();
    const excluir = Number(opciones.excluir);
    const filas = await this.db.cotizacionItem.findMany({
      where: {
        cotizacion: {
          ...companyWhere(companyId ?? null),
          deletedAt: null,
          ...(moneda === 'MXN' || moneda === 'USD' ? { currency: { equals: moneda, mode: 'insensitive' as const } } : {}),
          ...(Number.isInteger(excluir) && excluir > 0 ? { id: { not: excluir } } : {}),
          // Solo partidas de cotizaciones que quien pregunta puede ver.
          ...(opciones.actor ? { AND: [whereCotizacionesVisibles(opciones.actor)] } : {}),
        },
        AND: filtro,
      },
      // Las más recientes primero: de ellas salen los «últimos valores» de cada partida.
      orderBy: { id: 'desc' },
      take: MAX_FILAS_A_LEER,
      select: {
        id: true,
        cotizacionId: true,
        name: true,
        description: true,
        brand: true,
        model: true,
        unit: true,
        unitCost: true,
        unitPrice: true,
        imagenUrl: true,
        grupo: true,
        createdAt: true,
        cotizacion: { select: { createdById: true, asignadoAId: true, marginPercent: true } },
      },
    });
    const sugerencias = partidasFrecuentes(sinMargenAjeno(opciones.actor) ? sinCostoAjeno(filas, opciones.actor?.id) : filas, q);
    // CT vende en pesos: en una cotización en dólares no hay con qué comparar.
    if (moneda === 'USD') return sugerencias;
    const catalogo = await leerCatalogoDeHoy(this.db, modelosComparables(sugerencias), await this.umbralDeCosto(companyId));
    return catalogo ? sugerencias.map((s) => conCostoDeHoy(s, catalogo)) : sugerencias;
  }

  /**
   * Lo que hoy cuesta distinto en CT, por partida, para avisar al partir de esta cotización. Una sola
   * consulta y no cambia nada. Solo trae lo que difiere; en dólares, nada: CT vende en pesos.
   */
  async costosDeHoy(id: number, companyId?: number | null): Promise<Record<number, CostoDeHoy>> {
    const quote = await this.db.cotizacion.findFirst({
      where: { id, ...companyWhere(companyId ?? null) },
      select: {
        companyId: true,
        currency: true,
        items: { select: { id: true, name: true, model: true, unit: true, unitCost: true } },
      },
    });
    assertCompanyAccess(quote, companyId, 'Cotizacion');
    if (String(quote.currency ?? '').trim().toUpperCase() === 'USD') return {};
    const partidas = quote.items.map((i) => ({ ...i, unitCost: i.unitCost == null ? null : Number(i.unitCost) }));
    const catalogo = await leerCatalogoDeHoy(this.db, modelosComparables(partidas), await this.umbralDeCosto(companyId));
    if (!catalogo) return {};
    const costos: Record<number, CostoDeHoy> = {};
    for (const p of partidas) {
      const { costoDeHoy } = conCostoDeHoy(p, catalogo);
      if (costoDeHoy) costos[p.id] = costoDeHoy;
    }
    return costos;
  }

  /** Puntos de partida del editor por segmento: objetivo (entrada y cierre) y subsecciones de alcance. */
  plantillas() {
    // Con las condiciones comerciales del segmento: una cotización nueva las trae ya escritas.
    return plantillasDeCotizacion().map((p) => ({ ...p, condiciones: condicionesPorOmision(p.segmento) }));
  }

  /**
   * Da folio con nomenclatura a un borrador viejo (`NXR-2026-763366`) que nunca salió.
   *
   * El folio es de quien la hizo (su nomenclatura y su contador), no de quien aprieta el botón. El
   * folio anterior queda en el historial de versiones, y quien la hizo queda como «Elaboró» para
   * que la lista diga quién intervino. Es la misma lógica que `scripts/refoliar-borradores.js`.
   */
  async refoliar(id: number, userId?: number, companyId?: number | null) {
    const quote = await this.findOne(id, companyId);
    if (!necesitaRefolio(quote)) {
      throw new BadRequestException(
        quote.sentAt || quote.folioEnviado
          ? 'Esta cotización ya salió al cliente con ese folio: no se cambia.'
          : quote.createdById
            ? 'Esta cotización ya tiene folio con nomenclatura.'
            : 'No se sabe quién hizo esta cotización: no hay nomenclatura de la cual sacar el folio.',
      );
    }

    const anterior = quote.quoteNumber;
    await this.guardarVersion(quote, userId, `Refoliado: antes ${anterior}`);
    const emitido = await this.core.siguienteFolio(quote.createdById!);
    const quoteNumber = await this.ensureUniqueQuoteNumber(emitido.folio, quote.companyId);

    await this.db.cotizacion.update({
      where: { id },
      data: {
        quoteNumber,
        folioNomenclatura: emitido.nomenclatura,
        folioConsecutivo: emitido.consecutivo,
      },
    });
    await this.core.registrarParticipante(id, quote.createdById, 'ELABORO');

    return this.detalleCore(id, companyId);
  }

  /**
   * Agrega N paquetes a una cotización: genera sus partidas y **deja cuadrado el alcance**.
   *
   * Cotizar un paquete a mano es de donde salen las propuestas con 15 cámaras y 14 instalaciones.
   */
  async agregarPaquete(id: number, clave: string, cantidad: number, userId?: number, companyId?: number | null) {
    const existing = await this.findOne(id, companyId);
    if (estaBloqueada(existing.status)) {
      throw new BadRequestException(
        'Esta cotización ya salió al cliente: edítala para crear una versión nueva antes de agregar paquetes.',
      );
    }

    const paquete = buscarPaquete(clave);
    if (!paquete) throw new BadRequestException('Ese paquete no existe.');

    const n = Math.max(1, Math.trunc(Number(cantidad) || 0));
    // Las partidas del mismo paquete se reemplazan: dos pasadas de «15 cámaras» no son 30.
    const conservadas = existing.items.filter((item: any) => item.paqueteClave !== paquete.clave);
    // Las demás van completas: guardar rehace todas las partidas y lo que no llegue se borra.
    const items = [...conservadas, ...partidasDePaquete(paquete, n)];

    const bloques = mezclarBloqueAlcance(
      (Array.isArray(existing.alcanceBloques) ? (existing.alcanceBloques as any[]) : []) as Array<{ clave: string }>,
      bloqueAlcanceDePaquete(paquete, n) as unknown as { clave: string },
    );

    await this.update(
      id,
      { items: items as any, alcanceBloques: bloques as unknown as unknown[] },
      userId,
      companyId,
    );
    return this.detalleCore(id, companyId);
  }

  /** Guarda la foto de la cotización tal como está, para poder volver a ella. */
  private async guardarVersion(quote: any, createdById?: number, note?: string) {
    const ultima = await this.db.cotizacionVersion.findFirst({
      where: { cotizacionId: quote.id },
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    const version = (ultima?.version ?? 0) + 1;
    return this.db.cotizacionVersion
      .create({
        data: {
          cotizacionId: quote.id,
          version,
          snapshot: JSON.parse(JSON.stringify(quote)) as Prisma.InputJsonValue,
          note: note?.slice(0, 255) ?? null,
          createdById: createdById ?? quote.createdById ?? null,
        },
      })
      .catch((error) => {
        console.error('No se pudo guardar la versión de la cotización:', error);
        return null;
      });
  }

  /** Versiones guardadas (para la línea de tiempo de la web). */
  // ─── Plantillas de cotización (por empresa) ───────────────────────────

  /** El delegado de Prisma de las plantillas (modelo nuevo de la migración 20260918180000). */
  private get plantillasDb() {
    return (this.db as unknown as {
      cotizacionPlantilla: {
        findMany: (args: unknown) => Promise<any[]>;
        findFirst: (args: unknown) => Promise<any | null>;
        create: (args: unknown) => Promise<any>;
        update: (args: unknown) => Promise<any>;
      };
    }).cotizacionPlantilla;
  }

  /** Plantillas vivas de la empresa, más recientes primero (sin el contenido pesado). */
  async listarPlantillasGuardadas(companyId?: number | null) {
    const resolved = await resolveRequiredCompanyId(this.db, companyId);
    const filas = await this.plantillasDb.findMany({
      where: { companyId: resolved, archivadaAt: null },
      orderBy: { updatedAt: 'desc' },
      take: 200,
    });
    return filas.map((f) => {
      const contenido = normalizarContenidoPlantilla(f.contenido);
      return {
        id: f.id,
        nombre: f.nombre,
        segmento: contenido.segmento,
        conPartidas: Boolean(f.conPartidas),
        partidas: contenido.items.length,
        projectName: contenido.projectName,
        currency: contenido.currency,
        createdById: f.createdById ?? null,
        updatedAt: f.updatedAt,
      };
    });
  }

  /** Una plantilla completa, para empezar una cotización nueva desde ella. */
  async plantillaGuardada(id: number, companyId?: number | null) {
    const resolved = await resolveRequiredCompanyId(this.db, companyId);
    const fila = await this.plantillasDb.findFirst({ where: { id, companyId: resolved, archivadaAt: null } });
    if (!fila) throw new NotFoundException('Plantilla no encontrada');
    return { id: fila.id, nombre: fila.nombre, conPartidas: Boolean(fila.conPartidas), contenido: normalizarContenidoPlantilla(fila.contenido) };
  }

  /**
   * «Guardar como plantilla»: toma la cotización **guardada** (el editor guarda antes) y se queda con
   * sus textos, secciones, columnas, términos y, si se pide, sus partidas. Nada del cliente ni del folio.
   */
  async guardarPlantilla(
    datos: { nombre: string; cotizacionId: number; conPartidas?: boolean },
    userId?: number,
    companyId?: number | null,
    actor?: Actor,
  ) {
    const nombre = String(datos.nombre ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (nombre.length < 2) throw new BadRequestException('Ponle nombre a la plantilla.');
    const quote = await this.findOne(Number(datos.cotizacionId), companyId);
    // La plantilla guarda costos y margen: de una cotización ajena sería otra forma de verlos.
    if (sinMargenAjeno(actor) && !esSuyaLaCotizacion(quote, actor?.id)) throw new ForbiddenException(COTIZACION_AJENA);
    const contenido = contenidoDesdeCotizacion(quote as any, Boolean(datos.conPartidas));
    const fila = await this.plantillasDb.create({
      data: {
        companyId: quote.companyId,
        nombre,
        segmento: contenido.segmento,
        contenido: contenido as unknown as Prisma.InputJsonValue,
        conPartidas: Boolean(datos.conPartidas) && contenido.items.length > 0,
        createdById: userId ?? null,
      },
    });
    return { id: fila.id, nombre: fila.nombre, conPartidas: Boolean(fila.conPartidas), partidas: contenido.items.length };
  }

  /** Quita una plantilla de la lista (se archiva: las cotizaciones hechas con ella no cambian). */
  async archivarPlantilla(id: number, companyId?: number | null) {
    const resolved = await resolveRequiredCompanyId(this.db, companyId);
    const fila = await this.plantillasDb.findFirst({ where: { id, companyId: resolved, archivadaAt: null } });
    if (!fila) throw new NotFoundException('Plantilla no encontrada');
    await this.plantillasDb.update({ where: { id }, data: { archivadaAt: new Date() } });
    return { id, archivada: true };
  }

  async versiones(id: number, companyId?: number | null) {
    await this.findOne(id, companyId);
    const filas = await this.db.cotizacionVersion.findMany({
      where: { cotizacionId: id },
      orderBy: { version: 'desc' },
      include: { createdBy: { select: { id: true, nombre: true, avatarUrl: true } } },
    });
    return filas.map((v) => ({
      version: v.version,
      note: v.note,
      at: v.createdAt,
      por: v.createdBy ? { id: v.createdBy.id, nombre: v.createdBy.nombre } : null,
      folio: (v.snapshot as any)?.quoteNumber ?? null,
      total: Number((v.snapshot as any)?.total ?? 0),
    }));
  }

  /** Quién intervino, con su papel. */
  async participantes(id: number, companyId?: number | null) {
    await this.findOne(id, companyId);
    return this.core.participantesParaApi(id);
  }

  /** Deja constancia de que alguien la revisó (sin cambiar el estado). */
  async revisar(id: number, userId?: number, companyId?: number | null) {
    const quote = await this.findOne(id, companyId);
    await this.core.registrarParticipante(id, userId, 'REVISO');
    return this.presentar(quote);
  }

  /** Aprobación interna (dirección): deja participante APROBO y aprueba la cotización. */
  async aprobar(id: number, userId?: number, companyId?: number | null) {
    const quote = await this.findOne(id, companyId);
    if (!transicionPermitida(quote.status, ESTADO.APROBADA)) {
      throw new BadRequestException(motivoTransicionInvalida(quote.status, ESTADO.APROBADA));
    }
    await this.exigirDestinoParaSalir({ id, destino: (quote as { destino?: unknown }).destino, companyId: quote.companyId, salesClientId: quote.salesClientId });
    // Aprobar también pasa por el margen (auditoría 19-12): antes solo se medía el monto y una cotización con margen
    // bajo quedaba aprobada sin la firma que sí se pide al enviarla.
    await this.aprobacionPorMonto?.exigir({
      tipo: 'COTIZACION',
      entityId: id,
      monto: Number(quote.total),
      actorId: userId,
      companyId: quote.companyId,
      margen: margenDeCotizacion((quote as { items?: PartidaMargen[] }).items ?? [], (quote as { marginPercent?: unknown }).marginPercent).porcentaje,
    });
    await this.core.registrarParticipante(id, userId, 'APROBO');
    const updated = await this.db.cotizacion.update({
      where: { id },
      data: { status: CotizacionStatus.APPROVED },
      include: { items: true },
    });
    await this.ponerSuDestino(updated, userId);
    void this.applyQuoteApprovedSideEffects(updated);
    void this.sincronizarActividad(updated.id, updated.status).catch(() => undefined);
    void this.core
      .avisar({
        cotizacionId: updated.id,
        quoteNumber: updated.quoteNumber,
        tipo: 'QUOTE_SIGNED',
        titulo: 'Cotización aprobada',
        mensaje: `${updated.quoteNumber} quedó aprobada.`,
        autorId: updated.createdById,
        actorId: userId,
        companyId: updated.companyId,
      })
      .catch(() => undefined);
    return this.presentar(updated);
  }

  /** Rechazo (interno o del cliente) con motivo. */
  async rechazar(
    id: number,
    motivo: string,
    opciones: { porNombre?: string | null; userId?: number; companyId?: number | null } = {},
  ) {
    const quote = await this.findOne(id, opciones.companyId ?? null);
    if (!transicionPermitida(quote.status, ESTADO.RECHAZADA)) {
      throw new BadRequestException(motivoTransicionInvalida(quote.status, ESTADO.RECHAZADA));
    }
    const limpio = (motivo || '').trim();
    if (limpio.length < 5) {
      throw new BadRequestException('Escribe el motivo del rechazo (al menos 5 caracteres).');
    }

    const updated = await this.db.cotizacion.update({
      where: { id },
      data: {
        status: CotizacionStatus.REJECTED,
        rejectedAt: new Date(),
        rejectedReason: limpio.slice(0, 1000),
        rejectedByName: opciones.porNombre?.trim()?.slice(0, 180) || null,
      },
      include: { items: true },
    });

    void this.sincronizarActividad(updated.id, updated.status).catch(() => undefined);
    // «Si el cliente no aprueba la cotización, ese cliente se archiva» (Adam, 18-12-2026), si no tiene más trabajo.
    void this.actividadDeCotizacion?.archivarClienteSiRechazo(updated.id).catch(() => undefined);
    void this.core
      .avisar({
        cotizacionId: updated.id,
        quoteNumber: updated.quoteNumber,
        tipo: 'QUOTE_REJECTED',
        titulo: 'Cotización rechazada',
        mensaje: `${updated.quoteNumber}: ${limpio.slice(0, 160)}`,
        autorId: updated.createdById,
        actorId: opciones.userId,
        companyId: updated.companyId,
      })
      .catch(() => undefined);

    return this.presentar(updated);
  }

  /** El cliente rechaza desde el enlace, con motivo. Un borrador no: lo está corrigiendo el equipo. */
  async rechazarPorToken(token: string, motivo: string, nombre?: string) {
    return this.desdeElEnlace(token, async (quote) => {
      const permiso = puedeFirmarse({ estado: quote.status, validUntil: quote.validUntil });
      if (!permiso.ok) throw new BadRequestException(permiso.motivo);
      await this.rechazar(quote.id, motivo, { porNombre: nombre ?? null, companyId: quote.companyId });
      return { ok: true };
    });
  }

  /**
   * Liga una actividad comercial con su cotización (en los dos sentidos).
   *
   * La evidencia de la actividad —fotos del levantamiento y planos— pasa a ser anexo de la
   * propuesta sin volver a subirla.
   */
  async ligarActividad(cotizacionId: number, activityId: number, companyId?: number | null) {
    const actividad = await this.db.activity.findFirst({
      where: { id: activityId, deletedAt: null, ...companyWhere(companyId ?? null) },
      select: { id: true, coreKind: true, cotizacionId: true, companyId: true },
    });
    assertCompanyAccess(actividad, companyId, 'Actividad');

    await this.db.activity.update({
      where: { id: activityId },
      data: { cotizacionId, coreKind: actividad.coreKind || 'comercial' },
    });
    return { activityId, cotizacionId };
  }

  /** Actividades comerciales ligadas a la cotización. */
  async actividadesLigadas(cotizacionId: number) {
    return this.db.activity.findMany({
      where: { cotizacionId, deletedAt: null },
      select: { id: true, anNumber: true, titulo: true, estatus: true, coreKind: true },
      orderBy: { id: 'desc' },
    });
  }

  /**
   * El avance de la actividad comercial sigue el estado de su cotización.
   *
   * ENVIADA → «Por Validar» (la cotización sustituye a la hoja de servicio); APROBADA →
   * «Finalizada»; rechazada o vencida no la cierran, pero sí le cubren el paso de hoja para que no
   * se quede atorada: la revisa un superior.
   */
  private async sincronizarActividad(cotizacionId: number, status: unknown) {
    const estatus = avanceActividadPorEstado(status);
    const cubreLaHoja = [ESTADO.ENVIADA, ESTADO.RECHAZADA, ESTADO.VENCIDA].some((e) => e === estadoDesdeDb(status));
    if (!estatus && !cubreLaHoja) return;

    // Solo la actividad comercial avanza con su cotización: un proyecto, una obra o un servicio que
    // la tienen ligada (15-11) siguen su propio flujo de evidencia.
    const actividades = (
      await this.db.activity.findMany({
        where: { cotizacionId, deletedAt: null, estatus: { notIn: ['Finalizada', 'Cancelada'] } },
        select: { id: true, coreKind: true },
      })
    ).filter((a) => !a.coreKind || a.coreKind.toLowerCase() === 'comercial');
    if (!actividades.length) return;

    if (estatus) {
      await this.db.activity.updateMany({
        where: { id: { in: actividades.map((a) => a.id) } },
        data: {
          estatus,
          ...(estatus === 'Finalizada' ? { fechaFinalizacion: new Date() } : {}),
        },
      });
    }

    if (cubreLaHoja) {
      const quote = await this.db.cotizacion.findUnique({
        where: { id: cotizacionId },
        select: { quoteNumber: true, sentAt: true, rejectedReason: true },
      });
      const hoja = hojaDeCotizacion({ ...quote, id: cotizacionId, status });
      if (!hoja) return;
      for (const actividad of actividades) {
        if (!pasoCubiertoPorCotizacion(actividad.coreKind)) continue;
        // La cotización enviada **es** la hoja de servicio de una actividad comercial: el paso del
        // formulario se da por cubierto y el flujo salta a la foto de salida.
        await this.db.activityEvidence
          .updateMany({
            where: { activityId: actividad.id, status: 'SERVICE_SHEET_DATA' },
            data: {
              serviceSheetData: hoja as unknown as Prisma.InputJsonValue,
              serviceSheetCompletedAt: new Date(),
              status: 'EXIT_PHOTO',
            },
          })
          .catch(() => undefined);
      }
    }
  }

  /**
   * Anexos de la propuesta (03 Planos): los que se subieron a la cotización más la evidencia de la
   * actividad comercial —fotos del levantamiento y planos de quien la atendió— sin volver a subirla.
   */
  async planosDePropuesta(quote: { id: number; planos?: unknown }) {
    const propios = Array.isArray(quote.planos) ? (quote.planos as any[]) : [];
    const evidencias = await this.db.activityEvidence.findMany({
      where: { activity: { cotizacionId: quote.id, deletedAt: null } },
      select: {
        activityId: true,
        evidencePhotos: true,
        serviceSheetPdfUrl: true,
        evidencePhotosUploadedAt: true,
        user: { select: { nombre: true, avatarUrl: true } },
      },
    });

    const heredados: Array<Record<string, unknown>> = [];
    for (const ev of evidencias) {
      for (const [i, url] of (ev.evidencePhotos ?? []).entries()) {
        if (!url) continue;
        heredados.push({
          url,
          nombre: `Levantamiento ${i + 1}${ev.user?.nombre ? ` · ${ev.user.nombre}` : ''}`,
          tipo: isPdfUrl(url) ? 'pdf' : 'imagen',
          origen: 'actividad',
          activityId: ev.activityId,
          at: ev.evidencePhotosUploadedAt,
        });
      }
      if (ev.serviceSheetPdfUrl) {
        heredados.push({
          url: ev.serviceSheetPdfUrl,
          nombre: 'Plano del levantamiento',
          tipo: 'pdf',
          origen: 'actividad',
          activityId: ev.activityId,
        });
      }
    }

    const vistos = new Set<string>();
    return [...propios, ...heredados].filter((p: any) => {
      const url = String(p?.url ?? '');
      if (!url || vistos.has(url)) return false;
      vistos.add(url);
      return true;
    });
  }

  private async buildPdf(quote: any, internal = false) {
    // Lo que sale al cliente (y lo que se adjunta al enviarla) es el formato de Christian, con sus
    // planos (propios y heredados del levantamiento): sin esto se imprimía sin ellos.
    if (!internal) {
      const planos = await this.planosDePropuesta(quote);
      return generarCotizacionNexaraPdf(formatoDesdeCotizacion(quote), planos as PlanoArchivo[]);
    }

    // La vista interna es la única que lleva costo de proveedor y margen.
    let totales: ReturnType<CotizacionesService['calculateTotals']> | null = null;
    if (Array.isArray(quote.items) && quote.items.length) {
      try {
        totales = this.calculateTotals(
          this.normalizeItems(quote.items as RawCotizacionItem[]),
          porcentajeMargen(quote.marginPercent),
          (quote as { conIva?: boolean }).conIva !== false,
          margenModoGuardado(quote.marginMode),
        );
      } catch {
        totales = null;
      }
    }

    const items = quote.items.map((item: any) => ({
      category: item.category,
      name: item.name,
      description: item.description,
      brand: item.brand,
      model: item.model,
      sku: item.sku,
      partNumber: item.partNumber,
      batchReference: item.batchReference,
      unit: item.unit,
      qty: item.qty,
      unitPrice: Number(item.unitPrice),
      unitCost: item.unitCost != null ? Number(item.unitCost) : null,
      marginPercent: item.marginPercent != null ? Number(item.marginPercent) : null,
      discount: item.discount,
      tax: item.tax,
      ieps: item.ieps,
      retention: item.retention,
      laborHours: Number(item.laborHours || 0),
      laborRate: Number(item.laborRate || 0),
      warrantyMonths: item.warrantyMonths,
      lineTotal: Number(item.lineTotal),
    }));

    let company = quote.company;
    if (!company && quote.companyId) {
      company = await this.db.companyProfile.findUnique({ where: { id: quote.companyId } });
    }

    return generateCotizacionPdf(
      {
      quoteNumber: quote.quoteNumber,
      issueDate: quote.issueDate.toISOString().slice(0, 10),
      validUntil: quote.validUntil ? quote.validUntil.toISOString().slice(0, 10) : null,
      status: quote.status,
      clientName: quote.clientName,
      clientCompany: quote.clientCompany,
      clientEmail: quote.clientEmail,
      clientPhone: quote.clientPhone,
      clientAddress: quote.clientAddress,
      projectName: quote.projectName,
      scope: quote.scope,
      // La forma de pago que quedó en el editor (anticipo y su texto), la misma del PDF del cliente:
      // `paymentTerms` es un campo viejo que el editor de Core ya no escribe.
      paymentTerms: pagoDeCotizacion(quote).texto || quote.paymentTerms,
      deliveryTime: quote.deliveryTime,
      preparedBy: quote.preparedBy,
      preparedRole: quote.preparedRole,
      currency: quote.currency,
      depositPercent: quote.depositPercent,
      marginPercent: porcentajeMargen(quote.marginPercent),
      marginMode: margenModoGuardado(quote.marginMode),
      conIva: (quote as { conIva?: boolean }).conIva !== false,
      note: quote.note,
      subtotal: totales ? round2(totales.subtotal) : Number(quote.subtotal),
      discountTotal: totales ? round2(totales.discountTotal) : Number(quote.discountTotal),
      taxTotal: totales ? round2(totales.taxTotal) : Number(quote.taxTotal),
      iepsTotal: totales ? round2(totales.iepsTotal) : Number(quote.iepsTotal || 0),
      retentionTotal: totales ? round2(totales.retentionTotal) : Number(quote.retentionTotal || 0),
      total: totales ? round2(totales.total) : Number(quote.total),
      company: company
        ? {
            legalName: company.legalName || 'NEXARA',
            tradeName: company.tradeName,
            rfc: company.rfc,
            fiscalAddress: company.fiscalAddress,
            fiscalPostalCode: company.fiscalPostalCode,
            contactEmail: company.contactEmail,
            contactPhone: company.contactPhone,
            websiteUrl: company.websiteUrl,
          }
        : null,
      items,
    },
    { internal },
    );
  }

  /** Quien la envía, para que el cliente le conteste a esa persona. Si no se puede leer, el correo sale igual. */
  private async quienEnvia(senderId?: number): Promise<{ email: string; nombre: string } | null> {
    if (!senderId) return null;
    try {
      return await this.db.user.findUnique({ where: { id: senderId }, select: { email: true, nombre: true } });
    } catch (error) {
      this.logger.warn(`No se pudo leer a quién responder (usuario ${senderId}): ${(error as Error)?.name ?? 'Error'}`);
      return null;
    }
  }

  private async sendEmail(
    quote: any,
    email: string,
    message: string | undefined,
    pdf: Buffer,
    token: string,
    cc: string[] = [],
    senderId?: number,
  ) {
    const baseUrl = process.env['PUBLIC_WEB_URL'] || 'http://localhost:3000';
    const signUrl = `${baseUrl.replace(/\/+$/, '')}/cotizaciones/firmar/${token}`;

    // El contenido (asunto, HTML y texto) se arma aparte, con todo lo que escribe una persona escapado.
    const correo = correoDeCotizacion({
      cliente: quote.clientName,
      folio: String(quote.quoteNumber),
      mensaje: message,
      ligaParaFirmar: signUrl,
    });

    const remitente = remitenteDeCotizacion();
    const envio = await enviarPorBrevo({
      remitente,
      para: email,
      copias: cc,
      responderA: responderAQuienEnvia(await this.quienEnvia(senderId), remitente.email),
      asunto: correo.subject,
      html: correo.html,
      texto: correo.text,
      adjuntos: [{ nombre: `cotizacion-${quote.quoteNumber}.pdf`, contenido: pdf }],
      etiqueta: 'cotizacion',
    });

    if (envio.ok) {
      this.logger.log(`Cotización ${quote.id} entregada a Brevo (${envio.messageId ?? 'sin messageId'})`);
      return;
    }
    // La causa se queda aquí; a la persona se le dice qué hacer. Antes se perdía y nadie supo por qué fallaba.
    this.logger.error(`Cotización ${quote.id}: el correo no salió [${envio.motivo}] ${envio.detalle}`);
    const mensaje = MENSAJE_SI_NO_SALE[envio.motivo];
    if (envio.motivo === 'DIRECCION' || envio.motivo === 'TAMANO') throw new BadRequestException(mensaje);
    throw new ServiceUnavailableException(mensaje);
  }
}
