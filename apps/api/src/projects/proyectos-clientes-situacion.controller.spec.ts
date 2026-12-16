/**
 * `GET /api/proyectos/clientes/situacion`: la web y las apps leen de aquí quién es cliente actual y quién anterior
 * (puntos 2.3 y 2.7). La regla está en `cliente-de-proyecto-situacion.ts`; aquí se ve que la ruta existe, que va antes
 * de `:id` y que lee la empresa de quien pregunta.
 */
import { ProyectosProfesionalController } from './proyectos-profesional.controller.js';
import { ProyectosProfesionalService } from './proyectos-profesional.service.js';
import { PERMISSIONS } from '../common/permissions.js';

describe('GET proyectos/clientes/situacion', () => {
  const metodo = (ProyectosProfesionalController.prototype as any).situacionDeClientes;

  it('existe como ruta de lectura para quien entra a la consola', () => {
    expect(typeof metodo).toBe('function');
    expect(Reflect.getMetadata('path', metodo)).toBe('clientes/situacion');
    expect(Reflect.getMetadata('method', metodo)).toBe(0); // GET
    expect(Reflect.getMetadata('rbac', metodo)).toEqual({ permissions: [PERMISSIONS.CONSOLE_ACCESS] });
  });

  it('va declarada antes de `:id`, para que «clientes» no se lea como un proyecto', () => {
    const nombres = Object.getOwnPropertyNames(ProyectosProfesionalController.prototype);
    expect(nombres.indexOf('situacionDeClientes')).toBeGreaterThan(-1);
    expect(nombres.indexOf('situacionDeClientes')).toBeLessThan(nombres.indexOf('detalle'));
  });

  it('el servicio lee la empresa de quien pregunta y devuelve la situación de sus clientes', async () => {
    const vistos: any[] = [];
    const prisma = {
      salesClient: {
        findMany: async (args: any) => {
          vistos.push(args.where.companyId);
          return [{ id: 1, status: 'Activo', serviceClientId: 11 }];
        },
      },
      operationalProject: { findMany: async () => [{ clientId: 11, status: 'COMPLETED' }] },
      cotizacion: { findMany: async () => [] },
    };
    const servicio = new ProyectosProfesionalService(prisma as any);

    expect(await servicio.situacionDeClientes(7)).toEqual([
      { salesClientId: 1, serviceClientId: 11, grupo: 'ANTERIOR', motivo: 'PROYECTOS_TERMINADOS', texto: 'Su proyecto ya terminó' },
    ]);
    expect(vistos).toEqual([7]);
  });

  it('sin empresa no contesta', async () => {
    const servicio = new ProyectosProfesionalService({} as any);
    await expect(servicio.situacionDeClientes(null)).rejects.toThrow();
  });
});
