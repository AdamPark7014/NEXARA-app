import type { PersonasCorreccionService } from '../personas.service.js';
import { KitCorregible, sinNotasDeResolucion } from './kit.js';

const CHRISTIAN = { id: 1, email: 'christian@prueba.local', roleKey: 'ceo' };
const ENCARGADO = { id: 9, email: 'encargado@prueba.local', roleKey: 'ingeniero_campo', permissions: ['tools.manage'] };
const DATOS = { motivo: 'Elegí mal uso y era falla', hora: null, fecha: null, regreso: null };
const AHORA = new Date('2026-12-24T18:00:00.000Z');

type Caso = { multa?: Record<string, unknown> | null; reemplazo?: boolean; otroKit?: number; dueno?: number; activa?: boolean; revisiones?: object[]; cambio?: boolean };

function armar(o: Caso = {}) {
  const kit = {
    id: 20, userId: o.dueno ?? 12, companyId: 1, isActive: o.activa ?? true, inventoryItemId: 200, assignedAt: AHORA,
    inspeccionCadaDias: 30, proximaInspeccion: AHORA, inventoryItem: { toolName: 'Multímetro' },
  };
  const evento = {
    id: 5, resolution: o.multa ? 'USER_MISUSE' : 'EQUIPMENT_FAILURE', fineId: o.multa ? 7 : null, replacementItemId: o.reemplazo ? 200 : null,
    resolvedAt: AHORA, description: 'No enciende\n\nResolución: la mojó', assignment: { id: o.reemplazo ? 10 : 20, inventoryItemId: o.reemplazo ? 100 : 200 },
  };
  const revisiones = [...(o.revisiones ?? [])];
  const db = {
    toolKitAssignment: { findFirst: jest.fn().mockResolvedValue(kit), count: jest.fn().mockResolvedValue(o.otroKit ?? 0), update: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    toolKitEvent: { findFirst: jest.fn().mockResolvedValue(evento), count: jest.fn().mockResolvedValue(0), updateMany: jest.fn().mockResolvedValue({ count: o.cambio ? 0 : 1 }) },
    toolKitInspection: { findFirst: jest.fn(async () => revisiones[0] ?? null), deleteMany: jest.fn(async () => ({ count: revisiones.shift() ? 1 : 0 })) },
    toolInventoryItem: { findUnique: jest.fn().mockResolvedValue({ status: 'IN_REPAIR' }), update: jest.fn(), updateMany: jest.fn() },
    toolRequest: { count: jest.fn().mockResolvedValue(0) },
    fine: { findFirst: jest.fn().mockResolvedValue(o.multa ? { id: 7, estatusPago: 'Pendiente', estatusAprobacion: 'Pendiente', ...o.multa } : null), deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    auditLog: { create: jest.fn() },
    $transaction: (f: (tx: unknown) => unknown): unknown => f(db),
  };
  const personas = {
    activas: async () => [],
    conCorreo: () => [1],
    directa: (x: object) => ({ ...x, modo: 'directo' }),
    pedida: (x: object) => ({ ...x, modo: 'pedir' }),
  };
  return { db, m: new KitCorregible(db as never, personas as unknown as PersonasCorreccionService) };
}
type Actor = typeof CHRISTIAN | typeof ENCARGADO;
const aplicar = (m: KitCorregible, clave: string, actor: Actor = ENCARGADO) => m.aplicar({ registro: '20', clave, datos: DATOS, actor, personaId: null, companyId: 1 });
const claves = async (m: KitCorregible, actor: Actor = ENCARGADO) => (await m.leer('20', actor, 1)).opciones.map((x) => `${x.clave}:${x.modo}`);

describe('Corregir una pieza del kit', () => {
  it('vuelve el daño a pendiente, quita la multa y lo deja en la bitácora', async () => {
    const { m, db } = armar({ multa: {} });
    await expect(claves(m)).resolves.toEqual(['deshacer-dictamen:directo']);
    await expect(aplicar(m, 'deshacer-dictamen')).resolves.toMatch(/por resolver/);
    expect(db.toolKitEvent.updateMany).toHaveBeenCalledWith({
      where: { id: 5, resolution: 'USER_MISUSE' },
      data: { resolution: 'PENDING', resolvedById: null, resolvedAt: null, fineId: null, replacementItemId: null, description: 'No enciende' },
    });
    expect(db.fine.deleteMany).toHaveBeenCalledWith({ where: { id: 7, estatusPago: 'Pendiente', estatusAprobacion: 'Pendiente' } });
    expect(db.auditLog.create.mock.calls[0][0].data).toMatchObject({ source: 'correccion', previousData: { multa: { id: 7 } }, changes: { motivo: DATOS.motivo } });
  });

  it('una multa pagada no se toca', async () => {
    const { m, db } = armar({ multa: { estatusPago: 'Pagada' } });
    await expect(claves(m)).resolves.toEqual([]);
    await expect(aplicar(m, 'deshacer-dictamen', CHRISTIAN)).rejects.toThrow(/ya se pagó/);
    expect(db.fine.deleteMany).not.toHaveBeenCalled();
  });

  it('la multa que dirección aprobó, solo dirección la quita', async () => {
    const { m } = armar({ multa: { estatusAprobacion: 'Aprobado' } });
    await expect(claves(m)).resolves.toEqual(['deshacer-dictamen:pedir']);
    await expect(aplicar(m, 'deshacer-dictamen')).rejects.toThrow(/dirección/i);
    await expect(claves(m, CHRISTIAN)).resolves.toEqual(['deshacer-dictamen:directo']);
    await expect(aplicar(m, 'deshacer-dictamen', CHRISTIAN)).resolves.toBeTruthy();
  });

  it('con reemplazo, recupera la suya y la otra vuelve al almacén', async () => {
    const { m, db } = armar({ reemplazo: true });
    await aplicar(m, 'deshacer-dictamen');
    expect(db.toolKitAssignment.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: 20, isActive: true }, data: { isActive: false } });
    expect(db.toolInventoryItem.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: 200 }, data: { status: 'AVAILABLE' } });
    expect(db.toolKitAssignment.update.mock.calls[0][0]).toMatchObject({ where: { id: 10 }, data: { isActive: true, returnedAt: null } });
    expect(db.toolInventoryItem.update.mock.calls[0][0]).toMatchObject({ where: { id: 100 }, data: { status: 'ASSIGNED' } });
  });

  it('si la original ya la trae otra persona, dice por qué', async () => {
    await expect(aplicar(armar({ reemplazo: true, otroKit: 1 }).m, 'deshacer-dictamen')).rejects.toThrow(/otra persona/);
  });

  it('un segundo toque no lo mueve otra vez ni borra la multa', async () => {
    const { m, db } = armar({ multa: {}, cambio: true });
    await expect(aplicar(m, 'deshacer-dictamen')).rejects.toThrow(/actualiza/);
    expect(db.fine.deleteMany).not.toHaveBeenCalled();
  });

  it('quita la última revisión: la próxima cuenta desde la de antes', async () => {
    const { m, db } = armar({ revisiones: [{ id: 3, estado: 'DANADO', fecha: AHORA }, { id: 2, estado: 'OK', fecha: new Date('2026-12-01T18:00:00.000Z') }] });
    await aplicar(m, 'quitar-revision');
    expect(db.toolKitInspection.deleteMany).toHaveBeenCalledWith({ where: { id: 3 } });
    expect(db.toolKitAssignment.update.mock.calls[0][0].data.proximaInspeccion.toISOString().slice(0, 10)).toBe('2026-12-31');
  });

  it('lo de su propio kit lo pide; quien no administra no ve nada', async () => {
    const { m } = armar({ dueno: ENCARGADO.id });
    await expect(claves(m)).resolves.toEqual(['deshacer-dictamen:pedir']);
    await expect(aplicar(m, 'deshacer-dictamen')).rejects.toThrow(/tu propio kit/);
    await expect(armar().m.leer('20', { id: 33, email: 'otra@prueba.local', roleKey: 'tecnico' }, 1)).rejects.toThrow(/no está en su kit/);
  });

  it('las notas de quien dictaminó no se quedan pegadas al reporte', () => {
    expect(sinNotasDeResolucion('Se cayó\n\nResolución: a\n\nResolución: b')).toBe('Se cayó\n\nResolución: a');
    expect(sinNotasDeResolucion('Se cayó')).toBe('Se cayó');
  });
});
