import { BadRequestException } from '@nestjs/common';
import { ProyectoPlaneacionService } from './proyecto-planeacion.service';

/**
 * Punto 3.5 (Adam, 13-12-2026): «que dividan el trabajo entre las 4 personas, pero tú puedas customizarlo a darle a
 * cada quien el trabajo que tú creas apto… ¿cuánto te tiene que hacer cada persona por día? Para que el proyecto se
 * complete en los números de días que tenemos estipulados».
 */
const PLAN = {
  personas: 4,
  diasPorSemana: 6,
  partidas: [
    { concepto: 'Cámaras', cantidad: 40, horasPorUnidad: 1.5 },
    { concepto: 'Tubería (m)', cantidad: 40, horasPorUnidad: 0.2 },
  ],
};
const miembro = (userId: number, nombre: string, role = 'INSTALADOR') => ({ userId, role, user: { nombre } });
const EQUIPO = [
  miembro(2, 'David', 'RESPONSABLE'),
  miembro(11, 'Pedro'),
  miembro(12, 'Juan'),
  miembro(13, 'Oscar', 'INGENIERO'),
  miembro(14, 'Genaro', 'APOYO'),
  miembro(20, 'Daniela', 'ADMINISTRATIVO'),
];

function armar(proyecto: Record<string, unknown> = {}) {
  const prisma: any = {
    operationalProject: {
      findFirst: jest.fn(async () => ({
        id: 7, companyId: 1, foraneo: false, turno: 'DIA', horasPorDia: 8, status: 'ACTIVE',
        // Lunes 14 a jueves 24 de diciembre de 2026, seis días por semana: 10 días de trabajo.
        startDate: new Date('2026-12-14T06:00:00.000Z'), endDate: new Date('2026-12-24T06:00:00.000Z'),
        responsableId: 2, planeacion: PLAN, members: EQUIPO,
        ...proyecto,
      })),
      update: jest.fn(async () => ({})),
    },
    activityAssignee: { aggregate: jest.fn(async () => ({ _sum: { horasReales: 0, horasPlan: 0 } })) },
  };
  return { s: new ProyectoPlaneacionService(prisma), prisma };
}
const AHORA = new Date('2026-12-16T18:00:00.000Z');
const guardado = (prisma: any) => prisma.operationalProject.update.mock.calls[0][0].data.planeacion;

describe('reparto del plan por persona (3.5)', () => {
  it('propone el reparto parejo entre la gente de campo del equipo y dice cuánto por día', async () => {
    const r: any = await armar().s.leer(7, 1, AHORA);

    expect(r.reparto.origen).toBe('PAREJO');
    expect(r.reparto.dias).toBe(10);
    expect(r.reparto.personas.map((p: any) => p.nombre)).toEqual(['Pedro', 'Juan', 'Oscar', 'Genaro']);
    expect(r.reparto.personas[0].partidas).toEqual([
      { concepto: 'Cámaras', cantidad: 10, horas: 15, porDia: 1 },
      { concepto: 'Tubería (m)', cantidad: 10, horas: 2, porDia: 1 },
    ]);
    expect(r.reparto.completo).toBe(true);
  });

  it('quien coordina o administra no entra al reparto: no pone manos en campo', async () => {
    const r: any = await armar().s.leer(7, 1, AHORA);
    expect(r.reparto.personas.map((p: any) => p.userId)).not.toEqual(expect.arrayContaining([2, 20]));
  });

  it('con un ajuste guardado lo respeta', async () => {
    const r: any = await armar({ planeacion: { ...PLAN, reparto: { 'Cámaras': { 11: 30, 12: 10 }, 'Tubería (m)': { 12: 40 } } } }).s.leer(7, 1, AHORA);

    expect(r.reparto.origen).toBe('AJUSTADO');
    expect(r.reparto.personas[0]).toMatchObject({ nombre: 'Pedro', horas: 45 });
    expect(r.reparto.personas[1]).toMatchObject({ nombre: 'Juan', horas: 23 });
    expect(r.reparto.completo).toBe(true);
  });

  it('sin fechas del proyecto usa los días que salen del plan', async () => {
    const r: any = await armar({ startDate: null, endDate: null }).s.leer(7, 1, AHORA);
    // 40 × 1.5 + 40 × 0.2 = 68 h entre 4 personas de 8 h = 3 días.
    expect(r.reparto.dias).toBe(3);
  });

  it('sin plan no hay reparto', async () => {
    const r: any = await armar({ planeacion: null }).s.leer(7, 1, AHORA);
    expect(r.reparto).toBeNull();
  });

  it('sin gente de campo en el equipo el reparto sale vacío, con todo por repartir', async () => {
    const r: any = await armar({ members: [miembro(2, 'David', 'RESPONSABLE')] }).s.leer(7, 1, AHORA);

    expect(r.reparto.personas).toEqual([]);
    expect(r.reparto.completo).toBe(false);
    expect(r.reparto.partidas[0]).toMatchObject({ concepto: 'Cámaras', falta: 40 });
  });

  it('guarda el ajuste dentro del plan sin tocar partidas, personas ni días', async () => {
    const { s, prisma } = armar();
    await s.guardarReparto(7, { reparto: [
      { userId: 11, concepto: 'Cámaras', cantidad: 30 },
      { userId: 12, concepto: 'Cámaras', cantidad: 10 },
      { userId: 12, concepto: 'Tubería (m)', cantidad: 40 },
    ] }, 1);

    expect(guardado(prisma)).toEqual({ ...PLAN, reparto: { 'Cámaras': { 11: 30, 12: 10 }, 'Tubería (m)': { 12: 40 } } });
    expect(prisma.operationalProject.update.mock.calls[0][0].where).toEqual({ id: 7 });
  });

  it('no deja repartir más de lo que tiene el plan y no guarda nada', async () => {
    const { s, prisma } = armar();
    await expect(
      s.guardarReparto(7, { reparto: [{ userId: 11, concepto: 'Cámaras', cantidad: 41 }] }, 1),
    ).rejects.toThrow(new BadRequestException('Repartiste 41 de «Cámaras» y el plan tiene 40.'));
    expect(prisma.operationalProject.update).not.toHaveBeenCalled();
  });

  it('no deja repartirle a quien no es gente de campo del equipo', async () => {
    const { s } = armar();
    await expect(s.guardarReparto(7, { reparto: [{ userId: 20, concepto: 'Cámaras', cantidad: 5 }] }, 1)).rejects.toThrow(BadRequestException);
  });

  it('sin plan no hay qué repartir', async () => {
    const { s } = armar({ planeacion: null });
    await expect(s.guardarReparto(7, { reparto: [] }, 1)).rejects.toThrow(new BadRequestException('Primero guarda el plan del proyecto.'));
  });

  it('«volver al reparto parejo» quita el ajuste', async () => {
    const { s, prisma } = armar({ planeacion: { ...PLAN, reparto: { 'Cámaras': { 11: 40 } } } });
    await s.guardarReparto(7, { parejo: true }, 1);

    expect(guardado(prisma)).toEqual(PLAN);
  });

  it('guardar el plan otra vez no borra el reparto ajustado', async () => {
    const { s, prisma } = armar({ planeacion: { ...PLAN, reparto: { 'Cámaras': { 11: 40 } } } });
    await s.guardar(7, { foraneo: false, turno: 'DIA', horasPorDia: 8, personas: 4, diasPorSemana: 6, partidas: PLAN.partidas } as any, 1);

    expect(guardado(prisma).reparto).toEqual({ 'Cámaras': { 11: 40 } });
  });
});
