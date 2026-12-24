import { ACCION_EXPEDIENTE } from '../common/expediente/expediente.service';
import { PERMISSIONS } from '../common/permissions';
import { ActivityFeedService } from './activity-feed.service';

/** Un Prisma de mentiras: vacío para todo, salvo `auditLog`, que respeta el filtro `action: { not }` como la base. */
function armar(filas: Array<{ id: number; action: string; entityType: string; entityId: number; source: string; companyId: number; createdAt: Date }>) {
  const auditoria: any[] = [];
  const modelo = (nombre: string) =>
    new Proxy(
      {},
      {
        get: (_o, metodo) => async (args: any) => {
          if (nombre === 'auditLog' && metodo === 'findMany') {
            auditoria.push(args);
            const noEs = args.where?.action?.not;
            const soloFuente = args.where?.source;
            return filas
              .filter((f) => (noEs === undefined ? true : f.action !== noEs) && (soloFuente === undefined ? true : f.source === soloFuente))
              .slice(0, args.take)
              .map((f) => ({ ...f, user: { nombre: 'Ana' } }));
          }
          if (metodo === 'count') return 0;
          if (metodo === 'findFirst' || metodo === 'findUnique') return null;
          return [];
        },
      },
    );
  const prisma = new Proxy({}, { get: (_o, nombre) => (typeof nombre === 'string' && nombre !== 'then' ? modelo(nombre) : undefined) });
  return { servicio: new ActivityFeedService(prisma as never), auditoria };
}

const fila = (id: number, action: string, source = 'http') => ({
  id,
  action,
  entityType: 'Activity',
  entityId: 123,
  source,
  companyId: 7,
  createdAt: new Date(`2026-11-28T18:0${id}:00Z`),
});

describe('feed de actividad · bitácora', () => {
  it('no muestra las filas del expediente (EXP): quedan las escrituras de verdad', async () => {
    const { servicio } = armar([fila(1, 'UPDATE'), fila(2, ACCION_EXPEDIENTE, 'expediente'), fila(3, 'UPDATE'), fila(4, ACCION_EXPEDIENTE, 'expediente')]);
    const { items } = await servicio.getFeed(1, 7, [PERMISSIONS.AUDIT_VIEW]);
    const auditoria = items.filter((i) => i.id.startsWith('audit-'));
    expect(auditoria.map((i) => i.id).sort()).toEqual(['audit-1', 'audit-3']);
    expect(auditoria.some((i) => i.title.startsWith('EXP'))).toBe(false);
  });

  it('el filtro se pide a la base, junto al de la empresa, y la ventana de 15 no se gasta en filas EXP', async () => {
    const muchas = [...Array.from({ length: 20 }, (_, i) => fila(10 + i, ACCION_EXPEDIENTE, 'expediente')), fila(1, 'UPDATE')];
    const { servicio, auditoria } = armar(muchas);
    const { items } = await servicio.getFeed(1, 7, [PERMISSIONS.AUDIT_VIEW]);
    expect(auditoria[0].where.action).toEqual({ not: 'EXP' });
    expect(auditoria[0].where.companyId).toBe(7);
    expect(items.map((i) => i.id)).toContain('audit-1');
  });

  it('quien solo ve la auditoría de ventas conserva su filtro por fuente y tampoco ve EXP', async () => {
    const { servicio, auditoria } = armar([fila(1, 'UPDATE', 'sales'), fila(2, ACCION_EXPEDIENTE, 'expediente')]);
    const { items } = await servicio.getFeed(1, 7, [PERMISSIONS.SALES_AUDIT_VIEW]);
    expect(auditoria[0].where).toMatchObject({ source: 'sales', action: { not: 'EXP' } });
    expect(items.filter((i) => i.id.startsWith('audit-')).map((i) => i.id)).toEqual(['audit-1']);
  });

  it('a quien no es dirección solo le trae sus avisos, aunque tenga permisos de operación', async () => {
    const { servicio, auditoria } = armar([fila(1, 'UPDATE')]);
    const { items } = await servicio.getFeed(1, 7, [PERMISSIONS.AUDIT_VIEW, PERMISSIONS.ACTIVITIES_VIEW], 40, { id: 1, roleKey: 'ing_campo' });
    expect(items).toEqual([]);
    expect(auditoria).toEqual([]);
    const luis = await servicio.getFeed(7, 7, [PERMISSIONS.AUDIT_VIEW], 40, { id: 7, roleKey: 'dir_operaciones' });
    expect(luis.items.map((i) => i.id)).toEqual(['audit-1']);
  });
});
