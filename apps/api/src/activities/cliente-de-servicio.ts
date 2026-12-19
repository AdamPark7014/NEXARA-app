/**
 * ¿Un cliente de operación (`service_clients`) es de Servicios? Lo es si su ficha del padrón es corporativa (la misma
 * regla que ofrece «Ligar» para Servicio). Los demás son clientes de un proyecto (IPADE, Ánfora…): su trabajo es de
 * Proyectos aunque la actividad aún no esté ligada al proyecto.
 */
type ConServiceClient = {
  serviceClient: { findFirst(args: unknown): Promise<{ id: number } | null> };
};

export async function clienteEsDeServicio(db: unknown, clientId: number, companyId: number | null | undefined): Promise<boolean> {
  if (!clientId) return false;
  try {
    const c = await (db as ConServiceClient).serviceClient.findFirst({
      where: {
        id: clientId,
        ...(companyId ? { companyId } : {}),
        salesClients: { some: { OR: [{ tipo: 'CORPORATIVO' }, { sectors: { some: { sector: 'CORPORATIVO' } } }] } },
      },
      select: { id: true },
    });
    return Boolean(c);
  } catch {
    return false;
  }
}
