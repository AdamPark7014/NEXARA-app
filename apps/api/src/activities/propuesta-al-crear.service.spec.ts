import { PropuestaAlCrearService } from './propuesta-al-crear.service.js';

const direccion = { id: 1, roleKey: 'ceo' };
const dto = { titulo: 'Instalar cámaras', responsableId: 8, creadoPorId: 1, coreKind: 'tarea', tipoClave: 'proyectos.instalacion', proyectoNuevo: 'Instalar cámaras en Guardería Tlaxcala', proyectoNuevoClienteFinalId: 4 };

function preparar() {
  const proyectos: Array<{ id: number; clientId: number; title: string }> = [];
  let ficha: { serviceClientId: number | null } = { serviceClientId: null };
  const prisma = {
    clienteFinal: { findFirst: jest.fn().mockResolvedValue({ origenSalesClientId: 60 }) },
    salesClient: { findFirst: jest.fn(async () => ficha) },
    operationalProject: { findMany: jest.fn(async ({ where }: any) => proyectos.filter((p) => p.clientId === where.clientId)) },
  };
  const s = new PropuestaAlCrearService(prisma as any, {} as any) as any;
  const proyecto = jest.fn(async (d: any) => {
    ficha = { serviceClientId: 70 };
    const p = { id: 500 + proyectos.length, clientId: d.serviceClientId ?? 70, title: d.title };
    proyectos.push(p);
    return p;
  });
  const cliente = jest.fn().mockResolvedValue({ id: 61, serviceClientId: 71 });
  s.altaDeProyecto = async () => proyecto;
  s.altaDeCliente = async () => cliente;
  return { s: s as PropuestaAlCrearService, proyecto, cliente, prisma };
}

describe('lo que «Asignar con IA» da de alta al confirmar', () => {
  it('abre el proyecto del cliente comercial y mete ahí la actividad; no deja rastro en el cuerpo', async () => {
    const { s, proyecto } = preparar();
    const r = await s.resolver(dto as any, direccion, 7);
    expect(proyecto).toHaveBeenCalledWith(expect.objectContaining({ title: dto.proyectoNuevo, clienteFinalId: 4, responsableId: 8 }), direccion, 7);
    expect(r).toMatchObject({ projectId: 500, clientId: 70 });
    for (const k of ['proyectoNuevo', 'proyectoNuevoClienteFinalId', 'clienteNuevo']) expect(r).not.toHaveProperty(k);
  });
  it('la segunda persona del mismo trabajo cae en el mismo proyecto, a la vez o después', async () => {
    const { s, proyecto } = preparar();
    const [a, b] = await Promise.all([s.resolver(dto as any, direccion, 7), s.resolver({ ...dto, responsableId: 39 } as any, direccion, 7)]);
    const c = await s.resolver({ ...dto, responsableId: 40 } as any, direccion, 7);
    expect([a.projectId, b.projectId, c.projectId]).toEqual([500, 500, 500]);
    expect(proyecto).toHaveBeenCalledTimes(1);
  });
  it('si eligieron un proyecto o cambiaron el tipo en una app anterior, no abre nada', async () => {
    const { s, proyecto } = preparar();
    expect((await s.resolver({ ...dto, projectId: 30 } as any, direccion, 7)).projectId).toBe(30);
    expect((await s.resolver({ ...dto, tipoClave: undefined } as any, direccion, 7)).projectId).toBeUndefined();
    expect((await s.resolver({ ...dto, tipoClave: 'servicios.correctivo', coreKind: 'servicio' } as any, direccion, 7)).projectId).toBeUndefined();
    expect(proyecto).not.toHaveBeenCalled();
  });
  it('quien no puede abrir proyectos recibe la razón', async () => {
    const { s, proyecto } = preparar();
    await expect(s.resolver(dto as any, { id: 9, roleKey: 'cliente' }, 7)).rejects.toThrow('No puedes crear proyectos');
    expect(proyecto).not.toHaveBeenCalled();
  });
  it('al cliente que no existe lo da de alta en su sección y le abre el proyecto', async () => {
    const { s, proyecto, cliente } = preparar();
    const nuevo = { ...dto, proyectoNuevoClienteFinalId: undefined, clienteNuevo: 'Colegio Cumbres' };
    expect(await s.resolver(nuevo as any, direccion, 7)).toMatchObject({ projectId: 500, clientId: 71 });
    expect(cliente.mock.calls[0][0]).toMatchObject({ name: 'Colegio Cumbres', tipo: 'PROYECTO', altaProyecto: true });
    expect(proyecto.mock.calls[0][0]).toMatchObject({ serviceClientId: 71 });
    await s.resolver({ ...nuevo, proyectoNuevo: undefined, coreKind: 'servicio', tipoClave: 'servicios.correctivo' } as any, direccion, 7);
    expect(cliente.mock.calls[1][0]).toMatchObject({ tipo: 'CORPORATIVO', altaRapida: true });
  });
});
