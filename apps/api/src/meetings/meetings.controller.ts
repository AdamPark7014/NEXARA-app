import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  NotFoundException,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Response } from 'express';
import { MeetingsService } from './meetings.service.js';
import { TableroReunionesService } from './tablero.service.js';
import { ReunionVisibleGuard } from './visibilidad.js';
import { ActaIaService } from './acta-ia.service.js';
import { GrabacionService } from './grabacion.service.js';
import { generarActaPdf, nombreArchivoActa } from './acta-pdf.js';
import type {
  AgreementKind,
  AgreementStatus,
  MeetingStatus,
  MeetingType,
} from './meeting-rhythm.js';
import { RbacGuard } from '../common/rbac.guard.js';
import { StaffOnlyGuard } from '../common/security/staff-only.guard.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';

/**
 * Ritmo operativo: reuniones, acuerdos y lecciones aprendidas.
 *
 * Quién puede hacer qué lo decide la matriz de URLs (`MEETINGS_STAFF_URL_RULES`
 * y `MEETINGS_LEAD_URL_RULES`), no un decorador de permisos: todo el personal
 * lee y mueve lo suyo, y sólo quien conduce la reunión convoca, cierra y
 * registra acuerdos ajenos. `StaffOnlyGuard` mantiene fuera a los clientes del
 * portal — estas son reuniones internas.
 *
 * Las rutas literales (`mis-acuerdos`, `lecciones`, `acuerdos`) van declaradas
 * antes que `:id` para que Nest no las tome por el id de una reunión.
 */
@Controller('reuniones')
@UseGuards(AuthGuard('jwt'), StaffOnlyGuard, RbacGuard, ReunionVisibleGuard)
export class MeetingsController {
  constructor(
    private readonly service: MeetingsService,
    private readonly actaIa: ActaIaService,
    private readonly grabacion: GrabacionService,
    private readonly tableroReuniones: TableroReunionesService,
  ) {}

  // ── Rutas literales ───────────────────────────────────────────────────

  /** Lo que me toca a mí. Todo el personal. */
  @Get('mis-acuerdos')
  myAgreements(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.service.myAgreements(Number(user?.id), companyId);
  }

  @Patch('mis-acuerdos/:agreementId')
  updateMyAgreement(
    @Param('agreementId', ParseIntPipe) agreementId: number,
    @Body() body: { estado?: AgreementStatus },
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.updateMyAgreement(agreementId, Number(user?.id), body ?? {}, companyId);
  }

  /** Lecciones aprendidas de toda la empresa, buscables. */
  @Get('lecciones')
  lessons(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Query('q') q?: string) {
    return this.service.lessons(companyId, q, user);
  }

  /** Acuerdos abiertos fuera de fecha: el tablero de la junta de cierre. */
  @Get('acuerdos/vencidos')
  overdue(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.service.overdueAgreements(companyId, user);
  }

  /** Todos los que siguen abiertos: los propios y los de las reuniones que se pueden ver. */
  @Get('acuerdos/abiertos')
  abiertos(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.tableroReuniones.acuerdosAbiertos(user, companyId);
  }

  // ── Reuniones ─────────────────────────────────────────────────────────

  /** Cifras del día, lo que está pasando ahora y la agenda. Literal: va antes que `:id`. */
  @Get('tablero')
  tablero(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.tableroReuniones.tablero(user, companyId);
  }

  @Get()
  list(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('tipo') tipo?: string,
    @Query('estado') estado?: string,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
    @Query('proyecto') proyecto?: string,
    @Query('cliente') cliente?: string,
    @Query('clienteFinal') clienteFinal?: string,
  ) {
    return this.service.list(companyId, { tipo, estado, desde, hasta, proyecto, cliente, clienteFinal }, user);
  }

  /** Qué se puede elegir en «¿De qué es?» (10.2). Literal: va antes que `:id`. */
  @Get('de-que-es/opciones')
  opcionesDeQueEs(@CurrentCompanyId() companyId: number | null) {
    return this.service.opcionesDeQueEs(companyId);
  }

  @Post()
  create(
    @Body()
    body: {
      tipo: MeetingType;
      titulo?: string;
      fecha: string;
      horaInicio?: string;
      agenda?: string;
      facilitadorId?: number | null;
      asistentes?: number[];
      deQueEs?: { destino?: string; id?: number | null };
      avisar?: boolean;
    },
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.create(body, Number(user?.id) || null, companyId);
  }

  @Get(':id')
  get(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.service.get(id, companyId, user);
  }

  /** La minuta para leer: todo el que ve la reunión. Grabar, corregir y aprobar van en `/grabaciones-reuniones`. */
  @Get(':id/minuta')
  minuta(@Param('id', ParseIntPipe) id: number, @CurrentCompanyId() companyId: number | null) {
    return this.grabacion.minutaParaLeer(id, companyId);
  }

  /**
   * PDF de la reunión: la minuta completa si se grabó (resumen, temas, acuerdos, anexo con la
   * transcripción); si no, el acta con la minuta escrita a mano y los acuerdos.
   */
  @Get(':id/pdf')
  async actaPdf(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
    @Res() res: Response,
    @Query('asunto') asunto?: string,
  ) {
    // Con `asunto`: solo la parte de esa empresa o proyecto de la minuta (no hay acta a mano por asunto).
    const elAsunto = typeof asunto === 'string' && asunto.trim() ? asunto.trim().slice(0, 80) : null;
    const minuta = await this.grabacion.pdf(id, companyId, elAsunto);
    if (!minuta && elAsunto) throw new NotFoundException('Ese asunto no está en la minuta.');
    if (minuta) {
      res.header('Content-Type', 'application/pdf');
      res.header('Content-Disposition', `attachment; filename="${minuta.nombre}"`);
      res.send(minuta.pdf);
      return;
    }
    const reunion = await this.service.get(id, companyId);
    const { texto } = await this.grabacion.transcripcion(id, companyId).catch(() => ({ texto: '' }));
    const pdf = await generarActaPdf({ ...reunion, transcripcion: texto || null });
    res.header('Content-Type', 'application/pdf');
    res.header('Content-Disposition', `attachment; filename="${nombreArchivoActa(reunion)}"`);
    res.send(pdf);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      titulo?: string;
      fecha?: string;
      horaInicio?: string;
      agenda?: string;
      notas?: string;
      facilitadorId?: number | null;
      estado?: MeetingStatus;
      deQueEs?: { destino?: string; id?: number | null };
      avisar?: boolean;
    },
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.update(id, body ?? {}, companyId, Number(user?.id) || null);
  }

  /** Cierra la junta y guarda la minuta. */
  @Post(':id/cerrar')
  close(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { notas?: string },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.close(id, body ?? {}, companyId);
  }

  /**
   * Propone el acta con IA a partir de la transcripción o las notas. No guarda nada: la
   * web guarda la minuta (`PATCH :id`) y los acuerdos (`POST :id/acuerdos`) que se confirmen.
   * Misma regla de la matriz que cerrar: solo quien conduce.
   */
  @Post(':id/acta-ia')
  proposeMinutes(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { transcripcion?: string },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.actaIa.proponer(id, String(body?.transcripcion ?? ''), companyId);
  }

  @Put(':id/asistencia')
  attendance(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { asistentes: Array<{ userId: number; asistio?: boolean }>; avisar?: boolean },
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.setAttendance(id, body?.asistentes ?? [], companyId, { avisar: body?.avisar === true, actorId: Number(user?.id) || null });
  }

  @Put(':id/invitados')
  invitados(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { invitados?: unknown },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.setInvitados(id, body?.invitados ?? [], companyId);
  }

  // ── Acuerdos, lecciones y riesgos de una reunión ───────────────────────

  @Post(':id/acuerdos')
  addAgreement(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      tipo?: AgreementKind;
      descripcion: string;
      responsableId?: number | null;
      fechaCompromiso?: string | null;
      activityId?: number | null;
      crearActividad?: boolean;
    },
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.addAgreement(id, body, companyId, Number(user?.id) || null);
  }

  /** «Crear actividad» en un acuerdo guardado sin ella. */
  @Post(':id/acuerdos/:agreementId/actividad')
  actividadParaAcuerdo(
    @Param('id', ParseIntPipe) id: number,
    @Param('agreementId', ParseIntPipe) agreementId: number,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.actividadParaAcuerdo(id, agreementId, companyId, Number(user?.id) || null);
  }

  @Patch(':id/acuerdos/:agreementId')
  updateAgreement(
    @Param('id', ParseIntPipe) id: number,
    @Param('agreementId', ParseIntPipe) agreementId: number,
    @Body()
    body: {
      estado?: AgreementStatus;
      descripcion?: string;
      responsableId?: number | null;
      fechaCompromiso?: string | null;
      activityId?: number | null;
    },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.updateAgreement(id, agreementId, body ?? {}, companyId);
  }
}
