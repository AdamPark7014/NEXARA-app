import { BadRequestException } from '@nestjs/common';
import { ReglasAprobacionService } from './reglas-aprobacion.service';

function armar(filasIni: any[] = [], opciones: { sinTabla?: boolean; falla?: boolean } = {}) {
  const filas = [...filasIni];
  const reglaAprobacion = {
    findMany: jest.fn(async ({ where }: any) => {
      if (opciones.falla) throw new Error('relation "reglas_aprobacion" does not exist');
      return filas.filter((f) => f.companyId === where.companyId);
    }),
    updateMany: jest.fn(async ({ where, data }: any) => {
      for (const f of filas) if (f.companyId === where.companyId && f.flujo === where.flujo && (f.vigenteHasta == null || f.vigenteHasta > data.vigenteHasta)) f.vigenteHasta = data.vigenteHasta;
      return { count: 1 };
    }),
    createMany: jest.fn(async ({ data }: any) => {
      for (const x of data) filas.push({ id: filas.length + 1, vigenteHasta: null, tipoAprobador: 'ROL', ...x });
      return { count: data.length };
    }),
  };
  const prisma: any = opciones.sinTabla ? { $transaction: jest.fn() } : { reglaAprobacion, $transaction: jest.fn(async (fn: any) => fn(prisma)) };
  const audit: any = { log: jest.fn(async () => undefined) };
  return { s: new ReglasAprobacionService(prisma, audit), prisma, audit, filas };
}

describe('ReglasAprobacionService', () => {
  it('sin filas, sin tabla o con la tabla rota rige la cadena de fábrica', async () => {
    for (const op of [{}, { sinTabla: true }, { falla: true }]) {
      const { s } = armar([], op);
      const r = await s.cadena('viaticos', 100, 1, new Date());
      expect(r.origen).toBe('fabrica');
      expect(r.chain.map((x) => x.role)).toEqual(['coord_operaciones', 'ceo']);
    }
  });

  it('guardar cierra la cadena anterior, abre la nueva y lo pedido antes conserva la suya', async () => {
    const { s, audit } = armar();
    const antes = new Date(Date.now() - 60_000);
    const v = await s.guardar(1, 'viaticos', [{ rolKey: 'rh', etiqueta: 'RH' }, { rolKey: 'ceo', etiqueta: 'Christian' }], 9);
    expect(v?.esPorOmision).toBe(false);
    expect(v?.pasos.map((p: any) => p.rolKey)).toEqual(['rh', 'ceo']);
    expect((await s.cadena('viaticos', 0, 1, new Date(Date.now() + 1000))).chain[0].role).toBe('rh');
    expect((await s.cadena('viaticos', 0, 1, antes)).origen).toBe('fabrica');
    // Otra empresa no se entera.
    expect((await s.cadena('viaticos', 0, 2, new Date(Date.now() + 1000))).origen).toBe('fabrica');
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ entityType: 'ReglaAprobacion' }), 9);
  });

  it('volver a fábrica con pasos vacíos', async () => {
    const { s } = armar();
    await s.guardar(1, 'multas', [{ rolKey: 'rh', etiqueta: 'RH' }], 9);
    await new Promise((r) => setTimeout(r, 5));
    const v = await s.guardar(1, 'multas', [], 9);
    expect(v?.esPorOmision).toBe(true);
    expect((await s.cadena('multas', 0, 1, new Date(Date.now() + 1000))).origen).toBe('fabrica');
  });

  it('una regla de viáticos anterior al 21-12 no deja a dirección fuera por el monto', async () => {
    const fila = (id: number, rolKey: string, montoDesde: number | null, flujo = 'viaticos') => ({ id, companyId: 1, flujo, paso: id, etiqueta: rolKey, tipoAprobador: 'ROL', rolKey, montoDesde, vigenteDesde: new Date(0), vigenteHasta: null });
    const vieja = [fila(1, 'coord_admin', null), fila(2, 'coord_operaciones', null), fila(3, 'ceo', 5000)];
    const { s } = armar(vieja);
    // Los pasos no se recorren: el número guardado en lo que va a medio camino sigue apuntando al mismo.
    expect((await s.cadena('viaticos', 300, 1, new Date())).chain.map((x) => x.role)).toEqual(['coord_admin', 'coord_operaciones', 'ceo']);
    expect((await s.vigentes(1)).find((v) => v.flujo === 'viaticos')?.pasos.map((p) => p.montoDesde)).toEqual([null, null, null]);
    // Un monto puesto a propósito en una regla de hoy, o en otro flujo, se respeta.
    const { s: hoy } = armar([fila(2, 'coord_operaciones', null), fila(3, 'ceo', 5000)]);
    expect((await hoy.cadena('viaticos', 300, 1, new Date())).chain).toHaveLength(1);
    const { s: multas } = armar(vieja.map((f) => ({ ...f, flujo: 'multas' })));
    expect((await multas.cadena('multas', 300, 1, new Date())).chain).toHaveLength(2);
  });

  it('administración no puede quedar como quien aprueba viáticos; en otros flujos sí (21-12-2026)', async () => {
    const { s } = armar();
    const pasos = [{ rolKey: 'coord_admin', etiqueta: 'Gestora' }, { rolKey: 'ceo', etiqueta: 'Dueño' }];
    await expect(s.guardar(1, 'viaticos', pasos, 9)).rejects.toThrow('no los aprueba');
    await expect(s.guardar(1, 'vehicles', pasos, 9)).resolves.toMatchObject({ esPorOmision: false });
    const v = await s.guardar(1, 'viaticos', [{ rolKey: 'coord_operaciones', etiqueta: 'Project manager' }, { rolKey: 'ceo', etiqueta: 'Dueño' }], 9);
    expect(v?.pasos.map((p: any) => [p.rolKey, p.montoDesde])).toEqual([['coord_operaciones', null], ['ceo', null]]);
  });

  it('rechaza flujos que aún no leen la tabla y cadenas inválidas', async () => {
    const { s } = armar();
    await expect(s.guardar(1, 'compras', [{ rolKey: 'ceo', etiqueta: 'x' }], 9)).rejects.toBeInstanceOf(BadRequestException);
    await expect(s.guardar(1, 'viaticos', [{ rolKey: 'ceo', etiqueta: 'x', montoDesde: 10 }], 9)).rejects.toThrow('sin monto mínimo');
  });
});
