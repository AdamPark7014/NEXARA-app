import { comprobacionDeUso, nombresDePiezas, piezasElegidas } from './asignar-herramienta.js';
import { AsignarHerramientaService } from './asignar-herramienta.service.js';
import { ToolRequestsService } from './tool-requests.service.js';

/** «Asignación, que es que tú se los apruebas antes de que ellos te lo pidan, como que ya apartado» (Adam, 25-12-2026). */

const EMPRESA = 7;
const IVAN = { id: 1, nombre: 'Iván', email: 'administracion.ventas@nexara.com.mx' };
const DIRECCION = { id: 2, nombre: 'Christian', email: 'gerencia@nexara.com.mx' };
const pieza = (id: number, mas: object = {}) => ({
  id, companyId: EMPRESA, status: 'AVAILABLE', toolName: `Pieza ${id}`, model: 'M', serialNumber: `S${id}`,
  panoramicPhotoUrl: '/a.jpg', serialPhotoUrl: '/b.jpg', ...mas,
});

function build(o: { piezas?: any[]; ocupada?: any; persona?: any; actividad?: any; prestamo?: any } = {}) {
  let n = 100;
  const prisma: any = {
    user: { findFirst: jest.fn().mockResolvedValue(o.persona === undefined ? { id: 9, nombre: 'Oscar', roleKey: 'ing_campo' } : o.persona) },
    activity: { findFirst: jest.fn().mockResolvedValue(o.actividad ?? null) },
    operationalProject: { findFirst: jest.fn().mockResolvedValue({ id: 5 }) },
    toolInventoryItem: { findMany: jest.fn().mockResolvedValue(o.piezas ?? [pieza(41), pieza(42)]) },
    toolRequest: {
      findFirst: jest.fn().mockResolvedValue(o.prestamo ?? o.ocupada ?? null),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: n++, ...data })),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    $queryRaw: jest.fn().mockResolvedValue([]),
  };
  prisma.$transaction = (f: any) => f(prisma);
  const avisos: any = { notifyToolAssigned: jest.fn(), notifyToolProved: jest.fn() };
  const s = new AsignarHerramientaService(prisma, new ToolRequestsService(prisma, avisos), avisos);
  return { s, prisma, avisos };
}

const base = { usuarioId: 9, inventoryItemIds: [41, 42], destino: 'OPERATIVO', startDate: '2027-01-10', expectedReturnDate: '2027-01-12' };

describe('asignar herramienta', () => {
  it('nace aprobada, con un solo código para todas y un solo aviso', async () => {
    const { s, prisma, avisos } = build();
    const r = await s.asignar(base, IVAN, EMPRESA);
    const filas = prisma.toolRequest.create.mock.calls.map((c: any) => c[0].data);
    expect(filas).toHaveLength(2);
    expect(filas[0]).toMatchObject({ status: 'APPROVED', usuarioId: 9, approvedBy: 1, asignadoPorId: 1, destino: 'OPERATIVO', pickupCode: r.pickupCode });
    expect(filas[1].pickupCode).toBe(filas[0].pickupCode);
    expect(avisos.notifyToolAssigned).toHaveBeenCalledTimes(1);
    expect(avisos.notifyToolAssigned.mock.calls[0][0]).toMatchObject({ userId: 9, cuantas: 2, herramientas: 'Pieza 41 y Pieza 42' });
  });

  it('para otro día, el código se cuenta desde ese día', async () => {
    const { s } = build();
    const r = await s.asignar(base, IVAN, EMPRESA);
    expect(r.pickupExpiresAt.getTime()).toBeGreaterThan(new Date('2027-01-10T18:00:00Z').getTime());
  });

  it('con actividad se carga a su proyecto y su título es el motivo', async () => {
    const { s, prisma } = build({ actividad: { id: 77, titulo: 'Instalar cámaras', estatus: 'Pendiente', projectId: 5 } });
    await s.asignar({ ...base, destino: undefined, actividadId: 77 }, DIRECCION, EMPRESA);
    expect(prisma.toolRequest.create.mock.calls[0][0].data).toMatchObject({ activityId: 77, destino: 'PROYECTO', proyectoId: 5, reason: 'Instalar cámaras' });
  });

  it('dice quién la tiene cuando ya está apartada, y no aparta ninguna', async () => {
    const { s, prisma } = build({ ocupada: { toolName: 'Taladro', serialNumber: 'S1', status: 'APPROVED', usuario: { nombre: 'Genaro' } } });
    await expect(s.asignar(base, IVAN, EMPRESA)).rejects.toThrow('Genaro ya la tiene apartada');
    expect(prisma.toolRequest.create).not.toHaveBeenCalled();
  });

  it('no deja asignar a quien no administra, ni a Iván asignarse a sí mismo', async () => {
    const { s } = build();
    await expect(s.asignar(base, { id: 3, email: 'otro@nexara.com.mx' }, EMPRESA)).rejects.toThrow('Solo dirección e Iván');
    await expect(s.asignar({ ...base, usuarioId: 1 }, IVAN, EMPRESA)).rejects.toThrow('No puedes asignarte');
  });

  it('una pieza prestada o en reparación no se asigna', async () => {
    const { s } = build({ piezas: [pieza(41), pieza(42, { status: 'IN_REPAIR' })] });
    await expect(s.asignar(base, IVAN, EMPRESA)).rejects.toThrow('ya no está disponible');
  });
});

describe('comprobar el uso', () => {
  const enUso = { status: 'IN_USE', toolName: 'Taladro', comprobacionFotos: null, comprobacionNota: null, comprobadoAt: null, asignadoPorId: 1, approvedBy: 1, usuario: { nombre: 'Oscar' } };

  it('guarda la foto y avisa a quien la asignó solo la primera vez', async () => {
    const uno = build({ prestamo: enUso });
    await uno.s.comprobar(100, 9, { fotos: [{ url: '/uploads/tools/x.jpg' }], nota: 'Perforando' }, EMPRESA);
    expect(uno.prisma.toolRequest.updateMany.mock.calls[0][0].data).toMatchObject({ comprobacionNota: 'Perforando' });
    expect(uno.avisos.notifyToolProved).toHaveBeenCalledTimes(1);
    const dos = build({ prestamo: { ...enUso, comprobadoAt: new Date() } });
    await dos.s.comprobar(100, 9, { fotos: [{ url: '/uploads/tools/y.jpg' }] }, EMPRESA);
    expect(dos.avisos.notifyToolProved).not.toHaveBeenCalled();
  });

  it('antes de recogerla no hay nada que comprobar', async () => {
    const { s } = build({ prestamo: { ...enUso, status: 'APPROVED' } });
    await expect(s.comprobar(100, 9, { fotos: [{ url: '/uploads/tools/x.jpg' }] }, EMPRESA)).rejects.toThrow('Primero recoge');
  });

  it('pide foto, suma las nuevas y respeta el tope', () => {
    expect(() => comprobacionDeUso({ fotos: null, nota: null }, { fotos: [] })).toThrow('al menos una foto');
    const r = comprobacionDeUso({ fotos: [{ url: '/uploads/tools/1.jpg' }], nota: 'antes' }, { fotos: [{ url: '/uploads/tools/2.jpg' }] });
    expect(r.fotos).toHaveLength(2);
    expect(r.nota).toBe('antes');
    const seis = Array.from({ length: 6 }, (_, i) => ({ url: `/uploads/tools/${i}.jpg` }));
    expect(() => comprobacionDeUso({ fotos: seis, nota: null }, { fotos: [{ url: '/uploads/tools/z.jpg' }] })).toThrow('Caben 6');
  });
});

describe('piezas', () => {
  it('quita repetidas y las nombra en una frase', () => {
    expect(piezasElegidas({ inventoryItemIds: [3, '3', 4, 0] })).toEqual([3, 4]);
    expect(() => piezasElegidas({})).toThrow('al menos una');
    expect(nombresDePiezas(['A', 'B', 'C', 'D'])).toBe('A, B y 2 más');
  });
});
