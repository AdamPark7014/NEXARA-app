import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuthGuard } from '@nestjs/passport';
import { CreateMyActivityDto } from './dto/create-my-activity.dto.js';
import { PropuestaAlCrearService } from '../activities/propuesta-al-crear.service.js';
import { TiemposActividadService } from '../activities/tiempos-actividad.service.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { MeService } from './me.service.js';
import { leerRangoAnteriores, pideAnteriores } from './anteriores-rango.js';
import {
  MyActivitiesService,
  type DispatchMyActivityDto,
  type ReorderMyActivitiesDto,
  type ReprogramarDespachoDto,
  type AprobarLoteDto,
  type RevisarEvidenciaDto,
} from './my-activities.service.js';
import { TeamBoardService } from './team-board.service.js';
import { isWorkflowBucket } from './workflow-kpis.js';
import { KpisEquipoService } from './kpis-equipo.service.js';
import { TrasladosEquipoService } from './traslados-equipo.service.js';
import { PeerRequestsService } from './peer-requests.service.js';
import { HorasExtraService } from './horas-extra.service.js';
import {
  TrayectosService,
  type IniciarTrayectoBody,
  type RutaTrayectoQuery,
  type TerminarTrayectoBody,
} from '../activities/trayectos/trayectos.service.js';
import { ActivityToolsService } from '../activities/tools/activity-tools.service.js';
import { ExcelExportService } from '../common/excel-export.service.js';
import { COLUMNAS_KPIS_DIAS, COLUMNAS_KPIS_PERSONAS } from '../common/excel/reportes.js';
import { ETIQUETA_SEMAFORO } from '../common/excel/etiquetas.js';

/** «Del 01/09/2026 al 30/09/2026» a partir del rango en `AAAA-MM-DD`. */
function rangoLegible({ desde, hasta }: { desde: string; hasta: string }): string {
  const bonita = (iso: string) => {
    const [y, m, d] = iso.split('-');
    return d && m && y ? `${d}/${m}/${y}` : iso;
  };
  return desde === hasta ? `Día ${bonita(desde)}` : `Del ${bonita(desde)} al ${bonita(hasta)}`;
}

@Controller('me')
@UseGuards(AuthGuard('jwt'))
export class MeController {
  constructor(
    private readonly me: MeService,
    private readonly teamBoard: TeamBoardService,
    private readonly myActivities: MyActivitiesService,
    private readonly kpis: KpisEquipoService,
    private readonly trasladosEquipo: TrasladosEquipoService,
    private readonly excel: ExcelExportService,
    private readonly activityTools: ActivityToolsService,
    private readonly peerRequests: PeerRequestsService,
    private readonly horasExtra: HorasExtraService,
    private readonly trayectos: TrayectosService,
    private readonly tiempos: TiemposActividadService,
    private readonly propuestaAlCrear: PropuestaAlCrearService,
  ) {}

  /**
   * Mis actividades: cola personal (todos menos el CEO).
   *
   * Con `?from=AAAA-MM-DD` y/o `?to=AAAA-MM-DD` responde «mis anteriores»: lo ya cerrado en ese rango (días de la
   * empresa), más reciente primero, paginado con `page` y `limit` (máximo 100; por omisión 20). Sin `from` ni `to`,
   * la cola de siempre. Los parámetros se leen sueltos —no con un DTO— para que una app vieja que mande otros
   * parámetros no reciba 400.
   */
  @Get('activities')
  activities(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    const viewer = { id: Number(user.id), email: user.email ?? null };
    if (pideAnteriores({ from, to })) {
      return this.myActivities.listAnteriores(viewer, companyId, leerRangoAnteriores({ from, to, page, limit }));
    }
    return this.myActivities.list(viewer, companyId);
  }

  /** Actividades que le pedí a un compañero y las que me pidieron a mí. */
  @Get('activity-requests')
  listPeerRequests(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.peerRequests.listMine({ id: Number(user.id), email: user.email }, companyId);
  }

  /** A quién le puedo pedir una actividad: todo el personal de la empresa. */
  @Get('activity-requests/candidates')
  listPeerRequestCandidates(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.peerRequests.listCandidates(
      { id: Number(user.id), email: user.email },
      companyId,
    );
  }

  @Post('activity-requests')
  createPeerRequest(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { toUserId?: number; title?: string; description?: string },
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.peerRequests.create(
      { id: Number(user.id), email: user.email },
      companyId,
      body ?? {},
    );
  }

  @Patch('activity-requests/:id/accept')
  acceptPeerRequest(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.peerRequests.accept({ id: Number(user.id), email: user.email }, companyId, id);
  }

  /** Quitar una solicitud propia que nadie ha contestado. */
  @Post('activity-requests/:id/cancelar')
  cancelarPeerRequest(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.peerRequests.cancelar({ id: Number(user.id), email: user.email }, companyId, id);
  }

  @Patch('activity-requests/:id/reject')
  rejectPeerRequest(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { reason?: string },
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.peerRequests.reject(
      { id: Number(user.id), email: user.email },
      companyId,
      id,
      body?.reason,
    );
  }

  /** Encargados de área: reordenan su cola con justificación obligatoria. */
  @Patch('activities/order')
  reorderActivities(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: ReorderMyActivitiesDto,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.myActivities.reorder(
      { id: Number(user.id), email: user.email ?? null },
      companyId,
      body,
    );
  }

  /**
   * Lo que se guardará al autoasignarse (tiempo estándar con su desglose y entrega a más tardar),
   * leído del título: el formulario lo enseña en solo lectura porque en la autoasignación es fijo.
   */
  @Post('activities/tiempo-calculado')
  tiempoCalculado(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body()
    body: {
      titulo?: string;
      indicaciones?: string | null;
      coreKind?: string | null;
      ticketType?: string | null;
      ticketTypeCustom?: string | null;
      fechaInicio?: string | null;
      periodoInicio?: string | null;
      periodoFin?: string | null;
      tiempoEstimadoMin?: number | null;
    },
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    const n = Number(body?.tiempoEstimadoMin);
    return this.tiempos.calcular(requireCompanyId(companyId), {
      titulo: String(body?.titulo ?? '').slice(0, 200),
      indicaciones: body?.indicaciones ? String(body.indicaciones).slice(0, 1200) : null,
      coreKind: body?.coreKind ?? null,
      ticketType: body?.ticketType ?? null,
      ticketTypeCustom: body?.ticketTypeCustom ?? null,
      fechaInicio: body?.fechaInicio ?? null,
      periodoInicio: body?.periodoInicio ?? null,
      periodoFin: body?.periodoFin ?? null,
      tiempoEstimadoMin: Number.isFinite(n) && n > 0 ? Math.min(720, Math.round(n)) : null,
      creadoPorId: Number(user.id),
      responsableId: Number(user.id),
    });
  }

  /** Cualquier persona del equipo: auto-asignarse una actividad (responsable = uno mismo). */
  @Post('activities')
  async createMyActivity(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: CreateMyActivityDto,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.myActivities.selfCreate(
      { id: Number(user.id), email: user.email ?? null },
      companyId,
      await this.propuestaAlCrear.resolver(body, { ...user, id: Number(user.id) }, companyId),
    );
  }

  /**
   * Iniciar la actividad que le asignaron: marca su inicio real. Quien la recibe no
   * la acepta ni la rechaza, únicamente la inicia (regla del dueño, 18-09).
   */
  @Post('activities/:id/iniciar')
  iniciarActividad(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) activityId: number,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.myActivities.iniciar(
      { id: Number(user.id), email: user.email ?? null },
      companyId,
      activityId,
    );
  }

  /** Trayecto de la actividad: mis tramos de ida y regreso (quien la lleva ve los de todos). */
  @Get('activities/:id/trayectos')
  trayectosDeActividad(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) activityId: number,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.trayectos.lista({ id: Number(user.id) }, companyId, activityId);
  }

  /**
   * «Iniciar trayecto» (`tipo: IDA`) o «Regreso a la oficina» (`tipo: REGRESO`), con su punto y
   * modo opcionales. Mide el tramo contra la ruta con tráfico al salir. La ida termina sola al
   * iniciar la actividad; todo lo abierto, al checar salida.
   */
  @Post('activities/:id/trayectos')
  iniciarTrayecto(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) activityId: number,
    @Body() body: IniciarTrayectoBody,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.trayectos.iniciar({ id: Number(user.id) }, companyId, activityId, body);
  }

  /**
   * La ruta antes de salir (16-12-2026): por dónde ir, cuánto tarda, cuánto se camina y cuánto cuesta el pasaje.
   * `?tipo=IDA|REGRESO&modo=AUTO|TRANSPORTE&lat=&lng=` (la ubicación del teléfono; sin ella sale de la oficina).
   */
  @Get('activities/:id/trayectos/ruta')
  rutaDeTrayecto(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) activityId: number,
    @Query() q: RutaTrayectoQuery,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.trayectos.ruta({ id: Number(user.id) }, companyId, activityId, q ?? {});
  }

  /**
   * Dónde voy, mientras hay un trayecto abierto: la app manda su ubicación y recibe a cuántos metros está de la
   * ruta y si ya se salió (`fuera`), para decirlo en pantalla sin esperar el aviso. `null` si no hay ruta que medir.
   */
  @Post('activities/:id/trayectos/punto')
  async puntoDeTrayecto(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) _activityId: number,
    @Body() body: { lat?: unknown; lng?: unknown },
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return { desvio: await this.trayectos.revisarPunto({ userId: Number(user.id), companyId, lat: body?.lat, lng: body?.lng, at: new Date() }) };
  }

  /** «Llegué»: termina el tramo en curso de esta actividad. */
  @Post('activities/:id/trayectos/terminar')
  terminarTrayecto(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) activityId: number,
    @Body() body: TerminarTrayectoBody,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.trayectos.terminar({ id: Number(user.id) }, companyId, activityId, body);
  }

  /**
   * Pausar mi actividad: detiene mi reloj sin terminarla. Las horas productivas solo
   * cuentan mientras corre.
   */
  @Post('activities/:id/pausar')
  pausarActividad(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) activityId: number,
    @Body() body: { motivo?: string },
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.myActivities.pausar(
      { id: Number(user.id), email: user.email ?? null },
      companyId,
      activityId,
      body?.motivo,
    );
  }

  /** Reanudar mi actividad (cada día, o después de una pausa): mi reloj vuelve a correr. */
  @Post('activities/:id/reanudar')
  reanudarActividad(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) activityId: number,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.myActivities.reanudar(
      { id: Number(user.id), email: user.email ?? null },
      companyId,
      activityId,
    );
  }

  /**
   * Un jefe (o dirección) pausa la actividad en curso de alguien de su equipo para que
   * atienda otra urgente. Motivo obligatorio; mismo alcance que para asignarle trabajo.
   */
  @Post('board/:userId/activities/:id/pausar')
  pausarActividadDeEquipo(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('userId', ParseIntPipe) userId: number,
    @Param('id', ParseIntPipe) activityId: number,
    @Body() body: { motivo?: string },
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.myActivities.pausarDeEquipo(
      {
        id: Number(user.id),
        email: user.email ?? null,
        roleKey: user.roleKey ?? null,
        isSuperAdmin: Boolean(user.isSuperAdmin),
      },
      companyId,
      userId,
      activityId,
      body?.motivo,
    );
  }

  /**
   * Checklist de herramientas de una OT mía: qué tengo que llevar y qué ya palomeé.
   * Mientras quede algo sin palomear, `iniciar` se niega.
   */
  @Get('activities/:id/herramientas')
  misHerramientasDeActividad(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) activityId: number,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.activityTools.listarParaAsignado(activityId, Number(user.id), companyId);
  }

  /** Palomear un renglón del checklist desde la app: «lo traigo y sirve» o «falta». */
  @Post('activities/:id/herramientas/:requirementId/check')
  palomearHerramienta(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) activityId: number,
    @Param('requirementId', ParseIntPipe) requirementId: number,
    @Body() body: { ok?: boolean; nota?: string; fotoUrl?: string },
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.activityTools.palomear({
      activityId,
      requirementId,
      userId: Number(user.id),
      ok: body?.ok,
      nota: body?.nota,
      fotoUrl: body?.fotoUrl,
      companyId,
    });
  }

  /** Alias de `iniciar` para las apps ya instaladas (su botón «Comenzar actividad»). */
  @Post('activities/:id/aceptar')
  aceptarActividad(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) activityId: number,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.myActivities.aceptar(
      { id: Number(user.id), email: user.email ?? null },
      companyId,
      activityId,
    );
  }

  /**
   * Ya no se rechazan actividades: responde 403 con el motivo para las apps instaladas
   * que aún muestran «No puedo tomarla». Reasignar o cancelar es de los superiores.
   */
  @Post('activities/:id/rechazar')
  rechazarActividad(@CurrentUser() user: any) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.myActivities.rechazar();
  }

  /** Quien reparte un despacho lo pasa a su equipo (sin ACTIVITIES_MANAGE). */
  @Post('activities/:id/despacho')
  dispatchMyActivity(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) activityId: number,
    @Body() body: DispatchMyActivityDto,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.myActivities.dispatch(
      { id: Number(user.id), email: user.email ?? null },
      companyId,
      activityId,
      body,
    );
  }

  /** Quien reparte un despacho cambia su día y hora (queda en el registro). */
  @Patch('activities/:id/reprogramar')
  reprogramarDespacho(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) activityId: number,
    @Body() body: ReprogramarDespachoDto,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.myActivities.reprogram(
      { id: Number(user.id), email: user.email ?? null },
      companyId,
      activityId,
      body,
    );
  }

  /** Evidencias del equipo por persona (Christian todo; cada encargado su parte de la cadena). */
  @Get('activities/:id/evidencias')
  teamEvidence(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) activityId: number,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.myActivities.teamEvidence(
      {
        id: Number(user.id),
        email: user.email ?? null,
        roleKey: user.roleKey ?? null,
        isSuperAdmin: Boolean(user.isSuperAdmin),
        permissions: Array.isArray(user.permissions) ? user.permissions : [],
      },
      companyId,
      activityId,
    );
  }

  /** «En espera de revisión»: lo que quien consulta puede aprobar o devolver, y lo que ya revisó. */
  @Get('revisiones')
  pendingReviews(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.myActivities.pendingReviews(
      {
        id: Number(user.id),
        email: user.email ?? null,
        roleKey: user.roleKey ?? null,
        isSuperAdmin: Boolean(user.isSuperAdmin),
        permissions: Array.isArray(user.permissions) ? user.permissions : [],
      },
      companyId,
    );
  }

  /**
   * Aprobar varias evidencias a la vez, con la misma regla del botón «Aprobar» y un aviso por persona.
   * Devuelve las aprobadas y las que no pasaron, con su motivo.
   */
  @Post('revisiones/aprobar-lote')
  approveTeamEvidenceBatch(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: AprobarLoteDto,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.myActivities.approveTeamEvidenceBatch(
      {
        id: Number(user.id),
        email: user.email ?? null,
        roleKey: user.roleKey ?? null,
        isSuperAdmin: Boolean(user.isSuperAdmin),
        permissions: Array.isArray(user.permissions) ? user.permissions : [],
      },
      companyId,
      body,
    );
  }

  /** Regresar a revisión una evidencia aprobada por error: quien la aprobó en 24 h o dirección siempre, con motivo. */
  @Post('activities/:id/evidencias/:userId/regresar')
  regresarTeamEvidence(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) activityId: number,
    @Param('userId', ParseIntPipe) evidenceUserId: number,
    @Body() body: { motivo?: string },
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.myActivities.regresarEvidencia(
      {
        id: Number(user.id),
        email: user.email ?? null,
        roleKey: user.roleKey ?? null,
        isSuperAdmin: Boolean(user.isSuperAdmin),
        permissions: Array.isArray(user.permissions) ? user.permissions : [],
      },
      companyId,
      activityId,
      evidenceUserId,
      body,
    );
  }

  /** Aprobar o devolver (pasos o todo) la evidencia de alguien de la cadena, con observaciones y calificación. */
  @Post('activities/:id/evidencias/:userId/revision')
  reviewTeamEvidence(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) activityId: number,
    @Param('userId', ParseIntPipe) evidenceUserId: number,
    @Body() body: RevisarEvidenciaDto,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.myActivities.reviewTeamEvidence(
      {
        id: Number(user.id),
        email: user.email ?? null,
        roleKey: user.roleKey ?? null,
        isSuperAdmin: Boolean(user.isSuperAdmin),
        permissions: Array.isArray(user.permissions) ? user.permissions : [],
      },
      companyId,
      activityId,
      evidenceUserId,
      body,
    );
  }

  /**
   * Navegación canónica por rol (url-matrix).
   * Clientes (web/Android) consumen paneles + moduleKeys en lugar de matrices locales.
   */
  @Get('navigation')
  navigation(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.me.navigation(Number(user.id), companyId);
  }

  /**
   * Pizarra corporativa: equipo en scope company (CEO) o subtree (managerId).
   * `desde`/`hasta` en `AAAA-MM-DD`; por omisión, hoy.
   */
  @Get('board')
  board(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.teamBoard.getBoard(
      {
        id: Number(user.id),
        roleKey: user.roleKey ?? null,
        email: user.email ?? null,
        isSuperAdmin: Boolean(user.isSuperAdmin),
      },
      companyId,
      this.teamBoard.resolveRange(desde, hasta),
    );
  }

  /**
   * Operativo › Traslados: los traslados de hoy de la gente a cargo de quien consulta (mismo alcance que la
   * pizarra), con su ruta, si van fuera de ruta y el pasaje. Va antes de `board/:userId`.
   */
  @Get('board/traslados')
  boardTraslados(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.trasladosEquipo.hoy(
      {
        id: Number(user.id),
        roleKey: user.roleKey ?? null,
        email: user.email ?? null,
        isSuperAdmin: Boolean(user.isSuperAdmin),
      },
      companyId,
    );
  }

  /**
   * Lo que repartió quien consulta, en el rango.
   * Va antes de `board/:userId`: si no, Nest intentaría leer «asignadas-por-mi» como id.
   */
  @Get('board/asignadas-por-mi')
  boardAsignadasPorMi(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.teamBoard.getAssignedByMe(
      {
        id: Number(user.id),
        roleKey: user.roleKey ?? null,
        email: user.email ?? null,
        isSuperAdmin: Boolean(user.isSuperAdmin),
      },
      companyId,
      this.teamBoard.resolveRange(desde, hasta),
    );
  }

  /** Detalle de una persona en la pizarra (mismo scope que board). */
  @Get('board/:userId/history')
  boardUserHistory(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('userId', ParseIntPipe) userId: number,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.teamBoard.getUserHistory(
      {
        id: Number(user.id),
        roleKey: user.roleKey ?? null,
        email: user.email ?? null,
        isSuperAdmin: Boolean(user.isSuperAdmin),
      },
      companyId,
      userId,
    );
  }

  /** Pipeline de flujo de actividades del alcance del viewer (Ola C). */
  @Get('kpis/flujo')
  kpisFlujo(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.teamBoard.getWorkflow(
      {
        id: Number(user.id),
        roleKey: user.roleKey ?? null,
        email: user.email ?? null,
        isSuperAdmin: Boolean(user.isSuperAdmin),
      },
      companyId,
      this.teamBoard.resolveRange(desde, hasta),
    );
  }

  /** Detalle de un balde del pipeline (qué actividades componen ese número). */
  @Get('kpis/flujo/:bucket')
  kpisFlujoBalde(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('bucket') bucket: string,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    if (!isWorkflowBucket(bucket)) {
      throw new BadRequestException('Balde de flujo inválido');
    }
    return this.teamBoard.getWorkflowActivities(
      {
        id: Number(user.id),
        roleKey: user.roleKey ?? null,
        email: user.email ?? null,
        isSuperAdmin: Boolean(user.isSuperAdmin),
      },
      companyId,
      bucket,
      this.teamBoard.resolveRange(desde, hasta),
    );
  }

  @Get('kpis/equipo')
  kpisEquipo(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
    @Query('userId') userId?: string,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    const solo = Number(userId);
    return this.kpis.getEquipo(
      this.viewer(user),
      companyId,
      this.kpis.resolveDias(desde, hasta),
      Number.isInteger(solo) && solo > 0 ? solo : null,
    );
  }

  /** Un día del equipo con los tramos de la línea de tiempo (Pizarra «Línea del día»). */
  @Get('kpis/linea-del-dia')
  lineaDelDia(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('fecha') fecha?: string,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.kpis.getLineaDelDia(this.viewer(user), companyId, fecha);
  }

  /**
   * Excel de los KPI del equipo: una fila por persona con retardos, uniforme, horas
   * laboradas contra productivas, inactividad y tiempo extra, y totales con fórmulas.
   * Ruta literal antes de `:userId` para que Nest no la tome por un id.
   */
  @Get('kpis/equipo/export.xlsx')
  async kpisEquipoExcel(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Res() res: Response,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    const rango = this.kpis.resolveDias(desde, hasta);
    const datos = await this.kpis.getEquipo(this.viewer(user), companyId, rango, null);
    const buffer = await this.excel.exportarReporte({
      titulo: 'KPI del equipo',
      subtitulo: rangoLegible(rango),
      hoja: 'KPI por persona',
      columnas: COLUMNAS_KPIS_PERSONAS,
      filas: datos.personas,
      generadoPor: user?.nombre ?? null,
      generadoEn: new Date(datos.generadoAt),
      filtros: [
        { etiqueta: 'Desde', valor: rango.desde },
        { etiqueta: 'Hasta', valor: rango.hasta },
        { etiqueta: 'Alcance', valor: datos.scope === 'company' ? 'Toda la empresa' : 'Mi organigrama' },
        { etiqueta: 'Semáforo del equipo', valor: ETIQUETA_SEMAFORO[datos.equipo.semaforo] ?? datos.equipo.semaforo },
      ],
      notas: [...datos.supuestos, ...datos.equipo.motivos],
    });
    res.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.header('Content-Disposition', `attachment; filename="kpis-equipo-${rango.desde}-${rango.hasta}.xlsx"`);
    return res.send(buffer);
  }

  /** Excel de una persona: resumen del periodo más la hoja «Día por día». */
  @Get('kpis/equipo/:userId/export.xlsx')
  async kpisPersonaExcel(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('userId', ParseIntPipe) userId: number,
    @Res() res: Response,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    const rango = this.kpis.resolveDias(desde, hasta);
    const datos = await this.kpis.getPersona(this.viewer(user), companyId, userId, rango);
    const buffer = await this.excel.exportarReporte({
      titulo: `KPI · ${datos.persona.nombre}`,
      subtitulo: rangoLegible(rango),
      hoja: 'Resumen',
      columnas: COLUMNAS_KPIS_PERSONAS,
      filas: [datos],
      generadoPor: user?.nombre ?? null,
      generadoEn: new Date(datos.generadoAt),
      filtros: [
        { etiqueta: 'Persona', valor: datos.persona.nombre },
        { etiqueta: 'Desde', valor: rango.desde },
        { etiqueta: 'Hasta', valor: rango.hasta },
        { etiqueta: 'Horario', valor: datos.horario.etiqueta },
        { etiqueta: 'Semáforo', valor: ETIQUETA_SEMAFORO[datos.semaforo] ?? datos.semaforo },
      ],
      notas: [
        ...datos.supuestos,
        ...datos.motivos,
        ...datos.justificaciones.map((j) => `Falta justificada ${j.fecha}: ${j.motivo}`),
      ],
      hojasExtra: [
        {
          hoja: 'Día por día',
          titulo: `Detalle diario · ${datos.persona.nombre}`,
          subtitulo: rangoLegible(rango),
          columnas: COLUMNAS_KPIS_DIAS,
          // El servicio los devuelve de más reciente a más antiguo; en papel se lee al revés.
          filas: [...datos.dias].reverse(),
        },
      ],
    });
    res.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.header(
      'Content-Disposition',
      `attachment; filename="kpis-${userId}-${rango.desde}-${rango.hasta}.xlsx"`,
    );
    return res.send(buffer);
  }

  /** Detalle de una persona, día por día, con la línea de tiempo (jornada, comida, productivo, inactivo). */
  @Get('kpis/equipo/:userId')
  kpisPersona(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('userId', ParseIntPipe) userId: number,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.kpis.getPersona(this.viewer(user), companyId, userId, this.kpis.resolveDias(desde, hasta));
  }

  private viewer(user: any) {
    return {
      id: Number(user.id),
      roleKey: user.roleKey ?? null,
      email: user.email ?? null,
      isSuperAdmin: Boolean(user.isSuperAdmin),
    };
  }

  /**
   * El jefe aprueba o rechaza el tiempo extra de un día: `{ userId, fecha, minutos, estado, nota }`.
   * Calculado no es autorizado: a la pre-nómina solo llegan los APROBADO.
   */
  @Post('kpis/horas-extra')
  decidirHorasExtra(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { userId?: number; fecha?: string; minutos?: number; estado?: string; nota?: string },
  ) {
    this.exigirEmpleado(user);
    return this.horasExtra.decidir(this.viewer(user), companyId, body);
  }

  /** Decisiones de horas extra ya tomadas en el rango (`?desde&hasta&userId`). */
  @Get('kpis/horas-extra')
  listarHorasExtra(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
    @Query('userId') userId?: string,
  ) {
    this.exigirEmpleado(user);
    const solo = Number(userId);
    return this.horasExtra.listar(
      this.viewer(user),
      companyId,
      this.horasExtra.resolveDias(desde, hasta),
      Number.isInteger(solo) && solo > 0 ? solo : null,
    );
  }

  /** Horarios propios ya escritos, de la gente que este jefe alcanza. */
  @Get('kpis/horarios')
  listarHorarios(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    this.exigirEmpleado(user);
    return this.horasExtra.listarHorarios(this.viewer(user), companyId);
  }

  /**
   * Escribe el horario propio de una persona. Todo vacío borra la fila y la persona
   * vuelve a su plantilla (10:00 a 18:00, 15 min de gracia, L–V, 8 h).
   */
  @Post('kpis/horarios')
  guardarHorario(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body()
    body: {
      userId?: number;
      horaEntrada?: string | null;
      horaSalida?: string | null;
      dias?: number[] | null;
      graciaMin?: number | null;
      jornadaOrdinariaMin?: number | null;
    },
  ) {
    this.exigirEmpleado(user);
    return this.horasExtra.guardarHorario(this.viewer(user), companyId, body);
  }

  private exigirEmpleado(user: any) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
  }

  @Get('board/:userId')
  boardUser(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('userId', ParseIntPipe) userId: number,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
  ) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new UnauthorizedException('Token de usuario inválido');
    }
    return this.teamBoard.getBoardUser(
      {
        id: Number(user.id),
        roleKey: user.roleKey ?? null,
        email: user.email ?? null,
        isSuperAdmin: Boolean(user.isSuperAdmin),
      },
      companyId,
      userId,
      this.teamBoard.resolveRange(desde, hasta),
    );
  }
}
