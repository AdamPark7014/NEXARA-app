import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { StaffOnlyGuard } from '../common/security/staff-only.guard.js';
import { RbacGuard } from '../common/rbac.guard.js';
import { getClientIpFromRequestMeta } from '../common/security/security.utils.js';
import { FileInterceptor } from '../common/files/interceptores-subida.js';
import { ServicioPortalGuard } from '../servicios/servicio-portal.guard.js';
import type { SesionPortal } from '../servicios/servicios-portal.service.js';
import { LlamadasService, type Actor } from './llamadas.service.js';
import { ResumenClienteService } from './resumen-cliente.service.js';
import { InvitarClienteService } from './invitar-cliente.service.js';

type MulterFile = { originalname: string; mimetype: string; size: number; buffer: Buffer };

/** Personal: llamar, contestar, pasar, sumar, historial y la configuración (dirección). */
@Controller('llamadas')
@UseGuards(AuthGuard('jwt'), StaffOnlyGuard, RbacGuard)
export class LlamadasController {
  constructor(
    private readonly llamadas: LlamadasService,
    private readonly resumen: ResumenClienteService,
    private readonly invitar: InvitarClienteService,
  ) {}

  /** «Invitar cliente»: solo los que puede invitar quien pregunta (cuenta principal). Va antes de `:id`. */
  @Get('clientes-invitables')
  clientesInvitables(@CurrentUser() u: Actor, @CurrentCompanyId() companyId: number | null, @Query('q') q?: string) {
    return this.invitar.invitables(u, requireCompanyId(companyId), q);
  }

  @Post('reuniones/:meetingId/clientes')
  invitarClienteAReunion(
    @CurrentUser() u: Actor,
    @CurrentCompanyId() companyId: number | null,
    @Param('meetingId', ParseIntPipe) meetingId: number,
    @Body() body: { clienteId?: unknown },
  ) {
    return this.invitar.invitarAReunion(u, requireCompanyId(companyId), meetingId, body ?? {});
  }

  @Post(':id/clientes')
  invitarClienteALlamada(
    @CurrentUser() u: Actor,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { clienteId?: unknown },
  ) {
    return this.invitar.invitarALlamada(u, requireCompanyId(companyId), id, body ?? {});
  }

  /** El resumen corto para el cliente: borrador desde la minuta; lo manda quien atendió, ya revisado. */
  @Get(':id/resumen-cliente')
  verResumen(@CurrentUser() u: Actor, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.resumen.ver(u, requireCompanyId(companyId), id);
  }

  @Get('reuniones/:meetingId/resumen-cliente')
  verResumenDeReunion(@CurrentUser() u: Actor, @CurrentCompanyId() companyId: number | null, @Param('meetingId', ParseIntPipe) meetingId: number) {
    return this.resumen.verPorReunion(u, requireCompanyId(companyId), meetingId);
  }

  @Post(':id/resumen-cliente')
  enviarResumen(
    @CurrentUser() u: Actor,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { texto?: unknown; confirmarGuardia?: unknown },
  ) {
    return this.resumen.enviar(u, requireCompanyId(companyId), id, body ?? {});
  }

  @Get('estado')
  estado(@CurrentUser() u: Actor, @CurrentCompanyId() companyId: number | null) {
    return this.llamadas.estado(u, requireCompanyId(companyId));
  }

  @Get('colegas')
  colegas(@CurrentUser() u: Actor, @CurrentCompanyId() companyId: number | null) {
    return this.llamadas.colegas(u, requireCompanyId(companyId));
  }

  @Get('config')
  verConfig(@CurrentUser() u: Actor, @CurrentCompanyId() companyId: number | null) {
    return this.llamadas.verConfig(u, requireCompanyId(companyId));
  }

  @Put('config')
  guardarConfig(@CurrentUser() u: Actor, @CurrentCompanyId() companyId: number | null, @Body() body: unknown) {
    return this.llamadas.guardarConfig(u, requireCompanyId(companyId), body ?? {});
  }

  @Get('cuentas-clave')
  cuentasClave(@CurrentUser() u: Actor, @CurrentCompanyId() companyId: number | null) {
    return this.llamadas.cuentasClave(u, requireCompanyId(companyId));
  }

  @Put('cuentas-clave/:clienteId')
  marcarCuentaClave(
    @CurrentUser() u: Actor,
    @CurrentCompanyId() companyId: number | null,
    @Param('clienteId', ParseIntPipe) clienteId: number,
    @Body() body: { clave?: unknown },
  ) {
    return this.llamadas.marcarCuentaClave(u, requireCompanyId(companyId), clienteId, body?.clave);
  }

  @Get('activas')
  activas(@CurrentUser() u: Actor, @CurrentCompanyId() companyId: number | null) {
    return this.llamadas.activas(u, requireCompanyId(companyId));
  }

  @Get('historial')
  historial(@CurrentUser() u: Actor, @CurrentCompanyId() companyId: number | null, @Query('antesDe') antesDe?: string) {
    return this.llamadas.historial(u, requireCompanyId(companyId), Number(antesDe) || undefined);
  }

  @Post()
  llamar(@CurrentUser() u: Actor, @CurrentCompanyId() companyId: number | null, @Body() body: { userIds?: unknown; video?: unknown }) {
    return this.llamadas.llamar(u, requireCompanyId(companyId), body ?? {});
  }

  @Post('reuniones/:meetingId/videollamada')
  videollamada(
    @CurrentUser() u: Actor,
    @CurrentCompanyId() companyId: number | null,
    @Param('meetingId', ParseIntPipe) meetingId: number,
    @Body() body: { activa?: unknown },
  ) {
    return this.llamadas.videollamadaReunion(u, requireCompanyId(companyId), meetingId, body?.activa !== false);
  }

  @Post('reuniones/:meetingId/entrar')
  entrarReunion(@CurrentUser() u: Actor, @CurrentCompanyId() companyId: number | null, @Param('meetingId', ParseIntPipe) meetingId: number) {
    return this.llamadas.entrarReunion(u, requireCompanyId(companyId), meetingId);
  }

  /** «Timbrarle otra vez» a un convocado que no ha entrado. */
  @Post('reuniones/:meetingId/timbrar')
  timbrar(
    @CurrentUser() u: Actor,
    @CurrentCompanyId() companyId: number | null,
    @Param('meetingId', ParseIntPipe) meetingId: number,
    @Body() body: { userId?: unknown },
  ) {
    return this.llamadas.timbrar(u, requireCompanyId(companyId), meetingId, body ?? {});
  }

  @Post(':id/contestar')
  contestar(@CurrentUser() u: Actor, @Param('id', ParseIntPipe) id: number) {
    return this.llamadas.contestar(u, id);
  }

  @Post(':id/rechazar')
  rechazar(@CurrentUser() u: Actor, @Param('id', ParseIntPipe) id: number) {
    return this.llamadas.rechazar(u, id);
  }

  @Post(':id/colgar')
  colgar(@CurrentUser() u: Actor, @Param('id', ParseIntPipe) id: number) {
    return this.llamadas.colgar(u, id);
  }

  /** Agregar persona. */
  @Post(':id/sumar')
  sumar(
    @CurrentUser() u: Actor,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { userId?: unknown; nota?: unknown },
  ) {
    return this.llamadas.sumar(u, requireCompanyId(companyId), id, { userId: body?.userId, nota: body?.nota });
  }

  /** Pasar la llamada: `modo` «presentar» (te quedas hasta colgar) o «directo» (sales cuando contesta). */
  @Post(':id/pasar')
  pasar(
    @CurrentUser() u: Actor,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { userId?: unknown; modo?: unknown; nota?: unknown },
  ) {
    const modo = body?.modo === 'directo' ? 'directo' : 'presentar';
    return this.llamadas.sumar(u, requireCompanyId(companyId), id, { userId: body?.userId, modo, nota: body?.nota });
  }

  @Get(':id/pase')
  pase(@CurrentUser() u: Actor, @Param('id', ParseIntPipe) id: number) {
    return this.llamadas.pase(u, id);
  }

  /** Una parte de audio de la llamada (mezcla de todos), para la minuta. */
  @Post(':id/grabacion/partes')
  @UseInterceptors(FileInterceptor('audio', { limits: { fileSize: 25 * 1024 * 1024 } }))
  grabacionParte(
    @CurrentUser() u: Actor,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
    @UploadedFile() file?: MulterFile,
  ) {
    return this.llamadas.grabacionParte(u, requireCompanyId(companyId), id, body ?? {}, file);
  }

  @Get(':id/grabacion')
  grabacionEstado(
    @CurrentUser() u: Actor,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Query('notasDesde') notasDesde?: string,
  ) {
    return this.llamadas.grabacionEstado(u, requireCompanyId(companyId), id, Number(notasDesde) || 0);
  }

  @Post(':id/invitados/:pid')
  admitir(
    @CurrentUser() u: Actor,
    @Param('id', ParseIntPipe) id: number,
    @Param('pid', ParseIntPipe) pid: number,
    @Body() body: { pasa?: unknown },
  ) {
    return this.llamadas.admitir(u, id, pid, body?.pasa !== false);
  }
}

/** Portal del cliente: «Llamar a NEXARA». Contesta la IA y lo pasa al área. */
@Controller('servicios/portal/llamadas')
@UseGuards(ServicioPortalGuard)
export class LlamadasPortalController {
  constructor(
    private readonly llamadas: LlamadasService,
    private readonly invitar: InvitarClienteService,
  ) {}

  /** Si el portal muestra el botón, y las videollamadas de hoy a las que está invitado. Va antes de `:id`. */
  @Get('estado')
  async estadoPortal(@Req() req: { servicioPortal: SesionPortal }) {
    const [estado, invitaciones] = await Promise.all([
      this.llamadas.estadoPortal(req.servicioPortal),
      this.invitar.invitacionesPortal(req.servicioPortal),
    ]);
    return { ...estado, invitaciones };
  }

  /** «Entrar a la videollamada» desde el portal: pasa directo y recibe lo mismo que un invitado con link. */
  @Post('invitaciones/:codigo/entrar')
  entrarInvitacion(@Req() req: { servicioPortal: SesionPortal }, @Param('codigo') codigo: string) {
    return this.invitar.entrarDesdePortal(req.servicioPortal, codigo);
  }

  @Post()
  iniciar(@Req() req: { servicioPortal: SesionPortal }) {
    return this.llamadas.iniciarCliente(req.servicioPortal);
  }

  @Get(':id')
  estado(@Req() req: { servicioPortal: SesionPortal }, @Param('id', ParseIntPipe) id: number) {
    return this.llamadas.estadoCliente(req.servicioPortal, id);
  }

  /** Lo que dijo: `texto`, o el audio en el campo `audio` (se transcribe en nuestro servidor). */
  @Post(':id/turno')
  @UseInterceptors(FileInterceptor('audio', { limits: { fileSize: 4 * 1024 * 1024 } }))
  turno(
    @Req() req: { servicioPortal: SesionPortal },
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { texto?: unknown },
    @UploadedFile() audio?: MulterFile,
  ) {
    if (audio && !/^audio\//.test(audio.mimetype)) throw new BadRequestException('Manda audio o texto.');
    return this.llamadas.turnoCliente(req.servicioPortal, id, body ?? {}, audio);
  }

  @Post(':id/carril')
  carril(@Req() req: { servicioPortal: SesionPortal }, @Param('id', ParseIntPipe) id: number, @Body() body: { carril?: unknown }) {
    return this.llamadas.carrilCliente(req.servicioPortal, id, body?.carril);
  }

  @Post(':id/colgar')
  colgar(@Req() req: { servicioPortal: SesionPortal }, @Param('id', ParseIntPipe) id: number) {
    return this.llamadas.colgarCliente(req.servicioPortal, id);
  }
}

/** Ventana corta por IP para los de fuera: entrar a una sala no se puede intentar sin freno. */
const ENTRADAS = new Map<string, number[]>();
const VENTANA_MS = 10 * 60_000;
const MAX_ENTRADAS = 10;

function frenar(ip: string) {
  const ahora = Date.now();
  const lista = (ENTRADAS.get(ip) ?? []).filter((t) => ahora - t < VENTANA_MS);
  if (lista.length >= MAX_ENTRADAS) {
    throw new HttpException('Demasiados intentos: espera unos minutos.', HttpStatus.TOO_MANY_REQUESTS);
  }
  lista.push(ahora);
  ENTRADAS.set(ip, lista);
  if (ENTRADAS.size > 5000) ENTRADAS.clear();
}

/**
 * Invitados de fuera con el link de la reunión (`/sala/K7P-42Q`). Sin sesión: el código vale solo el día de la
 * reunión, el invitado espera hasta que alguien de dentro lo deja pasar, y solo entonces recibe su pase.
 */
@Controller('sala')
export class SalaInvitadosController {
  constructor(private readonly llamadas: LlamadasService) {}

  @Get(':codigo')
  ver(@Param('codigo') codigo: string) {
    return this.llamadas.salaPublica(codigo);
  }

  @Post(':codigo/entrar')
  entrar(@Req() req: Request, @Param('codigo') codigo: string, @Body() body: { nombre?: unknown; empresa?: unknown }) {
    frenar(getClientIpFromRequestMeta(undefined, req.ip) || 'sin-ip');
    return this.llamadas.entrarInvitado(codigo, body ?? {});
  }

  @Get(':codigo/estado')
  estado(@Param('codigo') codigo: string, @Query('p') p: string, @Query('k') k: string) {
    return this.llamadas.estadoInvitado(codigo, Number(p) || 0, k ?? '');
  }

  @Post(':codigo/salir')
  salir(@Param('codigo') codigo: string, @Body() body: { p?: unknown; k?: unknown }) {
    return this.llamadas.salirInvitado(codigo, Number(body?.p) || 0, String(body?.k ?? ''));
  }
}
