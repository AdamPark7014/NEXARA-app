import { isCeoEquivalentEmail, PLATFORM_OWNER_EMAIL } from '../common/platform-accounts.js';
/**
 * Quién puede autorizar un gasto a mano (FIN-08 de la auditoría por perfiles, plan de finanzas
 * Ola A, aprobado por Adam el 04-12-2026).
 *
 * - Nadie autoriza un gasto suyo: ni el que lo pidió ni el que lo registró (dirección incluida;
 *   otra persona de dirección lo autoriza).
 * - Más de $5,000 lo autoriza dirección. Es el mismo tope que dispara el flujo «Aprobación de gasto
 *   operativo» (`workflow/auto-approval.service.ts`): autorizar a mano ya no se lo salta.
 * - Rechazar no se limita: frenar un gasto nunca saca dinero.
 *
 * El flujo de aprobación (`onWorkflowApproved`) no pasa por aquí: sus pasos ya dicen quién firma.
 */
export const TOPE_GASTO_SIN_DIRECCION = 5000;

export type GastoPorAutorizar = {
  usuarioId: number | null;
  createdById: number | null;
  montoSolicitado: unknown;
};

export type QuienAutoriza = { id: number | null | undefined; esDireccion: boolean };

export function motivoParaNoAutorizar(gasto: GastoPorAutorizar, actor: QuienAutoriza): string | null {
  const id = Number(actor.id) || null;
  if (id && (id === gasto.usuarioId || id === gasto.createdById)) {
    return 'Nadie autoriza un gasto suyo: pídele a otra persona que lo autorice';
  }
  const monto = Number(gasto.montoSolicitado ?? 0);
  if (Number.isFinite(monto) && monto > TOPE_GASTO_SIN_DIRECCION && !actor.esDireccion) {
    return `Los gastos de más de $${TOPE_GASTO_SIN_DIRECCION.toLocaleString('es-MX')} los autoriza dirección`;
  }
  return null;
}

/**
 * Regresar una decisión de gasto (Adam, 20-12-2026: «solo el dueño puede reabrir algo ya pagado»).
 * - Pagado → Autorizado: solo el dueño (Christian); la póliza del pago se revierte con contrapóliza.
 * - Autorizado o Rechazado → Pendiente: contabilidad o dirección; nadie regresa un gasto suyo salvo dirección.
 */
export type QuienRevierte = QuienAutoriza & { esDueno: boolean; esContabilidad: boolean };

export function motivoParaNoRevertir(
  gasto: GastoPorAutorizar & { estatusPago?: string | null },
  actor: QuienRevierte,
  que: 'gasto' | 'viático' = 'gasto',
): string | null {
  const estado = gasto.estatusPago;
  const un = que === 'gasto' ? 'un gasto' : 'un viático';
  if (estado === 'Pagado') {
    return actor.esDueno ? null : `${un[0].toUpperCase()}${un.slice(1)} ya pagado solo lo reabre el dueño`;
  }
  if (estado !== 'Aprobado' && estado !== 'Rechazado') {
    return `Solo se regresa ${un} autorizado, rechazado o pagado`;
  }
  if (!actor.esDireccion && !actor.esContabilidad) return `Solo contabilidad o dirección regresan la decisión de ${un}`;
  const id = Number(actor.id) || null;
  if (!actor.esDireccion && id && (id === gasto.usuarioId || id === gasto.createdById)) {
    return `Nadie regresa la decisión de ${un} suyo`;
  }
  return null;
}

/** Quién pide regresar la decisión, armado desde la sesión. `permisosContables`: los que cuentan como «contabilidad». */
export function quienRevierteDe(user: any, permisosContables: string[]): QuienRevierte & { nombre?: string | null } {
  const permisos: string[] = user?.permissions ?? [];
  return {
    id: user?.id,
    nombre: user?.nombre ?? null,
    esDireccion: Boolean(user?.isSuperAdmin || user?.roleKey === 'ceo' || isCeoEquivalentEmail(user?.email)),
    // El dueño es Christian (gerencia@): Adam, 20-12-2026, «solo el dueño puede reabrir algo ya pagado».
    esDueno: String(user?.email ?? '').trim().toLowerCase() === PLATFORM_OWNER_EMAIL,
    esContabilidad: permisosContables.some((p) => permisos.includes(p)),
  };
}

/**
 * Si quien mira puede regresar la decisión de este viático ahora, con las mismas reglas que `POST viatics/:id/revertir`,
 * para que web y apps solo enseñen «Regresar» o «Reabrir pago» a quien el servidor se lo va a aceptar.
 * `tickets`: comprobantes ya cargados; con ellos solo se regresa un rechazado.
 */
export function puedeRegresarViatico(
  viatico: { estatus?: string | null; usuarioId: number | null; asignadoPorId?: number | null; montoSolicitado: unknown },
  user: any,
  tickets: number,
): { regresar: boolean; reabrirPago: boolean; motivo: string | null } {
  const permisos: string[] = user?.permissions ?? [];
  const actor = quienRevierteDe(user, ['viatics.manage', 'contabilidad.manage']);
  const entra = actor.esDireccion || ['viatics.manage', 'contabilidad.manage', 'console.admin'].some((p) => permisos.includes(p));
  const no = !entra
    ? 'No tienes permiso para regresar decisiones de viáticos'
    : user?.roleKey === 'arquitecto' && !actor.esDireccion
      ? 'La regresa el project manager o dirección'
      : motivoParaNoRevertir(
        { estatusPago: viatico.estatus, usuarioId: viatico.usuarioId, createdById: viatico.asignadoPorId ?? null, montoSolicitado: viatico.montoSolicitado },
        actor,
        'viático',
      ) ??
      (tickets > 0 && viatico.estatus !== 'Rechazado' ? 'Este viático ya tiene comprobantes: resuélvelos antes de regresar la decisión.' : null);
  return { regresar: no === null, reabrirPago: no === null && viatico.estatus === 'Pagado', motivo: no };
}

/** Lo mismo que `puedeRegresarViatico` para un gasto administrativo (`POST expenses/:id/revertir`): solo contabilidad o dirección. */
export function puedeRegresarGasto(
  gasto: GastoPorAutorizar & { estatusPago?: string | null; isAdministrative?: boolean | null },
  user: any,
): { regresar: boolean; reabrirPago: boolean; motivo: string | null } {
  const permisos: string[] = user?.permissions ?? [];
  const actor = quienRevierteDe(user, ['contabilidad.manage']);
  const entra = actor.esDireccion || ['contabilidad.manage', 'console.admin'].some((p) => permisos.includes(p));
  const no = !entra
    ? 'Solo contabilidad o dirección regresan la decisión de un gasto'
    : gasto.isAdministrative === false
      ? 'Este gasto no es administrativo'
      : motivoParaNoRevertir(gasto, actor);
  return { regresar: no === null, reabrirPago: no === null && gasto.estatusPago === 'Pagado', motivo: no };
}
