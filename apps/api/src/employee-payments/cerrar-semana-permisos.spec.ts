import { ForbiddenException } from '@nestjs/common';
import { ControlNominaController } from './control-nomina.controller';

/** FIN-07: la contadora ya puede cerrar la semana; quien solo consulta, no. */
describe('cerrar la semana de nómina (FIN-07)', () => {
  const c = new ControlNominaController({} as any, {} as any, {} as any) as any;

  it('la contadora (rol contabilidad) cierra aunque su Mesa no traiga CONTABILIDAD_MANAGE', () => {
    expect(() => c.exigirCierre({ id: 9, roleKey: 'contabilidad', permissions: ['contabilidad.view'] })).not.toThrow();
  });

  it('dirección y quien administra contabilidad cierran', () => {
    expect(() => c.exigirCierre({ id: 1, isSuperAdmin: true, permissions: [] })).not.toThrow();
    expect(() => c.exigirCierre({ id: 2, roleKey: 'dir_admin', permissions: ['contabilidad.manage'] })).not.toThrow();
  });

  it('quien solo consulta contabilidad no cierra', () => {
    expect(() => c.exigirCierre({ id: 5, roleKey: 'arquitecto', permissions: ['contabilidad.view'] })).toThrow(ForbiddenException);
  });
});
