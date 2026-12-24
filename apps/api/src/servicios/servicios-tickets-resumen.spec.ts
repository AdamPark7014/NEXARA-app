import { cierreMedioMin, NOTA_SALIDA_SOLA, ticketVenceHoy, ubicacionDeVisita } from './servicios-reglas';
import { ServiciosService } from './servicios.service';

/** Lo que la pantalla «Servicios y tickets» (maqueta del 24-12-2026) pide a la API. */
describe('vence hoy, cierre medio y ubicación de la visita', () => {
  const ahora = new Date('2026-12-24T18:00:00Z'); // 12:00 en México
  const hace = (h: number) => new Date(ahora.getTime() - h * 3_600_000);

  it('vence hoy lo abierto cuyo límite cae en el día de México y todavía no pasa', () => {
    // ALTA = 24 h: levantado hace 20 h, vence a las 4 p.m. de hoy.
    expect(ticketVenceHoy({ prioridad: 'ALTA', createdAt: hace(20), estado: 'ASIGNADO' }, ahora)).toBe(true);
    // Vence a la 1 a.m. de mañana en México, aunque en UTC sea el mismo día 25 que las 11 p.m. de hoy.
    expect(ticketVenceHoy({ prioridad: 'ALTA', createdAt: hace(11), estado: 'ASIGNADO' }, ahora)).toBe(false);
    expect(ticketVenceHoy({ prioridad: 'ALTA', createdAt: hace(13), estado: 'ASIGNADO' }, ahora)).toBe(true);
    // Ya pasó: va tarde, no «vence hoy».
    expect(ticketVenceHoy({ prioridad: 'ALTA', createdAt: hace(26), estado: 'ASIGNADO' }, ahora)).toBe(false);
    expect(ticketVenceHoy({ prioridad: 'ALTA', createdAt: hace(20), estado: 'RESUELTO' }, ahora)).toBe(false);
  });

  it('el cierre medio va de levantado a resuelto; sin resueltos no hay dato', () => {
    expect(cierreMedioMin([])).toBeNull();
    expect(cierreMedioMin([{ createdAt: hace(30), resueltoEn: hace(4) }, { createdAt: hace(40), resueltoEn: hace(10) }, { createdAt: hace(3), resueltoEn: null }])).toBe(28 * 60);
  });

  it('la ubicación se mide contra la sucursal', () => {
    const sucursal = { latitud: 19.0433, longitud: -98.2019 };
    expect(ubicacionDeVisita(null, null, sucursal)).toBeNull();
    expect(ubicacionDeVisita(19.0434, -98.2018, sucursal)?.estado).toBe('en_sitio');
    expect(ubicacionDeVisita(19.1433, -98.2019, sucursal)).toMatchObject({ estado: 'lejos' });
    expect(ubicacionDeVisita(19.0434, -98.2018, { latitud: null, longitud: null })).toEqual({ estado: 'sin_referencia', distanciaM: null });
    expect(ubicacionDeVisita(19.0434, -98.2018, null)?.estado).toBe('sin_referencia');
  });
});

describe('Servicios: cifras, personas y aviso al asignar', () => {
  const gestion = { id: 7, orgRoleKey: 'dir_operaciones' } as any;
  const tecnico = { id: 39, orgRoleKey: 'ing_soporte' } as any;

  function armar(prisma: any, notifications?: any) {
    return new ServiciosService(prisma, undefined, undefined, undefined, undefined, undefined, notifications);
  }

  it('la gestión ve las cifras de todos y el técnico solo las suyas', async () => {
    const ahora = Date.now();
    const abiertos = [
      { estado: 'ABIERTO', prioridad: 'BAJA', createdAt: new Date(ahora) },
      { estado: 'EN_SITIO', prioridad: 'URGENTE', createdAt: new Date(ahora - 10 * 3_600_000) },
    ];
    const findMany = jest.fn(({ where }: any) =>
      Promise.resolve(where.resueltoEn ? [{ createdAt: new Date(ahora - 3 * 3_600_000), resueltoEn: new Date(ahora - 3_600_000) }] : abiertos),
    );
    const prisma = { servicioTicket: { findMany, count: jest.fn().mockResolvedValue(4) } };
    const s = armar(prisma);
    await expect(s.resumenTickets(gestion, 1)).resolves.toMatchObject({ abiertos: 2, sinAsignar: 1, enSitio: 1, vencidos: 1, porCerrar: 4, cierreMedioMin: 120, resueltos: 1 });
    expect(findMany.mock.calls.every(([{ where }]: any) => where.companyId === 1 && !('atiendeId' in where))).toBe(true);
    findMany.mockClear();
    await s.resumenTickets(tecnico, 1);
    expect(findMany.mock.calls.every(([{ where }]: any) => where.atiendeId === 39)).toBe(true);
  });

  it('la lista para asignar sale de las membresías de la empresa y dice quién puede atender', async () => {
    const findMany = jest.fn().mockResolvedValue([
      { id: 39, nombre: 'José Antonio', roleKey: null, role: { orgRoleKey: 'ing_soporte' } },
      { id: 50, nombre: 'Contadora', roleKey: null, role: { orgRoleKey: 'contadora' } },
      { id: 17, nombre: 'Revisor App Store / Google Play', roleKey: null, role: { orgRoleKey: 'ing_soporte' } },
    ]);
    const personas = await armar({ user: { findMany } }).personas(gestion, 1);
    expect(personas).toEqual([
      { id: 39, nombre: 'José Antonio', rol: 'ing_soporte', atiende: true },
      { id: 50, nombre: 'Contadora', rol: 'contadora', atiende: false },
    ]);
    // `User` no tiene `companyId` ni `companies`: con ellos la consulta fallaba y la lista salía vacía.
    expect(findMany.mock.calls[0][0].where).toEqual({ isActive: true, companyMemberships: { some: { companyId: 1 } } });
  });

  it('a quien le toca el ticket le llega el aviso; si se queda con la misma persona, no', async () => {
    const createNotification = jest.fn().mockResolvedValue({});
    const prisma: any = {
      servicioTicket: {
        findFirst: jest.fn().mockResolvedValue({ id: 5, estado: 'ASIGNADO', atiendeId: 10, folioTexto: 'TUS-0005', titulo: 'Cámara 7 sin imagen', cliente: { nombre: 'Tienda' }, sucursal: { nombre: 'Centro' } }),
        update: jest.fn().mockResolvedValue({}),
      },
      servicioTicketEvento: { create: jest.fn().mockResolvedValue({}) },
      user: { findFirst: jest.fn().mockResolvedValue({ id: 39, nombre: 'José Antonio' }), findMany: jest.fn().mockResolvedValue([]) },
    };
    const s = armar(prisma, { createNotification });
    await s.asignar(gestion, 1, 5, { atiendeId: 39 });
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 39, triggerUserId: 7, type: 'SERVICIO_ASIGNADO', title: 'Te toca el ticket TUS-0005', message: 'Cámara 7 sin imagen · Tienda · Centro', relatedUrl: '/erp/servicios/tickets/5' }),
    );
    createNotification.mockClear();
    await s.asignar(gestion, 1, 5, { atiendeId: 10 });
    expect(createNotification).not.toHaveBeenCalled();
    // Un aviso que falla no tira la asignación.
    createNotification.mockRejectedValueOnce(new Error('sin red'));
    await expect(s.asignar(gestion, 1, 5, { atiendeId: 39 })).resolves.toEqual({ ok: true });
  });

  it('el detalle dice si la salida se cerró sola y dónde estaba; al portal no le manda fotos ni ubicaciones', async () => {
    const entrada = new Date('2026-12-23T15:00:00Z');
    const salida = new Date('2026-12-24T01:00:00Z');
    const fila = {
      id: 5, folioTexto: 'TUS-0005', titulo: 'Cámara', descripcion: null, categoria: 'CCTV', prioridad: 'ALTA', estado: 'ASIGNADO', origen: 'INTERNO', levantadoPorNombre: 'Vigilancia',
      createdAt: entrada, asignadoEn: entrada, resueltoEn: null, cerradoEn: null, resolucion: null, calificacion: null, comentarioCliente: null, canceladoMotivo: null, atiendeId: 39,
      cliente: { id: 1, nombre: 'Tienda', prefijo: 'TUS' },
      sucursal: { id: 2, nombre: 'Centro', clave: null, direccion: null, ciudad: null, latitud: 19.0433, longitud: -98.2019 },
      visitas: [{ id: 9, usuarioId: 39, entradaEn: entrada, salidaEn: salida, entradaLat: 19.0433, entradaLng: -98.2019, salidaLat: null, salidaLng: null, nota: 'Falta refacción' }],
      evidencias: [{ id: 3, momento: 'ANTES', url: '/uploads/a', nota: null, createdAt: entrada, visitaId: 9 }],
      eventos: [{ tipo: 'SALIDA', detalle: NOTA_SALIDA_SOLA, autorId: 39, autorNombre: 'José Antonio', createdAt: new Date(salida.getTime() + 60_000) }],
      viaticos: [],
    };
    const s = armar({
      servicioTicket: { findFirst: jest.fn().mockResolvedValue(fila) },
      user: { findMany: jest.fn().mockResolvedValue([{ id: 39, nombre: 'José Antonio', avatarUrl: '/uploads/users/39.jpg' }]) },
    });
    const interno: any = await s.detalleTicket(5, 1);
    expect(interno.visitas[0]).toMatchObject({ salidaSola: true, avatarUrl: '/uploads/users/39.jpg', gpsEntrada: { estado: 'en_sitio' }, gpsSalida: null });
    expect(interno.evidencias[0].visitaId).toBe(9);
    const portal: any = await s.detalleTicket(5, 1, { paraPortal: true });
    expect(portal.visitas[0]).not.toHaveProperty('gpsEntrada');
    expect(portal.visitas[0]).not.toHaveProperty('avatarUrl');
    expect(portal.atiende).toEqual({ id: 39, nombre: 'José Antonio' });
  });
});
