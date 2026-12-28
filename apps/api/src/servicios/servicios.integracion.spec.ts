/**
 * Prueba de punta a punta contra una base Postgres desechable (nunca producción).
 * Corre solo con SERVICIOS_DB_URL, p. ej. postgresql://postgres@localhost:55491/nexara_servicios.
 */
import { PrismaClient } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { ServiciosService } from './servicios.service.js';
import { ServiciosPortalService } from './servicios-portal.service.js';

const URL_DB = process.env.SERVICIOS_DB_URL;
const d = URL_DB ? describe : describe.skip;

d('Servicios de punta a punta (base desechable)', () => {
  // Se arma en beforeAll: con describe.skip el cuerpo igual se evalúa y en CI no hay base (SERVICIOS_DB_URL).
  let prisma: PrismaClient;
  let s: ServiciosService;
  let portal: ServiciosPortalService;
  beforeAll(() => {
    prisma = new PrismaClient({ datasources: { db: { url: URL_DB } } });
    s = new ServiciosService(prisma as any);
    portal = new ServiciosPortalService(prisma as any, new JwtService({ secret: 'solo-prueba' }), s);
  });
  const EMP = 1;
  const luis = { id: 7, orgRoleKey: 'dir_operaciones' };
  const liz = { id: 68, orgRoleKey: 'coord_admin' };
  const jose = { id: 39, orgRoleKey: 'ing_soporte' };
  const ivan = { id: 10, orgRoleKey: 'ing_campo' };
  const sufijo = String(Date.now()).slice(-5);
  let clienteId = 0;
  let sucursalId = 0;

  afterAll(async () => {
    if (clienteId) {
      await prisma.viatico.deleteMany({ where: { servicioClienteId: clienteId } });
      await prisma.servicioEstancia.deleteMany({ where: { clienteId } });
      await prisma.servicioTicket.deleteMany({ where: { clienteId } });
      await prisma.servicioCliente.delete({ where: { id: clienteId } });
    }
    await prisma?.$disconnect();
  });

  it('alta de cliente, sucursal y accesos', async () => {
    const c = await s.crearCliente(luis, EMP, { nombre: `TASK US prueba ${sufijo}`, prefijo: `T${sufijo.slice(-3)}` });
    clienteId = c.id;
    await expect(s.crearCliente(ivan, EMP, { nombre: 'X' })).rejects.toThrow(/acceso/);
    sucursalId = (await s.crearSucursalInterna(luis, EMP, clienteId, { nombre: 'Torre Puebla', clave: 'PUE-1', ciudad: 'Puebla' })).id;
    await expect(s.crearSucursalInterna(luis, EMP, clienteId, { nombre: 'Otra', clave: 'PUE-1' })).rejects.toThrow(/ya es de/);
    await expect(s.accesoCliente(liz, EMP, clienteId, { correo: 'a@b.mx', contrasena: 'Clave12345x' })).rejects.toThrow(/Christian, Luis o David/);
    await s.accesoCliente(luis, EMP, clienteId, { correo: `cliente${sufijo}@prueba.test`, contrasena: 'Clave12345x' });
    await s.accesoSucursal(luis, EMP, sucursalId, { correo: `suc${sufijo}@prueba.test`, contrasena: 'Clave12345x' });
    await expect(
      s.accesoSucursal(luis, EMP, sucursalId, { correo: `cliente${sufijo}@prueba.test`, contrasena: 'Clave12345x' }),
    ).rejects.toThrow(/otro cliente o sucursal/);
  });

  it('la sucursal levanta tickets con folio propio del cliente', async () => {
    await expect(portal.entrar(`suc${sufijo}@prueba.test`, 'mala')).rejects.toThrow(/incorrectos/);
    const { token, tipo } = await portal.entrar(`suc${sufijo}@prueba.test`, 'Clave12345x');
    expect(tipo).toBe('sucursal');
    const ses = portal.verificar(token);
    const t1 = await portal.levantar(ses, { titulo: 'Se cayó el POS 7', descripcion: 'no podemos vender' });
    const t2 = await portal.levantar(ses, { titulo: 'Formatear computadora de gerencia' });
    expect(t1.folio).toMatch(/-0001$/);
    expect(t2.folio).toMatch(/-0002$/);
    const lista = await portal.tickets(ses, 'abiertos');
    expect(lista.map((t) => t.folio)).toEqual([t2.folio, t1.folio]);
    expect(lista[1]).toMatchObject({ categoria: 'POS', prioridad: 'URGENTE', sucursal: { id: sucursalId } });
  });

  it('asignar, entrada, fotos, salida resuelta y visto bueno del cliente', async () => {
    const [t2, t1] = await s.ticketsDe(EMP, { clienteId });
    await s.asignar(luis, EMP, t1.id, { atiendeId: jose.id });
    await expect(s.ticket(ivan, EMP, t1.id)).rejects.toThrow(/no está asignado a ti/);
    await s.entrada(jose, EMP, t1.id, { lat: 19.04, lng: -98.2 });
    await s.asignar(luis, EMP, t2.id, { atiendeId: jose.id });
    await expect(s.entrada(jose, EMP, t2.id, {})).rejects.toThrow(/Primero registra tu salida/);
    await expect(s.salida(jose, EMP, t1.id, { resuelto: true, nota: 'Cambio de disco' })).rejects.toThrow(/antes y una de después/);
    await s.subirEvidencia(jose, EMP, t1.id, { momento: 'ANTES' }, '/uploads/servicio-evidencias/a');
    await s.subirEvidencia(jose, EMP, t1.id, { momento: 'DESPUES' }, '/uploads/servicio-evidencias/b');
    await s.salida(jose, EMP, t1.id, { resuelto: true, nota: 'Cambio de disco y carga de imagen' });
    const det = await s.ticket(jose, EMP, t1.id);
    expect(det.estado).toBe('RESUELTO');
    expect(det.visitas).toHaveLength(1);
    expect(det.eventos.map((e) => e.tipo)).toEqual(
      expect.arrayContaining(['LEVANTADO', 'ASIGNADO', 'ENTRADA', 'FOTO_ANTES', 'FOTO_DESPUES', 'SALIDA', 'RESUELTO']),
    );

    const { token } = await portal.entrar(`cliente${sufijo}@prueba.test`, 'Clave12345x');
    const ses = portal.verificar(token);
    const vista = await portal.ticket(ses, t1.id);
    expect(vista.atiende?.nombre).toBeTruthy();
    expect(vista.viaticos).toEqual([]);
    await portal.conformidad(ses, t1.id, { calificacion: 5 });
    expect((await prisma.servicioTicket.findUnique({ where: { id: t1.id } }))?.estado).toBe('CERRADO');
  });

  it('4.6 · la salida olvidada se cierra con la salida de la jornada y deja entrar a otro ticket', async () => {
    const [t2] = await s.ticketsDe(EMP, { clienteId });
    await s.entrada(jose, EMP, t2.id, { lat: 19.04, lng: -98.2 });
    expect((await prisma.servicioTicket.findUnique({ where: { id: t2.id } }))?.estado).toBe('EN_SITIO');
    const alSalir = new Date();
    expect(await s.cerrarVisitasAbiertas({ userId: jose.id, companyId: EMP, at: alSalir })).toBe(1);
    const det = await s.ticket(jose, EMP, t2.id);
    expect(det.estado).toBe('ASIGNADO');
    const visita = await prisma.servicioVisita.findFirst({ where: { ticketId: t2.id, usuarioId: jose.id } });
    expect(visita?.salidaEn?.getTime()).toBe(alSalir.getTime());
    expect(visita?.nota).toMatch(/Salida registrada sola/);
    expect(det.eventos.filter((e) => e.tipo === 'SALIDA')).toHaveLength(1);
    // Ya sin visita abierta, puede volver a entrar (a este o a otro ticket).
    await s.entrada(jose, EMP, t2.id, {});
    await s.salida(jose, EMP, t2.id, { nota: 'Falta refacción, vuelvo mañana' });
    expect(await s.cerrarVisitasAbiertas({ userId: jose.id, companyId: EMP, at: new Date() })).toBe(0);
  });

  it('estancia foránea genera viáticos pendientes para Liz', async () => {
    const r = await s.crearEstancia(luis, EMP, clienteId, {
      nombre: 'Monterrey diciembre',
      desde: '2026-12-01',
      hasta: '2026-12-10',
      periodicidad: 'DIARIO',
      montoPorPeriodo: 450,
      personas: [39, 10],
    });
    expect(r).toMatchObject({ porPersona: 4500, total: 9000 });
    const v = await prisma.viatico.findMany({ where: { servicioEstanciaId: r.id } });
    expect(v.map((x) => x.estatus)).toEqual(['Pendiente', 'Pendiente']);
    await s.crearViatico(jose, EMP, { clienteId, monto: 300, categoria: 'COMBUSTIBLE' });
    await expect(s.crearViatico(jose, EMP, { clienteId, monto: 300, usuarioId: 10 })).rejects.toThrow(/para ti/);
    await expect(s.crearViatico(jose, EMP, { clienteId, monto: 300, actividadId: 999999999 })).rejects.toThrow(/ya no existe/);
    const resumen = await s.viaticosCliente(luis, EMP, clienteId);
    expect(resumen.viaticos).toHaveLength(3);
    expect(resumen.estancias[0].personas).toHaveLength(2);
  });

  it('archivar corta el portal y pide cerrar lo abierto', async () => {
    await expect(s.archivarCliente(luis, EMP, clienteId, true)).rejects.toThrow(/abiertos/);
    const abiertos = await s.ticketsDe(EMP, { clienteId, estados: ['ABIERTO', 'ASIGNADO', 'EN_SITIO'] });
    for (const t of abiertos) await s.cambiarEstado(luis, EMP, t.id, 'cancelar', { motivo: 'prueba' });
    await expect(s.borrarCliente(luis, EMP, clienteId)).rejects.toThrow(/archívalo/);
    await s.archivarCliente(luis, EMP, clienteId, true);
    await expect(portal.entrar(`cliente${sufijo}@prueba.test`, 'Clave12345x')).rejects.toThrow(/incorrectos/);
    const panel = await s.panel(luis, EMP);
    expect(panel.clientes.find((c) => c.id === clienteId)).toBeUndefined();
  });
});
