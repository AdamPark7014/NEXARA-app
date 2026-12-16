import { NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { lastValueFrom, of } from 'rxjs';
import { MONTOS_POR_PROYECTO, OcultarMontosInterceptor } from './ocultar-montos.interceptor';
import { ocultarMontos } from './montos';
import { ProyectoVisibleGuard } from './proyecto-visible.guard';
import {
  ACCESOS,
  fijarCompartimentada,
  llevaElProyecto,
  pusoElPrecio,
  proyectoVisible,
  veTodosLosProyectos,
  whereProyectosQueLlevo,
  whereProyectosVisibles,
  type Actor,
} from './visibilidad';

/**
 * Adam (16-12-2026): «en el caso de proyectos, el project manager del proyecto y quien hizo la cotización…
 * y el CEO». Quien lleva un proyecto ve el dinero de ESE proyecto aunque no tenga «Ver precios»; el equipo
 * ve su proyecto sin montos; los demás no lo ven. Todo detrás del mismo interruptor de «quién ve qué».
 */
const CEO: Actor = { id: 1, isSuperAdmin: true };
const PM: Actor = { id: 10, accesos: [] };
const COTIZO: Actor = { id: 20, accesos: [] };
const TECNICO: Actor = { id: 30, accesos: [] };
const AJENO: Actor = { id: 40, accesos: [] };
const CON_PRECIOS: Actor = { id: 50, accesos: [ACCESOS.PRECIOS_VER] };
const VE_TODOS: Actor = { id: 60, accesos: [ACCESOS.PROYECTOS_VER_TODOS] };

const PROYECTO = {
  id: 7,
  responsableId: 10,
  createdById: 99,
  vendorId: 98,
  cotizacion: { createdById: 20 },
  cotizacionesLigadas: [{ createdById: 21 }],
  members: [{ userId: 30 }],
};

beforeAll(() => fijarCompartimentada(true));
afterAll(() => fijarCompartimentada(false));

describe('quién ve qué · proyectos (reglas)', () => {
  it('lleva el proyecto su responsable, quien hizo su cotización y quien lo vendió', () => {
    expect(llevaElProyecto(PM, PROYECTO)).toBe(true);
    expect(llevaElProyecto(COTIZO, PROYECTO)).toBe(true);
    expect(llevaElProyecto({ id: 21 }, PROYECTO)).toBe(true);
    expect(llevaElProyecto({ id: 98 }, PROYECTO)).toBe(true);
    expect(llevaElProyecto(TECNICO, PROYECTO)).toBe(false);
    expect(llevaElProyecto(AJENO, PROYECTO)).toBe(false);
    expect(llevaElProyecto(null, PROYECTO)).toBe(false);
  });

  it('puso el precio quien hizo la cotización o lo vendió; el responsable no', () => {
    expect(pusoElPrecio(COTIZO, PROYECTO)).toBe(true);
    expect(pusoElPrecio({ id: 21 }, PROYECTO)).toBe(true);
    expect(pusoElPrecio({ id: 98 }, PROYECTO)).toBe(true);
    expect(pusoElPrecio(PM, PROYECTO)).toBe(false);
    expect(pusoElPrecio(TECNICO, PROYECTO)).toBe(false);
    expect(pusoElPrecio(null, PROYECTO)).toBe(false);
  });

  it('lo ven quien lo lleva, su equipo, quien lo dio de alta, dirección general y quien tiene «Ver todos los proyectos»', () => {
    for (const a of [CEO, PM, COTIZO, TECNICO, { id: 99 }, VE_TODOS]) expect(proyectoVisible(a, PROYECTO)).toBe(true);
    expect(proyectoVisible(AJENO, PROYECTO)).toBe(false);
    expect(proyectoVisible(CON_PRECIOS, PROYECTO)).toBe(false);
    expect(proyectoVisible(null, PROYECTO)).toBe(false);
  });

  it('el filtro de la lista dice lo mismo que la regla', () => {
    expect(whereProyectosVisibles(CEO)).toEqual({});
    expect(whereProyectosVisibles(VE_TODOS)).toEqual({});
    expect(whereProyectosVisibles(null)).toEqual({ id: -1 });
    expect(whereProyectosVisibles(PM)).toEqual({
      OR: [
        { responsableId: 10 },
        { vendorId: 10 },
        { cotizacion: { createdById: 10 } },
        { cotizacionesLigadas: { some: { createdById: 10 } } },
        { createdById: 10 },
        { members: { some: { userId: 10 } } },
      ],
    });
    expect(whereProyectosQueLlevo(10)).toEqual({
      OR: [{ responsableId: 10 }, { vendorId: 10 }, { cotizacion: { createdById: 10 } }, { cotizacionesLigadas: { some: { createdById: 10 } } }],
    });
  });

  it('con el interruptor apagado todo sigue como antes', () => {
    fijarCompartimentada(false);
    try {
      expect(proyectoVisible(AJENO, PROYECTO)).toBe(true);
      expect(whereProyectosVisibles(AJENO)).toEqual({});
      expect(veTodosLosProyectos(AJENO)).toBe(true);
    } finally {
      fijarCompartimentada(true);
    }
  });
});

describe('quién ve qué · el dinero de un proyecto', () => {
  // Adam (12-12-2026): «solo pueda ver las ganancias el dueño… Los demás solamente ven el costo operativo, por
  // ejemplo los project managers. Y los instaladores o los de soporte de plano no ven nada».
  const FICHA = {
    id: 7,
    title: 'CCTV bodega',
    budgetAmount: 250000,
    resumen: { costoReal: 90000, avance: 40 },
    cotizaciones: [{ id: 3, subtotal: 215517, total: 250000, currency: 'MXN' }],
    facturas: [{ id: 5, totalAmount: 125000, paidAmount: 125000 }],
    viaticos: [{ id: 9, montoSolicitado: 600, montoAprobado: 600, montoComprobado: 580 }],
  };
  const LISTA = [FICHA, { id: 8, title: 'Red oficinas', budgetAmount: 80000, resumen: { costoReal: 10000, avance: 10 } }];

  /** `mios`: lo que contesta la base de los proyectos que lleva (con quién puso el precio en cada uno). */
  function correr(
    user: Actor,
    opciones: { id?: string; respuesta?: unknown; mios?: any[]; method?: string; body?: any; modo?: 'venta' | 'costo' } = {},
  ) {
    const reflector = { getAllAndOverride: jest.fn((clave: string) => (clave === MONTOS_POR_PROYECTO ? opciones.modo ?? 'venta' : undefined)) } as unknown as Reflector;
    const prisma: any = {
      operationalProject: { findMany: jest.fn().mockResolvedValue(opciones.mios ?? []) },
      user: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const req = { user, method: opciones.method ?? 'GET', params: opciones.id ? { id: opciones.id } : {}, body: opciones.body };
    const c: any = { switchToHttp: () => ({ getRequest: () => req }), getHandler: () => ({}), getClass: () => ({}) };
    const salida = lastValueFrom(new OcultarMontosInterceptor(reflector, prisma).intercept(c, { handle: () => of(opciones.respuesta ?? FICHA) }));
    return { salida, prisma, req };
  }
  const DEL_PM = { id: 7, responsableId: 10, vendorId: 98, cotizacion: { createdById: 20 }, cotizacionesLigadas: [] };
  const DE_QUIEN_COTIZO = { id: 7, responsableId: 10, vendorId: 98, cotizacion: { createdById: 20 }, cotizacionesLigadas: [] };

  it('quien hizo la cotización ve todo el dinero de ese proyecto aunque no tenga «Ver precios»', async () => {
    const { salida, prisma } = correr(COTIZO, { id: '7', mios: [DE_QUIEN_COTIZO] });
    expect(await salida).toEqual(FICHA);
    expect(prisma.operationalProject.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ AND: expect.arrayContaining([whereProyectosQueLlevo(20)]) }) }));
  });

  it('el responsable ve lo que cuesta (costo y viáticos), no lo que se cobra', async () => {
    const r: any = await correr(PM, { id: '7', mios: [DEL_PM] }).salida;
    expect(r.resumen.costoReal).toBe(90000);
    expect(r.viaticos[0]).toEqual({ id: 9, montoSolicitado: 600, montoAprobado: 600, montoComprobado: 580 });
    expect(r.budgetAmount).toBeNull();
    expect(r.cotizaciones[0].total).toBeNull();
    expect(r.cotizaciones[0].subtotal).toBeNull();
    expect(r.facturas[0].totalAmount).toBeNull();
    expect(r.facturas[0].paidAmount).toBeNull();
    expect(r.montosOcultos).toBe(true);
  });

  it('en Costos el responsable pasa completo: ahí el servicio ya guarda la venta y el margen para el dueño', async () => {
    const costos = { proyecto: { id: 7 }, venta: null, costoReal: 90000, directo: { cotizado: 80000, real: 70000 }, margen: { cotizado: null, hoy: null } };
    expect(await correr(PM, { id: '7', mios: [DEL_PM], modo: 'costo', respuesta: costos }).salida).toEqual(costos);
    const ajeno: any = await correr(TECNICO, { id: '7', mios: [], modo: 'costo', respuesta: costos }).salida;
    expect(ajeno.costoReal).toBeNull();
  });

  it('la lista de Costos (`{ proyectos: [...] }`) se decide renglón por renglón', async () => {
    const lista = { proyectos: [{ id: 7, costo: 90000 }, { id: 8, costo: 10000 }], manoDeObra: { horas: 12, importe: 5000 } };
    const r: any = await correr(PM, { mios: [DEL_PM], modo: 'costo', respuesta: lista }).salida;
    expect(r.proyectos[0].costo).toBe(90000);
    expect(r.proyectos[1].costo).toBeNull();
    expect(r.manoDeObra.importe).toBeNull();
    expect(r.manoDeObra.horas).toBe(12);
  });

  it('el equipo ve el proyecto sin montos', async () => {
    const r: any = await correr(TECNICO, { id: '7', mios: [] }).salida;
    expect(r.budgetAmount).toBeNull();
    expect(r.resumen.costoReal).toBeNull();
    expect(r.viaticos[0].montoAprobado).toBeNull();
    expect(r.resumen.avance).toBe(40);
    expect(r.montosOcultos).toBe(true);
  });

  it('en la lista, cada renglón por separado', async () => {
    const r: any = await correr(COTIZO, { respuesta: LISTA, mios: [DE_QUIEN_COTIZO] }).salida;
    expect(r[0].budgetAmount).toBe(250000);
    expect(r[1].budgetAmount).toBeNull();
    expect(r[1].title).toBe('Red oficinas');
    const delPm: any = await correr(PM, { respuesta: LISTA, mios: [DEL_PM] }).salida;
    expect(delPm[0].budgetAmount).toBeNull();
    expect(delPm[0].resumen.costoReal).toBe(90000);
    expect(delPm[1].resumen.costoReal).toBeNull();
  });

  it('al guardar: a quien puso el precio no se le quita nada; al responsable y al equipo se les quitan los «Confidencial» de vuelta', async () => {
    const mio = correr(COTIZO, { id: '7', mios: [DE_QUIEN_COTIZO], method: 'PATCH', body: { budgetAmount: null, title: 'x' } });
    await mio.salida;
    expect(mio.req.body).toEqual({ budgetAmount: null, title: 'x' });
    const pm = correr(PM, { id: '7', mios: [DEL_PM], method: 'PATCH', body: { budgetAmount: null, title: 'x' } });
    await pm.salida;
    expect(pm.req.body).toEqual({ title: 'x' });
    const ajeno = correr(TECNICO, { id: '7', mios: [], method: 'PATCH', body: { budgetAmount: null, title: 'x' } });
    await ajeno.salida;
    expect(ajeno.req.body).toEqual({ title: 'x' });
  });

  it('con «Ver precios» ni se consulta', async () => {
    const { salida, prisma } = correr(CON_PRECIOS, { id: '7' });
    expect(await salida).toEqual(FICHA);
    expect(prisma.operationalProject.findMany).not.toHaveBeenCalled();
  });

  it('dejar los costos no deja pasar nada que suene a venta', () => {
    const r: any = ocultarMontos(
      { precioVenta: 10, margen: 3, utilidad: 2, costoUnitario: 7, gastos: [{ importe: 50 }], costos: { total: 9 }, anticipo: 1, cobrado: 1 },
      { dejarCostos: true },
    );
    expect(r).toEqual({ precioVenta: null, margen: null, utilidad: null, costoUnitario: 7, gastos: [{ importe: 50 }], costos: { total: 9 }, anticipo: null, cobrado: null, montosOcultos: true });
  });
});

describe('quién ve qué · abrir un proyecto ajeno', () => {
  function guardia(user: Actor | undefined, fila: unknown, params: Record<string, string> = { id: '7' }) {
    const prisma: any = { operationalProject: { findFirst: jest.fn().mockResolvedValue(fila) } };
    const req = { user, params };
    const c: any = { switchToHttp: () => ({ getRequest: () => req }) };
    return { corre: () => new ProyectoVisibleGuard(prisma).canActivate(c), prisma };
  }

  it('quien lo lleva, su equipo y dirección pasan', async () => {
    expect(await guardia(PM, { id: 7 }).corre()).toBe(true);
    const ceo = guardia(CEO, null);
    expect(await ceo.corre()).toBe(true);
    expect(ceo.prisma.operationalProject.findFirst).not.toHaveBeenCalled();
  });

  it('a quien no le toca se le dice que no existe (no se confirma que hay un proyecto)', async () => {
    const g = guardia(AJENO, null);
    await expect(g.corre()).rejects.toBeInstanceOf(NotFoundException);
    expect(g.prisma.operationalProject.findFirst).toHaveBeenCalledWith({ where: { AND: [{ id: 7 }, whereProyectosVisibles(AJENO)] }, select: { id: true } });
  });

  it('las rutas sin proyecto (lista, vocabulario) no se tocan', async () => {
    const g = guardia(AJENO, null, {});
    expect(await g.corre()).toBe(true);
    expect(g.prisma.operationalProject.findFirst).not.toHaveBeenCalled();
  });

  it('con el interruptor apagado no consulta nada', async () => {
    fijarCompartimentada(false);
    try {
      const g = guardia(AJENO, null);
      expect(await g.corre()).toBe(true);
      expect(g.prisma.operationalProject.findFirst).not.toHaveBeenCalled();
    } finally {
      fijarCompartimentada(true);
    }
  });
});
