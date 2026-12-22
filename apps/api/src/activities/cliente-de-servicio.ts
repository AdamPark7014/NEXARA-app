/**
 * ¿Un cliente de operación (`service_clients`) es de Servicios? Lo es si tiene su ficha en Servicios y no está archivada
 * (Adam, 22-12-2026). Antes bastaba el tipo corporativo del padrón, que se podía sumar sin querer. Los demás son clientes
 * de un proyecto: su trabajo es de Proyectos aunque la actividad aún no esté ligada al proyecto.
 */
import { EN_SERVICIOS } from '../servicios/clientes-de-servicios.js';

type ConServiceClient = {
  serviceClient: { findFirst(args: unknown): Promise<{ id: number } | null> };
};

export async function clienteEsDeServicio(db: unknown, clientId: number, companyId: number | null | undefined): Promise<boolean> {
  if (!clientId) return false;
  try {
    const c = await (db as ConServiceClient).serviceClient.findFirst({
      where: { id: clientId, ...(companyId ? { companyId } : {}), ...EN_SERVICIOS },
      select: { id: true },
    });
    return Boolean(c);
  } catch {
    return false;
  }
}
