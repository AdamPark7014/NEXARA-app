import { ArchivoProyectosService, datosDeReactivacionProyecto, proyectoVencido } from './archivo-proyectos.js';

const HOY = new Date('2026-12-18T15:00:00.000Z');

describe('archivo de proyectos (Adam, 18-12-2026)', () => {
  it('se archiva el planeado o en pausa que pasó su fecha; el que está en curso no', () => {
    expect(proyectoVencido({ status: 'PLANNED', endDate: '2026-12-01' }, HOY)).toBe(true);
    expect(proyectoVencido({ status: 'ON_HOLD', endDate: '2026-12-17' }, HOY)).toBe(true);
    expect(proyectoVencido({ status: 'ACTIVE', endDate: '2026-12-01' }, HOY)).toBe(false);
    expect(proyectoVencido({ status: 'PLANNED', endDate: '2026-12-18' }, HOY)).toBe(false);
    expect(proyectoVencido({ status: 'PLANNED', endDate: null }, HOY)).toBe(false);
    expect(proyectoVencido({ status: 'COMPLETED', endDate: '2026-01-01' }, HOY)).toBe(false);
  });

  it('reactivar con la fecha vencida pide la nueva; con ella, sale del archivo', () => {
    expect(datosDeReactivacionProyecto({ endDate: '2026-12-01' }, undefined, HOY)).toEqual({ error: expect.stringMatching(/pon la nueva/) });
    expect(datosDeReactivacionProyecto({ endDate: '2026-12-01' }, '2026-12-10', HOY)).toEqual({ error: expect.stringMatching(/ya pasó/) });
    const ok = datosDeReactivacionProyecto({ endDate: '2026-12-01' }, '2027-01-31', HOY);
    expect(ok).toMatchObject({ data: { archivadoAt: null, archivadoMotivo: null } });
    expect(((ok as { data: { endDate: Date } }).data.endDate).toISOString().slice(0, 10)).toBe('2027-01-31');
    expect(datosDeReactivacionProyecto({ endDate: '2027-03-01' }, undefined, HOY)).toEqual({ data: { archivadoAt: null, archivadoMotivo: null } });
  });

  it('la tarea diaria solo toca planeados y en pausa', async () => {
    const prisma = { operationalProject: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) } };
    const s = new ArchivoProyectosService(prisma as any);
    expect(await s.archivarVencidos(HOY)).toBe(2);
    const arg = prisma.operationalProject.updateMany.mock.calls[0][0];
    expect(arg.where.status).toEqual({ in: ['PLANNED', 'ON_HOLD'] });
    expect(arg.data).toEqual({ archivadoAt: HOY, archivadoMotivo: 'VENCIDO' });
  });
});
