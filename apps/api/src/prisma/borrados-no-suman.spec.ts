import { PrismaClient } from '@prisma/client';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { runWithTenant } from '../common/tenant/tenant-context.js';
import { PrismaService } from './prisma.service.js';

type Middleware = (params: any, next: (p: any) => Promise<any>) => Promise<any>;

/** Lo borrado no aparece en las listas; tampoco puede seguir en los totales. */
describe('lo borrado no cuenta en las sumas', () => {
  let registrados: Middleware[];
  let alta: jest.SpyInstance;

  beforeEach(() => {
    registrados = [];
    alta = jest.spyOn(PrismaClient.prototype as any, '$use').mockImplementation(((cb: Middleware) => {
      registrados.push(cb);
    }) as any);
    new PrismaService({ emit: jest.fn(), emitToCompany: jest.fn() } as any);
  });
  afterEach(() => alta.mockRestore());

  const recorrer = (params: any) =>
    runWithTenant({ companyId: 3, userId: 7 }, async () => {
      let visto: any;
      const paso = (i: number) => async (p: any): Promise<any> => {
        if (i === registrados.length) {
          visto = p;
          return [];
        }
        return registrados[i](p, paso(i + 1));
      };
      await paso(0)(params);
      return visto;
    });

  it.each(['findMany', 'count', 'aggregate', 'groupBy'])('%s de gastos deja fuera los borrados', async (action) => {
    const visto = await recorrer({ model: 'Expense', action, args: { where: { companyId: 3 } } });
    expect(JSON.stringify(visto.args.where)).toContain('"deletedAt":null');
  });

  it('quien pide los borrados a propósito los recibe', async () => {
    const visto = await recorrer({
      model: 'Expense',
      action: 'aggregate',
      args: { where: { companyId: 3, deletedAt: { not: null } } },
    });
    expect(JSON.stringify(visto.args.where)).not.toContain('"deletedAt":null');
  });

  /** El middleware no alcanza lo anidado: las actividades de un proyecto hay que filtrarlas en cada consulta. */
  it('ninguna consulta de proyectos trae sus actividades sin quitar las borradas', () => {
    const carpeta = join(__dirname, '..', 'projects');
    const sueltas: string[] = [];
    for (const archivo of readdirSync(carpeta).filter((f) => f.endsWith('.service.ts'))) {
      const texto = readFileSync(join(carpeta, archivo), 'utf8');
      for (const m of texto.matchAll(/\bactivities: (?:true|\{\s*(?:select|include|orderBy|take)\b)/g)) {
        sueltas.push(`${archivo}:${texto.slice(0, m.index).split('\n').length}`);
      }
    }
    expect(sueltas).toEqual([]);
  });
});
