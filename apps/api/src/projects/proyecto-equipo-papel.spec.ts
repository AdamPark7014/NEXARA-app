import { BadRequestException } from '@nestjs/common';
import { OperationalProjectsService } from './operational-projects.service';
import { ProyectosProfesionalService } from './proyectos-profesional.service';
import { proyectoRequiereAviso } from './proyectos-incompletos.service';
import { defDe } from '../parametros/catalogo';

/**
 * Punto 3.9 (Adam, 13-12-2026): cada persona del proyecto con su papel y lo que hará, desde el inicio.
 * Un proyecto no arranca sin eso. Se apaga en Parámetros (`proyectos.exigir_papel_equipo` = 0).
 */
const PLAN = {
  id: 7,
  title: 'Instalación de cámaras Anfora',
  projectType: 'INSTALACION_CCTV',
  description: null,
  responsableId: 2,
  vendorId: 9,
  clientId: 1,
  startDate: new Date('2026-09-01'),
  endDate: new Date('2026-09-30'),
  objective: 'Cubrir accesos',
  scopeSummary: 'Cámaras',
  status: 'PLANNED',
  companyId: 1,
  client: { id: 1, name: 'Anfora' },
  scopeItems: [{ kind: 'ENTREGABLE' }],
  milestones: [
    { plannedDate: new Date('2026-09-10'), status: 'PENDIENTE' },
    { plannedDate: new Date('2026-09-25'), status: 'PENDIENTE' },
  ],
  activities: [{ id: 1, estatus: 'En Proceso' }],
  documents: [],
  requirements: [],
  _count: { documents: 0, members: 0 },
};
const EQUIPO = [{ role: 'INSTALADOR', notas: 'Coloca las cámaras', user: { nombre: 'Pedro Ruiz' } }];
const parametros = (valor: number) => ({ numero: jest.fn().mockResolvedValue(valor) });

describe('3.9 · el equipo con su papel', () => {
  it('el parámetro existe, activo y prendido de fábrica', () => {
    const p = defDe('proyectos.exigir_papel_equipo');
    expect(p).toMatchObject({ activo: true, grupo: 'Proyectos', porOmision: 1, min: 0, max: 1 });
  });

  describe('arrancar el proyecto', () => {
    const armar = (members: unknown[], exigir = 1) => {
      const update = jest.fn().mockResolvedValue({ ...PLAN, status: 'ACTIVE' });
      const prisma: any = { operationalProject: { findFirst: jest.fn().mockResolvedValue({ ...PLAN, members }), update } };
      const p = parametros(exigir);
      return { service: new OperationalProjectsService(prisma, {} as any, undefined, p as any), update, prisma, p };
    };
    const jefe = { id: 9, email: 'jefe@nexara.com.mx', roleKey: 'dir_operaciones' };

    it('no pasa a En curso sin equipo, y dice qué falta', async () => {
      const { service, update } = armar([]);
      const error = await service.changeStatus(7, { status: 'ACTIVE' }, 1, jefe).catch((e) => e);
      expect(error).toBeInstanceOf(BadRequestException);
      expect(error.message).toMatch(/falta equipo con su papel/);
      expect(update).not.toHaveBeenCalled();
    });

    it('pasa cuando cada quien tiene su papel', async () => {
      const { service, update, prisma, p } = armar(EQUIPO);
      await service.changeStatus(7, { status: 'ACTIVE' }, 1, jefe);
      expect(update.mock.calls[0][0].data.status).toBe('ACTIVE');
      expect(p.numero).toHaveBeenCalledWith('proyectos.exigir_papel_equipo', 1);
      const consulta = prisma.operationalProject.findFirst.mock.calls.find((c: any[]) => c[0]?.include?.members);
      expect(consulta).toBeTruthy();
    });

    it('con el parámetro en 0 arranca como antes', async () => {
      const { service, update } = armar([], 0);
      await service.changeStatus(7, { status: 'ACTIVE' }, 1, jefe);
      expect(update.mock.calls[0][0].data.status).toBe('ACTIVE');
    });
  });

  describe('la lista de proyectos', () => {
    const lista = async (members: unknown[], exigir = 1) => {
      const prisma: any = { operationalProject: { findMany: jest.fn().mockResolvedValue([{ ...PLAN, status: 'ACTIVE', members }]) } };
      const servicio = new ProyectosProfesionalService(prisma, undefined, undefined, undefined, parametros(exigir) as any);
      const [fila] = (await servicio.listar({}, 1)) as any[];
      return { fila, prisma };
    };

    it('dice que falta el equipo con su papel y no manda el equipo en cada renglón', async () => {
      const { fila, prisma } = await lista([]);
      expect(fila.resumen.completitud.planOk).toBe(false);
      expect(fila.resumen.completitud.faltantes.map((f: any) => f.clave)).toContain('equipo_con_papel');
      expect(fila.members).toBeUndefined();
      expect(prisma.operationalProject.findMany.mock.calls[0][0].include.members).toBeTruthy();
    });

    it('a quien no lo lleva no le dice que faltan datos: no puede verlos ni llenarlos', async () => {
      const fila = { ...PLAN, status: 'ACTIVE', members: [], startDate: null, responsableId: 5, cotizacion: { id: 1, quoteNumber: 'C-1', createdById: 8 }, cotizacionesLigadas: [] };
      const prisma: any = { operationalProject: { findMany: jest.fn().mockResolvedValue([fila]) } };
      const servicio = new ProyectosProfesionalService(prisma, undefined, undefined, undefined, parametros(1) as any);
      const [ajeno] = (await servicio.listar({}, 1, undefined, { id: 32, roleKey: 'arquitecto' })) as any[];
      expect(ajeno.resumen.salud).not.toBe('INCOMPLETO');
      expect(ajeno.resumen.completitud.faltantes).toEqual([]);
      expect(ajeno.cotizacion).toEqual({ id: 1, quoteNumber: 'C-1' });
      expect(ajeno.cotizacionesLigadas).toBeUndefined();
      const [suyo] = (await servicio.listar({}, 1, undefined, { id: 5, roleKey: 'arquitecto' })) as any[];
      expect(suyo.resumen.salud).toBe('INCOMPLETO');
      expect(suyo.resumen.completitud.faltantes.length).toBeGreaterThan(0);
    });

    it('con el equipo dicho, o con el parámetro en 0, el plan está completo', async () => {
      expect((await lista(EQUIPO)).fila.resumen.completitud.planOk).toBe(true);
      expect((await lista([], 0)).fila.resumen.completitud.planOk).toBe(true);
    });
  });

  it('los avisos diarios de proyectos incompletos no cambian por esta regla', () => {
    expect(proyectoRequiereAviso({ ...PLAN, status: 'ACTIVE', members: [] } as any)).toBe(false);
  });
});
