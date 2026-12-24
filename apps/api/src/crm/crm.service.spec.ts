import { CrmService } from './crm.service.js';

const EMPRESA = 1;
const VENDEDORA = { id: 40, roleKey: 'vendedor', isSuperAdmin: false, accesos: [] as string[] };
const COORD = { id: 50, roleKey: 'coord_ventas', isSuperAdmin: false, accesos: [] as string[] };
const DE_CAMPO = { id: 9, roleKey: 'ing_campo', isSuperAdmin: false, accesos: ['ventas.vender'] };

const PROSPECTO = {
  id: 5,
  companyId: EMPRESA,
  name: 'Ana Ruiz',
  company: 'Bodegas del Sur',
  email: 'ana@bodegas.mx',
  phone: '2221234567',
  source: 'recomendacion',
  status: 'NEW',
  notes: 'Quiere 12 cámaras',
  ownerId: 40 as number | null,
  createdAt: new Date('2026-12-15T18:00:00Z'),
  updatedAt: new Date('2026-12-15T18:00:00Z'),
  owner: { id: 40, nombre: 'Vale Soto' } as { id: number; nombre: string } | null,
};

const OPORTUNIDAD = {
  id: 70,
  companyId: EMPRESA,
  title: 'CCTV bodega norte',
  stage: 'PROPOSAL',
  value: 200000,
  probability: 50,
  expectedCloseDate: null,
  ownerId: 40 as number | null,
  updatedAt: new Date('2026-12-15T18:00:00Z'),
  owner: { id: 40, nombre: 'Vale Soto' },
  lead: { id: 5, name: 'Ana Ruiz', company: 'Bodegas del Sur', email: 'ana@bodegas.mx', phone: '2221234567' },
};

const SEGUIMIENTO = {
  id: 300,
  activityType: 'CALL',
  dueDate: new Date('2026-12-15T18:00:00Z'),
  description: 'Pidió precio de cableado',
  ownerId: 40 as number | null,
  owner: { id: 40, nombre: 'Vale Soto' },
  leadId: 5 as number | null,
  opportunityId: null as number | null,
  lead: PROSPECTO as Record<string, unknown> | null,
  opportunity: null as Record<string, unknown> | null,
};

function armar(
  o: {
    prospecto?: Record<string, unknown> | null;
    repetido?: Record<string, unknown> | null;
    oportunidad?: Record<string, unknown> | null;
    seguimiento?: Record<string, unknown> | null;
    tomados?: number;
    cerrados?: number;
  } = {},
) {
  const prospecto = o.prospecto === undefined ? PROSPECTO : o.prospecto;
  const oportunidad = o.oportunidad === undefined ? OPORTUNIDAD : o.oportunidad;
  const prisma = {
    salesLead: {
      findMany: jest.fn().mockResolvedValue(prospecto ? [prospecto] : []),
      findFirst: jest.fn().mockImplementation(({ where }: { where: Record<string, unknown> }) => Promise.resolve('OR' in where ? (o.repetido ?? null) : prospecto)),
      count: jest.fn().mockResolvedValue(2),
      create: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) => Promise.resolve({ id: 6, ...data })),
      update: jest.fn().mockResolvedValue({ id: 5 }),
      updateMany: jest.fn().mockResolvedValue({ count: o.tomados ?? 1 }),
    },
    salesOpportunity: {
      findMany: jest.fn().mockResolvedValue(oportunidad ? [oportunidad] : []),
      findFirst: jest.fn().mockResolvedValue(oportunidad),
      create: jest.fn().mockResolvedValue({ id: 71 }),
      update: jest.fn().mockResolvedValue({ id: 70 }),
      aggregate: jest.fn().mockResolvedValue({ _sum: { value: 350000 }, _count: 3 }),
    },
    salesOpportunityNote: { create: jest.fn().mockResolvedValue({}) },
    crmActivity: {
      findMany: jest.fn().mockResolvedValue([o.seguimiento ?? SEGUIMIENTO]),
      findFirst: jest.fn().mockResolvedValue(o.seguimiento === undefined ? SEGUIMIENTO : o.seguimiento),
      count: jest.fn().mockResolvedValue(3),
      create: jest.fn().mockResolvedValue({ id: 301 }),
      updateMany: jest.fn().mockResolvedValue({ count: o.cerrados ?? 1 }),
    },
    $transaction: jest.fn().mockImplementation((pasos: Promise<unknown>[]) => Promise.all(pasos)),
  };
  const prospectosSvc = {
    clientesConocidos: jest.fn().mockResolvedValue([{ vertiente: 'proyecto', id: 1, nombres: ['Bodegas del Sur'], correo: null, telefono: null }]),
    mandar: jest.fn().mockResolvedValue({ destino: 'proyecto', id: 88, folio: null, ruta: '/erp/proyectos/88' }),
    puedes: jest.fn().mockReturnValue({ proyecto: false, servicio: true }),
  };
  return { prisma, prospectosSvc, servicio: new CrmService(prisma as never, prospectosSvc as never) };
}

describe('CrmService', () => {
  describe('prospectos', () => {
    it('una vendedora ve los suyos; no los de otra persona', async () => {
      const { prisma, servicio } = armar();
      const r = await servicio.prospectos(VENDEDORA, EMPRESA, {});
      expect(prisma.salesLead.findMany.mock.calls[0][0].where).toEqual({ companyId: EMPRESA, status: { in: ['NEW', 'NURTURING', 'QUALIFIED'] }, ownerId: 40 });
      expect(r.filas[0]).toMatchObject({ id: 5, nombre: 'Ana Ruiz', empresa: 'Bodegas del Sur', estado: 'NEW', mio: true, yaEsCliente: [{ vertiente: 'proyecto', id: 1, nombre: 'Bodegas del Sur', por: 'nombre' }] });
      expect(r.veEquipo).toBe(false);
      // A qué puede mandarlo directo quien mira (misma regla que Operativo): la pantalla no ofrece un botón que falla.
      expect(r.puedes).toEqual({ proyecto: false, servicio: true });
    });

    it('«sin dueño» son los que llegaron del sitio y nadie ha tomado', async () => {
      const { prisma, servicio } = armar();
      await servicio.prospectos(VENDEDORA, EMPRESA, { vista: 'sin_dueno' });
      expect(prisma.salesLead.findMany.mock.calls[0][0].where).toMatchObject({ ownerId: null });
    });

    it('«equipo» solo lo ve coordinación o dirección; a los demás se les contesta con lo suyo', async () => {
      const { prisma, servicio } = armar();
      await servicio.prospectos(COORD, EMPRESA, { vista: 'equipo' });
      expect(prisma.salesLead.findMany.mock.calls[0][0].where).toEqual({ companyId: EMPRESA, status: { in: ['NEW', 'NURTURING', 'QUALIFIED'] } });
      await servicio.prospectos(DE_CAMPO, EMPRESA, { vista: 'equipo' });
      expect(prisma.salesLead.findMany.mock.calls[1][0].where).toMatchObject({ ownerId: 9 });
    });

    it('perdidos y convertidos se consultan aparte', async () => {
      const { prisma, servicio } = armar();
      await servicio.prospectos(VENDEDORA, EMPRESA, { estado: 'perdidos' });
      expect(prisma.salesLead.findMany.mock.calls[0][0].where.status).toEqual({ in: ['LOST'] });
      await servicio.prospectos(VENDEDORA, EMPRESA, { estado: 'convertidos' });
      expect(prisma.salesLead.findMany.mock.calls[1][0].where.status).toEqual({ in: ['CONVERTED'] });
    });

    it('el alta queda a nombre de quien lo trae', async () => {
      const { prisma, servicio } = armar();
      const r = await servicio.crearProspecto(DE_CAMPO, EMPRESA, { nombre: 'Luz Mora', telefono: '5511223344', origen: 'visita' });
      expect(prisma.salesLead.create.mock.calls[0][0].data).toMatchObject({ name: 'Luz Mora', phone: '5511223344', source: 'visita', status: 'NEW', ownerId: 9, createdById: 9, companyId: EMPRESA });
      expect(r).toMatchObject({ id: 6 });
    });

    it('si alguien ya lo lleva, no se duplica y dice quién', async () => {
      const { prisma, servicio } = armar({ repetido: { id: 5, owner: { nombre: 'Vale Soto' } } });
      await expect(servicio.crearProspecto(DE_CAMPO, EMPRESA, { nombre: 'Ana', correo: 'ana@bodegas.mx' })).rejects.toThrow('Ese prospecto ya existe: lo lleva Vale Soto.');
      expect(prisma.salesLead.create).not.toHaveBeenCalled();
    });

    it('tomar uno sin dueño: el primero se lo queda', async () => {
      const { prisma, servicio } = armar({ prospecto: { ...PROSPECTO, ownerId: null, owner: null } });
      await servicio.tomar(VENDEDORA, EMPRESA, 5);
      expect(prisma.salesLead.updateMany).toHaveBeenCalledWith({ where: { id: 5, companyId: EMPRESA, ownerId: null }, data: { ownerId: 40, status: 'NURTURING' } });
    });

    it('si otra persona lo tomó primero, lo dice', async () => {
      const { servicio } = armar({ prospecto: { ...PROSPECTO, ownerId: null, owner: null }, tomados: 0 });
      await expect(servicio.tomar(VENDEDORA, EMPRESA, 5)).rejects.toThrow('Ese prospecto ya lo tomó otra persona.');
    });

    it('nadie toca el prospecto de otra vendedora, salvo coordinación', async () => {
      const { prisma, servicio } = armar();
      await expect(servicio.cambiarProspecto(DE_CAMPO, EMPRESA, 5, { accion: 'calificar' })).rejects.toThrow('Ese prospecto lo lleva otra persona.');
      await servicio.cambiarProspecto(COORD, EMPRESA, 5, { accion: 'calificar' });
      expect(prisma.salesLead.update).toHaveBeenCalledWith({ where: { id: 5 }, data: { status: 'QUALIFIED' } });
    });

    it('perder guarda el motivo en sus notas', async () => {
      const { prisma, servicio } = armar();
      await servicio.cambiarProspecto(VENDEDORA, EMPRESA, 5, { accion: 'perder', motivo: 'Ya compró con otro' });
      const datos = prisma.salesLead.update.mock.calls[0][0].data;
      expect(datos.status).toBe('LOST');
      expect(datos.notes).toContain('Quiere 12 cámaras');
      expect(datos.notes).toContain('Perdido: Ya compró con otro');
    });
  });

  describe('de prospecto a oportunidad', () => {
    it('nace en «Primer contacto», a nombre de quien lleva el prospecto, y el prospecto queda convertido', async () => {
      const { prisma, servicio } = armar();
      const r = await servicio.convertir(VENDEDORA, EMPRESA, 5, { titulo: 'CCTV bodega norte', valor: 185000 });
      expect(prisma.salesLead.updateMany).toHaveBeenCalledWith({ where: { id: 5, companyId: EMPRESA, status: { in: ['NEW', 'NURTURING', 'QUALIFIED'] } }, data: { status: 'CONVERTED' } });
      expect(prisma.salesOpportunity.create.mock.calls[0][0].data).toMatchObject({ title: 'CCTV bodega norte', value: 185000, stage: 'DISCOVERY', probability: 10, leadId: 5, ownerId: 40, companyId: EMPRESA });
      expect(r).toEqual({ id: 71 });
    });

    it('doble toque: no nacen dos oportunidades', async () => {
      const { prisma, servicio } = armar({ tomados: 0 });
      await expect(servicio.convertir(VENDEDORA, EMPRESA, 5, { titulo: 'CCTV' })).rejects.toThrow('Ese prospecto ya se convirtió.');
      expect(prisma.salesOpportunity.create).not.toHaveBeenCalled();
    });

    it('si la oportunidad no se pudo crear, el prospecto vuelve a como estaba', async () => {
      const { prisma, servicio } = armar();
      prisma.salesOpportunity.create.mockRejectedValue(new Error('base caída'));
      await expect(servicio.convertir(VENDEDORA, EMPRESA, 5, { titulo: 'CCTV' })).rejects.toThrow('base caída');
      expect(prisma.salesLead.updateMany).toHaveBeenLastCalledWith({ where: { id: 5, companyId: EMPRESA, status: 'CONVERTED' }, data: { status: 'NEW' } });
    });
  });

  describe('embudo', () => {
    it('la vendedora ve su embudo; coordinación puede ver el del equipo', async () => {
      const { prisma, servicio } = armar();
      const r = await servicio.embudo(VENDEDORA, EMPRESA, {});
      expect(prisma.salesOpportunity.findMany.mock.calls[0][0].where).toEqual({ companyId: EMPRESA, stage: { in: ['DISCOVERY', 'QUALIFICATION', 'PROPOSAL', 'NEGOTIATION', 'CLOSING'] }, ownerId: 40 });
      expect(r.columnas[2]).toMatchObject({ etapa: 'PROPOSAL', etiqueta: 'Cotización enviada', cuantas: 1, total: 200000, esperado: 100000 });
      expect(r.columnas[2].oportunidades[0]).toMatchObject({ id: 70, titulo: 'CCTV bodega norte', valor: 200000, quien: 'Ana Ruiz · Bodegas del Sur', lleva: { id: 40, nombre: 'Vale Soto' } });

      prisma.salesOpportunity.findMany.mockClear();
      await servicio.embudo(COORD, EMPRESA, { vista: 'equipo' });
      expect(prisma.salesOpportunity.findMany.mock.calls[0][0].where.ownerId).toBeUndefined();
    });

    it('empieza en los prospectos nuevos: los míos y los que nadie ha tomado, con lo que sigue con cada uno', async () => {
      const { prisma, servicio } = armar({ prospecto: { ...PROSPECTO, crmActivities: [SEGUIMIENTO] } });
      const r = await servicio.embudo(VENDEDORA, EMPRESA, {});
      expect(prisma.salesLead.findMany.mock.calls[0][0].where).toEqual({ companyId: EMPRESA, status: { in: ['NEW', 'NURTURING', 'QUALIFIED'] }, OR: [{ ownerId: 40 }, { ownerId: null }] });
      expect(r.nuevos).toMatchObject({ cuantos: 2, prospectos: [{ id: 5, quien: 'Ana Ruiz · Bodegas del Sur', mensaje: 'Quiere 12 cámaras', mio: true, seguimiento: { id: 300, tipo: 'llamada' } }] });
      prisma.salesLead.findMany.mockClear();
      await servicio.embudo(VENDEDORA, EMPRESA, { vista: 'sin_dueno' });
      expect(prisma.salesLead.findMany.mock.calls[0][0].where).toEqual({ companyId: EMPRESA, status: { in: ['NEW', 'NURTURING', 'QUALIFIED'] }, ownerId: null });
    });

    it('las ganadas son las de este mes, con su total', async () => {
      const { prisma, servicio } = armar();
      const r = await servicio.embudo(VENDEDORA, EMPRESA, {});
      const donde = prisma.salesOpportunity.findMany.mock.calls[1][0].where;
      expect(donde).toMatchObject({ stage: 'WON', ownerId: 40 });
      expect(donde.closedAt.gte).toBeInstanceOf(Date);
      expect(r.ganadas).toMatchObject({ cuantas: 1, total: 200000 });
    });

    it('mover de etapa pone su probabilidad', async () => {
      const { prisma, servicio } = armar();
      await servicio.cambiarOportunidad(VENDEDORA, EMPRESA, 70, { etapa: 'NEGOTIATION' });
      expect(prisma.salesOpportunity.update).toHaveBeenCalledWith({ where: { id: 70 }, data: { stage: 'NEGOTIATION', probability: 70, closedAt: null } });
    });

    it('perderla deja el motivo como nota', async () => {
      const { prisma, servicio } = armar();
      await servicio.cambiarOportunidad(VENDEDORA, EMPRESA, 70, { etapa: 'LOST', motivo: 'Precio' });
      expect(prisma.salesOpportunityNote.create).toHaveBeenCalledWith({ data: { opportunityId: 70, message: 'Perdida: Precio', createdById: 40 } });
    });

    it('la de otra persona no se toca; la de otra empresa no existe', async () => {
      const { servicio } = armar();
      await expect(servicio.cambiarOportunidad(DE_CAMPO, EMPRESA, 70, { etapa: 'WON' })).rejects.toThrow('Esa oportunidad la lleva otra persona.');
      const otra = armar({ oportunidad: null });
      await expect(otra.servicio.cambiarOportunidad(VENDEDORA, EMPRESA, 70, { etapa: 'WON' })).rejects.toThrow('Oportunidad no encontrada');
    });
  });

  describe('resumen', () => {
    it('cuenta lo mío, lo que nadie ha tomado y lo que hay en el embudo', async () => {
      const { prisma, servicio } = armar();
      const r = await servicio.resumen(VENDEDORA, EMPRESA);
      expect(r).toEqual({ prospectosMios: 2, prospectosSinDueno: 2, oportunidades: 3, valorAbierto: 350000, seguimientosHoy: 3, veEquipo: false, equipo: null });
      expect(prisma.salesLead.count.mock.calls[0][0].where).toMatchObject({ ownerId: 40 });
      expect(prisma.salesLead.count.mock.calls[1][0].where).toMatchObject({ ownerId: null });
    });
  });

  it('el resumen del equipo solo llega a quien ve al equipo', async () => {
    const { servicio } = armar();
    expect((await servicio.resumen(COORD, EMPRESA)).equipo).toEqual({ prospectos: 2, oportunidades: 3, valorAbierto: 350000, seguimientosHoy: 3 });
  });

  describe('seguimientos', () => {
    const MANANA = () => new Date(Date.now() + 24 * 3600 * 1000).toISOString();

    it('trae lo de hoy y lo atrasado de lo que sigue abierto, con a quién buscar', async () => {
      const { prisma, servicio } = armar();
      const r = await servicio.seguimientos(VENDEDORA, EMPRESA, { vista: 'equipo' });
      const donde = prisma.crmActivity.findMany.mock.calls[0][0].where;
      // No ve al equipo: aunque lo pida, se le contesta con lo suyo.
      expect(donde).toMatchObject({ companyId: EMPRESA, ownerId: 40, status: { in: ['PENDING', 'OVERDUE'] } });
      expect(donde.OR).toHaveLength(2);
      expect(r.filas[0]).toMatchObject({ id: 300, tipo: 'llamada', quien: 'Ana Ruiz · Bodegas del Sur', telefono: '2221234567', prospectoId: 5, oportunidadId: null, mio: true });
    });

    it('programar reemplaza al que estaba pendiente y queda a nombre de quien lleva el prospecto', async () => {
      const { prisma, servicio } = armar();
      const cuando = MANANA();
      await servicio.programarSeguimiento(COORD, EMPRESA, { prospectoId: 5, tipo: 'visita', cuando, nota: 'Ver el lector' });
      expect(prisma.crmActivity.updateMany).toHaveBeenCalledWith({ where: { companyId: EMPRESA, leadId: 5, opportunityId: null, status: { in: ['PENDING', 'OVERDUE'] } }, data: { status: 'CANCELLED' } });
      expect(prisma.crmActivity.create.mock.calls[0][0].data).toMatchObject({ activityType: 'VISIT', description: 'Ver el lector', dueDate: new Date(cuando), leadId: 5, opportunityId: null, ownerId: 40, createdById: 50, companyId: EMPRESA });
    });

    it('no se programa sobre lo de otra persona, lo que nadie lleva, lo cerrado ni sin decir de qué', async () => {
      const datos = { tipo: 'llamada', cuando: MANANA() };
      await expect(armar().servicio.programarSeguimiento(DE_CAMPO, EMPRESA, { ...datos, prospectoId: 5 })).rejects.toThrow('Ese prospecto lo lleva otra persona.');
      await expect(armar({ prospecto: { ...PROSPECTO, ownerId: null } }).servicio.programarSeguimiento(VENDEDORA, EMPRESA, { ...datos, prospectoId: 5 })).rejects.toThrow('tómalo primero');
      await expect(armar({ oportunidad: { ...OPORTUNIDAD, stage: 'WON' } }).servicio.programarSeguimiento(VENDEDORA, EMPRESA, { ...datos, oportunidadId: 70 })).rejects.toThrow('ya se cerró');
      await expect(armar().servicio.programarSeguimiento(VENDEDORA, EMPRESA, datos)).rejects.toThrow('de qué prospecto');
      await expect(armar().servicio.programarSeguimiento(VENDEDORA, EMPRESA, { ...datos, prospectoId: 5, oportunidadId: 70 })).rejects.toThrow('de qué prospecto');
    });

    it('hecho: guarda qué dijo, el prospecto deja de ser nuevo y agenda el que sigue', async () => {
      const { prisma, servicio } = armar();
      const r = await servicio.seguimientoHecho(VENDEDORA, EMPRESA, 300, { resultado: 'Quiere visita', siguiente: { tipo: 'visita', cuando: MANANA() } });
      expect(prisma.crmActivity.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: 300 }, data: { status: 'COMPLETED', outcome: 'Quiere visita' } });
      expect(prisma.salesLead.updateMany).toHaveBeenCalledWith({ where: { id: 5, status: 'NEW' }, data: { status: 'NURTURING' } });
      expect(r).toEqual({ id: 300, siguiente: 301 });
    });

    it('doble toque: no se cierra dos veces ni se agenda doble', async () => {
      const { prisma, servicio } = armar({ cerrados: 0 });
      await expect(servicio.seguimientoHecho(VENDEDORA, EMPRESA, 300, { resultado: 'x', siguiente: { tipo: 'llamada', cuando: MANANA() } })).rejects.toThrow('ya estaba hecho');
      expect(prisma.crmActivity.create).not.toHaveBeenCalled();
    });

    it('sin anotar qué dijo no se cierra; el de otra persona tampoco', async () => {
      await expect(armar().servicio.seguimientoHecho(VENDEDORA, EMPRESA, 300, { resultado: '  ' })).rejects.toThrow('qué te dijo');
      await expect(armar().servicio.seguimientoHecho(DE_CAMPO, EMPRESA, 300, { resultado: 'ok' })).rejects.toThrow('lo lleva otra persona');
    });

    it('al convertir el prospecto, lo agendado pasa a su oportunidad', async () => {
      const { prisma, servicio } = armar();
      await servicio.convertir(VENDEDORA, EMPRESA, 5, { titulo: 'CCTV' });
      expect(prisma.crmActivity.updateMany).toHaveBeenCalledWith({ where: { leadId: 5, companyId: EMPRESA, opportunityId: null, status: { in: ['PENDING', 'OVERDUE'] } }, data: { opportunityId: 71 } });
    });
  });

  describe('mandar directo (5.4)', () => {
    it('usa la misma regla de Operativo', async () => {
      const { prospectosSvc, servicio } = armar();
      const r = await servicio.mandar(VENDEDORA, EMPRESA, 5, { destino: 'proyecto', clienteId: 1, titulo: 'CCTV' });
      expect(prospectosSvc.mandar).toHaveBeenCalledWith(VENDEDORA, EMPRESA, 5, { destino: 'proyecto', clienteId: 1, titulo: 'CCTV' });
      expect(r.ruta).toBe('/erp/proyectos/88');
    });

    it('pero no sobre el prospecto de otra persona', async () => {
      const { prospectosSvc, servicio } = armar();
      await expect(servicio.mandar(DE_CAMPO, EMPRESA, 5, { destino: 'proyecto', clienteId: 1, titulo: 'CCTV' })).rejects.toThrow('Ese prospecto lo lleva otra persona.');
      expect(prospectosSvc.mandar).not.toHaveBeenCalled();
    });
  });
});
