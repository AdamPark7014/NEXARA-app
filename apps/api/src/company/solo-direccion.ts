import { ForbiddenException } from '@nestjs/common';
import { isCeoEquivalentEmail } from '../common/platform-accounts.js';

/** Las llaves de acceso y el plan contratado los maneja solo dirección, no cualquiera que administre la configuración. */
export function soloDireccion(user: { isSuperAdmin?: boolean | null; roleKey?: string | null; email?: string | null } | null | undefined, mensaje: string): void {
  if (user?.isSuperAdmin || user?.roleKey === 'ceo' || isCeoEquivalentEmail(user?.email)) return;
  throw new ForbiddenException(mensaje);
}
