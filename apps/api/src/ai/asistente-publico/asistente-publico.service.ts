import { BadRequestException, HttpException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { resolvePublicCompanyId } from '../../common/tenant/tenant-scope.js';
import { withTenantBypassAsync } from '../../common/tenant/tenant-context.js';
import { workDateKey, workDayStart } from '../../common/time/workday.js';
import { ParametrosService } from '../../parametros/parametros.service.js';
import { ContactMessagesService } from '../../contact-messages/contact-messages.service.js';
import { ClaudeService } from '../claude/claude.service.js';
import { IaNoDisponibleException } from '../claude/compuerta-ia.js';
import { AsistenteConocimientoService } from '../asistente-chat/asistente-conocimiento.service.js';
import { MesaClientesService } from '../mesa-clientes/mesa-clientes.service.js';
import { NOMBRE_ASISTENTE } from '../../chat/asistente-autor.js';
import {
  historialLimpio,
  LARGO_PREGUNTA_PUBLICA,
  limpiarSalidaPublica,
  paginaLimpia,
  peticionAsistentePublico,
  type SalidaAsistentePublico,
} from './asistente-publico-ia.js';
import { RUTAS_PUBLICAS, TELEFONO_PUBLICO, WHATSAPP_PUBLICO, type ClaveRuta } from './guia-publica.js';
import { reglaPublica, SALUDO_PUBLICO, SUGERENCIAS_PUBLICAS } from './reglas-publicas.js';
import { TopesPublicos, type MotivoTope } from './topes.js';

export type RespuestaPublica = {
  /** `codigo`: reglas y textos fijos, sin IA. `ia`: lo contestó Claude con lo publicado. */
  fuente: 'codigo' | 'ia';
  texto: string;
  /** Una página del sitio a la que conviene mandarlo (de una lista cerrada). */
  enlace: { href: string; etiqueta: string } | null;
  /** Ofrecer el formulario corto: nombre y WhatsApp. */
  pedirDatos: boolean;
  sugerencias: string[];
  fueraDeTema: boolean;
  /** Llegó a un tope: el panel deja de preguntar y ofrece WhatsApp. */
  limite: boolean;
};

const FUERA_DE_TEMA_PUBLICO =
  'Solo te ayudo con NEXARA: nuestros servicios de videovigilancia, redes, cómputo, soporte TI y plataformas, la cobertura y cómo trabajamos.';
const SIN_IA = `Ahora no puedo contestar eso aquí. Déjame tu nombre y tu WhatsApp y una persona del equipo te responde, o escríbenos al ${TELEFONO_PUBLICO}.`;
const POR_TOPE: Record<MotivoTope, string> = {
  rafaga: 'Vas muy rápido. Espera un momento y vuelve a preguntar.',
  visitante: `Por hoy ya te contesté todo lo que puedo por aquí. Sigamos por WhatsApp (${TELEFONO_PUBLICO}) o deja tus datos y te contactamos.`,
  dia: `Por ahora el asistente está muy solicitado. Escríbenos por WhatsApp (${TELEFONO_PUBLICO}) o deja tus datos y te contactamos.`,
};

/** Mientras está apagado, la vista previa (`/?asistente=1`) solo deja probarlo un poco. */
const TOPE_DIA_VISTA_PREVIA = 60;
const CONTACTOS_POR_VISITANTE = 3;
const VENTANA_CONTACTOS_MS = 10 * 60_000;

/**
 * Asistente NEXARA de la página pública (clientes). No tiene sesión ni acceso a nada de la plataforma: contesta con
 * lo que el sitio ya publica y con lo que dirección escribió para clientes, nunca da precios y, cuando alguien
 * quiere cotizar, le pide nombre y WhatsApp y lo deja como prospecto para ventas. Nace apagado: lo enciende
 * dirección en Parámetros › Asistente («Página pública»).
 */
@Injectable()
export class AsistentePublicoService {
  private readonly logger = new Logger('AsistentePublico');
  private readonly topes = new TopesPublicos();
  private readonly contactosRecientes = new Map<string, number[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly claude: ClaudeService,
    private readonly conocimiento: AsistenteConocimientoService,
    private readonly parametros: ParametrosService,
    private readonly contactos: ContactMessagesService,
    private readonly mesa: MesaClientesService,
  ) {}

  /** La página pública no trae empresa en la sesión: es la empresa pública del servidor. */
  private empresa(): Promise<number> {
    return withTenantBypassAsync(() => resolvePublicCompanyId(this.prisma));
  }

  private async encendido(empresa: number): Promise<boolean> {
    const donde = await withTenantBypassAsync(() => this.parametros.texto('asistente.donde', empresa));
    return String(donde ?? '')
      .split(',')
      .map((x) => x.trim().toLowerCase())
      .includes('publico');
  }

  /** Lo que el panel necesita para pintarse. Apagado y sin vista previa: `activo: false` y nada más. */
  async estado(vistaPrevia: boolean) {
    const encendido = await this.encendido(await this.empresa());
    if (!encendido && !vistaPrevia) return { activo: false as const };
    return {
      activo: true as const,
      vistaPrevia: !encendido,
      nombre: NOMBRE_ASISTENTE,
      saludo: SALUDO_PUBLICO,
      sugerencias: SUGERENCIAS_PUBLICAS,
      whatsapp: WHATSAPP_PUBLICO,
      aviso: 'Asistente con inteligencia artificial. No da precios: cada propuesta la confirma una persona de NEXARA.',
    };
  }

  private async exigirEncendido(empresa: number, vistaPrevia: boolean): Promise<{ vistaPrevia: boolean }> {
    const encendido = await this.encendido(empresa);
    if (!encendido && !vistaPrevia) throw new NotFoundException();
    return { vistaPrevia: !encendido };
  }

  async responder(
    ip: string,
    body: { texto?: unknown; historial?: unknown; sesion?: unknown; pagina?: unknown; vistaPrevia?: unknown },
  ): Promise<RespuestaPublica> {
    const empresa = await this.empresa();
    const { vistaPrevia } = await this.exigirEncendido(empresa, body?.vistaPrevia === true);
    const pregunta = String(body?.texto ?? '').replace(/\s+/g, ' ').trim().slice(0, LARGO_PREGUNTA_PUBLICA);
    const sesion = sesionLimpia(body?.sesion);
    const pagina = paginaLimpia(body?.pagina);
    const dia = workDateKey(new Date());
    const [topeVisitante, topeDia] = await withTenantBypassAsync(() =>
      Promise.all([
        this.parametros.numero('asistente.publico_tope_visitante_dia', empresa),
        this.parametros.numero('asistente.publico_tope_dia', empresa),
      ]),
    );
    const cupo = (ia: boolean) =>
      this.topes.pedir({
        empresa,
        visitante: ip || 'sin-ip',
        dia,
        topeVisitante,
        topeDia: vistaPrevia ? Math.min(topeDia, TOPE_DIA_VISTA_PREVIA) : topeDia,
        ia,
      });
    const fijo = (texto: string, mas: Partial<RespuestaPublica> = {}): RespuestaPublica => ({
      fuente: 'codigo',
      texto,
      enlace: null,
      pedirDatos: false,
      sugerencias: [],
      fueraDeTema: false,
      limite: false,
      ...mas,
    });
    const porTope = (motivo: MotivoTope) => fijo(POR_TOPE[motivo], { limite: motivo !== 'rafaga', pedirDatos: motivo !== 'rafaga' });

    const regla = reglaPublica(pregunta);
    if (regla) {
      const paso = cupo(false);
      if (!paso.ok) return porTope(paso.motivo);
      const respuesta = fijo(regla.texto, { enlace: ruta(regla.enlace), pedirDatos: regla.pedirDatos, sugerencias: regla.sugerencias });
      if (regla.regla !== 'vacia') await this.anotar(empresa, sesion, pregunta, respuesta, pagina);
      return respuesta;
    }

    // Lo que la IA no pudo contestar también se anota: es justo lo que necesita leer quien atienda al prospecto.
    const sinIa = async () => {
      const respuesta = fijo(SIN_IA, { pedirDatos: true });
      await this.anotar(empresa, sesion, pregunta, respuesta, pagina);
      return respuesta;
    };
    if (!this.claude.disponible()) {
      const sinCobro = cupo(false);
      if (!sinCobro.ok) return porTope(sinCobro.motivo);
      return sinIa();
    }
    const paso = cupo(true);
    if (!paso.ok) return porTope(paso.motivo);

    let salida: SalidaAsistentePublico;
    try {
      const adicional = await withTenantBypassAsync(() => this.conocimiento.paraIA(empresa, 'CLIENTES', ['TODOS']));
      const peticion = peticionAsistentePublico({ pregunta, historial: historialLimpio(body?.historial), pagina, adicional });
      const { datos } = await this.claude.json<SalidaAsistentePublico>({
        ...peticion,
        proceso: 'asistente-publico',
        companyId: empresa,
        registro: { dicho: pregunta, entrada: { pagina } },
        modelo: process.env.ASISTENTE_PUBLICO_MODELO || peticion.modelo,
      });
      salida = limpiarSalidaPublica(datos);
    } catch (e) {
      if (e instanceof IaNoDisponibleException && e.sinCosto) this.topes.devolver(empresa, ip || 'sin-ip', dia);
      this.logger.warn(`[asistente-publico] sin respuesta de la IA: ${e instanceof Error ? e.message : e}`);
      return sinIa();
    }
    const respuesta: RespuestaPublica = salida.fueraDeTema
      ? { ...fijo(FUERA_DE_TEMA_PUBLICO, { sugerencias: SUGERENCIAS_PUBLICAS }), fuente: 'ia', fueraDeTema: true }
      : {
          ...fijo(salida.respuesta || SIN_IA, { enlace: ruta(salida.enlace), pedirDatos: salida.pedirDatos || !salida.respuesta }),
          fuente: 'ia',
        };
    await this.anotar(empresa, sesion, pregunta, respuesta, pagina);
    return respuesta;
  }

  /** Bitácora de lo que preguntan los visitantes (sin IP ni datos de contacto). Si falla, la respuesta sale igual. */
  private async anotar(empresa: number, sesion: string, pregunta: string, r: RespuestaPublica, pagina: string | null) {
    try {
      await withTenantBypassAsync(() =>
        this.prisma.asistentePublicoMensaje.create({
          data: {
            companyId: empresa,
            sesion,
            pregunta,
            respuesta: r.texto,
            fueraDeTema: r.fueraDeTema,
            quiereCotizar: r.pedirDatos,
            pagina,
          },
          select: { id: true },
        }),
      );
    } catch (e) {
      this.logger.warn(`[asistente-publico] no se pudo anotar la pregunta: ${e instanceof Error ? e.message : e}`);
    }
  }

  /** El visitante deja nombre y WhatsApp (o correo): queda como prospecto para ventas, con lo que preguntó. */
  async contacto(
    ip: string,
    body: { nombre?: unknown; telefono?: unknown; correo?: unknown; sesion?: unknown; pagina?: unknown; vistaPrevia?: unknown; sitio?: unknown },
  ): Promise<{ ok: true; texto: string }> {
    const empresa = await this.empresa();
    await this.exigirEncendido(empresa, body?.vistaPrevia === true);
    const nombre = String(body?.nombre ?? '').replace(/\s+/g, ' ').trim();
    const listo = { ok: true as const, texto: `Listo${nombre ? `, ${nombre.split(' ')[0]}` : ''}. Una persona de NEXARA te contacta, por lo general en menos de un día hábil.` };
    // Campo trampa: una persona no lo ve ni lo llena. Al bot se le contesta igual y no se crea nada.
    if (String(body?.sitio ?? '').trim()) return listo;
    if (nombre.length < 2 || nombre.length > 80 || /https?:|www\.|[<>{}]/i.test(nombre)) {
      throw new BadRequestException('Escribe tu nombre.');
    }
    const telefono = telefonoLimpio(body?.telefono);
    const correo = correoLimpio(body?.correo);
    if (String(body?.telefono ?? '').trim() && !telefono) throw new BadRequestException('Revisa tu WhatsApp: son 10 dígitos.');
    if (String(body?.correo ?? '').trim() && !correo) throw new BadRequestException('Revisa tu correo.');
    if (!telefono && !correo) throw new BadRequestException('Déjanos tu WhatsApp o tu correo para contactarte.');

    const ahora = Date.now();
    const clave = ip || 'sin-ip';
    const recientes = (this.contactosRecientes.get(clave) ?? []).filter((t) => ahora - t < VENTANA_CONTACTOS_MS);
    if (recientes.length >= CONTACTOS_POR_VISITANTE) {
      throw new HttpException('Ya recibimos tus datos. Si necesitas algo más, escríbenos por WhatsApp.', HttpStatus.TOO_MANY_REQUESTS);
    }
    recientes.push(ahora);
    this.contactosRecientes.set(clave, recientes);
    if (this.contactosRecientes.size > 5_000) {
      for (const [k, v] of this.contactosRecientes) if (!v.some((t) => ahora - t < VENTANA_CONTACTOS_MS)) this.contactosRecientes.delete(k);
    }

    const sesion = sesionLimpia(body?.sesion);
    const pagina = paginaLimpia(body?.pagina);
    const preguntas = await withTenantBypassAsync(() =>
      this.prisma.asistentePublicoMensaje.findMany({
        where: { companyId: empresa, sesion, createdAt: { gte: new Date(ahora - 24 * 3600 * 1000) } },
        orderBy: { id: 'desc' },
        take: 8,
        select: { pregunta: true },
      }),
    );
    const notas = preguntas.length
      ? `Lo que preguntó en el asistente del sitio:\n${preguntas.reverse().map((p) => `• ${p.pregunta}`).join('\n')}`
      : 'Dejó sus datos en el asistente del sitio sin hacer preguntas.';
    const prospecto = await this.contactos.crearProspectoDeAsistente({ nombre, telefono, correo, notas, pagina });
    // Mesa de clientes: el prospecto abre su hilo en el Chat para gerencia. Si el chat falla, el prospecto ya quedó en el CRM.
    try {
      await this.mesa.abrirHilo(empresa, { id: prospecto.id, nombre, telefono, correo }, { notas, pagina, nuevo: prospecto.nuevo });
    } catch (e) {
      this.logger.warn(`[asistente-publico] el prospecto ${prospecto.id} no abrió hilo en la mesa de clientes: ${e instanceof Error ? e.message : e}`);
    }
    return listo;
  }

  /** Para dirección: lo que han preguntado los visitantes, lo más nuevo primero. */
  async conversaciones(companyId: number, opts: { antesDe?: number | null; limite?: number | null } = {}) {
    const limite = Math.min(200, Math.max(1, Math.trunc(Number(opts.limite)) || 80));
    const antesDe = Number.isInteger(Number(opts.antesDe)) && Number(opts.antesDe) > 0 ? Number(opts.antesDe) : null;
    const filas = await this.prisma.asistentePublicoMensaje.findMany({
      where: { companyId, ...(antesDe ? { id: { lt: antesDe } } : {}) },
      orderBy: { id: 'desc' },
      take: limite + 1,
      select: { id: true, sesion: true, pregunta: true, respuesta: true, fueraDeTema: true, quiereCotizar: true, pagina: true, createdAt: true },
    });
    // «Hoy» es lo guardado hoy (día de México), no el tope en memoria: ese solo cuenta lo que va a la IA y se reinicia con el proceso.
    const hoy = await this.prisma.asistentePublicoMensaje.count({ where: { companyId, createdAt: { gte: workDayStart(new Date()) } } });
    return { mensajes: filas.slice(0, limite), hayMas: filas.length > limite, hoy };
  }
}

function ruta(clave: ClaveRuta | null): RespuestaPublica['enlace'] {
  return clave ? { ...RUTAS_PUBLICAS[clave] } : null;
}

/** La sesión la inventa el navegador para hilar una visita: letras, números y guiones; si no, una genérica. */
function sesionLimpia(sesion: unknown): string {
  const s = String(sesion ?? '').trim();
  return /^[A-Za-z0-9-]{8,40}$/.test(s) ? s : 'sin-sesion';
}

/** WhatsApp de México a 10 dígitos (acepta +52 y 521 delante); otros países, de 8 a 15 dígitos. */
function telefonoLimpio(telefono: unknown): string | null {
  const d = String(telefono ?? '').replace(/\D+/g, '');
  if (!d) return null;
  if (d.length === 10) return d;
  if (d.length === 12 && d.startsWith('52')) return d.slice(2);
  if (d.length === 13 && d.startsWith('521')) return d.slice(3);
  return d.length >= 11 && d.length <= 15 ? d : null;
}

function correoLimpio(correo: unknown): string | null {
  const c = String(correo ?? '').trim().toLowerCase();
  return c.length <= 160 && /^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/.test(c) ? c : null;
}
