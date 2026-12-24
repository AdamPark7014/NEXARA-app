import { ControlNominaController } from './control-nomina.controller';

/**
 * Adam, 18-12-2026 (tarjeta «¿Tere debe ver los montos en el control semanal de nómina?» → «Sin montos»): RH (Tere)
 * revisa horas, faltas y extras, sin sueldos ni totales. La contadora y la dirección los siguen viendo.
 */
describe('control semanal de nómina: montos por perfil', () => {
  const policy = { puedeUsar: jest.fn(async () => false) };
  const c = new ControlNominaController({} as any, {} as any, policy as any) as any;

  it('RH abre el control sin montos', async () => {
    const a = await c.acceso({ id: 27, roleKey: 'rh', email: 'tere.garcia@nexara.com.mx', permissions: ['hr.manage'] }, 2);
    expect(a.verMontos).toBe(false);
  });

  it('la contadora y la dirección siguen viendo los montos', async () => {
    policy.puedeUsar.mockResolvedValue(true);
    expect((await c.acceso({ id: 24, roleKey: 'contabilidad', permissions: ['contabilidad.view'] }, 2)).verMontos).toBe(true);
    expect((await c.acceso({ id: 1, isSuperAdmin: true, permissions: [] }, 2)).verMontos).toBe(true);
  });

  it('RH tampoco recibe montos en la respuesta al guardar un cambio; dirección sí', async () => {
    const fila = {
      userId: 5, sueldo: 2800, total: 2400, subtotal: 2800, descuentosTotal: 400, avisos: ['Sin sueldo semanal'], pago: { id: 3, monto: 2400 },
      descuentos: [{ id: 1, monto: 400 }], descuentosSugeridos: [{ fecha: '2026-09-29', monto: 400 }],
    };
    const guarda = jest.fn(async () => ({ ok: true, descuento: { id: 1, monto: 400 }, fila }));
    const service = { ajustarDia: guarda, actualizarFila: guarda, aceptarSugeridos: guarda, crearDescuento: guarda, borrarDescuento: guarda };
    const con = new ControlNominaController(service as any, {} as any, { puedeUsar: async () => true, exigir: async () => undefined } as any, {} as any) as any;
    const tere = { id: 27, roleKey: 'rh', email: 'tere.garcia@nexara.com.mx', permissions: ['hr.manage'] };
    const jefe = { id: 1, isSuperAdmin: true, permissions: [] };
    for (const metodo of ['ajustarDia', 'actualizarFila', 'aceptarSugeridos', 'crearDescuento', 'borrarDescuento']) {
      const r = await con[metodo](tere, 2, {});
      expect([metodo, r.fila.sueldo, r.fila.total, r.fila.descuentos, r.fila.descuentosSugeridos, r.fila.pago.monto]).toEqual([metodo, null, null, [], [], null]);
      expect(r.fila.avisos).toEqual([]);
      expect((await con[metodo](jefe, 2, {})).fila.total).toBe(2400);
    }
  });
});
