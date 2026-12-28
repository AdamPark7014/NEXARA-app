/**
 * Perfil único (6.6): el servicio junta lo que ya calcula cada módulo. Cada quien ve el suyo; el de otra persona, solo
 * quien la alcanza (dirección, su jefe hacia arriba o su despacho), con la misma regla de la pizarra.
 */
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PerfilUnicoService } from './perfil-unico.service.js';

const EMPRESA = 7;
const JOAN = { id: 9, nombre: 'Joan Sánchez', puesto: 'Instalador', avatarUrl: null, email: 'joan.sanchez@nexara.com.mx', roleKey: 'ing_campo', managerId: 5, isActive: true };
const DAVID = { id: 5, nombre: 'David Morales', puesto: 'Coordinador', avatarUrl: null, email: 'operaciones@nexara.com.mx', roleKey: 'coord_operaciones', managerId: 1, isActive: true };
const CAROLINA = { id: 12, nombre: 'Carolina', puesto: 'Soporte', avatarUrl: null, email: 'soporte@nexara.com.mx', roleKey: 'ing_soporte', managerId: 3, isActive: true };

function armar(opts: { fallan?: string[] } = {}) {
  const fallan = new Set(opts.fallan ?? []);
  const llamadas: Record<string, any[]> = { activity: [], vehicleAsset: [], mio: [], herramientas: [], kit: [], desempeno: [] };
  const personas = [JOAN, DAVID, CAROLINA];
  const prisma = {
    user: {
      findFirst: async (args: any) => personas.find((p) => p.id === args.where.id) ?? null,
      findMany: async () => personas.map(({ id, email, managerId }) => ({ id, email, managerId })),
    },
    activity: {
      findMany: async (args: any) => {
        llamadas.activity.push(args);
        if (fallan.has('actividades')) throw new Error('sin base');
        return [
          { id: 1, anNumber: 'AN-001', titulo: 'Instalar cámaras', estatus: 'En Proceso', fechaEntregaEsperada: null, projectId: 4, clientId: null, coreKind: null, cotizacionId: null, cctvDisenoId: null, project: { title: 'IPADE' }, client: null },
        ];
      },
    },
    vehicleAsset: {
      findFirst: async (args: any) => {
        llamadas.vehicleAsset.push(args);
        return null;
      },
    },
  };
  const panel = {
    mio: async (companyId: number, userId: number) => {
      llamadas.mio.push([companyId, userId]);
      if (fallan.has('viaticos')) throw new Error('sin viáticos');
      return { porComprobar: 500, filas: [{ etapa: 'POR_COMPROBAR', monto: 500 }], vehiculo: null };
    },
  };
  const herramientas = {
    findActiveByUser: async (userId: number, companyId: number) => {
      llamadas.herramientas.push([userId, companyId]);
      return [{ id: 30, toolName: 'Rotomartillo', expectedReturnDate: new Date('2026-12-20T18:00:00.000Z') }];
    },
    getMyKit: async (userId: number, companyId: number) => {
      llamadas.kit.push([userId, companyId]);
      return [];
    },
  };
  const desempeno = {
    detalle: async (viewer: any, companyId: number, userId: number) => {
      llamadas.desempeno.push([viewer, companyId, userId]);
      if (fallan.has('rendimiento')) throw new ForbiddenException('no');
      return { desde: '2026-12-14', hasta: '2026-12-20', resumen: { indice: 100, nivel: 'EN_TIEMPO', medidas: 3, noCumplidas: 0 } };
    },
  };
  const servicio = new PerfilUnicoService(prisma as any, panel as any, herramientas as any, desempeno as any);
  return { servicio, llamadas };
}

const comoJoan = { id: 9, email: JOAN.email, roleKey: JOAN.roleKey, isSuperAdmin: false };
const comoDavid = { id: 5, email: DAVID.email, roleKey: DAVID.roleKey, isSuperAdmin: false };

describe('PerfilUnicoService', () => {
  it('mi perfil junta mis actividades, viáticos, herramienta, kit y rendimiento en una sola respuesta', async () => {
    const { servicio } = armar();
    const perfil = await servicio.mio(comoJoan, EMPRESA);

    expect(perfil.persona).toEqual({ id: 9, nombre: 'Joan Sánchez', puesto: 'Instalador', avatarUrl: null });
    expect(perfil.actividades?.enCurso).toMatchObject({ folio: 'AN-001', lugar: 'Proyecto IPADE' });
    expect(perfil.viaticos).toEqual({ porComprobar: 500, porComprobarCuantos: 1, enTramite: 0 });
    expect(perfil.vehiculo).toBeNull();
    expect(perfil.herramienta?.enMiPoder).toBe(1);
    expect(perfil.kit).toBeNull();
    expect(perfil.rendimiento).toMatchObject({ nivel: 'EN_TIEMPO', indice: 100 });
    expect(perfil.sinLeer).toEqual([]);
  });

  it('lee solo lo abierto de la persona en su empresa: como responsable o como parte del equipo', async () => {
    const { servicio, llamadas } = armar();
    await servicio.mio(comoJoan, EMPRESA);

    const where = llamadas.activity[0].where;
    expect(where.companyId).toBe(EMPRESA);
    expect(where.deletedAt).toBeNull();
    expect(where.estatus.in).toEqual(expect.arrayContaining(['Pendiente', 'Asignada', 'En Proceso']));
    expect(where.estatus.in).not.toContain('Finalizada');
    expect(where.OR).toEqual([{ responsableId: 9 }, { assignees: { some: { userId: 9, retiradoAt: null } } }]);
    expect(llamadas.mio).toEqual([[EMPRESA, 9]]);
    expect(llamadas.herramientas).toEqual([[9, EMPRESA]]);
    expect(llamadas.kit).toEqual([[9, EMPRESA]]);
    expect(llamadas.vehicleAsset[0].where).toEqual({ companyId: EMPRESA, assignedToId: 9, estatus: 'Asignado' });
  });

  it('el rendimiento se pide como la propia persona: es su resumen, con las reglas de Desempeño', async () => {
    const { servicio, llamadas } = armar();
    await servicio.de(comoDavid, EMPRESA, 9);
    expect(llamadas.desempeno[0]).toEqual([{ id: 9, email: JOAN.email, roleKey: 'ing_campo', isSuperAdmin: false }, EMPRESA, 9]);
  });

  it('si un módulo falla, el perfil sale con lo demás y dice qué faltó', async () => {
    const { servicio } = armar({ fallan: ['viaticos', 'rendimiento'] });
    const perfil = await servicio.mio(comoJoan, EMPRESA);

    expect(perfil.sinLeer).toEqual(['viaticos', 'vehiculo', 'rendimiento']);
    expect(perfil.actividades?.abiertas).toBe(1);
    expect(perfil.herramienta?.enMiPoder).toBe(1);
  });

  it('instaladores y soporte salen como personal de campo; un coordinador no', async () => {
    const { servicio } = armar();
    expect((await servicio.mio(comoJoan, EMPRESA)).campo).toBe(true);
    expect((await servicio.mio(comoDavid, EMPRESA)).campo).toBe(false);
  });

  it('su jefe abre el perfil de su gente', async () => {
    const { servicio } = armar();
    expect((await servicio.de(comoDavid, EMPRESA, 9)).persona.nombre).toBe('Joan Sánchez');
  });

  it('quien no la alcanza no lo abre: David no ve a soporte', async () => {
    const { servicio, llamadas } = armar();
    await expect(servicio.de(comoDavid, EMPRESA, 12)).rejects.toBeInstanceOf(ForbiddenException);
    expect(llamadas.activity).toHaveLength(0);
  });

  it('un compañero no abre el perfil de otro', async () => {
    const { servicio } = armar();
    await expect(servicio.de(comoJoan, EMPRESA, 12)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('una persona que no existe en la empresa no se encuentra', async () => {
    const { servicio } = armar();
    await expect(servicio.de({ id: 1, email: 'x@nexara.com.mx', roleKey: 'ceo', isSuperAdmin: true }, EMPRESA, 99)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('sin empresa no contesta', async () => {
    const { servicio } = armar();
    await expect(servicio.mio(comoJoan, null)).rejects.toThrow();
  });
});

describe('ficha de persona (tocar una foto o un nombre)', () => {
  const area = { nombre: 'Operaciones' };
  const gente = [DAVID, JOAN, CAROLINA];
  const servicio = () =>
    new PerfilUnicoService(
      {
        user: {
          findFirst: async (a: any) => {
            const p = gente.find((x) => x.id === a.where.id);
            expect(a.where.companyMemberships).toEqual({ some: { companyId: EMPRESA } });
            return p ? { ...p, department: area } : null;
          },
          findMany: async (a: any) => {
            expect(a.where.companyMemberships).toEqual({ some: { companyId: EMPRESA } });
            return gente;
          },
        },
      } as any,
      {} as any,
      {} as any,
      {} as any,
    );
  const ve = (p: typeof JOAN) => ({ id: p.id, email: p.email, roleKey: p.roleKey, isSuperAdmin: false });

  it('cualquier compañero ve quién es, su área, su jefe y su gente, sin puertas a su trabajo', async () => {
    const f = await servicio().ficha(ve(CAROLINA), EMPRESA, JOAN.id);
    expect(f).toMatchObject({ nombre: JOAN.nombre, puesto: 'Instalador', area: 'Operaciones', soyYo: false });
    expect(f.jefe).toMatchObject({ id: DAVID.id });
    expect(f.puede).toEqual({ actividades: false, asistencia: false, desempeno: false, expediente: false });
  });

  it('su jefe sí puede abrir su trabajo, no su expediente', async () => {
    const f = await servicio().ficha(ve(DAVID), EMPRESA, JOAN.id);
    expect(f.puede).toEqual({ actividades: true, asistencia: true, desempeno: true, expediente: false });
    expect((await servicio().ficha(ve(JOAN), EMPRESA, DAVID.id)).equipo.map((p) => p.id)).toEqual([JOAN.id]);
  });

  it('el expediente lo abren los mismos roles que en la web', async () => {
    const abre = async (roleKey: string) => (await servicio().ficha({ ...ve(CAROLINA), roleKey }, EMPRESA, JOAN.id)).puede.expediente;
    for (const rol of ['rh', 'ceo', 'dir_admin']) expect(await abre(rol)).toBe(true);
    for (const rol of ['ing_soporte', 'coord_admin']) expect(await abre(rol)).toBe(false);
  });

  it('una persona de otra empresa no existe', async () => {
    await expect(servicio().ficha(ve(DAVID), EMPRESA, 999)).rejects.toBeInstanceOf(NotFoundException);
  });
});
