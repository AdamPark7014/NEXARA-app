import { jest } from '@jest/globals';
import { DocumentosService } from './documentos.service.js';
import { DocumentoCorregible } from '../correcciones/modulos/documento.js';
import { PersonasCorreccionService } from '../correcciones/personas.service.js';

const AUTOR = 7;
const doc = (mas: Record<string, unknown> = {}) => ({
  id: 5,
  companyId: 2,
  folio: 'DOC-2026-0005',
  estado: 'BORRADOR',
  emitidoAt: null as Date | null,
  createdById: AUTOR,
  servicioClienteId: null,
  servicioTicketId: null,
  proyecto: null,
  clienteFinal: null,
  ...mas,
});

function armar(d: ReturnType<typeof doc> | null, cambiados = 1) {
  const documento = {
    findFirst: jest.fn(async () => d),
    groupBy: jest.fn(async (_: unknown) => [
      { destino: 'PROYECTO', _count: { _all: 9 } },
      { destino: 'INTERNO', _count: { _all: 5 } },
    ]),
    count: jest.fn(async (_: unknown) => 3),
    update: jest.fn(async () => d),
    updateMany: jest.fn(async (_: unknown) => ({ count: cambiados })),
  };
  const auditLog = { create: jest.fn(async (_: unknown) => ({})) };
  const prisma: any = { documento, auditLog, user: { findMany: jest.fn(async () => []) } };
  prisma.$transaction = async (fn: (tx: unknown) => unknown) => fn(prisma);
  const service = new DocumentosService(prisma);
  return { service, documento, auditLog, corregible: new DocumentoCorregible(prisma, service, new PersonasCorreccionService(prisma)) };
}

describe('DocumentosService', () => {
  it('los contadores suman por destino y «Míos» no hace caso del propio filtro', async () => {
    const { service, documento } = armar(doc());
    expect(await service.resumen(2, { estado: 'BORRADOR', buscar: ' ipade ', mios: '1' }, AUTOR)).toEqual({
      todos: 14,
      mios: 3,
      destinos: { PROYECTO: 9, SERVICIO: 0, OPERATIVO: 0, INTERNO: 5 },
    });
    const { where } = documento.groupBy.mock.calls[0]![0] as { where: Record<string, unknown> };
    expect(where).toMatchObject({ companyId: 2, deletedAt: null, estado: 'BORRADOR' });
    expect(where).not.toHaveProperty('createdById');
    expect(where.OR).toHaveLength(3);
  });

  it('dice qué puede hacer cada quien: el autor y Dirección, y según el estado', async () => {
    const acceso = async (estado: string, actor: { id: number; isSuperAdmin?: boolean }) => (await armar(doc({ estado })).service.uno(2, 5, actor)).acceso;
    expect(await acceso('BORRADOR', { id: AUTOR })).toEqual({ editar: true, emitir: true, eliminar: true, corregir: false });
    expect(await acceso('EMITIDO', { id: AUTOR })).toEqual({ editar: false, emitir: false, eliminar: false, corregir: true });
    expect(await acceso('BORRADOR', { id: 9 })).toEqual({ editar: false, emitir: false, eliminar: false, corregir: false });
    expect(await acceso('BORRADOR', { id: 9, isSuperAdmin: true })).toMatchObject({ editar: true });
  });

  it('los botones que ofrece son los que luego deja usar', async () => {
    await expect(armar(doc()).service.emitir({ id: 9 }, 2, 5)).rejects.toThrow('Solo quien lo hizo');
    await expect(armar(doc()).service.emitir({ id: AUTOR }, 2, 5)).resolves.toBeTruthy();
    await expect(armar(doc({ estado: 'EMITIDO' })).service.eliminar({ id: AUTOR }, 2, 5)).rejects.toThrow('ya se emitió');
  });
});

describe('Corregir un documento emitido por error', () => {
  const emitido = (haceMin: number) => doc({ estado: 'EMITIDO', emitidoAt: new Date(Date.now() - haceMin * 60_000) });
  const autor = { id: AUTOR, roleKey: 'coord_operaciones' };

  it('recién emitido no pide motivo; después sí, y a la semana ya no se ofrece', async () => {
    expect((await armar(emitido(2)).corregible.leer('5', autor, 2)).opciones).toMatchObject([{ clave: 'regresar-a-borrador', modo: 'directo', pideMotivo: false }]);
    expect((await armar(emitido(60)).corregible.leer('5', autor, 2)).opciones[0]!.pideMotivo).toBe(true);
    expect((await armar(emitido(60 * 24 * 8)).corregible.leer('5', autor, 2)).opciones).toEqual([]);
    expect((await armar(doc()).corregible.leer('5', autor, 2)).opciones).toEqual([]);
  });

  it('a los demás no les sale; a Dirección sí', async () => {
    await expect(armar(emitido(2)).corregible.leer('5', { id: 9, roleKey: 'administrativo' }, 2)).rejects.toThrow('no encontrado');
    expect((await armar(emitido(2)).corregible.leer('5', { id: 1, roleKey: 'ceo' }, 2)).opciones).toHaveLength(1);
  });

  it('regresa a borrador y deja constancia; si alguien ya lo regresó, lo dice', async () => {
    const p = { registro: '5', clave: 'regresar-a-borrador', datos: { motivo: 'Le faltaba el anexo', hora: null, fecha: null, regreso: null }, actor: autor, personaId: null, companyId: 2 };
    const uno = armar(emitido(2));
    expect(await uno.corregible.aplicar(p)).toContain('borrador');
    expect(uno.documento.updateMany.mock.calls[0]![0]).toMatchObject({ where: { estado: 'EMITIDO' }, data: { estado: 'BORRADOR', emitidoAt: null } });
    expect(uno.auditLog.create.mock.calls[0]![0]).toMatchObject({ data: { entityId: 5, userId: AUTOR, changes: { motivo: 'Le faltaba el anexo' } } });
    const otro = armar(emitido(2), 0);
    await expect(otro.corregible.aplicar(p)).rejects.toThrow('ya no está emitido');
    expect(otro.auditLog.create).not.toHaveBeenCalled();
  });
});
