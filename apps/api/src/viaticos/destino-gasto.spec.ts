import { etapaDe, limpiarDestino, rubrosPara } from './destino-gasto.js';
import { destinoDeFila } from './panel-gastos.service.js';
import { kmActualDe } from '../vehicles/vehiculos-estatus.service.js';

describe('destino de viáticos y vehículos (paquete G)', () => {
  it('sin foráneo no ofrece hospedaje ni casetas', () => {
    const claves = rubrosPara(false).map((r) => r.clave);
    expect(claves).not.toContain('HOSPEDAJE');
    expect(claves).not.toContain('CASETA');
    expect(claves).toEqual(expect.arrayContaining(['ALIMENTACION', 'COMBUSTIBLE', 'HERRAMIENTA']));
    expect(rubrosPara(true).map((r) => r.clave)).toEqual(expect.arrayContaining(['HOSPEDAJE', 'CASETA']));
  });

  it('proyecto exige proyecto; servicio exige cliente; operativo va suelto', () => {
    expect(() => limpiarDestino({ destino: 'PROYECTO' })).toThrow('Elige el proyecto');
    expect(() => limpiarDestino({ destino: 'SERVICIO' })).toThrow('Elige el cliente de servicio');
    expect(limpiarDestino({ destino: 'operativo', proyectoId: 5 })).toEqual({
      destino: 'OPERATIVO',
      proyectoId: null,
      servicioClienteId: null,
      foraneo: false,
    });
    expect(limpiarDestino({ destino: 'PROYECTO', proyectoId: '12', foraneo: 'true' })).toMatchObject({ proyectoId: 12, foraneo: true });
    expect(limpiarDestino({})).toBeNull();
    expect(() => limpiarDestino({ destino: 'OTRA' })).toThrow();
  });

  it('hospedaje sin foráneo se rechaza', () => {
    expect(() => limpiarDestino({ destino: 'OPERATIVO', categoria: 'HOSPEDAJE' })).toThrow(/Foráneo/);
    expect(limpiarDestino({ destino: 'OPERATIVO', categoria: 'HOSPEDAJE', foraneo: true })?.foraneo).toBe(true);
  });

  it('la etapa sigue el trabajo de Liz', () => {
    expect(etapaDe({ estatus: 'Pendiente' })).toBe('POR_APROBAR');
    expect(etapaDe({ estatus: 'Aprobado' })).toBe('POR_PAGAR');
    expect(etapaDe({ estatus: 'Pagado', montoComprobado: null })).toBe('POR_COMPROBAR');
    expect(etapaDe({ estatus: 'Pagado', montoComprobado: '900' })).toBe('CERRADO');
    // Comprobó una parte de lo entregado: sigue por comprobar; al cubrirlo todo se cierra.
    expect(etapaDe({ estatus: 'Pagado', montoAprobado: '1000', montoComprobado: '500' })).toBe('POR_COMPROBAR');
    expect(etapaDe({ estatus: 'Pagado', montoAprobado: '470', montoSolicitado: '470', montoComprobado: '180' })).toBe('POR_COMPROBAR');
    expect(etapaDe({ estatus: 'Pagado', montoAprobado: '1000', montoComprobado: '1000' })).toBe('CERRADO');
    expect(etapaDe({ estatus: 'Pagado', montoSolicitado: '300', montoComprobado: '320' })).toBe('CERRADO');
    expect(etapaDe({ estatus: 'Rechazado' })).toBe('RECHAZADO');
  });

  it('un viático viejo se lee por su proyecto o queda operativo', () => {
    expect(destinoDeFila({ destino: null, Activity: { project: { title: 'IPADE' } } })).toEqual({ destino: 'PROYECTO', nombre: 'IPADE' });
    expect(destinoDeFila({ destino: null })).toEqual({ destino: 'OPERATIVO', nombre: 'Operativo' });
    expect(destinoDeFila({ destino: 'PROYECTO', proyecto: { title: 'ANFORA' } })).toEqual({ destino: 'PROYECTO', nombre: 'ANFORA' });
  });

  it('el km actual es el más reciente, no el mayor', () => {
    expect(
      kmActualDe([
        { km: 1000, en: new Date('2026-12-01') },
        { km: 1250, en: new Date('2026-12-10') },
        { km: null, en: new Date('2026-12-12') },
      ]),
    ).toBe(1250);
    expect(kmActualDe([])).toBeNull();
  });
});
