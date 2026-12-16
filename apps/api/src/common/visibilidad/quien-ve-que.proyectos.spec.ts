import { NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { lastValueFrom, of } from 'rxjs';
import { MONTOS_POR_PROYECTO, OcultarMontosInterceptor } from './ocultar-montos.interceptor';
import { ProyectoVisibleGuard } from './proyecto-visible.guard';
import {
  ACCESOS,
  fijarCompartimentada,
  llevaElProyecto,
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
  const FICHA = { id: 7, title: 'CCTV bodega', budgetAmount: 250000, resumen: { costoReal: 90000, avance: 40 } };
  const LISTA = [FICHA, { id: 8, title: 'Red oficinas', budgetAmount: 80000, resumen: { costoReal: 10000, avance: 10 } }];

  function correr(user: Actor, opciones: { id?: string; respuesta?: unknown; llevo?: number[]; method?: string; body?: any } = {}) {
    const reflector = { getAllAndOverride: jest.fn((clave: string) => clave === MONTOS_POR_PROYECTO) } as unknown as Reflector;
    const prisma: any = {
      operationalProject: { findMany: jest.fn().mockResolvedValue((opciones.llevo ?? []).map((id) => ({ id }))) },
      user: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const req = { user, method: opciones.method ?? 'GET', params: opciones.id ? { id: opciones.id } : {}, body: opciones.body };
    const c: any = { switchToHttp: () => ({ getRequest: () => req }), getHandler: () => ({}), getClass: () => ({}) };
    const salida = lastValueFrom(new OcultarMontosInterceptor(reflector, prisma).intercept(c, { handle: () => of(opciones.respuesta ?? FICHA) }));
    return { salida, prisma, req };
  }

  it('quien lleva el proyecto ve sus montos aunque no tenga «Ver precios»', async () => {
    const { salida, prisma } = correr(PM, { id: '7', llevo: [7] });
    expect(await salida).toEqual(FICHA);
    expect(prisma.operationalProject.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ AND: expect.arrayContaining([whereProyectosQueLlevo(10)]) }) }));
  });

  it('el equipo ve el proyecto sin montos', async () => {
    const r: any = await correr(TECNICO, { id: '7', llevo: [] }).salida;
    expect(r.budgetAmount).toBeNull();
    expect(r.resumen.costoReal).toBeNull();
    expect(r.resumen.avance).toBe(40);
    expect(r.montosOcultos).toBe(true);
  });

  it('en la lista, cada renglón por separado: lo suyo con montos, lo demás sin ellos', async () => {
    const r: any = await correr(PM, { respuesta: LISTA, llevo: [7] }).salida;
    expect(r[0].budgetAmount).toBe(250000);
    expect(r[1].budgetAmount).toBeNull();
    expect(r[1].title).toBe('Red oficinas');
  });

  it('al guardar, a quien lleva el proyecto no se le quita nada del cuerpo; al que no ve montos se le quitan los «Confidencial» de vuelta', async () => {
    const mio = correr(PM, { id: '7', llevo: [7], method: 'PATCH', body: { budgetAmount: null, title: 'x' } });
    await mio.salida;
    expect(mio.req.body).toEqual({ budgetAmount: null, title: 'x' });
    const ajeno = correr(TECNICO, { id: '7', llevo: [], method: 'PATCH', body: { budgetAmount: null, title: 'x' } });
    await ajeno.salida;
    expect(ajeno.req.body).toEqual({ title: 'x' });
  });

  it('con «Ver precios» ni se consulta', async () => {
    const { salida, prisma } = correr(CON_PRECIOS, { id: '7' });
    expect(await salida).toEqual(FICHA);
    expect(prisma.operationalProject.findMany).not.toHaveBeenCalled();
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
