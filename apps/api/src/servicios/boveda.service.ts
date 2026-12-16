import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service.js';
import { EmailService } from '../common/email/email.service.js';
import { correoNexara, dato, parrafo, titulo } from '../common/email/correo-nexara.js';
import { ClaudeService } from '../ai/claude/claude.service.js';
import { cifrarContrasena, descifrarContrasena, leerLlaveBoveda } from '../credential-vault/credential-vault-crypto.js';
import type { Actor } from '../common/visibilidad/visibilidad.js';
import { correoValido, nivelServicio, type UsuarioServicio } from './servicios-reglas.js';
import {
  VIGENCIA_CODIGO_MS,
  VIGENCIA_RESTABLECER_MS,
  aadSecreto,
  abreBovedaDe,
  contrasenaBovedaValida,
  correoEnmascarado,
  emitirFichaBoveda,
  fichaBovedaValida,
  generarCodigo,
  generarContrasenaBoveda,
  generarRef,
  generarTokenEnlace,
  hashCorto,
  portalAlcanza,
  portalPuedeActivar,
  secretoEquipoValido,
  sujetoNexara,
  sujetoPortal,
  type AlcancePortal,
  type QuienTipo,
} from './boveda-reglas.js';

export type UsuarioBoveda = UsuarioServicio & Actor & { id: number };
export type SesionBoveda = AlcancePortal & { companyId: number };

type Quien = { tipo: QuienTipo; id: number | null; nombre: string };

const MAX_FALLOS = 5;
const BLOQUEO_MS = 15 * 60_000;

const texto = (v: unknown, max: number): string | null => {
  const s = String(v ?? '').trim();
  return s ? s.slice(0, max) : null;
};

const ESQUEMA_ALTA = {
  type: 'object',
  additionalProperties: false,
  required: ['sucursales'],
  properties: {
    sucursales: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['nombre', 'clave', 'ciudad', 'estado', 'direccion', 'contactoNombre', 'contactoTelefono', 'correo', 'equipos'],
        properties: {
          nombre: { type: 'string' },
          clave: { type: 'string' },
          ciudad: { type: 'string' },
          estado: { type: 'string' },
          direccion: { type: 'string' },
          contactoNombre: { type: 'string' },
          contactoTelefono: { type: 'string' },
          correo: { type: 'string' },
          equipos: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['etiqueta', 'usuario', 'contrasena'],
              properties: { etiqueta: { type: 'string' }, usuario: { type: 'string' }, contrasena: { type: 'string' } },
            },
          },
        },
      },
    },
  },
};

const PROMPT_ALTA = `Ordenas la lista de sucursales que un cliente de NEXARA (seguridad electrónica, soporte de campo) mandó por Excel, correo o texto.
Devuelve una fila por sucursal con: nombre, clave (número o código que usa el cliente, «» si no viene), ciudad, estado, direccion, contactoNombre, contactoTelefono, correo (el del encargado o de la sucursal; «» si no viene) y equipos (DVR, NVR, wifi, control de acceso, PC… con su usuario y contraseña SOLO si vienen escritos en la lista; si no, «»).
Reglas: no inventes ningún dato; lo que no viene va como «». No repitas sucursales. Copia las contraseñas tal cual vienen, sin corregirlas.`;

export type FilaAlta = {
  nombre: string;
  clave: string;
  ciudad: string;
  estado: string;
  direccion: string;
  contactoNombre: string;
  contactoTelefono: string;
  correo: string;
  equipos: Array<{ etiqueta: string; usuario: string; contrasena: string }>;
  avisos?: string[];
};

/**
 * Caja fuerte de los clientes de servicio. Guarda CIFRADAS las contraseñas del portal (cliente y cada sucursal) y
 * las de sus equipos; la sucursal ve lo suyo, el cliente todo lo suyo y Nexara todo. Ver una contraseña pide abrir
 * la caja (5 minutos): en Nexara, la contraseña de la persona y un código a su correo; en el portal, la contraseña
 * de administración del cliente o la de la sucursal. Todo queda en la bitácora, que el cliente también ve.
 */
@Injectable()
export class BovedaService {
  private readonly log = new Logger(BovedaService.name);
  private readonly fallos = new Map<string, { n: number; hasta: number }>();
  private readonly codigos = new Map<number, { hash: string; vence: number; intentos: number }>();

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly email?: EmailService,
    @Optional() private readonly claude?: ClaudeService,
  ) {}

  // ── Cifrado ────────────────────────────────────────────────────────────────

  private llave(): Buffer {
    const llave = leerLlaveBoveda(process.env['VAULT_ENCRYPTION_KEY']);
    if (!llave) throw new ServiceUnavailableException('La caja fuerte no está configurada en el servidor (falta la llave).');
    return llave;
  }

  private secretoFirma(): string {
    const s = process.env['JWT_SECRET'];
    if (!s) throw new ServiceUnavailableException('Falta el secreto del servidor.');
    return s;
  }

  private cifrar(companyId: number, clienteId: number, ref: string, plano: string): string {
    return cifrarContrasena(plano, this.llave(), aadSecreto(companyId, clienteId, ref));
  }

  private descifrar(fila: { companyId: number; clienteId: number; ref: string; cifrado: string }): string {
    const plano = descifrarContrasena(fila.cifrado, this.llave(), aadSecreto(fila.companyId, fila.clienteId, fila.ref));
    if (plano == null) throw new ServiceUnavailableException('No se pudo leer esa contraseña (llave distinta o dato alterado).');
    return plano;
  }

  // ── Intentos ───────────────────────────────────────────────────────────────

  private bloqueado(clave: string): boolean {
    const f = this.fallos.get(clave);
    return Boolean(f && f.n >= MAX_FALLOS && f.hasta > Date.now());
  }

  private fallo(clave: string) {
    const f = this.fallos.get(clave);
    const n = f && f.hasta > Date.now() ? f.n + 1 : 1;
    this.fallos.set(clave, { n, hasta: Date.now() + BLOQUEO_MS });
  }

  // ── Bitácora ───────────────────────────────────────────────────────────────

  private async evento(
    companyId: number,
    clienteId: number,
    accion: string,
    quien: Quien,
    extra: { sucursalId?: number | null; secretoId?: number | null; detalle?: string | null } = {},
  ) {
    await this.prisma.servicioBovedaEvento
      .create({
        data: {
          companyId,
          clienteId,
          accion,
          quienTipo: quien.tipo,
          quienId: quien.id,
          quienNombre: quien.nombre.slice(0, 160),
          sucursalId: extra.sucursalId ?? null,
          secretoId: extra.secretoId ?? null,
          detalle: extra.detalle ? extra.detalle.slice(0, 400) : null,
        },
      })
      .catch((e) => this.log.error(`Bitácora de caja fuerte: ${(e as Error).message}`));
  }

  async bitacora(companyId: number, clienteId: number, sucursalId?: number | null) {
    const filas = await this.prisma.servicioBovedaEvento.findMany({
      where: { companyId, clienteId, ...(sucursalId ? { sucursalId } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 80,
    });
    return filas.map((f) => ({
      id: f.id,
      accion: f.accion,
      quien: { tipo: f.quienTipo, nombre: f.quienNombre },
      sucursalId: f.sucursalId,
      detalle: f.detalle,
      cuando: f.createdAt,
    }));
  }

  // ── Guardar ────────────────────────────────────────────────────────────────

  /**
   * Guarda (o reemplaza) la contraseña del portal de un cliente o de una sucursal. La usan también el alta de
   * accesos de Servicios y el portal, para que Nexara siga viendo la vigente aunque la cambie el cliente.
   */
  async guardarPortal(
    companyId: number,
    clienteId: number,
    sucursalId: number | null,
    correo: string,
    plano: string,
    quien: Quien,
  ): Promise<number> {
    const previo = await this.prisma.servicioSecreto.findFirst({ where: { clienteId, sucursalId, tipo: 'PORTAL' } });
    const ref = previo?.ref ?? generarRef();
    const cifrado = this.cifrar(companyId, clienteId, ref, plano);
    const datos = {
      etiqueta: sucursalId ? 'Acceso de la sucursal' : 'Acceso del cliente',
      usuario: correo,
      cifrado,
      cambiadoPor: quien.tipo,
      cambiadoPorNombre: quien.nombre.slice(0, 160),
      cambiadoEn: new Date(),
    };
    const fila = previo
      ? await this.prisma.servicioSecreto.update({ where: { id: previo.id }, data: datos })
      : await this.prisma.servicioSecreto.create({ data: { companyId, clienteId, sucursalId, tipo: 'PORTAL', ref, ...datos } });
    return fila.id;
  }

  /** Igual que `guardarPortal`, pero sin lanzar: el alta de un acceso no se cae si falta la llave. */
  async guardarPortalSinFallar(...args: Parameters<BovedaService['guardarPortal']>): Promise<boolean> {
    try {
      await this.guardarPortal(...args);
      await this.evento(args[0], args[1], 'CAMBIAR', args[5], { sucursalId: args[2], detalle: 'Contraseña de acceso al portal' });
      return true;
    } catch (e) {
      this.log.warn(`No se guardó en la caja fuerte el acceso del cliente ${args[1]}: ${(e as Error).message}`);
      return false;
    }
  }

  /** Al quitar un acceso, su copia en la caja se borra: no queda una contraseña que ya no abre nada. */
  async olvidarPortal(companyId: number, clienteId: number, sucursalId: number | null) {
    const n = await this.prisma.servicioSecreto
      .deleteMany({ where: { companyId, clienteId, sucursalId, tipo: 'PORTAL' } })
      .catch(() => ({ count: 0 }));
    if (n.count) await this.evento(companyId, clienteId, 'BORRAR', { tipo: 'SISTEMA', id: null, nombre: 'Nexara' }, { sucursalId, detalle: 'Se quitó el acceso al portal' });
  }

  // ── Vista (sin contraseñas) ────────────────────────────────────────────────

  private async armarVista(companyId: number, clienteId: number, soloSucursal: number | null) {
    const c = await this.prisma.servicioCliente.findFirst({
      where: { id: clienteId, companyId },
      include: {
        sucursales: { where: soloSucursal ? { id: soloSucursal } : {}, orderBy: [{ activa: 'desc' }, { nombre: 'asc' }] },
        secretos: { where: soloSucursal ? { sucursalId: soloSucursal } : {}, orderBy: [{ tipo: 'desc' }, { etiqueta: 'asc' }] },
      },
    });
    if (!c) throw new NotFoundException('Cliente de servicio no encontrado');
    const pub = (s: (typeof c.secretos)[number]) => ({
      id: s.id,
      tipo: s.tipo,
      etiqueta: s.etiqueta,
      usuario: s.usuario,
      nota: s.nota,
      cambiadoPor: s.cambiadoPor,
      cambiadoPorNombre: s.cambiadoPorNombre,
      cambiadoEn: s.cambiadoEn,
    });
    const de = (sucursalId: number | null) => c.secretos.filter((s) => s.sucursalId === sucursalId).map(pub);
    return {
      cliente: {
        id: c.id,
        nombre: c.nombre,
        prefijo: c.prefijo,
        encargadoId: c.encargadoId,
        acceso: { correo: c.portalCorreo, activo: Boolean(c.portalHash && c.portalActivo), encendido: c.portalActivo, ultimoAcceso: c.portalUltimoAcceso },
        cajaConfigurada: Boolean(c.bovedaHash),
        secretos: soloSucursal ? [] : de(null),
      },
      sucursales: c.sucursales.map((s) => ({
        id: s.id,
        clave: s.clave,
        nombre: s.nombre,
        ciudad: s.ciudad,
        activa: s.activa,
        acceso: { correo: s.portalCorreo, activo: Boolean(s.portalHash && s.portalActivo && s.activa), encendido: s.portalActivo, ultimoAcceso: s.portalUltimoAcceso },
        secretos: de(s.id),
      })),
    };
  }

  // ════════════════════════════════════════════════════════════════════════════
  //  Nexara
  // ════════════════════════════════════════════════════════════════════════════

  private empresa(companyId: number | null): number {
    if (!companyId) throw new BadRequestException('Empresa requerida');
    return companyId;
  }

  private async quienNexara(user: UsuarioBoveda): Promise<Quien> {
    const u = await this.prisma.user.findUnique({ where: { id: user.id }, select: { nombre: true } });
    return { tipo: 'NEXARA', id: user.id, nombre: u?.nombre ?? 'Nexara' };
  }

  private async clienteNexara(user: UsuarioBoveda, companyId: number, clienteId: number) {
    const c = await this.prisma.servicioCliente.findFirst({ where: { id: clienteId, companyId } });
    if (!c) throw new NotFoundException('Cliente de servicio no encontrado');
    // Ve la caja (sin contraseñas) quien gestiona Servicios; quien la abre la ve aunque su puesto no sea de Servicios.
    if (nivelServicio(user) !== 'gestion' && !abreBovedaDe(user, c)) throw new ForbiddenException('No tienes acceso a la caja fuerte.');
    return c;
  }

  /** Abre = ve contraseñas, cambia y prende o apaga accesos. Exige permiso y, si se pide, la ficha de 5 minutos. */
  private async exigirAbre(user: UsuarioBoveda, companyId: number, clienteId: number, conFicha: { ficha: unknown } | null) {
    const c = await this.clienteNexara(user, companyId, clienteId);
    if (!abreBovedaDe(user, c)) {
      throw new ForbiddenException('La caja fuerte de este cliente solo la abren dirección y quien lleva la cuenta.');
    }
    // Una ficha ausente NO equivale a «no hace falta»: quien la pide la exige siempre.
    if (conFicha && !fichaBovedaValida(conFicha.ficha, sujetoNexara(user.id), this.secretoFirma())) {
      throw new UnauthorizedException('La caja se cerró. Vuelve a abrirla.');
    }
    return c;
  }

  async vistaNexara(user: UsuarioBoveda, companyId: number | null, clienteId: number) {
    const empresa = this.empresa(companyId);
    const c = await this.clienteNexara(user, empresa, clienteId);
    const vista = await this.armarVista(empresa, clienteId, null);
    return { ...vista, puedeAbrir: abreBovedaDe(user, c), llaveLista: leerLlaveBoveda(process.env['VAULT_ENCRYPTION_KEY']) != null };
  }

  async bitacoraNexara(user: UsuarioBoveda, companyId: number | null, clienteId: number) {
    const empresa = this.empresa(companyId);
    await this.clienteNexara(user, empresa, clienteId);
    return this.bitacora(empresa, clienteId);
  }

  /** Paso 1: vuelve a escribir su contraseña; le llega un código a su correo. */
  async pedirCodigo(user: UsuarioBoveda, contrasena: unknown) {
    const clave = `u:${user.id}`;
    if (this.bloqueado(clave)) throw new UnauthorizedException('Demasiados intentos. Espera 15 minutos.');
    const u = await this.prisma.user.findUnique({ where: { id: user.id }, select: { email: true, nombre: true, passwordHash: true, isActive: true } });
    if (!u?.isActive) throw new UnauthorizedException('Tu cuenta no está activa.');
    const ok = typeof contrasena === 'string' && contrasena.length > 0 && u.passwordHash ? await bcrypt.compare(contrasena, u.passwordHash) : false;
    if (!ok) {
      this.fallo(clave);
      throw new UnauthorizedException('Esa no es tu contraseña.');
    }
    this.fallos.delete(clave);
    const codigo = generarCodigo();
    this.codigos.set(user.id, { hash: hashCorto(codigo), vence: Date.now() + VIGENCIA_CODIGO_MS, intentos: 0 });
    const enviado = await this.email
      ?.send({
        to: u.email,
        subject: `Tu código para abrir la caja fuerte: ${codigo}`,
        html: correoNexara({
          etiqueta: 'Caja fuerte',
          avance: `Código ${codigo}. Vence en 10 minutos.`,
          cuerpo: [
            titulo('Código para abrir la caja fuerte'),
            parrafo(`Hola, ${u.nombre ?? ''}. Escribe este código en la plataforma para abrir la caja fuerte de los clientes:`),
            dato('Código', codigo),
            parrafo('Vence en 10 minutos. Si no fuiste tú, cambia tu contraseña y avisa a dirección.'),
          ].join(''),
        }),
      })
      .catch(() => false);
    if (!enviado) {
      if (process.env['NODE_ENV'] !== 'production') {
        this.log.warn(`[solo desarrollo] código de caja fuerte para ${user.id}: ${codigo}`);
        return { enviadoA: correoEnmascarado(u.email), desarrollo: true };
      }
      this.codigos.delete(user.id);
      throw new ServiceUnavailableException('No pude mandar el código a tu correo. Intenta en un momento.');
    }
    return { enviadoA: correoEnmascarado(u.email) };
  }

  /** Paso 2: el código del correo abre la caja 5 minutos. */
  async confirmarCodigo(user: UsuarioBoveda, codigo: unknown) {
    const c = this.codigos.get(user.id);
    if (!c || c.vence < Date.now()) throw new UnauthorizedException('El código venció. Pide otro.');
    if (hashCorto(String(codigo ?? '').trim()) !== c.hash) {
      c.intentos += 1;
      if (c.intentos >= MAX_FALLOS) this.codigos.delete(user.id);
      throw new UnauthorizedException('Ese código no es.');
    }
    this.codigos.delete(user.id);
    return emitirFichaBoveda(sujetoNexara(user.id), this.secretoFirma());
  }

  private async secretoNexara(user: UsuarioBoveda, companyId: number, id: number, ficha: unknown) {
    const s = await this.prisma.servicioSecreto.findFirst({ where: { id, companyId } });
    if (!s) throw new NotFoundException('Contraseña no encontrada');
    await this.exigirAbre(user, companyId, s.clienteId, { ficha });
    return s;
  }

  async revelarNexara(user: UsuarioBoveda, companyId: number | null, id: number, ficha: unknown) {
    const empresa = this.empresa(companyId);
    const s = await this.secretoNexara(user, empresa, id, ficha);
    const contrasena = this.descifrar(s);
    await this.evento(empresa, s.clienteId, 'VER', await this.quienNexara(user), { sucursalId: s.sucursalId, secretoId: s.id, detalle: s.etiqueta });
    return { id: s.id, etiqueta: s.etiqueta, usuario: s.usuario, contrasena };
  }

  async guardarEquipoNexara(user: UsuarioBoveda, companyId: number | null, clienteId: number, body: any, ficha: unknown) {
    const empresa = this.empresa(companyId);
    await this.exigirAbre(user, empresa, clienteId, { ficha });
    return this.guardarEquipo(empresa, clienteId, body, await this.quienNexara(user));
  }

  async cambiarEquipoNexara(user: UsuarioBoveda, companyId: number | null, id: number, body: any, ficha: unknown) {
    const empresa = this.empresa(companyId);
    const s = await this.secretoNexara(user, empresa, id, ficha);
    return this.cambiarEquipo(s, body, await this.quienNexara(user));
  }

  async borrarEquipoNexara(user: UsuarioBoveda, companyId: number | null, id: number, ficha: unknown) {
    const empresa = this.empresa(companyId);
    const s = await this.secretoNexara(user, empresa, id, ficha);
    return this.borrarEquipo(s, await this.quienNexara(user));
  }

  /** Da o cambia la contraseña del portal (del cliente o de una sucursal); vacía = la genera el sistema. */
  async accesoNexara(user: UsuarioBoveda, companyId: number | null, clienteId: number, body: any, ficha: unknown) {
    const empresa = this.empresa(companyId);
    await this.exigirAbre(user, empresa, clienteId, { ficha });
    return this.cambiarAccesoPortal(empresa, clienteId, body, await this.quienNexara(user), { puedeCambiarCorreo: true });
  }

  /** Prende o apaga el acceso del cliente entero o de una sucursal. La contraseña se conserva. */
  async activarNexara(user: UsuarioBoveda, companyId: number | null, clienteId: number, body: any) {
    const empresa = this.empresa(companyId);
    await this.exigirAbre(user, empresa, clienteId, null);
    return this.activar(empresa, clienteId, body?.sucursalId == null ? null : Number(body.sucursalId), Boolean(body?.activo), await this.quienNexara(user));
  }

  /** La IA ordena la lista que mandó el cliente; nada se guarda hasta «Revisar y guardar». */
  async altaPrevia(user: UsuarioBoveda, companyId: number | null, clienteId: number, body: any) {
    const empresa = this.empresa(companyId);
    await this.exigirAbre(user, empresa, clienteId, null);
    const entrada = String(body?.texto ?? '').trim();
    if (entrada.length < 10) throw new BadRequestException('Pega la lista de sucursales del cliente.');
    if (entrada.length > 60_000) throw new BadRequestException('La lista es muy larga: pégala en partes de unas 300 sucursales.');
    if (!this.claude?.disponible?.()) throw new ServiceUnavailableException('La IA no está disponible ahora.');
    const { datos } = await this.claude.json<{ sucursales: FilaAlta[] }>({
      sistema: [PROMPT_ALTA],
      usuario: entrada,
      esquema: ESQUEMA_ALTA,
      modelo: 'claude-haiku-5-5',
      esfuerzo: 'low',
      pensar: false,
      maxTokens: 16_000,
      timeoutMs: 90_000,
      proceso: 'servicio-boveda-alta',
    } as any);
    const existentes = await this.prisma.servicioSucursal.findMany({ where: { clienteId }, select: { clave: true, nombre: true } });
    return { filas: revisarFilas(datos?.sucursales ?? [], existentes) };
  }

  /** Guarda las filas revisadas: sucursal, su acceso (si trae correo) con contraseña del sistema y sus equipos. */
  async altaMasiva(user: UsuarioBoveda, companyId: number | null, clienteId: number, body: any, ficha: unknown) {
    const empresa = this.empresa(companyId);
    const c = await this.exigirAbre(user, empresa, clienteId, { ficha });
    if (c.archivadoEn) throw new BadRequestException('El cliente está archivado.');
    const filas: FilaAlta[] = Array.isArray(body?.filas) ? body.filas.slice(0, 500) : [];
    if (!filas.length) throw new BadRequestException('No hay sucursales para guardar.');
    const quien = await this.quienNexara(user);
    const resultado = { creadas: 0, conAcceso: 0, equipos: 0, omitidas: [] as string[] };
    for (const f of filas) {
      const nombre = texto(f?.nombre, 160);
      if (!nombre) continue;
      const clave = texto(f?.clave, 40);
      if (clave && (await this.prisma.servicioSucursal.findFirst({ where: { clienteId, clave } }))) {
        resultado.omitidas.push(`${clave} · ${nombre} (la clave ya existe)`);
        continue;
      }
      const correo = String(f?.correo ?? '').trim().toLowerCase();
      const correoUsable = correoValido(correo) && !(await this.correoOcupado(empresa, correo, {}));
      const plano = generarContrasenaBoveda();
      const suc = await this.prisma.servicioSucursal.create({
        data: {
          companyId: empresa,
          clienteId,
          nombre,
          clave,
          ciudad: texto(f?.ciudad, 120),
          estado: texto(f?.estado, 80),
          direccion: texto(f?.direccion, 260),
          contactoNombre: texto(f?.contactoNombre, 160),
          contactoTelefono: texto(f?.contactoTelefono, 40),
          ...(correoUsable ? { portalCorreo: correo, portalHash: await bcrypt.hash(plano, 10) } : {}),
        },
      });
      resultado.creadas += 1;
      if (correoUsable) {
        await this.guardarPortal(empresa, clienteId, suc.id, correo, plano, quien);
        resultado.conAcceso += 1;
      } else if (correo) {
        resultado.omitidas.push(`${nombre}: el correo ${correo} no es válido o ya entra a otro lado; se dio de alta sin acceso`);
      }
      for (const e of Array.isArray(f?.equipos) ? f.equipos.slice(0, 20) : []) {
        const etiqueta = texto(e?.etiqueta, 120);
        if (!etiqueta) continue;
        await this.guardarEquipo(empresa, clienteId, { sucursalId: suc.id, etiqueta, usuario: e?.usuario, contrasena: e?.contrasena || undefined, generar: !e?.contrasena }, quien, { sinEvento: true });
        resultado.equipos += 1;
      }
    }
    await this.evento(empresa, clienteId, 'ALTA_MASIVA', quien, {
      detalle: `${resultado.creadas} sucursales, ${resultado.conAcceso} con acceso, ${resultado.equipos} equipos`,
    });
    return resultado;
  }

  // ════════════════════════════════════════════════════════════════════════════
  //  Portal (cliente y sucursal)
  // ════════════════════════════════════════════════════════════════════════════

  private async quienPortal(s: SesionBoveda): Promise<Quien> {
    if (s.tipo === 'sucursal') {
      const suc = await this.prisma.servicioSucursal.findUnique({ where: { id: s.sucursalId! }, select: { nombre: true, clave: true } });
      return { tipo: 'SUCURSAL', id: null, nombre: `Sucursal ${[suc?.clave, suc?.nombre].filter(Boolean).join(' · ')}`.trim() };
    }
    const c = await this.prisma.servicioCliente.findUnique({ where: { id: s.clienteId }, select: { nombre: true } });
    return { tipo: 'CLIENTE', id: null, nombre: c?.nombre ?? 'Cliente' };
  }

  private exigirFichaPortal(s: SesionBoveda, ficha: unknown) {
    if (!fichaBovedaValida(ficha, sujetoPortal(s), this.secretoFirma())) throw new UnauthorizedException('La caja se cerró. Vuelve a abrirla.');
  }

  async vistaPortal(s: SesionBoveda) {
    const vista = await this.armarVista(s.companyId, s.clienteId, s.tipo === 'sucursal' ? s.sucursalId : null);
    return { tipo: s.tipo, ...vista, configurada: s.tipo === 'sucursal' ? true : vista.cliente.cajaConfigurada };
  }

  async bitacoraPortal(s: SesionBoveda) {
    return this.bitacora(s.companyId, s.clienteId, s.tipo === 'sucursal' ? s.sucursalId : null);
  }

  /** El cliente pone (o cambia) la contraseña de administración de su caja y el correo para recuperarla. */
  async configurarPortal(s: SesionBoveda, body: any) {
    if (s.tipo !== 'cliente') throw new ForbiddenException('La contraseña de la caja la pone la cuenta del cliente.');
    const c = await this.prisma.servicioCliente.findFirst({ where: { id: s.clienteId, companyId: s.companyId } });
    if (!c?.portalHash) throw new UnauthorizedException('Este acceso ya no está activo.');
    const okPortal = await bcrypt.compare(String(body?.contrasenaPortal ?? ''), c.portalHash);
    if (!okPortal) throw new UnauthorizedException('Tu contraseña de entrada no es esa.');
    if (c.bovedaHash) {
      const okActual = await bcrypt.compare(String(body?.actual ?? ''), c.bovedaHash);
      if (!okActual) throw new UnauthorizedException('La contraseña actual de la caja no es esa.');
    }
    const error = contrasenaBovedaValida(body?.nueva);
    if (error) throw new BadRequestException(error);
    if (String(body.nueva) === String(body?.contrasenaPortal)) throw new BadRequestException('Usa una contraseña distinta a la de entrar al portal.');
    const correo = String(body?.correo ?? '').trim().toLowerCase();
    if (!correoValido(correo)) throw new BadRequestException('Escribe el correo donde quieres recuperarla.');
    await this.prisma.servicioCliente.update({
      where: { id: c.id },
      data: { bovedaHash: await bcrypt.hash(String(body.nueva), 10), bovedaCorreo: correo, bovedaResetHash: null, bovedaResetVence: null },
    });
    await this.evento(s.companyId, s.clienteId, 'CONFIGURAR', await this.quienPortal(s), { detalle: 'Contraseña de administración de la caja' });
    return { ok: true };
  }

  async abrirPortal(s: SesionBoveda, contrasena: unknown) {
    const clave = sujetoPortal(s);
    if (this.bloqueado(clave)) throw new UnauthorizedException('Demasiados intentos. Espera 15 minutos.');
    let hash: string | null = null;
    if (s.tipo === 'cliente') {
      const c = await this.prisma.servicioCliente.findFirst({ where: { id: s.clienteId, companyId: s.companyId } });
      if (!c?.bovedaHash) throw new BadRequestException('Primero pon la contraseña de administración de tu caja.');
      hash = c.bovedaHash;
    } else {
      const suc = await this.prisma.servicioSucursal.findFirst({ where: { id: s.sucursalId!, clienteId: s.clienteId } });
      hash = suc?.portalHash ?? null;
    }
    const ok = hash && typeof contrasena === 'string' && contrasena ? await bcrypt.compare(contrasena, hash) : false;
    if (!ok) {
      this.fallo(clave);
      throw new UnauthorizedException('Contraseña incorrecta.');
    }
    this.fallos.delete(clave);
    await this.evento(s.companyId, s.clienteId, 'ABRIR', await this.quienPortal(s), { sucursalId: s.sucursalId });
    return emitirFichaBoveda(clave, this.secretoFirma());
  }

  private async secretoPortal(s: SesionBoveda, id: number, ficha: unknown) {
    this.exigirFichaPortal(s, ficha);
    const sec = await this.prisma.servicioSecreto.findFirst({ where: { id, companyId: s.companyId } });
    if (!sec || !portalAlcanza(s, sec)) throw new NotFoundException('Contraseña no encontrada');
    return sec;
  }

  async revelarPortal(s: SesionBoveda, id: number, ficha: unknown) {
    const sec = await this.secretoPortal(s, id, ficha);
    const contrasena = this.descifrar(sec);
    await this.evento(s.companyId, s.clienteId, 'VER', await this.quienPortal(s), { sucursalId: sec.sucursalId, secretoId: sec.id, detalle: sec.etiqueta });
    return { id: sec.id, etiqueta: sec.etiqueta, usuario: sec.usuario, contrasena };
  }

  async guardarEquipoPortal(s: SesionBoveda, body: any, ficha: unknown) {
    this.exigirFichaPortal(s, ficha);
    const sucursalId = s.tipo === 'sucursal' ? s.sucursalId : body?.sucursalId == null ? null : Number(body.sucursalId);
    if (!portalAlcanza(s, { clienteId: s.clienteId, sucursalId }) && !(s.tipo === 'cliente' && sucursalId == null)) {
      throw new ForbiddenException('Eso es de otra sucursal.');
    }
    return this.guardarEquipo(s.companyId, s.clienteId, { ...body, sucursalId }, await this.quienPortal(s));
  }

  async cambiarEquipoPortal(s: SesionBoveda, id: number, body: any, ficha: unknown) {
    const sec = await this.secretoPortal(s, id, ficha);
    return this.cambiarEquipo(sec, body, await this.quienPortal(s));
  }

  async borrarEquipoPortal(s: SesionBoveda, id: number, ficha: unknown) {
    const sec = await this.secretoPortal(s, id, ficha);
    return this.borrarEquipo(sec, await this.quienPortal(s));
  }

  /** Cambia la contraseña de entrar al portal: la suya, o (el cliente) la de cualquiera de sus sucursales. */
  async accesoPortal(s: SesionBoveda, body: any, ficha: unknown) {
    this.exigirFichaPortal(s, ficha);
    const sucursalId = s.tipo === 'sucursal' ? s.sucursalId : body?.sucursalId == null ? null : Number(body.sucursalId);
    if (s.tipo === 'sucursal' || sucursalId != null) {
      if (!portalAlcanza(s, { clienteId: s.clienteId, sucursalId })) throw new ForbiddenException('Eso es de otra sucursal.');
    }
    // El cliente da correo a sus sucursales; la sucursal no se cambia el suyo (lo hace el cliente o Nexara).
    return this.cambiarAccesoPortal(s.companyId, s.clienteId, { ...body, sucursalId }, await this.quienPortal(s), {
      puedeCambiarCorreo: s.tipo === 'cliente' && sucursalId != null,
    });
  }

  async activarPortal(s: SesionBoveda, body: any, ficha: unknown) {
    this.exigirFichaPortal(s, ficha);
    const sucursalId = body?.sucursalId == null ? null : Number(body.sucursalId);
    if (!portalPuedeActivar(s, { clienteId: s.clienteId, sucursalId })) throw new ForbiddenException('Solo la cuenta del cliente prende o apaga sucursales.');
    return this.activar(s.companyId, s.clienteId, sucursalId, Boolean(body?.activo), await this.quienPortal(s));
  }

  /** Manda al correo de recuperación un enlace para poner otra contraseña de la caja (nunca la contraseña). */
  async recuperarPortal(s: SesionBoveda) {
    if (s.tipo !== 'cliente') throw new ForbiddenException('La sucursal abre su caja con su contraseña de entrada.');
    const c = await this.prisma.servicioCliente.findFirst({ where: { id: s.clienteId, companyId: s.companyId } });
    if (!c?.bovedaCorreo) throw new BadRequestException('Tu caja no tiene correo de recuperación. Pide ayuda a Nexara.');
    const token = generarTokenEnlace();
    await this.prisma.servicioCliente.update({
      where: { id: c.id },
      data: { bovedaResetHash: hashCorto(token), bovedaResetVence: new Date(Date.now() + VIGENCIA_RESTABLECER_MS) },
    });
    const base = (process.env['WEB_PUBLIC_URL'] || 'https://nexara.com.mx').replace(/\/+$/, '');
    const enlace = `${base}/servicio?caja=${encodeURIComponent(token)}`;
    const enviado = await this.email
      ?.send({
        to: c.bovedaCorreo,
        subject: 'Restablece la contraseña de tu caja fuerte',
        html: correoNexara({
          etiqueta: 'Caja fuerte',
          avance: 'Enlace para poner una contraseña nueva. Vence en 30 minutos.',
          cuerpo: [
            titulo('Pon una contraseña nueva para tu caja fuerte'),
            parrafo(`Alguien pidió restablecer la contraseña de administración de la caja fuerte de ${c.nombre}. Abre este enlace con tu sesión del portal iniciada:`),
            `<p style="margin:16px 0"><a href="${enlace}">${enlace}</a></p>`,
            parrafo('Vence en 30 minutos. Si no lo pediste, ignora este correo: tu contraseña sigue igual.'),
          ].join(''),
        }),
      })
      .catch(() => false);
    if (!enviado && process.env['NODE_ENV'] === 'production') throw new ServiceUnavailableException('No pude mandar el correo. Intenta en un momento.');
    if (!enviado) this.log.warn(`[solo desarrollo] enlace de caja fuerte: ${enlace}`);
    await this.evento(s.companyId, s.clienteId, 'RESTABLECER', await this.quienPortal(s), { detalle: `Enlace enviado a ${correoEnmascarado(c.bovedaCorreo)}` });
    return { enviadoA: correoEnmascarado(c.bovedaCorreo) };
  }

  async restablecerPortal(s: SesionBoveda, body: any) {
    if (s.tipo !== 'cliente') throw new ForbiddenException('Solo la cuenta del cliente.');
    const c = await this.prisma.servicioCliente.findFirst({ where: { id: s.clienteId, companyId: s.companyId } });
    const token = String(body?.token ?? '');
    if (!c?.bovedaResetHash || !c.bovedaResetVence || c.bovedaResetVence.getTime() < Date.now() || hashCorto(token) !== c.bovedaResetHash) {
      throw new UnauthorizedException('El enlace venció o ya se usó. Pide otro.');
    }
    const error = contrasenaBovedaValida(body?.nueva);
    if (error) throw new BadRequestException(error);
    await this.prisma.servicioCliente.update({
      where: { id: c.id },
      data: { bovedaHash: await bcrypt.hash(String(body.nueva), 10), bovedaResetHash: null, bovedaResetVence: null },
    });
    await this.evento(s.companyId, s.clienteId, 'CONFIGURAR', await this.quienPortal(s), { detalle: 'Restableció la contraseña de la caja' });
    return { ok: true };
  }

  // ════════════════════════════════════════════════════════════════════════════
  //  Comunes
  // ════════════════════════════════════════════════════════════════════════════

  private async correoOcupado(empresa: number, correo: string, propio: { clienteId?: number; sucursalId?: number }) {
    const [cli, suc] = await Promise.all([
      this.prisma.servicioCliente.findFirst({ where: { companyId: empresa, portalCorreo: correo, NOT: { id: propio.clienteId ?? -1 } } }),
      this.prisma.servicioSucursal.findFirst({ where: { companyId: empresa, portalCorreo: correo, NOT: { id: propio.sucursalId ?? -1 } } }),
    ]);
    return Boolean(cli || suc);
  }

  private async guardarEquipo(empresa: number, clienteId: number, body: any, quien: Quien, opts: { sinEvento?: boolean } = {}) {
    const sucursalId = body?.sucursalId == null ? null : Number(body.sucursalId);
    if (sucursalId != null) {
      const suc = await this.prisma.servicioSucursal.findFirst({ where: { id: sucursalId, clienteId } });
      if (!suc) throw new NotFoundException('Sucursal no encontrada');
    }
    const etiqueta = texto(body?.etiqueta, 120);
    if (!etiqueta) throw new BadRequestException('¿De qué equipo es? (DVR, NVR, wifi…)');
    const plano = body?.generar || !body?.contrasena ? generarContrasenaBoveda() : String(body.contrasena);
    const error = secretoEquipoValido(plano);
    if (error) throw new BadRequestException(error);
    const ref = generarRef();
    const fila = await this.prisma.servicioSecreto.create({
      data: {
        companyId: empresa,
        clienteId,
        sucursalId,
        tipo: 'EQUIPO',
        etiqueta,
        usuario: texto(body?.usuario, 200),
        nota: texto(body?.nota, 400),
        ref,
        cifrado: this.cifrar(empresa, clienteId, ref, plano),
        cambiadoPor: quien.tipo,
        cambiadoPorNombre: quien.nombre.slice(0, 160),
      },
    });
    if (!opts.sinEvento) await this.evento(empresa, clienteId, 'CREAR', quien, { sucursalId, secretoId: fila.id, detalle: etiqueta });
    return { id: fila.id };
  }

  private async cambiarEquipo(sec: { id: number; companyId: number; clienteId: number; sucursalId: number | null; tipo: string; ref: string; etiqueta: string }, body: any, quien: Quien) {
    if (sec.tipo !== 'EQUIPO') throw new BadRequestException('La contraseña de entrada se cambia en «Acceso».');
    const data: Record<string, unknown> = {};
    if (body?.etiqueta !== undefined) {
      const e = texto(body.etiqueta, 120);
      if (!e) throw new BadRequestException('El nombre del equipo no puede quedar vacío.');
      data['etiqueta'] = e;
    }
    if (body?.usuario !== undefined) data['usuario'] = texto(body.usuario, 200);
    if (body?.nota !== undefined) data['nota'] = texto(body.nota, 400);
    let nueva: string | null = null;
    if (body?.generar || body?.contrasena !== undefined) {
      nueva = body?.generar ? generarContrasenaBoveda() : String(body.contrasena);
      const error = secretoEquipoValido(nueva);
      if (error) throw new BadRequestException(error);
      data['cifrado'] = this.cifrar(sec.companyId, sec.clienteId, sec.ref, nueva);
    }
    data['cambiadoPor'] = quien.tipo;
    data['cambiadoPorNombre'] = quien.nombre.slice(0, 160);
    data['cambiadoEn'] = new Date();
    await this.prisma.servicioSecreto.update({ where: { id: sec.id }, data });
    await this.evento(sec.companyId, sec.clienteId, 'CAMBIAR', quien, { sucursalId: sec.sucursalId, secretoId: sec.id, detalle: (data['etiqueta'] as string) ?? sec.etiqueta });
    return { ok: true, ...(body?.generar ? { contrasena: nueva } : {}) };
  }

  private async borrarEquipo(sec: { id: number; companyId: number; clienteId: number; sucursalId: number | null; tipo: string; etiqueta: string }, quien: Quien) {
    if (sec.tipo !== 'EQUIPO') throw new BadRequestException('La contraseña de entrada no se borra: apaga el acceso.');
    await this.prisma.servicioSecreto.delete({ where: { id: sec.id } });
    await this.evento(sec.companyId, sec.clienteId, 'BORRAR', quien, { sucursalId: sec.sucursalId, detalle: sec.etiqueta });
    return { ok: true };
  }

  private async cambiarAccesoPortal(empresa: number, clienteId: number, body: any, quien: Quien, opts: { puedeCambiarCorreo: boolean }) {
    const sucursalId = body?.sucursalId == null ? null : Number(body.sucursalId);
    const c = await this.prisma.servicioCliente.findFirst({ where: { id: clienteId, companyId: empresa } });
    if (!c) throw new NotFoundException('Cliente de servicio no encontrado');
    if (c.archivadoEn) throw new BadRequestException('El cliente está archivado.');
    const suc = sucursalId != null ? await this.prisma.servicioSucursal.findFirst({ where: { id: sucursalId, clienteId } }) : null;
    if (sucursalId != null && !suc) throw new NotFoundException('Sucursal no encontrada');

    const actual = suc ? suc.portalCorreo : c.portalCorreo;
    const pedido = String(body?.correo ?? '').trim().toLowerCase();
    let correo = actual ?? '';
    if (pedido && pedido !== actual) {
      if (!opts.puedeCambiarCorreo) throw new ForbiddenException('El correo de entrada lo cambia Nexara o la cuenta del cliente.');
      if (!correoValido(pedido)) throw new BadRequestException('Escribe un correo válido.');
      if (await this.correoOcupado(empresa, pedido, suc ? { sucursalId: suc.id } : { clienteId })) throw new ConflictException('Ese correo ya entra a otro cliente o sucursal.');
      correo = pedido;
    }
    if (!correo) throw new BadRequestException('Falta el correo con el que entra.');

    const generada = !body?.contrasena;
    const plano = generada ? generarContrasenaBoveda() : String(body.contrasena);
    const error = contrasenaBovedaValida(plano);
    if (error) throw new BadRequestException(error);
    const portalHash = await bcrypt.hash(plano, 10);
    if (suc) await this.prisma.servicioSucursal.update({ where: { id: suc.id }, data: { portalCorreo: correo, portalHash } });
    else await this.prisma.servicioCliente.update({ where: { id: clienteId }, data: { portalCorreo: correo, portalHash } });
    await this.guardarPortal(empresa, clienteId, sucursalId, correo, plano, quien);
    await this.evento(empresa, clienteId, 'CAMBIAR', quien, { sucursalId, detalle: `Contraseña de acceso${suc ? ` de ${suc.nombre}` : ' del cliente'}` });
    return { ok: true, correo, ...(generada ? { contrasena: plano } : {}) };
  }

  private async activar(empresa: number, clienteId: number, sucursalId: number | null, activo: boolean, quien: Quien) {
    if (sucursalId != null) {
      const suc = await this.prisma.servicioSucursal.findFirst({ where: { id: sucursalId, clienteId, companyId: empresa } });
      if (!suc) throw new NotFoundException('Sucursal no encontrada');
      await this.prisma.servicioSucursal.update({ where: { id: suc.id }, data: { portalActivo: activo } });
      await this.evento(empresa, clienteId, activo ? 'ACTIVAR' : 'DESACTIVAR', quien, { sucursalId, detalle: suc.nombre });
    } else {
      await this.prisma.servicioCliente.update({ where: { id: clienteId }, data: { portalActivo: activo } });
      await this.evento(empresa, clienteId, activo ? 'ACTIVAR' : 'DESACTIVAR', quien, { detalle: 'Acceso del cliente (y de todas sus sucursales)' });
    }
    return { ok: true, activo };
  }
}

/** Avisos de la vista previa: lo que Luis debe revisar antes de guardar (sin IA: reglas). */
export function revisarFilas(filas: FilaAlta[], existentes: Array<{ clave: string | null; nombre: string }>): FilaAlta[] {
  const claves = new Set(existentes.map((e) => (e.clave ?? '').trim().toLowerCase()).filter(Boolean));
  const vistasClave = new Map<string, number>();
  const vistasDir = new Map<string, number>();
  const salida = filas.map((f) => ({ ...f, equipos: Array.isArray(f.equipos) ? f.equipos : [], avisos: [] as string[] }));
  salida.forEach((f, i) => {
    const clave = String(f.clave ?? '').trim().toLowerCase();
    const dir = String(f.direccion ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!String(f.nombre ?? '').trim()) f.avisos.push('Falta el nombre.');
    if (!String(f.correo ?? '').trim()) f.avisos.push('Falta el correo: se dará de alta sin acceso al portal.');
    else if (!correoValido(String(f.correo).trim().toLowerCase())) f.avisos.push('El correo no parece válido.');
    if (clave && claves.has(clave)) f.avisos.push('Esa clave ya existe: se omitirá.');
    if (clave) {
      const j = vistasClave.get(clave);
      if (j != null) f.avisos.push(`Misma clave que la fila ${j + 1}.`);
      else vistasClave.set(clave, i);
    }
    if (dir.length > 8) {
      const j = vistasDir.get(dir);
      if (j != null) f.avisos.push(`Misma dirección que la fila ${j + 1}: ¿es la misma sucursal?`);
      else vistasDir.set(dir, i);
    }
  });
  return salida;
}
