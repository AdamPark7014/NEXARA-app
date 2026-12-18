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
});
