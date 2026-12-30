import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FiltroEdicionSimultanea } from '../common/edicion-simultanea/filtro-edicion-simultanea.js';
import { CotizacionVisibleInterceptor } from '../common/visibilidad/cotizacion-visible.interceptor.js';
import { FileInterceptor } from '../common/files/interceptores-subida.js';
import { Request, Response } from 'express';
import { CotizacionesService } from './cotizaciones.service.js';
import { CreateCotizacionDto } from './dto/create-cotizacion.dto.js';
import { UpdateCotizacionDto } from './dto/update-cotizacion.dto.js';
import { SendCotizacionDto } from './dto/send-cotizacion.dto.js';
import { MarcarEnviadaDto } from './dto/marcar-enviada.dto.js';
import { AgregarPaqueteDto, LigarActividadDto, RechazarCotizacionDto } from './dto/rechazar-cotizacion.dto.js';
import { AsignarCotizacionDto } from './dto/asignar-cotizacion.dto.js';
import { PedirRevisionDto } from './dto/pedir-revision.dto.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { UrlAccessGuard } from '../common/rbac/url-access.guard.js';
import { PERMISSIONS } from '../common/permissions.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { PaginationQueryDto } from '../common/dto/pagination.dto.js';
import { validarTamanoBorrador } from './propuesta-vista-previa.js';
import { GuardarPlantillaDto } from './dto/plantilla-cotizacion.dto.js';
import { InterpretarCotizacionDto } from './dto/interpretar-cotizacion.dto.js';
import { CotizarFraseService } from './cotizar-frase.service.js';
import { RedactarTextosDto } from './dto/redactar-textos.dto.js';
import { RedactarTextosService } from './redactar-textos.service.js';
import { VistaPreviaTotalesDto } from './dto/vista-previa-totales.dto.js';
import { vistaPreviaDeTotales } from './totales-vista-previa.js';
import { MargenAjenoInterceptor } from './margen-ajeno.interceptor.js';
import { valoresPorOmisionCotizacion } from './cotizacion-valores.js';

@Controller('cotizaciones')
@UseGuards(UrlAccessGuard)
// Quién ve qué: toda ruta con `:id` responde 404 si quien pregunta no ve esa cotización.
@UseInterceptors(CotizacionVisibleInterceptor, MargenAjenoInterceptor)
export class CotizacionesController {
  constructor(
    private readonly cotizacionesService: CotizacionesService,
    private readonly cotizarFrase: CotizarFraseService,
    private readonly redactarTextos: RedactarTextosService,
  ) {}

  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Post()
  create(
    @CurrentUser() user: any,
    @Body() dto: CreateCotizacionDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.create(dto, user?.id, companyId, user);
  }

  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Get()
  findAll(@CurrentUser() user: any, @Query() query: PaginationQueryDto, @CurrentCompanyId() companyId: number | null) {
    return this.cotizacionesService.findAll(query, companyId, user);
  }

  /**
   * Lista de Core: folio, cliente, segmento, estado, total y quién intervino.
   * Va **antes** de `:id` para que Nest no la trate como un id.
   */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Get('core')
  listaCore(@CurrentUser() user: any, @Query() query: PaginationQueryDto, @CurrentCompanyId() companyId: number | null) {
    return this.cotizacionesService.listaCore(query, companyId, user);
  }

  /** Todo lo vivo, con su `seccion` y a dónde se mandó: el módulo entero o lo propio de un área. Va antes de `:id`. */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Get('todas')
  todas(@CurrentUser() user: any, @Query() query: PaginationQueryDto, @CurrentCompanyId() companyId: number | null) {
    return this.cotizacionesService.listaCore(query, companyId, user, 'todas');
  }

  /** Las que ya se mandaron a su proyecto, servicio o cliente final: la misma fila, con a dónde. Va antes de `:id`. */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Get('mandadas')
  mandadas(@CurrentUser() user: any, @Query() query: PaginationQueryDto, @CurrentCompanyId() companyId: number | null) {
    return this.cotizacionesService.listaCore(query, companyId, user, 'mandadas');
  }

  /** Las cuatro cifras de arriba, con lo que ve quien pregunta. Va antes de `:id`. */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Get('resumen')
  resumen(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.cotizacionesService.resumenCore(companyId, user);
  }

  /** A quién se le puede pedir revisión: personal activo de la empresa. Va antes de `:id`. */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Get('revisores')
  revisores(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.cotizacionesService.revisoresPosibles(user?.id, companyId);
  }

  /**
   * A quién se le puede pasar una cotización (el personal que cotiza).
   * Va **antes** de `:id` para que Nest no lea «companeros» como un id.
   */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Get('companeros')
  companeros(@CurrentUser() user: any) {
    return this.cotizacionesService.companerosQueCotizan(user?.id);
  }

  /**
   * Partidas ya cotizadas que coinciden con lo que se escribe en «Nueva partida» (`q`, 2 letras o
   * más), con sus datos de la última vez. Mismo permiso que la lista: quien cotiza ve costos.
   * Va **antes** de `:id` para que Nest no lea «partidas-frecuentes» como un id.
   */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Get('partidas-frecuentes')
  partidasFrecuentes(
    @Query('q') q: string | undefined,
    @Query('moneda') moneda: string | undefined,
    @Query('excluir') excluir: string | undefined,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user: any,
  ) {
    return this.cotizacionesService.partidasFrecuentes(typeof q === 'string' ? q : undefined, companyId, {
      moneda: typeof moneda === 'string' ? moneda : null,
      excluir: excluir ? Number(excluir) : null,
      actor: user,
    });
  }

  /**
   * Con qué valores abre una cotización nueva (margen, anticipo, vigencia, IVA): los de siempre de la web, ahora de la
   * API para que web y apps no los copien. Va **antes** de `:id`.
   */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Get('valores-por-omision')
  valoresPorOmision() {
    return valoresPorOmisionCotizacion();
  }

  /**
   * Subtotal, IVA, margen, total y anticipo de unas partidas SIN guardar nada: el mismo cálculo que al guardar.
   * Va **antes** de `:id`.
   */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Post('vista-previa')
  @HttpCode(200)
  vistaPreviaTotales(@Body() dto: VistaPreviaTotalesDto) {
    return vistaPreviaDeTotales(dto);
  }

  /**
   * «Cotizar con IA»: de una frase o una lista pegada a una propuesta para revisar. No guarda nada.
   * Mismo permiso que las partidas frecuentes: devuelve costos.
   */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Post('interpretar')
  interpretar(@CurrentUser() user: any, @Body() dto: InterpretarCotizacionDto, @CurrentCompanyId() companyId: number | null) {
    return this.cotizarFrase.interpretar(dto.texto, companyId, { excluir: dto.excluir ?? null, moneda: dto.moneda ?? null, actor: user });
  }

  /** «Redactar con IA»: los textos de la cotización con las partidas del borrador. No guarda nada. */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Post('redactar')
  redactar(@Body() dto: RedactarTextosDto, @CurrentCompanyId() companyId: number | null) {
    return this.redactarTextos.redactar(dto, companyId);
  }

  /** Catálogo de paquetes. Antes de `:id` para que no lo tome por un id. */
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.COTIZACIONES_ACCESS, PERMISSIONS.SALES_VIEW] })
  @Get('paquetes')
  paquetes() {
    return this.cotizacionesService.paquetes();
  }

  /** Plantillas del editor por segmento (objetivo y subsecciones de alcance). Antes de `:id`. */
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.COTIZACIONES_ACCESS, PERMISSIONS.SALES_VIEW] })
  @Get('plantillas')
  plantillas() {
    return this.cotizacionesService.plantillas();
  }

  /**
   * Plantillas de cotización de la empresa («Nueva desde plantilla»). Van antes de `:id` para que
   * Nest no tome «plantillas-guardadas» por un id.
   */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Get('plantillas-guardadas')
  listarPlantillasGuardadas(@CurrentCompanyId() companyId: number | null) {
    return this.cotizacionesService.listarPlantillasGuardadas(companyId);
  }

  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Get('plantillas-guardadas/:plantillaId')
  plantillaGuardada(
    @Param('plantillaId', ParseIntPipe) plantillaId: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.plantillaGuardada(plantillaId, companyId);
  }

  /** «Guardar como plantilla»: de la cotización guardada, sin cliente ni folio. */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Post('plantillas-guardadas')
  guardarPlantilla(
    @CurrentUser() user: any,
    @Body() dto: GuardarPlantillaDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.guardarPlantilla(dto, user?.id, companyId, user);
  }

  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Post('plantillas-guardadas/:plantillaId/archivar')
  archivarPlantilla(
    @Param('plantillaId', ParseIntPipe) plantillaId: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.archivarPlantilla(plantillaId, companyId);
  }

  /** Detalle de Core: estado y segmento en español, términos, partidas agrupadas y participantes. */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Get('core/:id')
  detalleCore(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.detalleCore(id, companyId, user);
  }

  /** Lo que hoy cuesta distinto en CT, por partida: para avisar al partir de esta cotización. Devuelve costos. */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Get(':id/costos-de-hoy')
  costosDeHoy(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.costosDeHoy(id, companyId);
  }

  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Get(':id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.findOne(id, companyId);
  }

  /** Acepta `versionEsperada` (edición simultánea): el 409 lo contesta `FiltroEdicionSimultanea` con su cuerpo completo. */
  @UseGuards(RbacGuard)
  @UseFilters(FiltroEdicionSimultanea)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Put(':id')
  update(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCotizacionDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.update(id, dto, user?.id, companyId, user);
  }

  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Post(':id/send')
  send(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SendCotizacionDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.send(id, dto, user?.id, companyId);
  }

  /** «Ya la envié»: salió por WhatsApp, correo propio o en persona. */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Post(':id/marcar-enviada')
  marcarEnviada(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: MarcarEnviadaDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.marcarEnviada(id, dto, user?.id, companyId);
  }

  @UseGuards(RbacGuard)
  // Quien puede ver la cotización (SALES_VIEW) también puede descargar su PDF
  @RBAC({ anyPermissions: [PERMISSIONS.COTIZACIONES_ACCESS, PERMISSIONS.SALES_VIEW, PERMISSIONS.PANEL_VENTAS] })
  @Get(':id/pdf')
  async downloadPdf(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
    @Res() res: Response,
  ) {
    const pdf = await this.cotizacionesService.getPdfBuffer(id, companyId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=cotizacion-${id}.pdf`);
    res.send(pdf);
  }

  /**
   * Vista previa en vivo: el PDF del borrador que está en pantalla, sin guardarlo.
   *
   * Cuerpo: lo mismo que `PUT /cotizaciones/:id` (`UpdateCotizacionDto`, con las mismas reglas de
   * validación); se mezcla en memoria con la guardada. Mismo permiso y mismo candado de empresa que
   * `GET :id/pdf`. Responde el PDF y, en `X-Propuesta-Secciones`, la página donde empieza cada
   * sección (`{"portada":1,"objetivo":2,…}`) para que el editor siga al cursor.
   */
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.COTIZACIONES_ACCESS, PERMISSIONS.SALES_VIEW, PERMISSIONS.PANEL_VENTAS] })
  @Post(':id/pdf/vista-previa')
  @HttpCode(200)
  async vistaPreviaPdf(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCotizacionDto,
    @CurrentCompanyId() companyId: number | null,
    @Req() req: Request & { rawBody?: Buffer },
    @Res() res: Response,
  ) {
    validarTamanoBorrador(dto, req.rawBody?.length ?? Number(req.headers['content-length'] ?? 0));
    const { pdf, secciones } = await this.cotizacionesService.vistaPreviaPdf(id, dto, companyId, user?.id ?? null);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename=vista-previa-${id}.pdf`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Propuesta-Secciones', JSON.stringify(secciones));
    res.send(pdf);
  }

  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Get(':id/pdf/internal')
  async downloadInternalPdf(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
    @Res() res: Response,
  ) {
    const pdf = await this.cotizacionesService.getInternalPdfBuffer(id, companyId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=cotizacion-${id}-interno.pdf`);
    res.send(pdf);
  }

  /** Quién intervino y con qué papel (línea de tiempo de la web). */
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.COTIZACIONES_ACCESS, PERMISSIONS.SALES_VIEW] })
  @Get(':id/participantes')
  participantes(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.participantes(id, companyId);
  }

  /** Versiones guardadas: cada edición sobre una enviada deja una. */
  @UseGuards(RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.COTIZACIONES_ACCESS, PERMISSIONS.SALES_VIEW] })
  @Get(':id/versiones')
  versiones(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.versiones(id, companyId);
  }

  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Post(':id/revisar')
  revisar(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.revisar(id, user?.id, companyId);
  }

  /** Le pide a dirección que la autorice (margen debajo del mínimo o monto sobre el tope), sin enviarla. */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Post(':id/pedir-aprobacion')
  pedirAprobacion(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.pedirAprobacion(id, user?.id, companyId);
  }

  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Post(':id/aprobar')
  aprobar(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.aprobar(id, user?.id, companyId);
  }

  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Post(':id/rechazar')
  rechazar(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RechazarCotizacionDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.rechazar(id, dto.motivo, {
      porNombre: dto.nombre ?? user?.nombre ?? null,
      userId: user?.id,
      companyId,
    });
  }

  /** Borrador viejo sin nomenclatura → folio de quien la hizo (el anterior queda en versiones). */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Post(':id/refoliar')
  refoliar(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.refoliar(id, user?.id, companyId);
  }

  /**
   * «Enviar a un compañero»: la cotización queda asignada a otra persona que cotiza, con nota
   * opcional, y le llega el aviso. No es el envío al cliente (`POST :id/enviar`).
   */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Post(':id/asignar')
  asignar(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AsignarCotizacionDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.asignarACompanero(
      id,
      dto.destinatarioId,
      dto.nota,
      { id: user?.id, nombre: user?.nombre },
      companyId,
    );
  }

  /** «Pedir revisión»: suma a otra persona como revisora sin quitar la cotización a quien la tiene. */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Post(':id/pedir-revision')
  pedirRevision(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: PedirRevisionDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.pedirRevision(id, dto.userId, dto.nota, { id: user?.id, nombre: user?.nombre }, companyId);
  }

  /** 03 Planos: sube un plano o anexo propio de la cotización. */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @UseInterceptors(FileInterceptor('file'))
  @Post(':id/planos')
  subirPlano(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: any,
    @Body() body: { nombre?: string },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.agregarPlano(id, file, body?.nombre, companyId);
  }

  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Post(':id/planos/quitar')
  quitarPlano(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { url: string },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.quitarPlano(id, String(body?.url ?? ''), companyId);
  }

  /** Agrega N paquetes: genera las partidas y cuadra el alcance. */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Post(':id/paquetes')
  agregarPaquete(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AgregarPaqueteDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.agregarPaquete(id, dto.clave, dto.cantidad, user?.id, companyId);
  }

  /** «Ligar cotización» desde la actividad comercial (o desde la cotización). */
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.COTIZACIONES_ACCESS] })
  @Post(':id/actividad')
  ligarActividad(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: LigarActividadDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.cotizacionesService.ligarActividad(id, dto.activityId, companyId);
  }
}
