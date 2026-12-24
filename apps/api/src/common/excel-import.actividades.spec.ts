import ExcelJS from 'exceljs';
import { ExcelImportService } from './excel-import.service.js';

/** El Excel entraba por atrás: cualquier cliente, hasta de otra empresa (Adam, 24-12-2026: «que no haya filtraciones»). */
async function libro(filas: Array<Record<string, unknown>>) {
  const wb = new ExcelJS.Workbook();
  const h = wb.addWorksheet('Hoja');
  h.columns = Object.keys(filas[0]!).map((key) => ({ header: key, key }));
  filas.forEach((f) => h.addRow(f));
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

const FICHAS: Record<number, unknown> = {
  10: { id: 10, name: 'Museo del Valle', servicioCliente: null, salesClients: [], operationalProjects: [{ id: 21, status: 'ACTIVE' }] },
  11: { id: 11, name: 'Campus Lago', servicioCliente: null, salesClients: [], operationalProjects: [{ id: 22, status: 'ACTIVE' }, { id: 23, status: 'ACTIVE' }] },
  12: { id: 12, name: 'Cadena Sur', servicioCliente: { archivadoEn: null }, salesClients: [], operationalProjects: [] },
  13: { id: 13, name: 'Tienda Centro', servicioCliente: null, salesClients: [{ id: 70, name: 'Tienda Centro', tipo: 'COMERCIAL', sectors: [] }], operationalProjects: [] },
  14: { id: 14, name: 'Sin sección', servicioCliente: null, salesClients: [], operationalProjects: [] },
};

function preparar() {
  const createMany = jest.fn().mockImplementation(async ({ data }) => ({ count: data.length }));
  const prisma = {
    activity: { createMany },
    userCompany: { findMany: jest.fn().mockResolvedValue([{ userId: 1 }, { userId: 2 }]) },
    serviceClient: { findFirst: jest.fn().mockImplementation(async ({ where }) => FICHAS[where.id] ?? null) },
    salesClient: { findMany: jest.fn().mockResolvedValue([{ id: 70 }]) },
    clienteFinal: { findFirst: jest.fn().mockResolvedValue({ id: 300 }) },
  };
  return { servicio: new ExcelImportService(prisma as never), createMany };
}
const fila = (n: number, clientId?: number, responsableId = 2) => ({ anNumber: `AN-${n}`, titulo: 'Instalar cámaras', creadoPorId: 1, responsableId, clientId: clientId ?? '' });

describe('actividades por Excel: cada cliente en su sección', () => {
  it('liga al proyecto, al servicio o al cliente comercial, y no entra como preventivo', async () => {
    const { servicio, createMany } = preparar();
    const r = await servicio.importExcel('activity', await libro([fila(1, 10), fila(2, 12), fila(3, 13), fila(4)]), 7);
    expect(r).toMatchObject({ importados: 4, errores: [] });
    const [proyecto, serv, comercial, interna] = createMany.mock.calls[0][0].data;
    expect(proyecto).toMatchObject({ clientId: 10, projectId: 21, ticketType: 'OTRO', tipoClave: 'proyectos.instalacion', companyId: 7 });
    expect(serv).toMatchObject({ clientId: 12, tipoClave: expect.stringMatching(/^servicios\./) });
    expect(comercial).toMatchObject({ clientId: undefined, clienteFinalId: 300, tipoClave: expect.stringMatching(/^comercial\./) });
    expect(interna.tipoClave).toMatch(/^operativo\./);
  });

  it('dice en qué fila está el cliente o la persona que no va, y sube las demás', async () => {
    const { servicio, createMany } = preparar();
    const r = await servicio.importExcel('activity', await libro([fila(1, 99), fila(2, 11), fila(3, 14), fila(4, 10, 88), fila(5, 10)]), 7);
    expect(r.importados).toBe(1);
    expect(createMany.mock.calls[0][0].data).toHaveLength(1);
    expect(r.errores).toEqual([
      { row: 2, error: 'El cliente 99 no existe en tu empresa.' },
      { row: 3, error: '«Campus Lago» tiene 2 proyectos abiertos y el Excel no dice de cuál es. Crea esta actividad desde el proyecto.' },
      { row: 4, error: expect.stringContaining('«Sin sección» no está en Servicios') },
      { row: 5, error: 'La persona responsable 88 no es de tu empresa.' },
    ]);
  });
});
