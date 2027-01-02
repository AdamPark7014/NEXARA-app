import { complejidadPorRegla, pisoPorSitios, sitiosEnTexto, destinoDelTitulo } from './regla-complejidad';

describe('complejidad por regla (sin IA)', () => {
  const regla = (titulo: string, extra: { coreKind?: string; tipo?: string; indicaciones?: string } = {}) =>
    complejidadPorRegla({ coreKind: extra.coreKind ?? 'tarea', tipo: extra.tipo ?? null, titulo, indicaciones: extra.indicaciones ?? null })?.complejidad ?? null;

  it.each([
    'Traslado a obra',
    'Traslado a oficina.',
    'Recolección de material en el proveedor',
    'Entrega de documentos en Poder Judicial',
    'Pago de tarjetas de estacionamiento',
    'Curso Cisco',
    'Continuación de curso Panduit',
    'Webinar de seguridad',
    'Limpieza de bodega 1',
    'Acomodo de material en almacén',
    'Búsqueda de fichas técnicas',
    'Alta partner Toshiba',
  ])('«%s» es BASICA por regla', (titulo) => {
    expect(regla(titulo)).toBe('BASICA');
  });

  it.each([
    'Instalar 4 cámaras en Plaza Uno',
    'Traslado a obra y seguir con instalación',
    'Entrega e instalación de rack',
    'Revisión de DVR que no graba',
    'Recolección urgente de equipo',
    'Cotización de 3 partidas',
    'Junta con el cliente',
    'Elaboración de facturas',
  ])('«%s» se le deja a la IA', (titulo) => {
    expect(regla(titulo)).toBeNull();
  });

  it('dos trabajos en renglones van a la IA aunque sean de rutina', () => {
    expect(regla('Traslado a oficina', { indicaciones: 'Descarga de herramienta y acomodo' })).toBeNull();
  });

  it('el subtipo de rutina basta si el verbo está en el texto', () => {
    expect(regla('Material para la obra Norte: entrega', { tipo: 'Entrega' })).toBe('BASICA');
    // Fuera de tarea el subtipo no cuenta.
    expect(regla('Material para la obra Norte: entrega', { coreKind: 'comercial', tipo: 'Entrega' })).toBeNull();
  });

  it('trae cantidad y destino leídos del título', () => {
    const s = complejidadPorRegla({ coreKind: 'tarea', tipo: 'Recolección', titulo: 'Recolección de 3 cajas en Syscom Puebla' });
    expect(s).toMatchObject({ complejidad: 'BASICA', cantidad: 3, destino: 'Syscom Puebla' });
  });

  it('destino: volver a la oficina no es una salida', () => {
    expect(destinoDelTitulo('Traslado a oficina')).toBeNull();
    expect(destinoDelTitulo('Transporte a Plaza Norte')).toBe('Plaza Norte');
    expect(destinoDelTitulo('Limpieza de herramienta')).toBeNull();
  });
});

describe('piso por cantidad de sitios', () => {
  const estandar = { complejidad: 'ESTANDAR' as const, motivo: 'Lo normal del tipo.', cantidad: null, destino: null };

  it('cuenta los sitios que dice el texto, con número o con letra', () => {
    expect(sitiosEnTexto('Realizacion de modelos de las 8 bodegas VDM')).toBe(8);
    expect(sitiosEnTexto('levantamiento en cinco sucursales')).toBe(5);
    expect(sitiosEnTexto('13 bodegas, planos en pdf')).toBe(13);
    expect(sitiosEnTexto('instalar 8 cámaras en la bodega')).toBeNull();
    expect(sitiosEnTexto('traslado a oficina')).toBeNull();
  });

  it('con 3 sitios o más sube a COMPLEJA y dice por qué', () => {
    const r = pisoPorSitios(estandar, 'Planos:\nmodelos de las 8 bodegas');
    expect(r.complejidad).toBe('COMPLEJA');
    expect(r.motivo).toContain('8 sitios');
  });

  it('con menos no cambia nada, y nunca baja una CRITICA', () => {
    expect(pisoPorSitios(estandar, 'planos de 2 bodegas')).toBe(estandar);
    const critica = { ...estandar, complejidad: 'CRITICA' as const };
    expect(pisoPorSitios(critica, 'sin grabar en 8 tiendas')).toBe(critica);
    expect(pisoPorSitios(null, '8 bodegas')).toBeNull();
  });
});
