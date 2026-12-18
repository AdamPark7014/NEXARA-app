/**
 * Fotos de los tickets para el portal de servicio (cuenta del cliente o de su sucursal).
 *
 * El token del portal (`aud: nexara-servicio-portal`, sin `sub`) no es de personal: antes el filtro de /uploads lo
 * trataba como sesión de personal y respondía 401, así que las fotos no cargaban en web ni en las apps. Solo abre
 * evidencias de `servicio-evidencias` de tickets de ese cliente (y, si entró una sucursal, de esa sucursal).
 */

export const AUDIENCIA_PORTAL_SERVICIO = 'nexara-servicio-portal';

export type SesionPortalUploads = {
  aud?: unknown;
  tipo?: unknown;
  companyId?: unknown;
  clienteId?: unknown;
  sucursalId?: unknown;
};

type BuscaEvidencia = (where: {
  url: string;
  companyId: number;
  ticket: { clienteId: number; sucursalId?: number };
}) => Promise<{ id: number } | null>;

export const esTokenDelPortalServicio = (p: SesionPortalUploads | null | undefined): boolean => {
  const aud = p?.aud;
  return aud === AUDIENCIA_PORTAL_SERVICIO || (Array.isArray(aud) && aud.includes(AUDIENCIA_PORTAL_SERVICIO));
};

/** `true` si la ruta (relativa a /uploads) es una evidencia de un ticket que ese portal puede ver. */
export async function portalServicioPuedeVer(ruta: string, p: SesionPortalUploads, buscar: BuscaEvidencia): Promise<boolean> {
  const limpio = String(ruta ?? '').split(/[?#]/)[0];
  if (!/^\/servicio-evidencias\/[^/]+$/.test(limpio) || limpio.includes('..')) return false;
  const companyId = Number(p.companyId);
  const clienteId = Number(p.clienteId);
  if (!Number.isInteger(companyId) || companyId <= 0 || !Number.isInteger(clienteId) || clienteId <= 0) return false;
  const ticket: { clienteId: number; sucursalId?: number } = { clienteId };
  if (p.tipo === 'sucursal') {
    const sucursalId = Number(p.sucursalId);
    if (!Number.isInteger(sucursalId) || sucursalId <= 0) return false;
    ticket.sucursalId = sucursalId;
  } else if (p.tipo !== 'cliente') {
    return false;
  }
  const fila = await buscar({ url: `/uploads${limpio}`, companyId, ticket });
  return Boolean(fila);
}
