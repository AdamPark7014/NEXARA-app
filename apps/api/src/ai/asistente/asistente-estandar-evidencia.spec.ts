import {
  ESQUEMA_PLAN,
  construirPropuesta,
  peticionAsistente,
  planDeSalida,
  type AccionPlan,
  type CatalogosNexara,
} from './asistente-actividades.js';
import { AsistenteActividadesService } from './asistente-actividades.service.js';

/**
 * «Homologa los estándares y adaptabilidad de la asignación con IA… tubería y racks… campos personalizables a la
 * hora de asignar; si ponen algo distinto, la IA lo interprete a la perfección» (Adam, 15-12-2026).
 */

const catalogos: CatalogosNexara = {
  personas: [{ id: 7, nombre: 'José Antonio Ramírez' }],
  clientes: [{ id: 26, name: 'IPADE' }],
  sucursales: [],
  proyectos: [],
};

const base: AccionPlan = {
  tipo: 'proyecto',
  titulo: 'Canalizar y cablear aula 3 en IPADE',
  indicaciones: null,
  responsable: 'Antonio',
  cliente: 'IPADE',
  sitio: null,
  fecha: '2026-10-12',
  hora: '15:00',
  fechaLimite: null,
  horaLimite: null,
  duracionMin: 60,
  prioridad: 'Media',
  encargo: null,
};

const ctx = { creadoPorId: 1, ahora: new Date('2026-10-12T16:00:00Z') };

const accionIa = (elem: unknown) => ({
  tipo: 'proyecto', sub: null, titulo: 'Canalizar aula 3', detalle: null, quien: 'Antonio', cliente: 'IPADE', lugar: null,
  inicio: '2026-10-13 09:00', limite: null, min: null, prio: 'Media', encargo: null, comp: null, cant: null, elem,
});

describe('lo que la IA devuelve de cada elemento', () => {
  it('el formato pide la unidad (piezas o metros) y la foto que comprueba un trabajo fuera de catálogo', () => {
    const elem = (ESQUEMA_PLAN as any).properties.acciones.items.properties.elem.anyOf[0].items;
    expect(elem.required).toEqual(['n', 'c', 'u', 'f']);
    expect(elem.properties.u).toEqual({ type: 'string', enum: ['pza', 'm'] });
    expect(elem.properties.f).toEqual({ type: ['string', 'null'] });
    expect(elem.additionalProperties).toBe(false);
  });

  it('las instrucciones le explican los metros y los trabajos que no son equipo', () => {
    const sistema = peticionAsistente('x', catalogos, ctx.ahora, null).sistema.join('\n');
    expect(sistema).toMatch(/u: «m» cuando la cantidad son metros/);
    expect(sistema).toMatch(/\{n:«Tubería»,c:70,u:«m»,f:null\}/);
    expect(sistema).toMatch(/f: solo para un trabajo que no es equipo/);
  });

  it('los metros y la nota de foto llegan al plan; la forma vieja (solo n y c) sigue sirviendo', () => {
    const plan = planDeSalida({
      acciones: [
        accionIa([
          { n: 'Tubería', c: 70, u: 'm', f: null },
          { n: 'Cámara', c: 4, u: 'pza', f: null },
          { n: 'Pintura de pared', c: 1, u: 'pza', f: 'Antes: pared como está. · Después: pared pintada.' },
          { n: 'Rack', c: 1 },
        ]),
      ],
      aclaracion: null,
    });
    expect(plan.acciones[0].elementos).toEqual([
      { nombre: 'Tubería', cantidad: 70, unidad: 'm' },
      { nombre: 'Cámara', cantidad: 4 },
      { nombre: 'Pintura de pared', cantidad: 1, nota: 'Antes: pared como está. · Después: pared pintada.' },
      { nombre: 'Rack', cantidad: 1 },
    ]);
  });
});

describe('la propuesta usa el mismo estándar que «Por cantidades»', () => {
  it('tubería por tramos, cada cámara, el trabajo fuera de catálogo con su foto, y el alcance lo resume', () => {
    const p = construirPropuesta(
      {
        ...base,
        elementos: [
          { nombre: 'Cámara', cantidad: 2 },
          { nombre: 'Tubería', cantidad: 70, unidad: 'm' },
          { nombre: 'Pintura de pared', cantidad: 1, nota: 'Antes: pared como está. · Después: pared pintada.' },
        ],
      },
      catalogos,
      ctx,
    );
    expect(p.camposEvidencia.map((c) => c.nombre)).toEqual([
      'Tubería · tramo 1 (0 a 30 m)',
      'Tubería · tramo 2 (30 a 60 m)',
      'Tubería · tramo 3 (60 a 70 m)',
      'Cámara 1',
      'Cámara 2',
      'Pintura de pared',
      'Grabador (NVR)',
      'Pruebas y entrega',
    ]);
    expect(p.camposEvidencia[5]!.notas).toBe('Antes: pared como está. · Después: pared pintada.');
    expect(p.indicaciones).toMatch(/Alcance: 2 cámaras \(Cámara 1–2\) y tubería en 3 tramos\./);
  });

  it('el largo del tramo es el de la empresa', () => {
    const p = construirPropuesta({ ...base, titulo: 'Tirar 60 m de cable en IPADE' }, catalogos, { ...ctx, tramoMaxM: 20 });
    expect(p.camposEvidencia.filter((c) => /^Cable · tramo/.test(c.nombre))).toHaveLength(3);
  });
});

describe('el servicio lee el tramo de Parámetros', () => {
  const build = (parametros?: { numero: jest.Mock }) => {
    const prisma = {
      user: { findMany: jest.fn().mockResolvedValue([]) },
      salesClient: { findMany: jest.fn().mockResolvedValue([]) },
      branch: { findMany: jest.fn().mockResolvedValue([]) },
      operationalProject: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const claude = {
      json: jest.fn().mockResolvedValue({
        datos: { acciones: [{ ...accionIa(null), titulo: 'Tirar 60 m de cable en IPADE' }], aclaracion: null },
        uso: null,
      }),
      disponible: () => true,
    };
    const service = new AsistenteActividadesService(
      prisma as any,
      {} as any,
      claude as any,
      { medianas: jest.fn().mockResolvedValue(new Map()) } as any,
      parametros as any,
    );
    jest.spyOn(service as any, 'catalogos').mockResolvedValue(catalogos);
    jest.spyOn(service as any, 'registrarPropuestas').mockResolvedValue(undefined);
    return service;
  };
  const tramos = (r: { propuestas: { camposEvidencia: { nombre: string }[] }[] }) =>
    r.propuestas[0]!.camposEvidencia.filter((c) => /^Cable · tramo/.test(c.nombre)).length;

  it('con el tramo de la empresa en 20 m, 60 m de cable son 3 tramos', async () => {
    const parametros = { numero: jest.fn().mockResolvedValue(20) };
    const r = await build(parametros).interpretar('que Antonio tire 60 m de cable en IPADE', { id: 1 }, 7);
    expect(parametros.numero).toHaveBeenCalledWith('evidencias.tramo_max_m', 7);
    expect(tramos(r as any)).toBe(3);
  });

  it('sin Parámetros, o si falla, rigen los 30 m de fábrica', async () => {
    const falla = { numero: jest.fn().mockRejectedValue(new Error('x')) };
    expect(tramos((await build(falla).interpretar('x', { id: 1 }, 7)) as any)).toBe(2);
    expect(tramos((await build().interpretar('x', { id: 1 }, 7)) as any)).toBe(2);
  });
});
