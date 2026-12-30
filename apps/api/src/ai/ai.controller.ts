import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Optional,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '../common/files/interceptores-subida.js';
import { AiTriageService } from './ai-triage.service.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { PERMISSIONS } from '../common/permissions.js';
import { sinEvidenciaAjena } from '../common/rbac/solo-lo-suyo.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { AsistenteActividadesService } from './asistente/asistente-actividades.service.js';
import { InterpretarInstruccionDto } from './asistente/dto/interpretar.dto.js';
import { TranscriptorService } from './voz/transcriptor.service.js';
import { extensionAudio } from './voz/transcriptor.js';
import { ComplejidadService } from './complejidad/complejidad.service.js';
import { SugerirComplejidadDto } from './complejidad/sugerir-complejidad.dto.js';
import { EvidenciaSugeridaService } from './evidencia/evidencia-sugerida.service.js';
import { SugerirEvidenciaDto } from './evidencia/sugerir-evidencia.dto.js';
import { RellenoComplejidadDto, RellenoComplejidadService } from './complejidad/relleno-complejidad.service.js';
import { PerfilPropuestoService } from './perfil/perfil-propuesto.service.js';
import { ProponerPerfilDto } from './perfil/proponer-perfil.dto.js';
import { EstandarService } from './estandar/estandar.service.js';
import { RutaEstandarDto } from './estandar/ruta.dto.js';
import { RevisionActividadService } from './revision/revision-actividad.service.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { isChainTopAuthority } from '../activities/activity-superiors.js';
import { SaludIaService } from './salud/salud-ia.service.js';
import { ClaudeService } from './claude/claude.service.js';

/** Un dictado son segundos o un par de minutos: 10 MB sobran en opus. */
const MAX_DICTADO_BYTES = 10 * 1024 * 1024;

@Controller('ai')
@UseGuards(RbacGuard)
export class AiController {
  constructor(
    private readonly triage: AiTriageService,
    private readonly asistente: AsistenteActividadesService,
    private readonly transcriptor: TranscriptorService,
    private readonly complejidad: ComplejidadService,
    private readonly estandar: EstandarService,
    private readonly revision: RevisionActividadService,
    private readonly saludIa: SaludIaService,
    private readonly relleno: RellenoComplejidadService,
    private readonly evidencia: EvidenciaSugeridaService,
    private readonly perfil: PerfilPropuestoService,
    @Optional() private readonly claude?: ClaudeService,
  ) {}

  /**
   * «Revisar con IA»: los hechos medibles de una actividad (a tiempo, fotos, incidencias, calificación)
   * y la opinión de la IA sobre si su calificación les corresponde. Solo lee.
   */
  @Post('revision/actividad/:id')
  @RBAC({ anyPermissions: [PERMISSIONS.EVIDENCES_REVIEW, PERMISSIONS.ACTIVITIES_MANAGE] })
  revisarActividad(@Param('id', ParseIntPipe) id: number, @CurrentCompanyId() companyId: number | null, @CurrentUser() user?: any) {
    if (sinEvidenciaAjena(user)) throw new ForbiddenException('No revisas evidencias de otras personas');
    return this.revision.revisar(id, requireCompanyId(companyId));
  }

  @Post('triage')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.CONSOLE_ADMIN] })
  triageTicket(
    @Body() body: { title: string; description?: string; clientName?: string },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.triage.triageActivityText(body, companyId);
  }

  @Get('suggestions')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.BI_VIEW, PERMISSIONS.CONSOLE_ADMIN] })
  suggestions(@CurrentCompanyId() companyId: number | null) {
    return this.triage.suggestNextActions(companyId);
  }

  /**
   * ¿Puede usar «Asignar con IA» y hay IA en el servidor? La web oculta el asistente si no. Es de
   * todo mando con gente a cargo (`quien-asigna.ts`); la matriz no basta porque depende de la jerarquía.
   *
   * Quien no tiene gente a cargo lo usa solo para autoasignarse (fila 3.17): recibe `paraMi: true` y `disponible` se
   * queda en false, para que una web o una app anterior, que solo lee `disponible`, no le enseñe el panel de repartir.
   */
  @Get('asistente/estado')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.CONSOLE_ACCESS] })
  async estadoAsistente(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    const alcance = await this.asistente.alcance(user);
    if (!alcance) return { disponible: false };
    // La persona está por escribir: lo que tarda en la primera lectura se prepara desde ahora.
    this.asistente.calentar(companyId);
    const estado = this.asistente.estado();
    if (alcance === 'EQUIPO') return estado;
    // Sin IA no se le ofrece: el aviso de «usa ＋ Asignar en Mi equipo» es para quien reparte.
    return estado.disponible ? { disponible: false, paraMi: true, modelo: estado.modelo } : { disponible: false };
  }

  /**
   * El estado real de la IA: si responde, desde cuándo no, última llamada buena y último fallo, lo que se gastó hoy por
   * función y las señales de la base que muestran una caída (sugerencias de complejidad por día). Solo lee, y solo de la
   * empresa del token. Es de dirección y desarrollo: `console.admin` lo tienen otros roles y no basta. No va en
   * `GET /health` (Gatus y Traefik lo usan y no deben parpadear por la IA).
   */
  @Get('salud')
  @RBAC({ anyPermissions: [PERMISSIONS.CONSOLE_ADMIN] })
  salud(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    if (!isChainTopAuthority(user)) throw new ForbiddenException('Solo dirección y desarrollo ven el estado de la IA.');
    return this.saludIa.estado(requireCompanyId(companyId));
  }

  /**
   * Instrucción en lenguaje natural → propuestas de actividad. No crea nada: la web
   * muestra las propuestas y, al confirmar, cada una va a `POST /activities`, que aplica
   * los permisos de siempre. Quien no tiene gente a cargo recibe propuestas solo a su nombre, que se
   * crean con `POST /me/activities` (fila 3.17).
   */
  @Post('asistente/interpretar')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.CONSOLE_ACCESS] })
  async interpretar(
    @Body() body: InterpretarInstruccionDto,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    const alcance = await this.asistente.alcance(user);
    if (!alcance) throw new ForbiddenException('«Asignar con IA» no está disponible para tu cuenta.');
    return this.asistente.interpretar(body.texto, user, companyId, {
      soloParaMi: alcance === 'PROPIO',
      conversacion: body.conversacion,
      version: body.version,
    });
  }

  /**
   * Qué tanto se corrige lo que propone «Asignar con IA», campo por campo (`aprendizaje.ts`). Solo lee, de la
   * empresa del token, y solo dirección y desarrollo, igual que `salud`.
   */
  @Get('asistente/aprendizaje')
  @RBAC({ anyPermissions: [PERMISSIONS.CONSOLE_ADMIN] })
  aprendizaje(@Query('dias') dias: string | undefined, @CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    if (!isChainTopAuthority(user)) throw new ForbiddenException('Solo dirección y desarrollo ven este reporte.');
    return this.asistente.aprendizaje(companyId, Number(dias) || 30);
  }

  /**
   * Relleno de la complejidad SUGERIDA de actividades viejas (las que se crearon con la IA caída). Solo escribe esa
   * columna, y solo con el interruptor `ia.relleno_complejidad.modo` en `activo` y `aplicar: true`. No corre solo.
   */
  @Post('complejidad/relleno')
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  rellenarComplejidad(@Body() body: RellenoComplejidadDto, @CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    if (!isChainTopAuthority(user)) throw new ForbiddenException('Solo dirección y desarrollo corren el relleno.');
    return this.relleno.correr(requireCompanyId(companyId), body);
  }

  /** Tiempo típico de un tipo de trabajo (mediana del reloj de las anteriores), en total y por complejidad. */
  @Get('complejidad/tiempos')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.CONSOLE_ACCESS] })
  tiemposTipicos(
    @Query('coreKind') coreKind: string | undefined,
    @Query('tipo') tipo: string | undefined,
    @CurrentCompanyId() companyId: number | null,
    @Query('tipoClave') tipoClave?: string,
  ) {
    return this.complejidad.tiempos(companyId, { coreKind, tipo, tipoClave });
  }

  /** Sugerencia de complejidad al asignar. No guarda nada: la web la manda con la actividad. */
  @Post('complejidad/sugerir')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.CONSOLE_ACCESS] })
  sugerirComplejidad(@Body() body: SugerirComplejidadDto, @CurrentCompanyId() companyId: number | null) {
    return this.complejidad.sugerir(companyId, body);
  }

  /**
   * Evidencia a la medida al crear una actividad (Adam, 21-12-2026): si la descripción alcanza (y qué falta) y qué
   * foto se pide en cada momento. No guarda nada: el formulario la manda con la actividad (`camposEvidencia`).
   */
  @Post('evidencia/sugerir')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.CONSOLE_ACCESS] })
  sugerirEvidencia(@Body() body: SugerirEvidenciaDto, @CurrentCompanyId() companyId: number | null) {
    return this.evidencia.sugerir(companyId, body);
  }

  /** Tabla del tiempo estándar por tipo de trabajo (tarifas aprobadas, §8 de la especificación). */
  @Get('estandar/tabla')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.CONSOLE_ACCESS] })
  tablaEstandar() {
    return this.estandar.tabla();
  }

  /** Ida y vuelta de la oficina a un destino (Google con tráfico, OSRM o aproximado). */
  @Post('estandar/ruta')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.CONSOLE_ACCESS] })
  rutaEstandar(@Body() body: RutaEstandarDto) {
    return this.estandar.ruta(body);
  }

  /** Alta por voz o texto: «necesito un arquitecto, pero sin diseño de cámaras» → el formulario lleno. No crea nada. */
  @Post('perfil/proponer')
  proponerPerfil(@CurrentUser() user: any, @Body() body: ProponerPerfilDto, @CurrentCompanyId() companyId: number | null) {
    return this.perfil.proponer(user, companyId, body);
  }

  /** ¿Hay transcriptor propio? Si no, la web dicta con el reconocimiento del navegador. */
  @Get('voz/estado')
  async estadoVoz() {
    return { disponible: await this.transcriptor.disponible() };
  }

  /**
   * Dictado con nuestro propio transcriptor: la web graba, sube el audio y recibe el texto.
   * El audio no se guarda.
   */
  @Post('voz/transcribir')
  @UseInterceptors(FileInterceptor('audio', { limits: { fileSize: MAX_DICTADO_BYTES } }))
  async transcribir(@UploadedFile() file?: { buffer: Buffer; mimetype: string; size: number }, @CurrentCompanyId() companyId?: number | null) {
    if (!file?.buffer?.length) throw new BadRequestException('No llegó el audio.');
    const ext = extensionAudio(file.mimetype);
    if (!ext) throw new BadRequestException('Ese archivo no es de audio.');
    // El API corta toda petición a los 120 s: el dictado debe transcribirse antes.
    const texto = await this.transcriptor.dictar(file.buffer, `dictado.${ext}`, file.mimetype, 100_000);
    // Lo que se entendió de la voz, antes de que la persona lo corrija en pantalla. El audio no se guarda.
    void this.claude?.anotar({
      proceso: 'dictado',
      companyId: companyId ?? 0,
      usuario: texto,
      registro: { dicho: texto, origen: 'voz', entrada: { kb: Math.round(file.size / 1024) } },
      modelo: 'whisper',
    });
    return { texto };
  }
}
