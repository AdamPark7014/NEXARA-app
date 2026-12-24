import { llevaTrabajoEnSitio, porQueNoEsSuministro, puedeLlevarInstalacion } from './suministro.js';

describe('Comercial es solo suministro (Adam, 24-12-2026)', () => {
  it.each(['Cotización Switch, tendido de nodos, infraestructura para red', 'Instalar 4 cámaras', 'Levantamiento en tienda', 'Cotización reparación cámaras', 'Cotización de cámaras con instalación'])('%s no es suministro', (t) => {
    expect(porQueNoEsSuministro({ titulo: t, tipoClave: 'comercial.cotizacion' })).toContain('Comercial es solo suministro');
  });

  it.each(['Cotización de 50 cámaras', 'Cotización lector de códigos de barras', 'Consolidación de compra', 'Entrega de equipo', 'Cotización de cámaras sin instalación', 'Cotizar material para instalación', 'Seguimiento a cotización'])('%s sí es suministro', (t) => {
    expect(porQueNoEsSuministro({ titulo: t })).toBeNull();
  });

  it('una tarea «Levantamiento» o un ticket de instalación tampoco, diga lo que diga el título', () => {
    expect(porQueNoEsSuministro({ titulo: 'Ir con el cliente', ticketTypeCustom: 'Levantamiento' })).not.toBeNull();
    expect(porQueNoEsSuministro({ titulo: 'Cámaras de la bodega', ticketType: 'INSTALACION' })).not.toBeNull();
    expect(porQueNoEsSuministro({ titulo: 'Cotización de 50 cámaras', ticketType: 'OTRO', ticketTypeCustom: 'COMERCIAL' })).toBeNull();
  });

  it('un traslado no se revisa', () => {
    expect(porQueNoEsSuministro({ titulo: 'Traslado a instalación', tipoClave: 'comercial.traslado' })).toBeNull();
  });

  it('un sistema sin piezas se pregunta; con piezas o aclarado, no', () => {
    expect(puedeLlevarInstalacion('Cotización CCTV aeropuerto')).toBe(true);
    expect(puedeLlevarInstalacion('Cotización de cámaras', 'que incluya la instalación')).toBe(true);
    expect(puedeLlevarInstalacion('Cotización CCTV, solo suministro')).toBe(false);
    expect(puedeLlevarInstalacion('Cotización de 50 cámaras')).toBe(false);
    expect(llevaTrabajoEnSitio('Cotización CCTV')).toBe(false);
  });
});
