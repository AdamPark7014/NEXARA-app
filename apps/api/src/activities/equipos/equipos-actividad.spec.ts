import { EquiposActividadService } from './equipos-actividad.service.js';
import { EQUIPOS_BASE, FAMILIAS_EQUIPO, coincide, puntosDeEquipo, valoresValidos } from './familias-equipo.js';

describe('catálogo de equipos (Adam, 18-12-2026)', () => {
  it('no son solo cámaras: hay impresoras, switches y UPS, y cada familia trae sus campos', () => {
    const nombres = EQUIPOS_BASE.map((e) => e.nombre);
    expect(nombres).toEqual(expect.arrayContaining(['Cámara domo', 'Impresora', 'Switch PoE', 'UPS']));
    for (const f of FAMILIAS_EQUIPO) expect(f.campos.length).toBeGreaterThan(0);
    expect(new Set(EQUIPOS_BASE.map((e) => e.clave)).size).toBe(EQUIPOS_BASE.length);
  });

  it('se busca sin acentos por cualquier palabra', () => {
    expect(coincide('camara domo', ['Cámara domo', 'Hikvision'])).toBe(true);
    expect(coincide('impresora hp', ['Impresora', 'HP', 'LaserJet'])).toBe(true);
    expect(coincide('switch', ['Impresora'])).toBe(false);
  });

  it('lo que se llena en sitio solo guarda los campos de su familia', () => {
    expect(valoresValidos('computo', { serie: ' ABC ', contador: '1520', hackeo: 'x' })).toEqual({ serie: 'ABC', contador: 1520 });
    expect(valoresValidos('inventada', { serie: 'Z1', notas: 'ok' })).toEqual({ serie: 'Z1', notas: 'ok' });
  });

  it('cada unidad es un punto a documentar', () => {
    expect(puntosDeEquipo('Cámara domo', 3)).toEqual(['Cámara domo 1', 'Cámara domo 2', 'Cámara domo 3']);
    expect(puntosDeEquipo('UPS', 1)).toEqual(['UPS']);
  });
});

describe('EquiposActividadService', () => {
  function crear() {
    const catalogo: any[] = [{ id: 7, companyId: 1, familia: 'computo', nombre: 'Impresora', marca: 'HP', modelo: 'LaserJet M404', archivadoAt: null }];
    const filas: any[] = [];
    const prisma: any = {
      equipoCatalogo: {
        findMany: jest.fn(async ({ where }: any) => catalogo.filter((c) => c.companyId === where.companyId && (!where.familia || c.familia === where.familia))),
        create: jest.fn(async ({ data }: any) => {
          const fila = { id: 8, ...data };
          catalogo.push(fila);
          return fila;
        }),
      },
      actividadEquipo: {
        findMany: jest.fn(async () => filas),
      },
      activity: { findFirst: jest.fn(async () => ({ id: 50, companyId: 1, responsableId: 9 })) },
      $transaction: jest.fn(async (fn: any) =>
        fn({
          actividadEquipo: {
            deleteMany: jest.fn(async () => filas.splice(0)),
            create: jest.fn(async ({ data }: any) => filas.push({ id: filas.length + 1, ...data })),
          },
        }),
      ),
    };
    return { service: new EquiposActividadService(prisma), prisma, catalogo, filas };
  }

  it('busca primero en lo de la empresa y luego en lo base', async () => {
    const { service } = crear();
    const r = await service.catalogo(1, 'impresora');
    expect(r.equipos[0]).toMatchObject({ clave: 'emp-7', marca: 'HP', base: false });
    expect(r.equipos.some((e) => e.base && e.nombre === 'Impresora')).toBe(true);
  });

  it('«Agregar otro» no duplica uno que ya existe igual', async () => {
    const { service, prisma } = crear();
    const igual = await service.agregar(1, 3, { familia: 'computo', nombre: 'impresora', marca: 'hp', modelo: 'laserjet m404' });
    expect(igual.clave).toBe('emp-7');
    expect(prisma.equipoCatalogo.create).not.toHaveBeenCalled();
    const nuevo = await service.agregar(1, 3, { familia: 'energia', nombre: 'UPS 1500', marca: 'APC' });
    expect(nuevo).toMatchObject({ clave: 'emp-8', familia: 'energia' });
    await expect(service.agregar(1, 3, { familia: 'nada', nombre: 'X' })).rejects.toThrow('familia');
  });

  it('pone los equipos de la actividad con su cantidad y su familia', async () => {
    const { service, filas } = crear();
    const r = await service.reemplazar(50, 1, [
      { clave: 'base-1', familia: 'camaras', nombre: 'Cámara domo', cantidad: 4 },
      { clave: 'emp-7', familia: 'computo', nombre: 'Impresora HP', cantidad: 1 },
      { nombre: '' },
    ]);
    expect(filas).toHaveLength(2);
    expect(filas[0]).toMatchObject({ equipoBase: 'base-1', cantidad: 4, familia: 'camaras' });
    expect(filas[1]).toMatchObject({ equipoId: 7 });
    expect(r[0].campos.map((c: any) => c.clave)).toContain('altura');
  });
});
