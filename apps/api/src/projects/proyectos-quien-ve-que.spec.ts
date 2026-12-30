import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ProyectosProfesionalController } from './proyectos-profesional.controller';
import { ProyectosProfesionalService } from './proyectos-profesional.service';
import { CostosController } from '../costos/costos.controller';
import { AccesosController } from '../common/visibilidad/accesos.controller';
import { MONTOS_POR_PROYECTO } from '../common/visibilidad/ocultar-montos.interceptor';
import { ProyectoVisibleGuard } from '../common/visibilidad/proyecto-visible.guard';
import { CLAVES_ACCESO, fijarCompartimentada, whereProyectosVisibles } from '../common/visibilidad/visibilidad';

/**
 * Adam (16-12-2026): un proyecto lo ven su project manager, quien hizo la cotización y el CEO.
 * Aquí se prueba que `/proyectos` de verdad usa esa regla: en la lista y en cada ruta `…/:id`.
 */
const PM = { id: 10, accesos: [], permissions: [] };

describe('/proyectos · quién ve qué', () => {
  beforeAll(() => fijarCompartimentada(true));
  afterAll(() => fijarCompartimentada(false));

  it('todas las rutas del proyecto pasan por el guardia de visibilidad y el dinero se decide por proyecto', () => {
    const guardias = Reflect.getMetadata(GUARDS_METADATA, ProyectosProfesionalController) as unknown[];
    expect(guardias).toContain(ProyectoVisibleGuard);
    expect(Reflect.getMetadata(MONTOS_POR_PROYECTO, ProyectosProfesionalController)).toBe('venta');
  });

  it('en Costos, la lista por proyecto y la ficha de un proyecto dejan pasar el costo a quien lo lleva', () => {
    expect(Reflect.getMetadata(MONTOS_POR_PROYECTO, CostosController.prototype.lista)).toBe('costo');
    expect(Reflect.getMetadata(MONTOS_POR_PROYECTO, CostosController.prototype.proyecto)).toBe('costo');
    expect(Reflect.getMetadata(MONTOS_POR_PROYECTO, CostosController)).toBeUndefined();
  });

  it('la lista le pasa al servicio el filtro de quien la pide', () => {
    const servicio = { listar: jest.fn().mockResolvedValue([]) };
    const controlador = new ProyectosProfesionalController(servicio as any, {} as any, {} as any, {} as any, {} as any);
    controlador.listar(PM, 1);
    expect(servicio.listar).toHaveBeenCalledWith(expect.any(Object), 1, whereProyectosVisibles(PM), expect.objectContaining({ id: PM.id }));
  });

  it('el servicio suma ese filtro sin pisar la búsqueda', async () => {
    const prisma: any = { operationalProject: { findMany: jest.fn().mockResolvedValue([]) } };
    const servicio = new ProyectosProfesionalService(prisma);
    const visibles = whereProyectosVisibles(PM);
    await servicio.listar({ q: 'bodega' }, 1, visibles);
    const where = prisma.operationalProject.findMany.mock.calls[0][0].where;
    expect(where.AND).toEqual([visibles]);
    expect(where.OR).toHaveLength(4);
    expect(where.OR[0]).toEqual({ title: { contains: 'bodega', mode: 'insensitive' } });
  });

  it('sin filtro (interruptor apagado o quien ve todo) la consulta queda como antes', async () => {
    const prisma: any = { operationalProject: { findMany: jest.fn().mockResolvedValue([]) } };
    await new ProyectosProfesionalService(prisma).listar({}, 1, {});
    expect(prisma.operationalProject.findMany.mock.calls[0][0].where.AND).toBeUndefined();
  });

  it('cada acceso por persona tiene su nombre en Usuarios', () => {
    const { claves, etiquetas } = new AccesosController({} as any).catalogo();
    expect(Object.keys(etiquetas).sort()).toEqual([...claves].sort());
    expect(claves).toEqual(CLAVES_ACCESO);
    expect((etiquetas as Record<string, string>)['proyectos.ver_todos']).toBe('Ver todos los proyectos');
  });
});
