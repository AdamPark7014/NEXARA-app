import { ExtraCorregible } from './extra.js';
import type { PersonasCorreccionService } from '../personas.service.js';

const ACTOR = { id: 7, roleKey: 'supervisor' };
const DATOS = { motivo: 'Aprobé el día equivocado', hora: null, fecha: null, regreso: null };

function armar(o: { estado?: string; pagado?: boolean; cerrada?: boolean; manda?: boolean } = {}) {
  const fila = { id: 5, userId: 12, minutos: 135, estado: o.estado ?? 'APROBADO', fecha: new Date('2026-12-22T00:00:00.000Z') };
  const db = {
    overtimeApproval: {
      findMany: jest.fn().mockResolvedValue([fila]),
      findFirst: jest.fn().mockResolvedValue(fila),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    employeePayment: { findFirst: jest.fn().mockResolvedValue(o.pagado ? { id: 1 } : null) },
    nominaPagoPeriodo: { findFirst: jest.fn().mockResolvedValue(null) },
    nominaSemana: { findFirst: jest.fn().mockResolvedValue(o.cerrada ? { id: 1 } : null) },
    auditLog: { create: jest.fn() },
    $transaction: (f: (tx: unknown) => unknown): unknown => f(db),
  };
  const personas = { activas: async () => [], mandaEnAsistencia: () => o.manda ?? true, directa: (x: object) => x };
  return { db, m: new ExtraCorregible(db as never, personas as unknown as PersonasCorreccionService) };
}
const aplicar = (m: ExtraCorregible) =>
  m.aplicar({ registro: '12', clave: 'regresar-2026-12-22', datos: DATOS, actor: ACTOR, personaId: null, companyId: 1 });

describe('Regresar a pendiente el tiempo extra ya decidido', () => {
  it('su jefe lo regresa y queda en la bitácora con el motivo', async () => {
    const { m, db } = armar();
    const { opciones } = await m.leer('12:2026-12-22', ACTOR, 1);
    expect(opciones.map((o) => o.clave)).toEqual(['regresar-2026-12-22']);
    await expect(aplicar(m)).resolves.toBe('Volvió a pendiente');
    expect(db.overtimeApproval.updateMany).toHaveBeenCalledWith({
      where: { id: 5, estado: 'APROBADO' },
      data: { estado: 'PENDIENTE', aprobadoPorId: null, nota: null },
    });
    expect(db.auditLog.create.mock.calls[0][0].data).toMatchObject({ source: 'correccion', changes: { motivo: DATOS.motivo, de: 'APROBADO' } });
  });

  it.each([
    [{ pagado: true }, /pagó/],
    [{ cerrada: true }, /cerrada/],
  ])('lo pagado o cerrado no se mueve y dice por qué: %o', async (o, por) => {
    const { m, db } = armar(o);
    const r = await m.leer('12:2026-12-22', ACTOR, 1);
    expect(r.opciones).toHaveLength(0);
    expect(r.titulo).toMatch(por);
    await expect(aplicar(m)).rejects.toThrow(por);
    expect(db.overtimeApproval.updateMany).not.toHaveBeenCalled();
  });

  it('nadie el suyo, ni quien no es su jefe', async () => {
    await expect(armar().m.leer('7', ACTOR, 1)).rejects.toThrow('no existe');
    await expect(armar({ manda: false }).m.leer('12', ACTOR, 1)).rejects.toThrow('no existe');
  });

  it('un segundo toque no lo mueve otra vez', async () => {
    const { m } = armar({ estado: 'PENDIENTE' });
    await expect(aplicar(m)).rejects.toThrow('ya está pendiente');
  });
});
