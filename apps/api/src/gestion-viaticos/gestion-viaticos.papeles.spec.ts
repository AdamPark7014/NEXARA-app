/**
 * Un gasto cuenta una vez y la comprobación se puede corregir antes de que la revisen (21-12-2026).
 *
 * Los mismos casos corren contra un almacén en memoria y, si hay base, contra un Postgres DESECHABLE con las
 * migraciones aplicadas y sin exigir llaves foráneas (así no hay que sembrar empresa ni personas):
 *   ALTER DATABASE nexara SET session_replication_role = replica;
 *   VIATICOS_PG_URL=postgresql://postgres@127.0.0.1:55432/nexara npx jest src/gestion-viaticos/gestion-viaticos.papeles
 */
import { PrismaClient } from '@prisma/client';
import { GestionViaticosService } from './gestion-viaticos.service.js';
import { limpiarTicket } from '../costos/vehiculos/lectura-ia.js';

const DUENO = 22;
const GESTORA = 7;
const AJENO = 33;
const ROLES: Record<number, string> = { [DUENO]: 'ing_campo', [GESTORA]: 'coord_admin', [AJENO]: 'ing_campo' };
const sesion = (id: number) => ({ id, roleKey: ROLES[id], isSuperAdmin: false });

const cumple = (fila: any, where: any): boolean =>
  Object.entries(where ?? {}).every(([k, v]: [string, any]) => {
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      if ('in' in v) return v.in.includes(fila[k]);
      if ('not' in v) return fila[k] !== v.not;
      return true;
    }
    return (fila[k] ?? null) === (v ?? null);
  });

function enMemoria() {
  const tickets: any[] = [];
  const viatico: any = {
    id: 10, companyId: 1, usuarioId: DUENO, actividadId: null, estatus: 'Pagado', motivo: 'Comida', categoria: 'ALIMENTACION', foraneo: false,
    fechaSolicitud: new Date('2026-12-10T15:00:00Z'), montoSolicitado: 250, montoAprobado: 250, montoComprobado: null, deletedAt: null,
  };
  const db: any = {
    viatico: {
      findFirst: async ({ where }: any) => (where.id === 10 ? viatico : null),
      updateMany: async ({ data }: any) => Object.assign(viatico, data),
    },
    viaticoTicket: {
      findMany: async ({ where }: any) => tickets.filter((t) => cumple(t, where)).sort((a, b) => a.id - b.id).map((t) => ({ ...t })),
      findFirst: async ({ where }: any) => {
        const t = tickets.find((x) => cumple(x, where));
        return t ? { ...t, viatico } : null;
      },
      create: async ({ data }: any) => {
        const t = { id: tickets.length + 1, createdAt: new Date(), gastoDistinto: false, motivoRechazo: null, ...data };
        tickets.push(t);
        return { ...t };
      },
      update: async ({ where, data }: any) => Object.assign(tickets.find((t) => t.id === where.id), data),
      updateMany: async ({ where, data }: any) => tickets.filter((t) => cumple(t, where)).forEach((t) => Object.assign(t, data)),
    },
    $queryRaw: async () => [],
  };
  // De una en una, como las deja el bloqueo del viático (`FOR UPDATE`) en la base real.
  let turno: Promise<unknown> = Promise.resolve();
  db.$transaction = (fn: any) => (turno = turno.catch(() => undefined).then(() => fn(db)));
  return { db, viaticoId: 10, comprobado: async () => (viatico.montoComprobado == null ? null : Number(viatico.montoComprobado)) };
}

const URL_PG = process.env['VIATICOS_PG_URL'];
const pg = URL_PG ? new PrismaClient({ datasources: { db: { url: URL_PG } } }) : null;

async function enPostgres() {
  const db = pg!;
  const v = await db.viatico.create({
    data: { companyId: 1, usuarioId: DUENO, estatus: 'Pagado', motivo: 'Comida', categoria: 'ALIMENTACION', montoSolicitado: 250, montoAprobado: 250,
      fechaSolicitud: new Date('2026-12-10T15:00:00Z') } as any,
  });
  return { db, viaticoId: v.id, comprobado: async () => {
    const f = await db.viatico.findUnique({ where: { id: v.id }, select: { montoComprobado: true } });
    return f?.montoComprobado == null ? null : Number(f.montoComprobado);
  } };
}

const almacenes: Array<[string, () => Promise<any> | any]> = [['en memoria', enMemoria]];
if (pg) almacenes.push(['en Postgres', enPostgres]);

afterAll(async () => pg?.$disconnect());

describe.each(almacenes)('un gasto, una vez (%s)', (_nombre, base) => {
  let servicio: GestionViaticosService;
  let viaticoId: number;
  let comprobado: () => Promise<number | null>;
  let avisos: jest.Mock;
  let papel: Record<string, unknown>;

  /** Sube un papel; `lee` es lo que diría la lectura. */
  const sube = async (contenido: string, lee: Record<string, unknown>, quien = DUENO) => {
    papel = { total: 250.5, fecha: '2026-12-11', legible: true, esTicket: true, concepto: 'comida', ...lee };
    return servicio.crearTicket(sesion(quien), 1, { viaticoId } as any, `/uploads/viatico-tickets/${contenido}`, Buffer.from(contenido));
  };
  const ver = (quien = DUENO) => servicio.comprobacion(sesion(quien), 1, viaticoId);

  beforeEach(async () => {
    const b = await base();
    viaticoId = b.viaticoId;
    comprobado = b.comprobado;
    avisos = jest.fn(async () => ({}));
    const lectura = { disponible: () => true, leerTicket: async () => limpiarTicket(papel) };
    // Quién es cada quien no es lo que se prueba aquí.
    servicio = new GestionViaticosService(b.db, { createNotification: avisos } as any, lectura as any);
    jest.spyOn(servicio as any, 'actor').mockImplementation(async (s: any) => ({ ...s, permissions: [], email: '', puesto: '' }));
    jest.spyOn(servicio as any, 'avisar').mockImplementation(avisos as any);
    jest.spyOn(servicio as any, 'idsPorRol').mockResolvedValue([GESTORA]);
    jest.spyOn(servicio as any, 'idsContadora').mockResolvedValue([]);
  });

  const voucher = { documento: 'PAGO', hora: '14:02', folio: '99', comercio: 'Operadora SA' };
  const nota = { documento: 'NOTA', hora: '13:58', folio: 'A-1', comercio: 'La Fonda' };

  it('el voucher y la nota escaneados juntos: dos papeles, un gasto', async () => {
    const a = await sube('voucher', voucher);
    const b = await sube('nota', nota);
    expect(b.estado).toBe('RESPALDO');
    expect(b.respaldoDeId).toBe(a.id);
    expect(b.dudas[0]).toContain('no se sumó');
    const c = await ver();
    expect(c.avance).toMatchObject({ comprobado: 250.5, tickets: 1, enRevision: 1 });
    expect(c.tickets.map((t) => [t.estado, t.puedeSeparar])).toEqual([['PENDIENTE', false], ['RESPALDO', true]]);
    // Un solo aviso a quien revisa.
    expect(avisos).toHaveBeenCalledTimes(1);
    await servicio.revisarTicket(sesion(GESTORA), 1, a.id, { accion: 'aprobar' });
    expect(await comprobado()).toBe(250.5);
  });

  it('la app reenvía la misma foto: contesta con el ticket que ya está', async () => {
    const a = await sube('foto', nota);
    const b = await sube('foto', nota);
    expect(b).toMatchObject({ id: a.id, yaEstaba: true });
    expect((await ver()).tickets).toHaveLength(1);
  });

  it('dos envíos de la misma foto al mismo tiempo guardan uno', async () => {
    await Promise.all([sube('doble', nota), sube('doble', nota)]);
    expect((await ver()).avance).toMatchObject({ comprobado: 250.5, tickets: 1 });
  });

  it('dos compras del mismo precio a distinta hora cuentan las dos, sin dudas', async () => {
    await sube('c1', { ...nota, folio: '1', hora: '08:10' });
    await sube('c2', { ...nota, folio: '2', hora: '18:40' });
    const c = await ver();
    expect(c.avance).toMatchObject({ comprobado: 501, tickets: 2 });
    expect(c.tickets.map((t) => t.dudas)).toEqual([[], []]);
    expect(c.tickets.every((t) => t.mismoGastoQue == null)).toBe(true);
  });

  it('si no se sabe, suma, lo pregunta y no deja aprobar los dos sin confirmarlo', async () => {
    const a = await sube('p1', { fecha: null, folio: null });
    const b = await sube('p2', { folio: null });
    let c = await ver(GESTORA);
    expect(c.puedeRevisar).toBe(true);
    expect(c.avance.mensaje).toContain('Si es el mismo gasto, júntalos');
    expect(c.tickets[1]).toMatchObject({ mismoGastoQue: a.id, puedeJuntar: true });
    await servicio.revisarTicket(sesion(GESTORA), 1, a.id, { accion: 'aprobar' });
    await expect(servicio.revisarTicket(sesion(GESTORA), 1, b.id, { accion: 'aprobar' })).rejects.toMatchObject({
      response: { code: 'POSIBLE_MISMO_GASTO' },
    });
    expect(await comprobado()).toBe(250.5);
    await servicio.revisarTicket(sesion(GESTORA), 1, b.id, { accion: 'aprobar', distinto: true });
    expect(await comprobado()).toBe(501);
    c = await ver(GESTORA);
    expect(c.tickets.every((t) => t.mismoGastoQue == null)).toBe(true);
  });

  it('juntar dos que ya estaban sumando: cuenta uno, y separarlos lo regresa', async () => {
    const a = await sube('j1', { fecha: null });
    const b = await sube('j2', {});
    let c = await servicio.mismoGasto(sesion(GESTORA), 1, b.id, { otroId: a.id });
    expect(c.avance).toMatchObject({ comprobado: 250.5, tickets: 1 });
    c = await servicio.otroGasto(sesion(DUENO), 1, b.id);
    expect(c.avance).toMatchObject({ comprobado: 501, tickets: 2 });
    expect(c.tickets[1].dudas).toContain('Quien gastó dice que es otro gasto.');
    // Lo dijo quien gastó: a quien revisa se le sigue preguntando hasta que lo confirme.
    expect(c.tickets[1].mismoGastoQue).toBe(a.id);
    c = await servicio.otroGasto(sesion(GESTORA), 1, b.id);
    expect(c.tickets[1].mismoGastoQue).toBeNull();
  });

  it('con uno ya aprobado, el que se vuelve respaldo es el pendiente', async () => {
    const a = await sube('k1', { fecha: null });
    const b = await sube('k2', {});
    await servicio.revisarTicket(sesion(GESTORA), 1, b.id, { accion: 'aprobar' });
    // Desde la mesa no se sabe cuál es el otro: lo encuentra la API.
    const c = await servicio.mismoGasto(sesion(GESTORA), 1, a.id, {});
    expect(c.tickets.map((t) => t.estado)).toEqual(['RESPALDO', 'APROBADO']);
    expect(await comprobado()).toBe(250.5);
  });

  it('corregir el importe recalcula y queda dicho; lo revisado ya no se cambia', async () => {
    const a = await sube('m', nota);
    const c = await servicio.corregirTicket(sesion(DUENO), 1, a.id, { monto: 205.5 });
    expect(c.avance).toMatchObject({ comprobado: 205.5, falta: 44.5 });
    expect(c.tickets[0].dudas).toEqual(['El importe se corrigió de $250.50 a $205.50.']);
    await expect(servicio.corregirTicket(sesion(DUENO), 1, a.id, { monto: 0 })).rejects.toThrow('mayor a cero');
    await servicio.revisarTicket(sesion(GESTORA), 1, a.id, { accion: 'aprobar' });
    await expect(servicio.corregirTicket(sesion(DUENO), 1, a.id, { monto: 100 })).rejects.toThrow('ya lo revisó administración');
    await expect(servicio.quitarTicket(sesion(DUENO), 1, a.id)).rejects.toThrow('ya lo revisó administración');
    expect((await ver()).tickets[0]).toMatchObject({ puedeCorregir: false, puedeQuitar: false });
  });

  it('quitar un ticket deja de sumarlo; si tenía otro papel, ese toma su lugar', async () => {
    const a = await sube('q1', voucher);
    await sube('q2', nota);
    let c = await servicio.quitarTicket(sesion(DUENO), 1, a.id);
    expect(c.tickets).toHaveLength(1);
    expect(c.tickets[0].estado).toBe('PENDIENTE');
    c = await servicio.quitarTicket(sesion(DUENO), 1, c.tickets[0].id);
    expect(c.avance).toMatchObject({ comprobado: 0, tickets: 0 });
    // Y se puede volver a subir la misma foto.
    await sube('q1', voucher);
    expect((await ver()).avance.tickets).toBe(1);
  });

  it('rechazar el que suma deja su respaldo en revisión', async () => {
    const a = await sube('r1', voucher);
    await sube('r2', nota);
    await servicio.revisarTicket(sesion(GESTORA), 1, a.id, { accion: 'rechazar', motivo: 'No se lee' });
    expect((await ver()).tickets.map((t) => t.estado)).toEqual(['RECHAZADO', 'PENDIENTE']);
  });

  it('después de aprobado se pueden seguir subiendo tickets', async () => {
    const a = await sube('s1', nota);
    await servicio.revisarTicket(sesion(GESTORA), 1, a.id, { accion: 'aprobar' });
    await sube('s2', { total: 80, folio: 'B' });
    const c = await ver();
    expect(c.puedeSubir).toBe(true);
    expect(c.avance).toMatchObject({ comprobado: 330.5, aprobado: 250.5, enRevision: 1 });
  });

  it('solo quien gastó y quien revisa tocan los tickets', async () => {
    const a = await sube('t1', nota);
    for (const f of [
      () => servicio.corregirTicket(sesion(AJENO), 1, a.id, { monto: 1 }),
      () => servicio.quitarTicket(sesion(AJENO), 1, a.id),
      () => servicio.mismoGasto(sesion(AJENO), 1, a.id, { otroId: 2 }),
      () => servicio.otroGasto(sesion(AJENO), 1, a.id),
      () => servicio.quitarTicket(sesion(GESTORA), 1, a.id),
    ]) {
      await expect(f()).rejects.toMatchObject({ status: 403 });
    }
  });

  it('no se juntan importes distintos', async () => {
    const a = await sube('u1', nota);
    const b = await sube('u2', { total: 90 });
    await expect(servicio.mismoGasto(sesion(DUENO), 1, b.id, { otroId: a.id })).rejects.toThrow('mismo importe');
  });
});
