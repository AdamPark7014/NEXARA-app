/**
 * Clientes de proyecto: actuales y anteriores (puntos 2.3 y 2.7).
 *
 * Adam, 13-12-2026: «se le manda la cotización, te la aprueban, te la desaprueban. Si se desaprueba, pues
 * archivas el cliente… Si también un cliente llevamos 1 año con él y ya cortamos contratos, se archiva… en
 * cuanto acabe el proyecto… proyectos anteriores».
 */
import { cargarSituaciones, situacionDelCliente } from './cliente-de-proyecto-situacion.js';

const base = { inactivo: false, proyectos: [] as string[], cotizaciones: [] as string[] };

describe('situacionDelCliente', () => {
  it('un cliente recién dado de alta, sin proyectos ni cotizaciones, es actual', () => {
    expect(situacionDelCliente(base)).toEqual({ grupo: 'ACTUAL', motivo: null, texto: null });
  });

  it('con un proyecto vivo (planeado, en curso o en pausa) es actual', () => {
    for (const estado of ['PLANNED', 'ACTIVE', 'ON_HOLD']) {
      expect(situacionDelCliente({ ...base, proyectos: ['COMPLETED', estado] }).grupo).toBe('ACTUAL');
    }
  });

  it('cuando todos sus proyectos terminaron pasa a anteriores, y dice por qué', () => {
    expect(situacionDelCliente({ ...base, proyectos: ['COMPLETED', 'CANCELLED'] })).toEqual({
      grupo: 'ANTERIOR',
      motivo: 'PROYECTOS_TERMINADOS',
      texto: 'Sus proyectos ya terminaron',
    });
  });

  it('con un solo proyecto terminado lo dice en singular', () => {
    expect(situacionDelCliente({ ...base, proyectos: ['COMPLETED'] }).texto).toBe('Su proyecto ya terminó');
  });

  it('si lo único que tuvo se canceló, lo dice así', () => {
    expect(situacionDelCliente({ ...base, proyectos: ['CANCELLED'] }).texto).toBe('Su proyecto se canceló');
    expect(situacionDelCliente({ ...base, proyectos: ['CANCELLED', 'CANCELLED'] }).texto).toBe('Sus proyectos se cancelaron');
  });

  it('una cotización en borrador o enviada lo regresa a actuales aunque sus proyectos hayan terminado', () => {
    for (const estado of ['DRAFT', 'SENT']) {
      expect(situacionDelCliente({ ...base, proyectos: ['COMPLETED'], cotizaciones: ['APPROVED', estado] })).toEqual({
        grupo: 'ACTUAL',
        motivo: null,
        texto: null,
      });
    }
  });

  it('la cotización aprobada con la que se hizo un proyecto ya terminado no lo deja en actuales', () => {
    expect(situacionDelCliente({ ...base, proyectos: ['COMPLETED'], cotizaciones: ['APPROVED'] }).grupo).toBe('ANTERIOR');
  });

  it('sin proyectos y con la cotización rechazada pasa a anteriores', () => {
    expect(situacionDelCliente({ ...base, cotizaciones: ['REJECTED'] })).toEqual({
      grupo: 'ANTERIOR',
      motivo: 'COTIZACION_RECHAZADA',
      texto: 'Su cotización no se aprobó',
    });
    expect(situacionDelCliente({ ...base, cotizaciones: ['REJECTED', 'EXPIRED', 'REJECTED'] }).texto).toBe(
      'Sus cotizaciones no se aprobaron',
    );
  });

  it('sin proyectos, una cotización aprobada (el proyecto está por abrirse) lo deja en actuales', () => {
    expect(situacionDelCliente({ ...base, cotizaciones: ['REJECTED', 'APPROVED'] }).grupo).toBe('ACTUAL');
  });

  it('una cotización que solo venció no archiva al cliente: todavía se le puede dar seguimiento', () => {
    expect(situacionDelCliente({ ...base, cotizaciones: ['EXPIRED'] }).grupo).toBe('ACTUAL');
  });

  it('archivado a mano (contrato cortado) va a anteriores aunque tenga proyectos vivos', () => {
    expect(situacionDelCliente({ inactivo: true, proyectos: ['ACTIVE'], cotizaciones: ['SENT'] })).toEqual({
      grupo: 'ANTERIOR',
      motivo: 'ARCHIVADO',
      texto: 'Archivado',
    });
  });
});

describe('cargarSituaciones', () => {
  const EMPRESA = 7;

  const armar = (datos: {
    clientes: Array<{ id: number; status: string | null; serviceClientId: number | null }>;
    proyectos?: Array<{ clientId: number; status: string }>;
    cotizaciones?: Array<{ salesClientId: number; status: string }>;
  }) => {
    const llamadas: Record<string, any[]> = { salesClient: [], operationalProject: [], cotizacion: [] };
    const prisma = {
      salesClient: {
        findMany: async (args: any) => {
          llamadas.salesClient.push(args);
          return datos.clientes;
        },
      },
      operationalProject: {
        findMany: async (args: any) => {
          llamadas.operationalProject.push(args);
          return datos.proyectos ?? [];
        },
      },
      cotizacion: {
        findMany: async (args: any) => {
          llamadas.cotizacion.push(args);
          return datos.cotizaciones ?? [];
        },
      },
    };
    return { prisma, llamadas };
  };

  it('da la situación de cada cliente de proyecto del padrón, con sus dos ids', async () => {
    const { prisma } = armar({
      clientes: [
        { id: 1, status: 'Activo', serviceClientId: 11 },
        { id: 2, status: 'Activo', serviceClientId: 12 },
        { id: 3, status: 'Activo', serviceClientId: null },
        { id: 4, status: 'Inactivo', serviceClientId: 14 },
      ],
      proyectos: [
        { clientId: 11, status: 'ACTIVE' },
        { clientId: 12, status: 'COMPLETED' },
        { clientId: 14, status: 'ACTIVE' },
      ],
      cotizaciones: [{ salesClientId: 3, status: 'REJECTED' }],
    });

    expect(await cargarSituaciones(prisma, EMPRESA)).toEqual([
      { salesClientId: 1, serviceClientId: 11, grupo: 'ACTUAL', motivo: null, texto: null },
      { salesClientId: 2, serviceClientId: 12, grupo: 'ANTERIOR', motivo: 'PROYECTOS_TERMINADOS', texto: 'Su proyecto ya terminó' },
      { salesClientId: 3, serviceClientId: null, grupo: 'ANTERIOR', motivo: 'COTIZACION_RECHAZADA', texto: 'Su cotización no se aprobó' },
      { salesClientId: 4, serviceClientId: 14, grupo: 'ANTERIOR', motivo: 'ARCHIVADO', texto: 'Archivado' },
    ]);
  });

  it('solo lee lo de la empresa, sin proyectos borrados ni cotizaciones borradas', async () => {
    const { prisma, llamadas } = armar({ clientes: [{ id: 1, status: null, serviceClientId: 11 }] });
    await cargarSituaciones(prisma, EMPRESA);

    expect(llamadas.salesClient[0].where.companyId).toBe(EMPRESA);
    expect(llamadas.operationalProject[0].where).toEqual({ companyId: EMPRESA, deletedAt: null, clientId: { in: [11] } });
    expect(llamadas.cotizacion[0].where).toEqual({ companyId: EMPRESA, deletedAt: null, salesClientId: { in: [1] } });
  });

  it('toma del padrón a los clientes «Proyecto» y a los que ya tienen un proyecto', async () => {
    const { prisma, llamadas } = armar({ clientes: [] });
    expect(await cargarSituaciones(prisma, EMPRESA)).toEqual([]);

    expect(llamadas.salesClient[0].where.OR).toEqual([
      { sectors: { some: { sector: 'PROYECTO' } } },
      { serviceClient: { operationalProjects: { some: { deletedAt: null } } } },
    ]);
    // Sin clientes no hay nada más que leer.
    expect(llamadas.operationalProject).toHaveLength(0);
    expect(llamadas.cotizacion).toHaveLength(0);
  });

  it('sin cliente de operación ligado no pregunta por proyectos', async () => {
    const { prisma, llamadas } = armar({ clientes: [{ id: 3, status: 'Activo', serviceClientId: null }] });
    await cargarSituaciones(prisma, EMPRESA);
    expect(llamadas.operationalProject).toHaveLength(0);
  });
});
