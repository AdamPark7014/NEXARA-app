import { AsignacionesService } from './asignaciones.service';
import { filaDeHerramienta, filaDeMaterial, filaDeViatico } from './recursos-asignados';

const viatico = { id: 1, motivo: null, categoria: null, estatus: 'Aprobado', montoSolicitado: '500', montoAprobado: '300', montoComprobado: null, User: { nombre: 'Marco Ruiz' }, repartos: [] };

describe('lo ya asignado a una actividad', () => {
  it('el viático dice de quién es, cuánto y en qué va', () => {
    expect(filaDeViatico(viatico)).toMatchObject({ titulo: 'Viático', detalle: 'Marco Ruiz · $300.00', estado: 'Por depositar' });
    expect(filaDeViatico({ ...viatico, estatus: 'Pagado' }).estado).toBe('Depositado');
    expect(filaDeViatico({ ...viatico, estatus: 'Pagado', montoComprobado: '300' }).estado).toBe('Comprobado');
  });

  it('repartido entre varias actividades, cuenta solo la parte de esta', () => {
    expect(filaDeViatico({ ...viatico, repartos: [{ monto: '120' }] }).detalle).toBe('Marco Ruiz · $120.00');
  });

  it('herramienta y material se nombran por lo que son', () => {
    expect(filaDeHerramienta({ id: 2, toolName: 'Taladro', status: 'IN_USE', usuario: { nombre: 'Ana' } })).toMatchObject({ titulo: 'Taladro', detalle: 'Ana', estado: 'En uso' });
    const items = [
      { pedida: '50', apartada: '40', product: { name: 'Cable UTP' } },
      { pedida: '2', apartada: '0', product: { name: 'No hubo' } },
      { pedida: '3', apartada: null, product: { name: 'Conector' } },
    ];
    expect(filaDeMaterial({ id: 3, estatus: 'APARTADO', usuario: null, items }).titulo).toBe('Cable UTP × 40 y 1 más');
    expect(filaDeMaterial({ id: 3, estatus: 'PENDIENTE', usuario: null, items: [] }).titulo).toBe('Material');
  });

  it('solo se leen los recursos que quien mira puede asignar, y de su empresa', async () => {
    const prisma: any = {
      viatico: { findMany: jest.fn().mockResolvedValue([viatico]) },
      toolRequest: { findMany: jest.fn() },
      materialSolicitud: { findMany: jest.fn() },
    };
    const filas = await new AsignacionesService(prisma).recursosDe(4, 7, { vehiculo: true, viatico: true, herramienta: false, material: false });
    expect(filas).toHaveLength(1);
    expect(prisma.viatico.findMany.mock.calls[0][0].where).toMatchObject({ companyId: 4, OR: [{ actividadId: 7 }, { repartos: { some: { actividadId: 7 } } }] });
    expect(prisma.toolRequest.findMany).not.toHaveBeenCalled();
    expect(prisma.materialSolicitud.findMany).not.toHaveBeenCalled();
  });
});
