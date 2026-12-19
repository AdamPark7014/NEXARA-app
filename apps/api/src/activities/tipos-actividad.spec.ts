import { AREAS, TIPOS_ACTIVIDAD, catalogoDeTipos, esDeEscritorio, tipoDeActividad, tipoPorClave } from './tipos-actividad.js';

describe('modelo único de actividades (Adam, 18-12-2026)', () => {
  it('cada área tiene sus tipos y la clave empieza por el área', () => {
    for (const area of AREAS) expect(TIPOS_ACTIVIDAD.some((t) => t.area === area)).toBe(true);
    for (const t of TIPOS_ACTIVIDAD) expect(t.clave.startsWith(`${t.area}.`)).toBe(true);
    expect(new Set(TIPOS_ACTIVIDAD.map((t) => t.clave)).size).toBe(TIPOS_ACTIVIDAD.length);
  });

  it('cotización y traslado existen en las cuatro áreas', () => {
    for (const area of AREAS) {
      expect(TIPOS_ACTIVIDAD.some((t) => t.area === area && t.nombre.startsWith('Traslado'))).toBe(true);
    }
    for (const area of ['proyectos', 'servicios', 'comercial'] as const) {
      expect(TIPOS_ACTIVIDAD.some((t) => t.area === area && t.nombre.startsWith('Cotización'))).toBe(true);
    }
  });

  it('el catálogo trae las 4 áreas en orden', () => {
    expect(catalogoDeTipos().areas.map((a) => a.nombre)).toEqual(['Proyectos', 'Servicios', 'Comercial', 'Operativo']);
  });

  it('una clave desconocida no es tipo', () => {
    expect(tipoPorClave('proyectos.inventado')).toBeNull();
    expect(tipoPorClave(5)).toBeNull();
  });

  it('las actividades viejas se clasifican con lo que traen', () => {
    expect(tipoDeActividad({ tipoClave: 'servicios.emergencia' })?.clave).toBe('servicios.emergencia');
    expect(tipoDeActividad({ projectId: 3, coreKind: 'tarea', ticketTypeCustom: 'Levantamiento', titulo: 'Ir a IPADE' })?.clave).toBe('proyectos.levantamiento');
    expect(tipoDeActividad({ projectId: 3, coreKind: 'obra', ticketType: 'INSTALACION', titulo: 'Cámaras acceso' })?.clave).toBe('proyectos.instalacion');
    expect(tipoDeActividad({ clientId: 8, coreKind: 'servicio', ticketType: 'PREVENTIVO', titulo: 'Póliza' })?.clave).toBe('servicios.preventivo');
    expect(tipoDeActividad({ clienteFinalId: 2, coreKind: 'comercial', titulo: 'Cotización de tóner' })?.clave).toBe('comercial.cotizacion');
    expect(tipoDeActividad({ coreKind: 'tarea', titulo: 'Traslado a Bodega' })?.clave).toBe('operativo.traslado');
    expect(tipoDeActividad({ coreKind: 'administrativa', titulo: 'Facturas' })?.clave).toBe('operativo.oficina');
    expect(tipoDeActividad({ coreKind: 'tarea', titulo: 'Algo raro' }).clave).toBe('operativo.oficina');
  });
});

describe('esDeEscritorio (Adam, 18-12-2026: escritorio adjunta archivos, campo solo fotos)', () => {
  it('por el tipo del catálogo', () => {
    expect(esDeEscritorio({ tipoClave: 'operativo.compra' })).toBe(true);
    expect(esDeEscritorio({ tipoClave: 'operativo.oficina' })).toBe(true);
    expect(esDeEscritorio({ tipoClave: 'comercial.cotizacion' })).toBe(true);
    expect(esDeEscritorio({ tipoClave: 'proyectos.instalacion' })).toBe(false);
    expect(esDeEscritorio({ tipoClave: 'servicios.correctivo' })).toBe(false);
    expect(esDeEscritorio({ tipoClave: 'operativo.traslado' })).toBe(false);
  });

  it('sin tipo: tarea, comercial y administrativa son de escritorio; obra y servicio, de campo', () => {
    expect(esDeEscritorio({ coreKind: 'tarea', titulo: 'Compras mx', clienteFinalId: 3 })).toBe(true);
    expect(esDeEscritorio({ coreKind: 'administrativa', titulo: 'Facturas' })).toBe(true);
    expect(esDeEscritorio({ coreKind: 'obra', ticketType: 'INSTALACION', titulo: 'CCTV' })).toBe(false);
    expect(esDeEscritorio({ coreKind: 'servicio', clientId: 2, titulo: 'Falla' })).toBe(false);
    expect(esDeEscritorio({ coreKind: 'tarea', titulo: 'Traslado a Tlaxcala' })).toBe(false);
  });
});
