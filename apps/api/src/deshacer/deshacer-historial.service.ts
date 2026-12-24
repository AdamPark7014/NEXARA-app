/**
 * «Deshacer un cambio desde el Historial» (`POST /api/expediente/:tipo/:id/entradas/:entradaId/deshacer`), tras el
 * interruptor `piloto.historial_deshacer`. Las reglas viven en `deshacer-historial-reglas.ts`; los caminos de edición de
 * cada tipo, en `deshacer-historial-tipos.ts`; el hilo que une la edición con la entrada nueva, en
 * `common/expediente/deshacer-contexto.ts`.
 *
 * Qué hace, en orden (cada paso corta con su error antes de escribir nada):
 *   1. Interruptor: apagado → 404 sin leer nada; observar → revisa todo y contesta 409 sin escribir; activo → hace.
 *   2. Tipo de la lista blanca; el Historial tiene que estar guardando (si no, el cambio deshecho no dejaría rastro).
 *   3. Quien pregunta ve el registro (otra empresa o no visible → 404) y hoy podría editarlo (matriz de URL del rol y
 *      permisos de la ruta de edición; lo demás lo vuelve a decidir el servicio de edición).
 *   4. Con un candado de la base por registro (dos toques a la vez se turnan): se lee el Historial de ese lado, se
 *      busca la entrada, que sea un «cambio» (f), que no esté ya deshecha (d: contesta lo mismo y no escribe), que sus
 *      campos sean de la lista blanca (a), que quien pregunta esté dentro de la regla del «Deshacer» (c) y que el valor
 *      actual de cada campo siga siendo el «después» de la entrada (b: 409 con el nombre de quien lo cambió). Antes de
 *      escribir, el tipo revisa lo que su edición va a rechazar y que la persona no puede atender desde el Historial
 *      (422 `DESHACER_CAMBIO_DE_DIA`: una actividad que se movió a otro día; el inicio de antes no está en el Historial).
 *   5. La edición pasa por el servicio del tipo (el mismo de la pantalla), con el contexto de «estoy deshaciendo la
 *      entrada N»: el expediente anota ese cambio con su vínculo y el motivo. Se espera esa anotación y se comprueba que
 *      el registro quedó como estaba.
 *
 * Funciona igual con el Historial en `audit_logs` y en su tabla (`piloto.historial_tabla` apagado, observar o activo):
 * `ExpedienteService.historial` ya lee del lado que toca y devuelve los ids que ve la gente.
 */
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { PrismaService } from '../prisma/prisma.service.js';
import { isCeoEquivalentEmail, isDeveloperSuperAdminEmail } from '../common/platform-accounts.js';
import { leerModoPiloto } from '../common/piloto/interruptor-piloto.js';
import { normalizarTipo, TIPOS_REGISTRO, type ClaveTipo } from '../common/registros/tipos-registro.js';
import { CLAVE_EXPEDIENTE, ExpedienteService } from '../common/expediente/expediente.service.js';
import type { UsuarioDeSesion } from '../common/expediente/acceso-registro.js';
import type { EntradaExpediente } from '../common/expediente/expediente.js';
import { correrDeshaciendo, crearContextoDeshacer, esperarAnotacion } from '../common/expediente/deshacer-contexto.js';
import {
  MENSAJE_PLAZO_VENCIDO,
  MENSAJE_SIN_PERMISO,
  decidirDeshacer,
  type ActorDeshacer,
  type PersonaOrganigrama,
} from './deshacer-reglas.js';
import {
  CLAVE_HISTORIAL_DESHACER,
  MENSAJE_CLASE,
  MENSAJE_EN_OBSERVAR,
  MENSAJE_HISTORIAL_APAGADO,
  MENSAJE_NO_DISPONIBLE,
  MENSAJE_SIN_PERMISO_EDITAR,
  MENSAJE_TIPO,
  camposQueYaCambiaron,
  camposSinDevolver,
  entradaQueLaDeshizo,
  esTipoDeshacible,
  evaluarCamposDeEntrada,
  mensajeIncompleto,
  mensajeYaCambio,
  puedeEditarPorGuardas,
  quienCambioDespues,
  type TipoDeshacible,
} from './deshacer-historial-reglas.js';
import { llevaElProyectoConId } from '../projects/edita-el-proyecto.guard.js';
import { DESHACEDORES, exigirActor, type ActorDeEdicion, type Deshacedor } from './deshacer-historial-tipos.js';

/** Cuánto se espera a que el expediente anote la entrada nueva (algunos servicios anotan sin esperar, después de contestar). */
export const ESPERA_ANOTACION_MS = 5_000;
/** Cuántas entradas del Historial se leen para buscar la entrada y sus vínculos (el máximo que da la lista). */
const LIMITE_HISTORIAL = 500;

export type RespuestaDeshacerEntrada = {
  ok: true;
  /** La entrada que se deshizo (el id que se ve en el Historial). */
  entradaId: number;
  /** `true`: ya estaba deshecha; no se escribió nada y `deshechaPorId` es la entrada que la deshizo. */
  yaDeshecha: boolean;
  /** La entrada nueva del Historial que dice que se deshizo. `null` si el Historial no alcanzó a guardarla. */
  deshechaPorId: number | null;
  /** Los campos que se devolvieron a su valor anterior (sus nombres técnicos; el Historial trae las etiquetas). */
  campos: string[];
  /** `a_tiempo`: lo deshizo su autor dentro del plazo. `superior`: lo deshizo un superior o dirección. `null`: ya estaba deshecha. */
  como: 'a_tiempo' | 'superior' | null;
};

export type PeticionDeshacerEntrada = {
  tipo: string;
  registroId: number;
  entradaId: number;
  motivo?: string | null;
  user: ActorDeEdicion & UsuarioDeSesion;
  companyId: number;
  ahora?: Date;
};

@Injectable()
export class DeshacerHistorialService {
  private readonly logger = new Logger('DeshacerHistorial');
  /** Cuánto se espera la anotación del expediente. Es un campo (y no la constante a pelo) solo para que las pruebas lo acorten. */
  esperaAnotacionMs = ESPERA_ANOTACION_MS;

  constructor(
    private readonly prisma: PrismaService,
    private readonly expediente: ExpedienteService,
    private readonly modulos: ModuleRef,
  ) {}

  async deshacer(p: PeticionDeshacerEntrada): Promise<RespuestaDeshacerEntrada> {
    // 1. El interruptor manda sobre todo: apagado no lee ni toca nada.
    const modo = await leerModoPiloto(this.prisma as never, CLAVE_HISTORIAL_DESHACER, 'apagado');
    if (modo === 'apagado') throw new NotFoundException(MENSAJE_NO_DISPONIBLE);

    // 2. Tipo de la lista blanca, y un Historial que esté guardando.
    const tipo = normalizarTipo(p.tipo);
    if (!tipo) throw new BadRequestException('Ese tipo de registro no tiene expediente.');
    if (!esTipoDeshacible(tipo)) throw new UnprocessableEntityException(MENSAJE_TIPO);
    const deshacedor = DESHACEDORES[tipo];
    const actor = exigirActor(p.user);
    if (process.env['EXPEDIENTE'] === '0' || (await leerModoPiloto(this.prisma as never, CLAVE_EXPEDIENTE, 'activo')) !== 'activo') {
      throw new ConflictException({ message: MENSAJE_HISTORIAL_APAGADO, code: 'HISTORIAL_APAGADO' });
    }

    // 3. Quien pregunta ve el registro (si no, 404 como en el Historial) y hoy podría editarlo.
    const acceso = await this.expediente.acceso(tipo, p.registroId, p.user, p.companyId);
    if (!acceso.ver) {
      if (acceso.motivo === 'lista-roja') throw new ForbiddenException('El historial de dinero, nómina y personas es solo para administradores.');
      if (acceso.motivo === 'sin-precios') throw new ForbiddenException('Este historial lleva montos y tu perfil no tiene «Ver precios».');
      throw new NotFoundException('No encontramos ese registro.');
    }
    const { guardas } = deshacedor;
    // Quien lleva el proyecto lo edita sin administrar actividades (`EditaElProyectoGuard`): también deshace su cambio.
    const puede =
      puedeEditarPorGuardas(p.user, guardas, p.registroId) ||
      (guardas.oLoLleva === true &&
        puedeEditarPorGuardas(p.user, { ...guardas, permissions: [] }, p.registroId) &&
        (await llevaElProyectoConId(this.prisma, actor, p.registroId)));
    if (!puede) throw new ForbiddenException(MENSAJE_SIN_PERMISO_EDITAR);

    // 4 y 5. Lo demás, de uno en uno por registro: dos toques a la vez se turnan y el segundo ya ve la entrada del primero.
    // En observar no se escribe nada, así que no hace falta el candado.
    const cliente = this.prisma as unknown as { $transaction?: (fn: (tx: any) => Promise<unknown>, opciones: object) => Promise<unknown> };
    if (modo === 'activo' && typeof cliente.$transaction === 'function') {
      const candado = `exp-deshacer:${p.companyId}:${tipo}:${p.registroId}`;
      return (await cliente.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${candado}))`;
          return this.hacer(modo, tipo, deshacedor, actor, p);
        },
        { maxWait: 5_000, timeout: 30_000 },
      )) as RespuestaDeshacerEntrada;
    }
    return this.hacer(modo, tipo, deshacedor, actor, p);
  }

  private async hacer(
    modo: 'observar' | 'activo',
    tipo: TipoDeshacible & ClaveTipo,
    deshacedor: Deshacedor,
    actor: ActorDeEdicion,
    p: PeticionDeshacerEntrada,
  ): Promise<RespuestaDeshacerEntrada> {
    const ahora = p.ahora ?? new Date();
    const { entradas } = await this.expediente.historial(tipo, p.registroId, p.companyId, LIMITE_HISTORIAL);
    const entrada = entradas.find((e) => e.id === p.entradaId);
    if (!entrada) throw new NotFoundException('No encontramos esa entrada del historial.');

    // (f) solo los cambios.
    if (entrada.clase !== 'cambio') throw new UnprocessableEntityException(MENSAJE_CLASE);

    // (d) ya deshecha: la misma respuesta, sin escribir. (Una deshecha que alguien volvió a poner en pie, (e), ya no cuenta.)
    const yaPor = entradaQueLaDeshizo(entradas, entrada.id);
    if (yaPor !== null) {
      return { ok: true, entradaId: entrada.id, yaDeshecha: true, deshechaPorId: yaPor, campos: entrada.campos.map((c) => c.campo), como: null };
    }

    // (a) lista blanca de campos.
    const evaluacion = evaluarCamposDeEntrada(tipo, entrada);
    if (!evaluacion.ok) throw new UnprocessableEntityException({ message: evaluacion.mensaje, code: evaluacion.codigo });
    const campos = evaluacion.campos;

    // (c) el propio autor dentro de su plazo; su superior o dirección, después. Entrada sin autor (regla, IA, sistema): solo dirección.
    const como = await this.decidirQuien(actor, entrada, ahora);

    // (b) el valor de hoy sigue siendo el «después» de la entrada.
    const hoy = await deshacedor.leerActual(this.prisma, p.registroId, p.companyId);
    if (!hoy) throw new NotFoundException('No encontramos ese registro.');
    const cambiados = camposQueYaCambiaron(hoy.valores, campos);
    if (cambiados.length > 0) {
      const quien = quienCambioDespues(entradas, entrada, cambiados[0]!);
      throw new ConflictException({ message: mensajeYaCambio(quien), code: 'YA_CAMBIO_DESPUES' });
    }

    // Lo que se devolvería. Antes de escribir (y también en observar), el tipo revisa lo que su edición va a rechazar y que la
    // persona no puede atender desde aquí (la actividad movida a otro día: el Historial no guarda su hora de inicio).
    const valores = Object.fromEntries(campos.map((c) => [c.campo, c.antes]));
    const obstaculo = deshacedor.obstaculo?.(hoy, valores) ?? null;
    if (obstaculo) throw new UnprocessableEntityException({ message: obstaculo.mensaje, code: obstaculo.codigo });

    if (modo === 'observar') {
      this.logger.log(`observar: ${tipo} ${p.registroId} entrada ${entrada.id} devolvería ${campos.map((c) => c.campo).join(', ')} (${como}); no se escribió nada`);
      throw new ConflictException({ message: MENSAJE_EN_OBSERVAR, code: 'DESHACER_EN_OBSERVAR' });
    }

    // La edición por el camino de la pantalla, con el contexto de «estoy deshaciendo la entrada N».
    const contexto = crearContextoDeshacer({ tipo, registroId: p.registroId, revierteId: entrada.id, motivo: p.motivo ?? null });
    await correrDeshaciendo(contexto, () =>
      deshacedor.aplicar(this.modulos, { id: p.registroId, companyId: p.companyId, actor, valores, version: hoy.version }),
    );
    const anotacion = await esperarAnotacion(contexto, this.esperaAnotacionMs);

    // El registro tiene que haber quedado como estaba (el servicio pudo ignorar o acomodar un campo: por ejemplo, la fecha de
    // entrega de una actividad con periodo la calcula el periodo, y si el cálculo no da la de antes se dice cuál).
    const despues = await deshacedor.leerActual(this.prisma, p.registroId, p.companyId);
    const sinDevolver = despues ? camposSinDevolver(despues.valores, campos) : [];
    if (sinDevolver.length > 0) {
      const etiquetas = sinDevolver.map((c) => TIPOS_REGISTRO[tipo].campos[c]?.etiqueta ?? c);
      throw new ConflictException({ message: mensajeIncompleto(etiquetas), code: 'DESHACER_INCOMPLETO' });
    }
    if (!anotacion || !anotacion.entradaId) {
      this.logger.warn(`${tipo} ${p.registroId}: se devolvió la entrada ${entrada.id} pero el Historial no confirmó la entrada nueva`);
    }
    this.logger.log(`Deshacer historial ${tipo} ${p.registroId} entrada ${entrada.id} por ${actor.id} (${como})`);
    return {
      ok: true,
      entradaId: entrada.id,
      yaDeshecha: false,
      deshechaPorId: anotacion?.entradaId ?? null,
      campos: campos.map((c) => c.campo),
      como,
    };
  }

  /** La regla del «Deshacer» de 5 s (`decidirDeshacer`) aplicada al autor de la entrada. */
  private async decidirQuien(actor: ActorDeEdicion, entrada: EntradaExpediente, ahora: Date): Promise<'a_tiempo' | 'superior'> {
    const yo: ActorDeshacer = {
      id: Number(actor.id),
      autoridadMaxima:
        Boolean(actor.isSuperAdmin || actor.superadmin) || isCeoEquivalentEmail(actor.email) || isDeveloperSuperAdminEmail(actor.email),
    };
    const personas: PersonaOrganigrama[] = await this.prisma.user.findMany({ select: { id: true, managerId: true } });
    const decision = decidirDeshacer({ actor: yo, autorId: entrada.autor?.id ?? 0, hechoEn: new Date(entrada.at), ahora, personas });
    if (decision.ok) return decision.como;
    // 410, igual que el «Deshacer» de 5 s: ya pasó el plazo de quien lo hizo.
    if (decision.motivo === 'plazo_vencido') {
      throw new GoneException({ message: MENSAJE_PLAZO_VENCIDO, code: 'PLAZO_VENCIDO' });
    }
    throw new ForbiddenException(MENSAJE_SIN_PERMISO);
  }
}
