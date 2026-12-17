import { clientSectorsForEmail } from './client-sectors.js';

/** Adam, 17-12-2026 («Sí, los cuatro»): qué tipos de cliente lleva cada encargado. */
describe('tipos de cliente por encargado', () => {
  it('Mónica (gobierno y licitaciones) lleva proyecto, servicio y comercial: una licitación puede quedar como cliente de servicio', () => {
    expect(clientSectorsForEmail('soluciones@nexara.com.mx').sort()).toEqual(['COMERCIAL', 'CORPORATIVO', 'PROYECTO']);
  });

  it('Luis lleva clientes de servicio; Daniela comerciales; David proyecto y comercial', () => {
    expect(clientSectorsForEmail('direccion.operaciones@nexara.com.mx')).toEqual(['CORPORATIVO']);
    expect(clientSectorsForEmail('daniela.hernandez@nexara.com.mx')).toEqual(['COMERCIAL']);
    expect(clientSectorsForEmail('operaciones@nexara.com.mx')).toEqual(['PROYECTO', 'COMERCIAL']);
  });
});
