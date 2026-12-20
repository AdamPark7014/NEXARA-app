import { BadRequestException, HttpException, HttpStatus, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { CredentialVaultService } from '../credential-vault/credential-vault.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { contrasenaAceptable } from '../users/user-creation-policy.js';

/** Mismos números que el inicio de sesión (`auth.service.ts`): 5 fallos seguidos bloquean la cuenta 15 minutos. */
export const INTENTOS_ANTES_DE_BLOQUEO = 5;
export const MINUTOS_DE_BLOQUEO = 15;
/** Costo de bcrypt: el mismo con que se crean y restablecen las contraseñas en `users.service.ts`. */
const COSTO_BCRYPT = 10;
/** bcrypt solo lee los primeros 72 bytes: más que eso se cortaría en silencio. */
const BYTES_MAX = 72;

export const MENSAJE_POLITICA = 'La contraseña debe tener al menos 8 caracteres, con letras y números.';

/** La contraseña ya cambió, pero las demás sesiones siguen abiertas: se dice, no se responde un ok engañoso. */
export const AVISO_SESIONES_NO_CERRADAS =
  'Tu contraseña cambió, pero no pudimos cerrar tus otras sesiones. Ciérralas desde «Dispositivos con sesión».';
/** Las sesiones se cerraron, pero los equipos podrían seguir recibiendo avisos (no se pudieron borrar sus tokens). */
export const AVISO_AVISOS_NO_QUITADOS =
  'Tu contraseña cambió y cerramos tus otras sesiones, pero no pudimos quitar los avisos de esos equipos. Si siguen llegando, avisa a soporte.';

export interface CambioContrasenaResultado {
  ok: true;
  /** Cuántas otras sesiones se cerraron. `null`: no se pudieron cerrar (la contraseña sí cambió; ver `avisoSesiones`). */
  sesionesCerradas: number | null;
  /** Solo si algo del cierre falló: qué pasó y qué hacer. Ausente cuando todo salió bien. */
  avisoSesiones?: string;
}

/**
 * `POST me/contrasena`: la propia persona cambia su contraseña.
 *
 *  - Pide la actual. Cada intento se cuenta ANTES de comparar, con un incremento atómico (`failedLoginCount + 1`) y el
 *    bloqueo sale del valor que devuelve la base: varias peticiones a la vez no pueden probar más de 5 contraseñas
 *    (la sexta ya no se compara). Mismo contador y mismo bloqueo del inicio de sesión: 5 fallos, 15 minutos.
 *    Responde 400 y NO 401: las apps cierran la sesión con un 401 y aquí la sesión está bien.
 *  - La nueva cumple `contrasenaAceptable` (la regla de las altas) y es distinta de la actual.
 *  - Cierra las demás sesiones (la de este equipo sigue abierta), como cuando dirección restablece una contraseña, y
 *    borra los avisos (push) de esas sesiones. Si eso falla, la contraseña ya cambió: se responde éxito con
 *    `sesionesCerradas: null` y `avisoSesiones`, nunca un `sesionesCerradas: 0` que parezca que no había nada.
 *  - La contraseña nueva la elige la persona: se borra lo que la bóveda del dueño tenía guardado en lugar de guardar
 *    esta. Nadie más que ella la conoce.
 */
@Injectable()
export class ContrasenaPropiaService {
  private readonly logger = new Logger(ContrasenaPropiaService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly vault?: CredentialVaultService,
  ) {}

  async cambiar(
    userId: number,
    jtiActual: string | null | undefined,
    body: { actual?: unknown; nueva?: unknown } | null | undefined,
    contexto: { ip?: string | null; userAgent?: string | null } = {},
    ahora: Date = new Date(),
  ): Promise<CambioContrasenaResultado> {
    const actual = typeof body?.actual === 'string' ? body.actual : '';
    const nueva = typeof body?.nueva === 'string' ? body.nueva : '';
    if (!actual) throw new BadRequestException({ code: 'FALTA_CONTRASENA_ACTUAL', message: 'Escribe tu contraseña actual.' });
    if (!nueva) throw new BadRequestException({ code: 'FALTA_CONTRASENA_NUEVA', message: 'Escribe la contraseña nueva.' });
    if (!contrasenaAceptable(nueva) || Buffer.byteLength(nueva, 'utf8') > BYTES_MAX) {
      throw new BadRequestException({ code: 'CONTRASENA_NUEVA_DEBIL', message: MENSAJE_POLITICA });
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, isActive: true, passwordHash: true, lockedUntil: true },
    });
    if (!user || user.isActive === false) throw new NotFoundException('Usuario no encontrado');

    if (user.lockedUntil && user.lockedUntil.getTime() > ahora.getTime()) {
      const mins = Math.ceil((user.lockedUntil.getTime() - ahora.getTime()) / 60_000);
      throw this.cuentaBloqueada(`Demasiados intentos. Reintenta en ${mins} min.`, mins);
    }
    if (user.lockedUntil) {
      // Bloqueo ya vencido: se empieza de cero (como `fallosVigentes` en el inicio de sesión). Condicionado a que siga
      // vencido: si otra petición ya lo limpió o lo volvió a poner, esta no pisa nada.
      await this.prisma.user.updateMany({
        where: { id: user.id, lockedUntil: { lte: ahora } },
        data: { failedLoginCount: 0, lockedUntil: null },
      });
    }

    // El intento se reserva ANTES de comparar y el número lo da la base (incremento atómico, sin leer-y-escribir):
    // dos peticiones paralelas reciben intentos distintos y ninguna pisa el conteo de la otra.
    const { failedLoginCount: intento } = await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: { increment: 1 } },
      select: { failedLoginCount: true },
    });
    if (intento > INTENTOS_ANTES_DE_BLOQUEO) {
      // Ya hubo 5 intentos en esta ventana (otras peticiones, a la vez): ni se compara, aunque la contraseña sea la buena.
      await this.bloquear(user.id, ahora);
      throw this.cuentaBloqueada(`Demasiados intentos. Por seguridad, espera ${MINUTOS_DE_BLOQUEO} min para volver a intentarlo.`, MINUTOS_DE_BLOQUEO);
    }

    if (!(await bcrypt.compare(actual, user.passwordHash))) {
      if (intento >= INTENTOS_ANTES_DE_BLOQUEO) {
        await this.bloquear(user.id, ahora);
        throw this.cuentaBloqueada(`Demasiados intentos. Por seguridad, espera ${MINUTOS_DE_BLOQUEO} min para volver a intentarlo.`, MINUTOS_DE_BLOQUEO);
      }
      throw new BadRequestException({
        code: 'CONTRASENA_ACTUAL_INCORRECTA',
        message: 'La contraseña actual no es correcta.',
        intentosRestantes: INTENTOS_ANTES_DE_BLOQUEO - intento,
      });
    }

    if (nueva === actual) {
      // La actual era la buena: eso no es un intento fallido, se devuelve el que se reservó.
      await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null } });
      throw new BadRequestException({ code: 'CONTRASENA_IGUAL', message: 'La contraseña nueva debe ser distinta de la actual.' });
    }

    const passwordHash = await bcrypt.hash(nueva, COSTO_BCRYPT);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, passwordChangedAt: ahora, failedLoginCount: 0, lockedUntil: null },
    });

    // Un token robado deja de servir: se cierran las otras sesiones. La de este equipo sigue (si el token no trae
    // `jti` —tokens viejos— no hay forma de distinguirla y se cierran todas las registradas).
    let sesionesCerradas: number | null = null;
    let avisosQuitados: number | null = null;
    let avisoSesiones: string | undefined;
    try {
      const r = await this.prisma.userSession.updateMany({
        where: { userId: user.id, revokedAt: null, ...(jtiActual ? { jti: { not: jtiActual } } : {}) },
        data: { revokedAt: ahora, revokeReason: 'cambio_contrasena_propia' },
      });
      sesionesCerradas = r.count;
    } catch (e) {
      avisoSesiones = AVISO_SESIONES_NO_CERRADAS;
      this.logger.warn(`No se cerraron las otras sesiones del usuario ${user.id}: ${e instanceof Error ? e.message : e}`);
    }

    // Sin sesión no hay avisos: se borran los tokens de push dados de alta con las sesiones que ya no valen (todas las
    // que tienen `jti`, menos la de este equipo). Las filas sin `jti` (altas viejas) no se tocan. Si las sesiones no se
    // pudieron cerrar, sus avisos siguen siendo legítimos y tampoco se borran.
    if (sesionesCerradas !== null) {
      try {
        const where = {
          userId: user.id,
          sessionJti: { not: null, ...(jtiActual ? { notIn: [jtiActual] } : {}) },
        };
        const r = await this.prisma.userPushEndpoint.deleteMany({ where });
        avisosQuitados = r.count;
      } catch (e) {
        avisoSesiones = AVISO_AVISOS_NO_QUITADOS;
        this.logger.warn(`No se quitaron los avisos de las sesiones cerradas del usuario ${user.id}: ${e instanceof Error ? e.message : e}`);
      }
    }

    if (this.vault) await this.vault.olvidar(user.id).catch(() => undefined);

    await this.prisma.auditLog
      .create({
        data: {
          entityType: 'Auth',
          entityId: user.id,
          action: 'PASSWORD_CHANGED_SELF',
          // Nunca la contraseña, ni la actual ni la nueva: solo que cambió, cuántas sesiones y avisos se cerraron y si algo falló.
          changes: { sesionesCerradas, avisosQuitados, cierreIncompleto: avisoSesiones !== undefined },
          userId: user.id,
          ipAddress: contexto.ip ? String(contexto.ip).slice(0, 45) : null,
          userAgent: contexto.userAgent ? String(contexto.userAgent).slice(0, 500) : null,
        },
      })
      .catch(() => undefined);

    return { ok: true, sesionesCerradas, ...(avisoSesiones ? { avisoSesiones } : {}) };
  }

  /** Bloquea la cuenta 15 minutos. Idempotente: varias peticiones que llegan juntas ponen la misma marca. */
  private async bloquear(userId: number, ahora: Date): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { lockedUntil: new Date(ahora.getTime() + MINUTOS_DE_BLOQUEO * 60_000) },
    });
  }

  private cuentaBloqueada(message: string, minutos: number): HttpException {
    return new HttpException({ code: 'CUENTA_BLOQUEADA', message, minutos }, HttpStatus.TOO_MANY_REQUESTS);
  }
}
