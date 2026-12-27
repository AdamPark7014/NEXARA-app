/**
 * Un gasto cuenta una vez y la comprobación se puede corregir antes de que la revisen (21-12-2026).
 *
 * Los mismos casos corren contra un almacén en memoria y, si hay base, contra un Postgres DESECHABLE con las
 * migraciones aplicadas y sin exigir llaves foráneas (así no hay que sembrar empresa ni personas):
 *   ALTER DATABASE nexara SET session_replication_role = replica;
 *   VIATICOS_PG_URL=postgresql://postgres@127.0.0.1:55432/nexara npx jest src/gestion-viaticos/gestion-viaticos.papeles
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
    if (k === 'OR') return v.some((o: any) => cumple(fila, o));
    if (k === 'viatico') return cumple(fila.viatico, v);
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      if ('in' in v) return v.in.includes(fila[k]);
      if ('notIn' in v) return !v.notIn.includes(fila[k]);
      if ('not' in v) return fila[k] !== v.not;
      if ('contains' in v) return String(fila[k] ?? '').includes(v.contains);
      if ('gte' in v) return fila[k] >= v.gte && fila[k] <= v.lte;
      return true;
    }
    return (fila[k] ?? null) === (v ?? null);
  });

function enMemoria() {
  const tickets: any[] = [];
  const nuevoViatico = (id: number, usuarioId: number, nombre: string) => ({
    id, companyId: 1, usuarioId, User: { nombre }, actividadId: null, estatus: 'Pagado', motivo: 'Comida', categoria: 'ALIMENTACION', foraneo: false,
    fechaSolicitud: new Date('2026-12-10T15:00:00Z'), montoSolicitado: 250, montoAprobado: 250, montoComprobado: null, deletedAt: null,
  });
  const viaticos: any[] = [nuevoViatico(10, DUENO, 'Erick'), nuevoViatico(11, AJENO, 'Ana')];
  const [viatico] = viaticos;
  const conViatico = (t: any) => ({ ...t, viatico: viaticos.find((v) => v.id === t.viaticoId) });
  const db: any = {
    viatico: {
      findFirst: async ({ where }: any) => viaticos.find((v) => v.id === where.id) ?? null,
      updateMany: async ({ where, data }: any) => Object.assign(viaticos.find((v) => v.id === where.id), data),
    },
    viaticoTicket: {
      findMany: async ({ where }: any) => tickets.map(conViatico).filter((t) => cumple(t, where)).sort((a, b) => a.id - b.id),
      findFirst: async ({ where }: any) => {
        const t = tickets.find((x) => cumple(x, where));
        return t ? conViatico(t) : null;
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
  return { db, viaticoId: 10, otroViaticoId: 11, comprobado: async () => (viatico.montoComprobado == null ? null : Number(viatico.montoComprobado)) };
}

const URL_PG = process.env['VIATICOS_PG_URL'];
const pg = URL_PG ? new PrismaClient({ datasources: { db: { url: URL_PG } } }) : null;

async function enPostgres() {
  const db = pg!;
  // Los casos anteriores repiten números y horas a propósito: que no cuenten como «otro viático» de este.
  await db.viatico.updateMany({ where: { companyId: 1, deletedAt: null }, data: { deletedAt: new Date() } });
  for (const [id, nombre] of [[DUENO, 'Erick'], [AJENO, 'Ana']] as const) {
    await db.user.upsert({ where: { id }, update: { nombre }, create: { id, nombre, email: `papeles-${id}@prueba.local`, passwordHash: 'x', roleId: 1, departmentId: 1 } });
  }
  const crear = (usuarioId: number) => db.viatico.create({
    data: { companyId: 1, usuarioId, estatus: 'Pagado', motivo: 'Comida', categoria: 'ALIMENTACION', montoSolicitado: 250, montoAprobado: 250,
      fechaSolicitud: new Date('2026-12-10T15:00:00Z') } as any,
  });
  const v = await crear(DUENO);
  const otro = await crear(AJENO);
  return { db, viaticoId: v.id, otroViaticoId: otro.id, comprobado: async () => {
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
  let otroViaticoId: number;
  let comprobado: () => Promise<number | null>;
  let db: any;
  let avisos: jest.Mock;
  let papel: Record<string, unknown>;
  let lectura: any;
  let lecturas: Map<string, unknown>;

  /** Sube un papel; `lee` es lo que diría la lectura. */
  const sube = async (contenido: string, lee: Record<string, unknown>, quien = DUENO, donde = quien === AJENO ? otroViaticoId : viaticoId) => {
    papel = { total: 250.5, fecha: '2026-12-11', legible: true, esTicket: true, concepto: 'comida', ...lee };
    return servicio.crearTicket(sesion(quien), 1, { viaticoId: donde } as any, `/uploads/viatico-tickets/${contenido}`, Buffer.from(contenido));
  };
  const ver = (quien = DUENO) => servicio.comprobacion(sesion(quien), 1, viaticoId);

  beforeEach(async () => {
    const b = await base();
    viaticoId = b.viaticoId;
    otroViaticoId = b.otroViaticoId;
    comprobado = b.comprobado;
    db = b.db;
    avisos = jest.fn(async () => ({}));
    lecturas = new Map();
    lectura = {
      disponible: jest.fn(() => true),
      leerTicket: jest.fn(async (_empresa: number, foto: Buffer) => {
        const leido = limpiarTicket(papel);
        lecturas.set(String(foto), leido);
        return leido;
      }),
      ticketYaLeido: (_empresa: number, foto: Buffer) => lecturas.get(String(foto)) ?? null,
    };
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
    await sube('c1', { ...nota, total: 80, folio: '1', hora: '08:10' });
    await sube('c2', { ...nota, total: 80, folio: '2', hora: '18:40' });
    const c = await ver();
    expect(c.avance).toMatchObject({ comprobado: 160, tickets: 2 });
    expect(c.tickets.map((t) => t.dudas)).toEqual([[], []]);
    expect(c.tickets.every((t) => t.mismoGastoQue == null)).toBe(true);
  });

  it('si no se sabe, no suma, lo pregunta y no deja aprobar los dos sin confirmarlo', async () => {
    const a = await sube('p1', { fecha: null, folio: null });
    const b = await sube('p2', { folio: null });
    let c = await ver(GESTORA);
    expect(c.puedeRevisar).toBe(true);
    expect(c.avance).toMatchObject({ comprobado: 250.5, tickets: 1, sinConfirmar: 1 });
    expect(c.avance.mensaje).toContain('parece repetido');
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

  it('quien revisa ve en cada ticket si le toca aprobarlo; quien gastó, no', async () => {
    const a = await sube('v1', nota);
    expect((await ver(GESTORA)).tickets[0].puedeAprobar).toBe(true);
    expect((await ver(DUENO)).tickets[0].puedeAprobar).toBe(false);
    await servicio.revisarTicket(sesion(GESTORA), 1, a.id, { accion: 'aprobar' });
    expect((await ver(GESTORA)).tickets[0].puedeAprobar).toBe(false);
  });

  it('el aviso de un ticket nuevo abre ese viático, donde se ve la foto y se aprueba', async () => {
    await sube('w1', nota);
    expect(avisos.mock.calls[0][1]).toMatchObject({ type: 'VIATICO_TICKET_NUEVO', relatedUrl: `/erp/finance/viatics?highlight=${viaticoId}` });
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

  describe('la foto de los viáticos de antes (22-12-2026: nadie podía dar por buena esa comprobación)', () => {
    const FOTO = '/uploads/viatics/foto-de-antes.jpg';
    const conFoto = (extra: Record<string, unknown> = {}) =>
      db.viatico.updateMany({ where: { id: viaticoId }, data: { ticketEvidenciaUrl: FOTO, ...extra } });

    it('administración escribe su total: queda como ticket aprobado y el viático se cierra', async () => {
      await conFoto();
      expect(await ver(GESTORA)).toMatchObject({ fotoDeAntes: FOTO, puedeRegistrarFoto: true });
      expect(await ver()).toMatchObject({ fotoDeAntes: FOTO, puedeRegistrarFoto: false });
      const c = await servicio.registrarFoto(sesion(GESTORA), 1, viaticoId, { monto: 250 });
      expect(c.tickets.map((t) => [t.estado, t.monto, t.fotoUrl])).toEqual([['APROBADO', 250, FOTO]]);
      expect(c.avance.desglose).toBe('Comprobado $250.00 de $250.00');
      expect(c.fotoDeAntes).toBeNull();
      expect(await comprobado()).toBe(250);
    });

    it('lo que falte se completa con otro ticket: aprobarlo no borra lo de la foto', async () => {
      await conFoto();
      await servicio.registrarFoto(sesion(GESTORA), 1, viaticoId, { monto: 100 });
      const t = await sube('resto', { ...nota, total: 150 });
      expect((await ver()).avance.desglose).toBe('Comprobado $100.00 de $250.00 · En revisión $150.00');
      await servicio.revisarTicket(sesion(GESTORA), 1, t.id, { accion: 'aprobar' });
      expect(await comprobado()).toBe(250);
    });

    it('lo que administración ya había registrado a mano tampoco se pierde', async () => {
      await conFoto({ montoComprobado: 100, comprobadoPorId: GESTORA });
      expect((await ver(GESTORA)).avance).toMatchObject({ aprobado: 100, falta: 150, desglose: 'Comprobado $100.00 de $250.00 · Falta $150.00' });
      const t = await sube('resto', { ...nota, total: 150 });
      await servicio.revisarTicket(sesion(GESTORA), 1, t.id, { accion: 'aprobar' });
      expect(await comprobado()).toBe(250);
    });

    it('si el importe lo puso quien gastó, su foto queda por revisar', async () => {
      await conFoto({ montoComprobado: 100, comprobadoPorId: DUENO });
      const t = await sube('resto', { ...nota, total: 150 });
      await servicio.revisarTicket(sesion(GESTORA), 1, t.id, { accion: 'aprobar' });
      expect(await comprobado()).toBe(150);
      expect((await ver()).avance.desglose).toBe('Comprobado $150.00 de $250.00 · En revisión $100.00');
    });

    it('si el ticket nuevo es el mismo gasto que la foto, se pregunta y se juntan', async () => {
      await conFoto({ montoComprobado: 250, comprobadoPorId: GESTORA });
      const t = await sube('igual', { ...nota, total: 250 });
      await expect(servicio.revisarTicket(sesion(GESTORA), 1, t.id, { accion: 'aprobar' })).rejects.toMatchObject({ response: { code: 'POSIBLE_MISMO_GASTO' } });
      const c = await servicio.mismoGasto(sesion(GESTORA), 1, t.id, {});
      expect(c.avance).toMatchObject({ aprobado: 250, comprobado: 250, enRevision: 0 });
      expect(await comprobado()).toBe(250);
    });

    it('si la rechaza, pide el motivo, avisa a quien gastó y ya no sale por revisar', async () => {
      await conFoto();
      await expect(servicio.registrarFoto(sesion(GESTORA), 1, viaticoId, { accion: 'rechazar' })).rejects.toThrow('motivo');
      const c = await servicio.registrarFoto(sesion(GESTORA), 1, viaticoId, { accion: 'rechazar', motivo: 'No se lee' });
      expect(c.fotoDeAntes).toBeNull();
      expect(c.tickets.map((t) => [t.estado, t.motivoRechazo])).toEqual([['RECHAZADO', 'No se lee']]);
      expect(c.avance.desglose).toBe('Comprobado $0.00 de $250.00 · Falta $250.00');
      expect(await comprobado()).toBeNull();
      expect(avisos).toHaveBeenCalledWith([DUENO], expect.objectContaining({ type: 'VIATICO_TICKET_RECHAZADO' }));
    });

    it('no la registra quien gastó, ni dos veces, ni sin foto o sin importe', async () => {
      await expect(servicio.registrarFoto(sesion(GESTORA), 1, viaticoId, { monto: 250 })).rejects.toThrow('no tiene foto');
      await conFoto();
      await expect(servicio.registrarFoto(sesion(DUENO), 1, viaticoId, { monto: 250 })).rejects.toThrow('administración');
      await expect(servicio.registrarFoto(sesion(GESTORA), 1, viaticoId, { monto: 0 })).rejects.toThrow('mayor a cero');
      await servicio.registrarFoto(sesion(GESTORA), 1, viaticoId, { monto: 250 });
      await expect(servicio.registrarFoto(sesion(GESTORA), 1, viaticoId, { monto: 250 })).rejects.toThrow('ya está');
    });
  });

  describe('la IA lee la foto de antes y pone el total (22-12-2026: «ella aprueba o edita el monto si es que está mal»)', () => {
    const FOTO = '/uploads/viatics/foto-de-antes.jpg';
    const gasolina = { total: 200, litros: 10, precioLitro: 20, fecha: '2026-12-09', hora: '12:55', folio: 'B-7', comercio: 'Gasolinera Ejemplo', legible: true, esTicket: true };
    const leer = (quien = GESTORA) => servicio.leerFoto(sesion(quien), 1, viaticoId);
    beforeEach(async () => {
      await db.viatico.updateMany({ where: { id: viaticoId }, data: { ticketEvidenciaUrl: FOTO } });
      jest.spyOn(servicio as any, 'archivoGuardado').mockResolvedValue(Buffer.from('foto-de-antes'));
      papel = gasolina;
    });

    it('propone el total sin guardar ni aprobar nada', async () => {
      expect(await leer()).toMatchObject({ importe: 200, fecha: '2026-12-09', comercio: 'Gasolinera Ejemplo', revisar: false, mensaje: expect.stringContaining('Compáralo con la foto') });
      expect((await ver(GESTORA)).tickets).toEqual([]);
      expect(await comprobado()).toBeNull();
    });

    it('al aprobarlo queda con la fecha, el comercio y el folio del ticket, sin volver a leerlo', async () => {
      await leer();
      await servicio.registrarFoto(sesion(GESTORA), 1, viaticoId, { monto: 200 });
      const [t] = await db.viaticoTicket.findMany({ where: { viaticoId } });
      expect(t).toMatchObject({ estado: 'APROBADO', tipo: 'GASOLINA', estacionComercio: 'Gasolinera Ejemplo', folioTicket: 'B-7', horaTicket: '12:55' });
      expect(t.fechaHora.toISOString()).toBe('2026-12-09T18:55:00.000Z');
      expect(t.notas).toContain('lo confirmó');
      expect(lectura.leerTicket).toHaveBeenCalledTimes(1);
      expect(await comprobado()).toBe(200);
    });

    it('si quien revisa lo corrige, cuenta lo que puso y queda dicho qué leyó la IA', async () => {
      await leer();
      await servicio.registrarFoto(sesion(GESTORA), 1, viaticoId, { monto: 210.5 });
      const [t] = await db.viaticoTicket.findMany({ where: { viaticoId } });
      expect(t.notas).toContain('la IA leyó $200.00 y quien la revisó puso $210.50');
      expect(await comprobado()).toBe(210.5);
    });

    it('lo que no cuadra se propone avisando', async () => {
      papel = { ...gasolina, totalEnLetra: 260 };
      expect(await leer()).toMatchObject({ importe: 260, revisar: true, mensaje: expect.stringContaining('no cuadra') });
    });

    it('si no se puede leer, dice que se escriba a mano y se puede aprobar igual', async () => {
      papel = { ...gasolina, total: null, litros: null };
      expect(await leer()).toMatchObject({ importe: null, mensaje: 'No se alcanza a leer el total. Escríbelo tú.' });
      papel = { ...gasolina, esTicket: false };
      expect(await leer()).toMatchObject({ importe: null, mensaje: expect.stringContaining('no parece un ticket') });
      lectura.leerTicket.mockRejectedValueOnce(new Error('sin saldo'));
      expect(await leer()).toMatchObject({ importe: null, mensaje: expect.stringContaining('No se pudo leer') });
      (servicio as any).archivoGuardado.mockResolvedValueOnce(null);
      expect(await leer()).toMatchObject({ importe: null, mensaje: expect.stringContaining('No se pudo leer') });
      lectura.disponible.mockReturnValueOnce(false);
      expect(await leer()).toMatchObject({ importe: null, mensaje: expect.stringContaining('no está disponible') });
      await servicio.registrarFoto(sesion(GESTORA), 1, viaticoId, { monto: 250 });
      expect(await comprobado()).toBe(250);
    });

    it('solo quien revisa la manda a leer', async () => {
      await expect(leer(DUENO)).rejects.toThrow('administración');
      await expect(leer(AJENO)).rejects.toThrow('administración');
      expect(lectura.leerTicket).not.toHaveBeenCalled();
    });
  });

  describe('el mismo ticket en otro viático (22-12-2026: «que la ia guarde como el numero de serie del ticket para que no los repitan»)', () => {
    const gasolina = { total: 200, litros: 10, precioLitro: 20, fecha: '2026-12-11', hora: '12:55', folio: 'Comprobante: T-20450', comercio: 'Gasolinera Ejemplo' };
    const verAna = (quien = GESTORA) => servicio.comprobacion(sesion(quien), 1, otroViaticoId);

    it('otra persona lo sube con otra foto y se lee otro día: no suma y dice con cuál se repite', async () => {
      const a = await sube('foto-erick', gasolina);
      expect(a.folioTicket).toBe('T-20450');
      const b = await sube('foto-ana', { ...gasolina, folio: 't 20450', fecha: '2026-12-10', hora: null }, AJENO);
      expect(b.estado).toBe('PENDIENTE');
      expect(b.dudas[0]).toMatch(/^Este ticket ya está en otro viático \(número T-20450\): el de Erick, «Comida», por \$200\.00, subido el .+\.$/);
      expect(b.avance).toMatchObject({ comprobado: 0, tickets: 0, sinConfirmar: 1 });
      // El primero sigue igual, y el aviso a quien revisa ya lo dice.
      expect((await ver()).avance).toMatchObject({ comprobado: 200, sinConfirmar: 0 });
      expect(avisos).toHaveBeenLastCalledWith([GESTORA], expect.objectContaining({ message: expect.stringContaining('ya está en otro viático') }));
      for (const quien of [GESTORA, AJENO]) {
        const [t] = (await verAna(quien)).tickets;
        expect(t.yaEstaEn).toContain('el de Erick');
        expect(t.dudas[0]).toContain('el de Erick');
      }
    });

    it('no se aprueba sin confirmarlo; si de verdad es otro gasto, se confirma y cuenta', async () => {
      await sube('foto-erick', gasolina);
      const b = await sube('foto-ana', gasolina, AJENO);
      await expect(servicio.revisarTicket(sesion(GESTORA), 1, b.id, { accion: 'aprobar' })).rejects.toMatchObject({
        response: { code: 'POSIBLE_MISMO_GASTO', message: expect.stringContaining('el de Erick') },
      });
      await servicio.revisarTicket(sesion(GESTORA), 1, b.id, { accion: 'aprobar', distinto: true });
      expect((await verAna()).avance).toMatchObject({ aprobado: 200 });
    });

    it('«Es otro gasto» de quien revisa lo deja sumar; quien lo subió no puede saltárselo', async () => {
      await sube('foto-erick', gasolina);
      const b = await sube('foto-ana', gasolina, AJENO);
      expect((await servicio.otroGasto(sesion(AJENO), 1, b.id)).avance).toMatchObject({ comprobado: 0, sinConfirmar: 1 });
      const c = await servicio.otroGasto(sesion(GESTORA), 1, b.id);
      expect(c.avance).toMatchObject({ comprobado: 200, sinConfirmar: 0 });
      expect(c.tickets[0].yaEstaEn).toBeNull();
    });

    it('«Es el mismo»: quien revisa lo rechaza con el motivo escrito; quien lo subió lo quita', async () => {
      await sube('foto-erick', gasolina);
      const b = await sube('foto-ana', gasolina, AJENO);
      const c = await servicio.mismoGasto(sesion(GESTORA), 1, b.id, {});
      expect(c.tickets.map((t) => [t.estado, t.motivoRechazo])).toEqual([['RECHAZADO', expect.stringMatching(/el de Erick.*[^.]$/)]]);
      const d = await sube('foto-ana-2', gasolina, AJENO);
      expect((await servicio.mismoGasto(sesion(AJENO), 1, d.id, {})).tickets.map((t) => t.id)).toEqual([b.id]);
    });

    it('si el primero se rechaza o se quita, el otro vuelve a sumar', async () => {
      const a = await sube('foto-erick', gasolina);
      const b = await sube('foto-ana', gasolina, AJENO);
      await servicio.quitarTicket(sesion(DUENO), 1, a.id);
      const t = await db.viaticoTicket.findFirst({ where: { id: b.id } });
      expect(t.notas ?? '').not.toContain('otro viático');
      expect((await verAna()).avance).toMatchObject({ comprobado: 200, sinConfirmar: 0 });
    });

    it('uno que ya estaba repetido antes de este cambio también se detiene', async () => {
      await sube('foto-erick', gasolina);
      const b = await sube('foto-ana', gasolina, AJENO);
      await db.viaticoTicket.updateMany({ where: { id: b.id }, data: { notas: null } });
      const c = await verAna();
      expect(c.avance).toMatchObject({ comprobado: 0, sinConfirmar: 1 });
      expect(c.avance.desglose).toBe('Comprobado $0.00 de $250.00 · Falta $250.00 · 1 ticket repetido sin confirmar');
      await expect(servicio.revisarTicket(sesion(GESTORA), 1, b.id, { accion: 'aprobar' })).rejects.toMatchObject({ response: { code: 'POSIBLE_MISMO_GASTO' } });
    });

    it('el mismo número en otro negocio, o lo mismo sin número ni hora, son gastos distintos', async () => {
      await sube('a', { ...nota, folio: '20450', total: 80 });
      const b = await sube('b', { ...gasolina, folio: '20450' }, AJENO);
      expect(b.dudas).toEqual(['Es un ticket de gasolina y el viático es de comida.']);
      await sube('c', { ...nota, folio: null, hora: null, total: 90 });
      expect((await sube('d', { ...nota, folio: null, hora: null, total: 90 }, AJENO)).dudas).toEqual([]);
    });

    it('dentro del mismo viático: dice con cuál se repite, y pregunta si se leyó otro importe u otra fecha', async () => {
      await sube('a', gasolina);
      const b = await sube('b', { ...gasolina, hora: null });
      expect(b).toMatchObject({ estado: 'RESPALDO', dudas: ['Es el mismo ticket (número T-20450) que ya está en este viático por $200.00: no se sumó otra vez.'] });
      const c = await sube('c', { ...gasolina, total: 20, litros: 1 });
      expect(c.dudas).toContain('Tiene el mismo número que otro ticket de este viático: revisa si es el mismo.');
      const d = await sube('d', { ...gasolina, fecha: '2026-12-09' });
      expect(d.dudas.join(' ')).toContain('Mismo importe que otro ticket');
      expect((await ver()).avance).toMatchObject({ comprobado: 200, tickets: 1, sinConfirmar: 2 });
    });

    describe('en la foto suelta de un viático de antes', () => {
      beforeEach(async () => {
        await db.viatico.updateMany({ where: { id: viaticoId }, data: { ticketEvidenciaUrl: '/uploads/viatics/suelta.jpg' } });
        jest.spyOn(servicio as any, 'archivoGuardado').mockResolvedValue(Buffer.from('suelta'));
        await sube('foto-ana', gasolina, AJENO);
      });

      it('avisa al leerla y no la aprueba sin confirmarlo; la foto se queda como estaba', async () => {
        expect(await servicio.leerFoto(sesion(GESTORA), 1, viaticoId)).toMatchObject({ importe: 200, revisar: true, mensaje: expect.stringContaining('el de Ana') });
        await expect(servicio.registrarFoto(sesion(GESTORA), 1, viaticoId, { monto: 200 })).rejects.toMatchObject({ response: { code: 'POSIBLE_MISMO_GASTO' } });
        expect((await ver(GESTORA)).tickets).toEqual([]);
        const c = await servicio.registrarFoto(sesion(GESTORA), 1, viaticoId, { monto: 200, distinto: true });
        expect(c.avance).toMatchObject({ aprobado: 200 });
      });

      it('si la API se reinició, la vuelve a leer al aprobar; si la IA falla, se aprueba con lo escrito', async () => {
        await expect(servicio.registrarFoto(sesion(GESTORA), 1, viaticoId, { monto: 200 })).rejects.toMatchObject({ response: { code: 'POSIBLE_MISMO_GASTO' } });
        lecturas.clear();
        lectura.leerTicket.mockRejectedValueOnce(new Error('sin saldo'));
        expect((await servicio.registrarFoto(sesion(GESTORA), 1, viaticoId, { monto: 200 })).avance).toMatchObject({ aprobado: 200 });
      });
    });
  });

  describe('lo que la IA no leyó con seguridad (22-12-2026: «que en serio lo lea muy bien»)', () => {
    const conDuda = { ...nota, folio: 'T-20450', hora: null, dudosos: ['folio'] };

    it('el número dudoso se guarda marcado y quien revisa lo ve', async () => {
      const t = await sube('d1', { ...conDuda, dudosos: ['folio', 'fecha'] });
      expect(t.dudas).toContain('No se lee con seguridad: el número del ticket y la fecha.');
      expect((await ver(GESTORA)).tickets[0].dudas).toContain('No se lee con seguridad: el número del ticket y la fecha.');
    });

    it('un número dudoso no junta dos tickets solo: pregunta, y mientras no suma', async () => {
      await sube('d2', { ...conDuda, dudosos: [] });
      const b = await sube('d3', conDuda);
      expect(b.estado).toBe('PENDIENTE');
      expect(b.dudas.join(' ')).toContain('revisa si es el mismo');
      expect((await ver()).avance).toMatchObject({ comprobado: 250.5, sinConfirmar: 1 });
    });

    it('en otro viático, el número dudoso también se detiene hasta confirmarlo', async () => {
      await sube('d4', { ...conDuda, dudosos: [] }, AJENO);
      const b = await sube('d5', conDuda);
      expect(b.dudas[0]).toContain('ya está en otro viático');
      expect((await ver()).avance).toMatchObject({ comprobado: 0, sinConfirmar: 1 });
    });
  });

  it('para leer un comprobante solo se abren las carpetas de viáticos', async () => {
    const raiz = mkdtempSync(join(tmpdir(), 'viaticos-'));
    const antes = process.env['UPLOADS_ROOT'];
    process.env['UPLOADS_ROOT'] = raiz;
    try {
      mkdirSync(join(raiz, 'viatics'));
      writeFileSync(join(raiz, 'viatics', 'a.jpg'), 'foto');
      writeFileSync(join(raiz, 'secreto.txt'), 'no');
      const abre = (url: string) => (servicio as any).archivoGuardado(url);
      expect(String(await abre('/uploads/viatics/a.jpg'))).toBe('foto');
      for (const url of ['/uploads/viatics/../secreto.txt', '/uploads/viatics/..', '/uploads/secreto.txt', 'https://otro.sitio/uploads/viatics/a.jpg', '/uploads/viatics/no-esta.jpg']) {
        expect(await abre(url)).toBeNull();
      }
    } finally {
      if (antes === undefined) delete process.env['UPLOADS_ROOT'];
      else process.env['UPLOADS_ROOT'] = antes;
      rmSync(raiz, { recursive: true, force: true });
    }
  });

  describe('un tercer papel igual (22-12-2026: el viático pasó de contar doble a contar triple)', () => {
    /** Un ticket de antes: sin clase de papel ni huella de la foto, sumando. */
    const viejo = (mas: Record<string, unknown> = {}) => db.viaticoTicket.create({
      data: { companyId: 1, viaticoId, usuarioId: DUENO, tipo: 'COMIDA', monto: 250.5, fechaHora: new Date('2026-12-11T18:00:00Z'), fotoUrl: '/uploads/viejo.jpg', estado: 'PENDIENTE', ...mas },
    });

    it('los dos de antes ya no suman doble, sin tocar sus datos', async () => {
      await viejo();
      await viejo();
      const c = await ver();
      expect(c.avance).toMatchObject({ comprobado: 250.5, tickets: 1, sinConfirmar: 1 });
      expect(c.tickets.map((t: any) => t.estado)).toEqual(['PENDIENTE', 'PENDIENTE']);
    });

    it.each([
      ['sin nada que leer', { fecha: null, folio: null }],
      ['la foto recomprimida, con otra huella', { hora: '12:00', comercio: 'La Fonda' }],
      ['leído a otra hora del mismo negocio', { ...nota, hora: '18:40', folio: 'Z' }],
      ['leído con otro día', { ...nota, fecha: '2026-12-13' }],
    ])('el tercero, %s, tampoco suma', async (_caso, lee) => {
      await viejo({ estacionComercio: 'La Fonda', horaTicket: '12:00' });
      await viejo();
      await sube('tercero', lee);
      const c = await ver();
      expect(c.tickets).toHaveLength(3);
      expect(c.avance).toMatchObject({ comprobado: 250.5, tickets: 1 });
    });

    it('si administración aprueba uno, los otros siguen sin sumar y no se aprueban sin confirmarlo', async () => {
      await viejo();
      await viejo();
      const tercero = await sube('t3', { ...nota, fecha: '2026-12-13' });
      await servicio.revisarTicket(sesion(GESTORA), 1, tercero.id, { accion: 'aprobar' });
      const c = await ver(GESTORA);
      expect(c.avance).toMatchObject({ comprobado: 250.5, aprobado: 250.5, sinConfirmar: 2 });
      for (const t of c.tickets.filter((x: any) => x.estado === 'PENDIENTE')) {
        await expect(servicio.revisarTicket(sesion(GESTORA), 1, t.id, { accion: 'aprobar' })).rejects.toMatchObject({ response: { code: 'POSIBLE_MISMO_GASTO' } });
      }
      expect(await comprobado()).toBe(250.5);
      // Desde la mesa, sin decir cuál es el otro, los dos se juntan con el aprobado.
      await servicio.mismoGasto(sesion(GESTORA), 1, c.tickets[1].id, {});
      const fin = await servicio.mismoGasto(sesion(GESTORA), 1, c.tickets[0].id, {});
      expect(fin.tickets.map((t: any) => t.estado)).toEqual(['RESPALDO', 'RESPALDO', 'APROBADO']);
    });

    it('la mesa avisa cuál no suma', async () => {
      const a = await viejo();
      const b = await viejo();
      const vistos = [a, b].map((t) => ({ ...t, viaticoId, fechaLimiteFacturacion: null, createdAt: new Date(), viatico: { User: { nombre: 'Persona' }, motivo: 'x', montoAprobado: 250, montoSolicitado: 250, tickets: [a, b] }, respaldos: [] }));
      const otro: any = { findMany: async ({ where }: any) => (where.estado === 'PENDIENTE' ? vistos : []) };
      const mesa = new GestionViaticosService(new Proxy({} as any, { get: (_t, tabla) => (tabla === 'viaticoTicket' ? otro : { findMany: async () => [] }) }), {} as any, { disponible: () => true } as any);
      jest.spyOn(mesa as any, 'actor').mockResolvedValue({ ...sesion(GESTORA), permissions: [], email: '', puesto: '' });
      const filas = (await mesa.bandeja(sesion(GESTORA), 1)).items.filter((f: any) => f.clave.startsWith('ticket_pend'));
      expect(filas.map((f: any) => f.resumen.includes('no suma hasta confirmar'))).toEqual([false, true]);
    });

    it('«Es el mismo gasto» en los repetidos deja un ticket con sus otros dos papeles', async () => {
      await viejo();
      await viejo();
      await sube('t3', {});
      for (let i = 0; i < 2; i++) {
        const t = (await ver(GESTORA)).tickets.find((x: any) => x.mismoGastoQue != null)!;
        await servicio.mismoGasto(sesion(GESTORA), 1, t.id, { otroId: t.mismoGastoQue });
      }
      const c = await ver(GESTORA);
      expect(c.tickets.map((t: any) => t.estado)).toEqual(['PENDIENTE', 'RESPALDO', 'RESPALDO']);
      expect(c.avance).toMatchObject({ comprobado: 250.5, tickets: 1, sinConfirmar: 0 });
    });

    it('si de verdad son dos gastos, quien gastó lo dice y suma', async () => {
      await viejo();
      const b = await viejo();
      const c = await servicio.otroGasto(sesion(DUENO), 1, b.id);
      expect(c.avance).toMatchObject({ comprobado: 501, tickets: 2, sinConfirmar: 0 });
    });
  });
});
