import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { MyActivitiesService, usuariosDeEstaEmpresa } from './my-activities.service.js';
import { TeamBoardService } from './team-board.service.js';
import { KpisEquipoService } from './kpis-equipo.service.js';

/**
 * N2 (informe de tablas por empresa, 29-11-2026): el filtro «la empresa, si no es nula» abría TODO si la empresa
 * faltaba. Con sesión ya no llega nula: desde el 29-11 `TenantInterceptor` no se traga ningún error de quien tiene
 * sesión y rechaza la petición (403 si no tiene acceso a esa empresa, 404 si la empresa no existe, 500 si la base
 * falla). Estas consultas igual no dependen de eso: sin empresa no encuentran nada; con empresa piden exactamente lo
 * mismo que antes.
 */

type Llamada = { modelo: string; metodo: string; where: any };

/** Un Prisma que anota cada consulta y responde vacío. */
function grabadora(extra: Record<string, Record<string, (args: any) => unknown>> = {}) {
  const llamadas: Llamada[] = [];
  const prisma: any = new Proxy(
    {},
    {
      get: (_t, modelo: string) => {
        if (modelo === 'then') return undefined;
        if (modelo === '$transaction') return async (fn: any) => (typeof fn === 'function' ? fn(prisma) : Promise.all(fn));
        return new Proxy(
          {},
          {
            get: (_m, metodo: string) => {
              if (metodo === 'then') return undefined;
              return async (args: any) => {
                llamadas.push({ modelo, metodo, where: args?.where });
                const propia = extra[modelo]?.[metodo];
                if (propia) return propia(args);
                if (metodo === 'findMany' || metodo === 'groupBy') return [];
                if (metodo === 'count') return 0;
                return null;
              };
            },
          },
        );
      },
    },
  );
  return { prisma, llamadas };
}

/** Todos los lugares de un `where` (a cualquier profundidad) donde aparece la clave `companyId`. */
function empresasEn(valor: unknown, hallados: unknown[] = []): unknown[] {
  if (Array.isArray(valor)) valor.forEach((v) => empresasEn(v, hallados));
  else if (valor && typeof valor === 'object') {
    for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
      if (k === 'companyId') hallados.push(v);
      else empresasEn(v, hallados);
    }
  }
  return hallados;
}

const VIEWER = { id: 20, email: 'ana@nexara.com.mx', roleKey: 'ing_campo' };

describe('N2: usuariosDeEstaEmpresa', () => {
  it('con empresa filtra por membresía, igual que deLaEmpresa', () => {
    expect(usuariosDeEstaEmpresa(5)).toEqual({ companyMemberships: { some: { companyId: 5 } } });
  });
  it('sin empresa, o con una que no sirve, no encuentra a nadie', () => {
    for (const mala of [null, undefined, 0, -3, Number.NaN]) {
      expect(`${mala}: ${JSON.stringify(usuariosDeEstaEmpresa(mala as never))}`).toBe(
        `${mala}: ${JSON.stringify({ companyMemberships: { some: { companyId: -1 } } })}`,
      );
    }
  });
});

describe('N2: mis actividades', () => {
  function armar(empresa: number | null) {
    const { prisma, llamadas } = grabadora();
    const service = new MyActivitiesService(prisma, {} as never, { addMember: jest.fn() } as never, {} as never, {} as never, {} as never);
    return { service, llamadas, empresa };
  }

  it('la cola personal con empresa pide su empresa; sin empresa pide una que no existe, no todas', async () => {
    const con = armar(5);
    await con.service.list(VIEWER, 5);
    const sin = armar(null);
    await sin.service.list(VIEWER, null);

    const cola = (l: Llamada[]) => l.find((x) => x.modelo === 'activityAssignee' && x.metodo === 'findMany')!;
    expect(empresasEn(cola(con.llamadas).where)).toEqual([5]);
    expect(empresasEn(cola(sin.llamadas).where)).toEqual([-1]);
    // Misma consulta salvo la empresa (y la hora, que corre entre una llamada y otra): nada más cambió.
    const sinHora = (texto: string) => texto.replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, 'HORA');
    expect(sinHora(JSON.stringify(cola(sin.llamadas).where).replace('"companyId":-1', '"companyId":5'))).toBe(sinHora(JSON.stringify(cola(con.llamadas).where)));
  });

  it('el equipo de una actividad (teamEvidence) sin empresa no encuentra la actividad', async () => {
    const { service, llamadas } = armar(null);
    await expect(service.teamEvidence({ id: 1, email: 'gerencia@nexara.com.mx' } as never, null, 10)).rejects.toThrow(NotFoundException);
    const donde = llamadas.find((x) => x.modelo === 'activity' && x.metodo === 'findFirst')!.where;
    expect(donde).toEqual({ id: 10, deletedAt: null, companyId: -1 });
  });

  it('«en espera de revisión» sin empresa: ni evidencias ni gente de otras empresas', async () => {
    const { service, llamadas } = armar(null);
    await service.pendingReviews({ id: 1, email: 'gerencia@nexara.com.mx', roleKey: 'ceo' } as never, null);
    const evidencias = llamadas.find((x) => x.modelo === 'activityEvidence' && x.metodo === 'findMany')!;
    expect(empresasEn(evidencias.where).every((e) => e === -1)).toBe(true);
    expect(empresasEn(evidencias.where).length).toBeGreaterThan(0);
  });

  it('despachar: el padrón y los destinatarios son de la empresa; sin empresa nadie es del equipo', async () => {
    const lead = { id: 1 };
    const jefe = { id: 39, email: 'jose.ramirez@nexara.com.mx' };
    const gente = [
      { id: 39, email: 'jose.ramirez@nexara.com.mx', managerId: 1, empresas: [5] },
      { id: 13, email: 'soporte@nexara.com.mx', managerId: 39, empresas: [5] },
      // Cuelga de Antonio en el organigrama, pero es de otra empresa.
      { id: 77, email: 'zoe@otra-empresa.mx', managerId: 39, empresas: [6] },
    ];
    const usuarios = ({ where }: any) =>
      gente.filter((u) => {
        const e = where?.companyMemberships?.some?.companyId;
        return (e == null || u.empresas.includes(e)) && (!where?.id?.in || where.id.in.includes(u.id));
      });
    const { prisma, llamadas } = grabadora({ activityAssignee: { findFirst: () => lead }, user: { findMany: usuarios } });
    const team = { addMember: jest.fn().mockResolvedValue({}) };
    const service = new MyActivitiesService(prisma, {} as never, team as never, {} as never, {} as never, {} as never);

    // De la misma empresa, igual que siempre.
    await expect(service.dispatch(jefe, 5, 90, { userIds: [13] })).resolves.toEqual({ ok: true, asignados: 1 });
    expect(team.addMember).toHaveBeenCalledWith(90, expect.objectContaining({ userId: 13 }), 5, 39);

    // De otra empresa, aunque cuelgue de su organigrama: 403 y sin sumar a nadie.
    team.addMember.mockClear();
    await expect(service.dispatch(jefe, 5, 90, { userIds: [77] })).rejects.toThrow(ForbiddenException);
    expect(team.addMember).not.toHaveBeenCalled();

    // Toda lectura de usuarios del despacho llevó la empresa.
    const lecturas = llamadas.filter((x) => x.modelo === 'user' && x.metodo === 'findMany');
    expect(lecturas.length).toBeGreaterThan(0);
    for (const l of lecturas) expect(l.where.companyMemberships).toEqual({ some: { companyId: 5 } });

    // Sin empresa: la fila de LEAD se busca con una empresa que no existe y el padrón sale vacío.
    llamadas.length = 0;
    const sinLead = grabadora({ activityAssignee: { findFirst: (a: any) => (a.where.companyId === -1 ? null : lead) } });
    const s2 = new MyActivitiesService(sinLead.prisma, {} as never, team as never, {} as never, {} as never, {} as never);
    await expect(s2.dispatch(jefe, null, 90, { userIds: [13] })).rejects.toThrow(ForbiddenException);
    expect(team.addMember).not.toHaveBeenCalled();
  });
});

describe('N2: la pizarra del equipo', () => {
  const viewer = { id: 20, email: 'ana@nexara.com.mx', roleKey: 'ing_campo' } as never;

  it('la gente de la pizarra es la de la empresa; sin empresa no sale nadie (antes: todas las empresas)', async () => {
    const gente = [
      { id: 20, nombre: 'Ana', email: 'ana@nexara.com.mx', roleKey: 'ing_campo', avatarUrl: null, puesto: 'Técnica', managerId: null, empresas: [5] },
      { id: 21, nombre: 'Beto', email: 'beto@nexara.com.mx', roleKey: 'ing_campo', avatarUrl: null, puesto: 'Técnico', managerId: 20, empresas: [5] },
      { id: 90, nombre: 'Zoe', email: 'zoe@otra-empresa.mx', roleKey: 'ing_campo', avatarUrl: null, puesto: 'Técnica', managerId: 20, empresas: [6] },
    ];
    const findMany = ({ where }: any) =>
      gente.filter((u) => where.companyMemberships.some.companyId === -1 ? false : u.empresas.includes(where.companyMemberships.some.companyId));
    const { prisma, llamadas } = grabadora({ user: { findMany } });
    const tablero = new TeamBoardService(prisma);

    const con = await tablero.resolveScope(viewer, 5);
    expect(con.scoped.map((u) => u.id)).toEqual([20, 21]);
    expect((llamadas[0]!.where as any).companyMemberships).toEqual({ some: { companyId: 5 } });

    const sin = await tablero.resolveScope(viewer, null);
    expect(sin.scoped).toEqual([]);
    expect((llamadas[1]!.where as any).companyMemberships).toEqual({ some: { companyId: -1 } });
  });

  it('el historial de una persona sin empresa responde «fuera de tu alcance»', async () => {
    const { prisma } = grabadora();
    await expect(new TeamBoardService(prisma).getUserHistory(viewer, null, 21)).rejects.toThrow(NotFoundException);
  });
});

describe('N2: los KPI del equipo', () => {
  const rango = { desde: '2026-11-23', hasta: '2026-11-29' };

  /** Corre la carga de datos de los KPI y devuelve cada empresa que pidió cualquier consulta de los KPI. */
  async function empresasPedidas(companyId: number | null) {
    const { prisma, llamadas } = grabadora();
    const kpis = new KpisEquipoService(prisma, new TeamBoardService(prisma));
    await (kpis as any).cargar([20, 21], companyId, rango, null);
    return llamadas.filter((l) => l.modelo !== 'user').map((l) => ({ modelo: l.modelo, metodo: l.metodo, empresas: empresasEn(l.where) }));
  }

  it('con empresa, todas las consultas de los KPI piden la 5; sin empresa, la -1 (no «todas»)', async () => {
    const con = await empresasPedidas(5);
    const sin = await empresasPedidas(null);
    expect(con.length).toBeGreaterThan(5);
    expect(sin.length).toBeGreaterThan(5);
    // Cada consulta lleva empresa, y es la de la sesión; sin sesión de empresa es una que no existe.
    for (const c of con) expect(`${c.modelo}.${c.metodo}: ${JSON.stringify(c.empresas)}`).toBe(`${c.modelo}.${c.metodo}: ${JSON.stringify(c.empresas.map(() => 5))}`);
    for (const c of con) expect(c.empresas.length).toBeGreaterThan(0);
    for (const s of sin) {
      expect(s.empresas.length).toBeGreaterThan(0);
      expect(`${s.modelo}.${s.metodo}: ${JSON.stringify(s.empresas)}`).toBe(`${s.modelo}.${s.metodo}: ${JSON.stringify(s.empresas.map(() => -1))}`);
    }
    // Las que corren sin empresa son de las que corren con empresa: no se inventó ninguna.
    const conModelos = new Set(con.map((c) => c.modelo));
    for (const s of sin) expect(conModelos.has(s.modelo)).toBe(true);
    for (const m of ['attendance', 'activityAssignee', 'activityEvidence', 'workSchedule']) {
      expect(`${m}: ${con.some((c) => c.modelo === m)}`).toBe(`${m}: true`);
      expect(`${m}: ${sin.some((c) => c.modelo === m)}`).toBe(`${m}: true`);
    }
  });
});
