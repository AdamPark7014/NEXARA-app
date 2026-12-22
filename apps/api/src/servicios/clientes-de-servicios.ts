/**
 * Los clientes de Servicios y su cliente de operación (Adam, 22-12-2026: «las actividades deben estar casadas con la base
 * de datos de los clientes de su sección»).
 *
 * Hay tres tablas: `servicio_clientes` (la pantalla Servicios), `service_clients` (el cliente de operación, que es el que
 * guardan las actividades y los proyectos) y `sales_clients` (el padrón, con sus tipos). Antes nada unía la primera con
 * las otras: una actividad «de servicio» aceptaba cualquier cliente de operación, también el de un proyecto.
 *
 * Aquí se unen: `servicio_clientes.clienteOperacionId`. Es de Servicios quien tiene su ficha ahí y no está archivada; el
 * tipo CORPORATIVO del padrón ya no basta. Un cliente puede ser de Servicios y de Proyectos a la vez, si se da de alta
 * en las dos partes a propósito.
 */
import { ConflictException, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { prefijoSugerido } from './servicios-reglas.js';

const log = new Logger('ClientesDeServicios');

/** Filtro de Prisma sobre `serviceClient`: los que hoy están en Servicios. */
export const EN_SERVICIOS = { servicioCliente: { is: { archivadoEn: null } } } as const;

type Tx = Prisma.TransactionClient;
type Db = { $transaction<T>(f: (tx: Tx) => Promise<T>, o?: { timeout?: number }): Promise<T> };

const llano = (s: string | null | undefined): string =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** Dos altas a la vez del mismo cliente harían dos fichas: las altas de Servicios de una empresa van de una en una. */
async function candado(tx: Tx, companyId: number): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`clientes-de-servicios:${companyId}`}))`;
}

const FICHA = { id: true, name: true, legalName: true, taxId: true, tipo: true, status: true, serviceClientId: true, sectors: { select: { sector: true } } } as const;

/**
 * El cliente de operación de una ficha de Servicios: el que ya tenga, el del mismo cliente en el padrón (mismo nombre o
 * mismo RFC) o uno nuevo. No cambia los datos de nadie: al del padrón solo le suma el tipo «de servicio».
 */
export async function darleClienteDeOperacion(tx: Tx, servicioClienteId: number): Promise<number | null> {
  const s = await tx.servicioCliente.findUnique({
    where: { id: servicioClienteId },
    select: { id: true, companyId: true, nombre: true, razonSocial: true, rfc: true, contactoNombre: true, contactoCorreo: true, contactoTelefono: true, clienteOperacionId: true },
  });
  if (!s) return null;
  if (s.clienteOperacionId) return s.clienteOperacionId;

  const padron = await tx.salesClient.findMany({ where: { companyId: s.companyId }, select: FICHA, orderBy: { id: 'asc' } });
  const vigentes = padron.filter((c) => !/^inactiv/i.test(String(c.status ?? '').trim()));
  const nombre = llano(s.nombre);
  const rfc = llano(s.rfc);
  const porNombre = vigentes.filter((c) => llano(c.name) === nombre || llano(c.legalName) === nombre);
  const iguales = porNombre.length ? porNombre : rfc ? vigentes.filter((c) => llano(c.taxId) === rfc) : [];
  const deServicio = (c: (typeof iguales)[number]) => c.tipo === 'CORPORATIVO' || c.sectors.some((x) => x.sector === 'CORPORATIVO');
  const ficha =
    iguales.length > 0
      ? (iguales.find(deServicio) ?? iguales[0]!)
      : await tx.salesClient.create({
          data: {
            companyId: s.companyId,
            name: s.nombre,
            legalName: s.razonSocial,
            taxId: s.rfc,
            billingEmail: s.contactoCorreo,
            billingPhone: s.contactoTelefono,
            status: 'Activo',
            tipo: 'CORPORATIVO',
          },
          select: FICHA,
        });

  let clienteId = ficha.serviceClientId;
  // Si ese cliente de operación ya es de otra ficha de Servicios, no se le quita.
  if (clienteId && (await tx.servicioCliente.findFirst({ where: { clienteOperacionId: clienteId }, select: { id: true } }))) return null;
  if (!clienteId) {
    const nuevo = await tx.serviceClient.create({
      data: {
        companyId: s.companyId,
        name: s.nombre,
        contactName: s.contactoNombre ?? s.nombre,
        contactEmail: s.contactoCorreo,
        contactPhone: s.contactoTelefono,
        accountCode: (s.rfc?.trim() || `SC-${ficha.id}`).slice(0, 80),
        isActive: true,
      },
      select: { id: true },
    });
    clienteId = nuevo.id;
    await tx.salesClient.update({ where: { id: ficha.id }, data: { serviceClientId: clienteId } });
  }
  if (!ficha.sectors.some((x) => x.sector === 'CORPORATIVO')) {
    await tx.salesClientSector.create({ data: { salesClientId: ficha.id, sector: 'CORPORATIVO', companyId: s.companyId } });
  }
  await tx.servicioCliente.update({ where: { id: s.id }, data: { clienteOperacionId: clienteId } });
  return clienteId;
}

/**
 * Las fichas de Servicios que todavía no tienen su cliente de operación (las de antes de este cambio) lo reciben la
 * primera vez que alguien pide la lista. Normalmente no hay ninguna y cuesta una consulta. Nunca tumba a quien la pide.
 */
export async function completarClientesDeServicios(db: unknown, companyId: number | null | undefined): Promise<void> {
  if (!companyId) return;
  const prisma = db as Db & Tx;
  try {
    const faltan = await prisma.servicioCliente.findMany({
      where: { companyId, archivadoEn: null, clienteOperacionId: null },
      select: { id: true },
      take: 200,
    });
    for (const f of faltan) {
      await prisma.$transaction(async (tx) => {
        await candado(tx, companyId);
        await darleClienteDeOperacion(tx, f.id);
      });
    }
  } catch (e) {
    log.warn(`No se completaron los clientes de Servicios: ${(e as Error)?.message ?? e}`);
  }
}

/**
 * Un cliente que se da de alta «de servicio» desde el padrón o desde una actividad también queda en Servicios. Si ahí
 * está archivado no se revive solo.
 */
export async function asegurarEnServicios(
  db: unknown,
  ficha: { name: string; legalName?: string | null; taxId?: string | null; serviceClientId: number | null; companyId: number },
  creadoPorId: number | null,
): Promise<void> {
  const clienteId = ficha.serviceClientId;
  if (!clienteId) return;
  await (db as Db).$transaction(async (tx) => {
    await candado(tx, ficha.companyId);
    const todos = await tx.servicioCliente.findMany({
      where: { companyId: ficha.companyId },
      select: { id: true, nombre: true, prefijo: true, archivadoEn: true, clienteOperacionId: true },
    });
    const nombre = llano(ficha.name);
    const ya =
      todos.find((c) => c.clienteOperacionId === clienteId) ??
      todos.find((c) => c.clienteOperacionId == null && llano(c.nombre) === nombre);
    if (ya?.archivadoEn) throw new ConflictException(`${ya.nombre} está archivado en Servicios. Reactívalo ahí para volver a usarlo.`);
    if (ya) {
      if (ya.clienteOperacionId == null) await tx.servicioCliente.update({ where: { id: ya.id }, data: { clienteOperacionId: clienteId } });
      return;
    }
    await tx.servicioCliente.create({
      data: {
        companyId: ficha.companyId,
        nombre: ficha.name.trim().slice(0, 160),
        razonSocial: ficha.legalName?.trim().slice(0, 220) || null,
        rfc: ficha.taxId?.trim().toUpperCase().slice(0, 13) || null,
        prefijo: prefijoLibre(ficha.name, todos.map((c) => c.prefijo)),
        creadoPorId,
        clienteOperacionId: clienteId,
      },
    });
  });
}

/** El prefijo sugerido; si ya es de otro, con número («VEN2»). */
export function prefijoLibre(nombre: string, usados: readonly string[]): string {
  const base = prefijoSugerido(nombre);
  const ocupados = new Set(usados);
  if (!ocupados.has(base)) return base;
  for (let n = 2; ; n++) if (!ocupados.has(`${base}${n}`)) return `${base}${n}`;
}
