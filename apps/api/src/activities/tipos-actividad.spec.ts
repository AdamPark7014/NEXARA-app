import { AREAS, TIPOS_ACTIVIDAD, catalogoDeTipos, esDeEscritorio, tipoDeActividad, tipoEncaja, tipoParaGuardar, tipoPorClave, tipoTrasMover } from './tipos-actividad.js';
import { SISTEMAS } from './sistemas-actividad.js';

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

describe('tipos nuevos de proyecto (Adam, 20-12-2026: «faltan otras cosas que se involucran en un proyecto»)', () => {
  const NUEVOS = ['proyectos.cableado', 'proyectos.configuracion', 'proyectos.capacitacion', 'proyectos.supervision', 'proyectos.retiro'];

  it('están en el catálogo, en el área de proyectos y con su nombre', () => {
    expect(NUEVOS.map((c) => tipoPorClave(c)?.nombre)).toEqual([
      'Cableado y canalización',
      'Configuración y programación',
      'Capacitación al cliente',
      'Supervisión de obra',
      'Retiro o reubicación de equipo',
    ]);
    for (const c of NUEVOS) {
      const t = tipoPorClave(c)!;
      expect(t.area).toBe('proyectos');
      expect(t.pide).toContain('proyecto');
      expect(t.lugar).toBe('campo');
      expect(t.formulario.some((f) => f.obligatorio)).toBe(true);
    }
  });

  it('reusan los coreKind de siempre: así quien ya recibe obra o proyecto los recibe', () => {
    expect(tipoPorClave('proyectos.cableado')).toMatchObject({ coreKind: 'obra', ticketType: 'INSTALACION' });
    expect(tipoPorClave('proyectos.retiro')).toMatchObject({ coreKind: 'obra', ticketType: 'INSTALACION' });
    for (const c of ['proyectos.configuracion', 'proyectos.capacitacion', 'proyectos.supervision']) {
      expect(tipoPorClave(c)).toMatchObject({ coreKind: 'proyecto', ticketType: 'OTRO' });
    }
  });

  it('una actividad vieja de esos trabajos se clasifica en su tipo dentro de un proyecto', () => {
    const en = { projectId: 3 };
    expect(tipoDeActividad({ ...en, coreKind: 'tarea', ticketTypeCustom: 'Cableado y canalización', titulo: 'Piso 2' }).clave).toBe('proyectos.cableado');
    expect(tipoDeActividad({ ...en, coreKind: 'tarea', ticketTypeCustom: 'Reporte / documentación', titulo: 'Tender charola en bodega' }).clave).toBe('proyectos.cableado');
    expect(tipoDeActividad({ ...en, coreKind: 'tarea', ticketTypeCustom: 'Instalación', titulo: 'Instalación de cableado' }).clave).toBe('proyectos.instalacion');
    expect(tipoDeActividad({ ...en, coreKind: 'tarea', ticketTypeCustom: 'Configuración y soporte remoto', titulo: 'Programar NVR' }).clave).toBe('proyectos.configuracion');
    expect(tipoDeActividad({ ...en, coreKind: 'tarea', ticketTypeCustom: 'Capacitación', titulo: 'Capacitar al personal' }).clave).toBe('proyectos.capacitacion');
    expect(tipoDeActividad({ ...en, coreKind: 'proyecto', ticketTypeCustom: 'Supervisión de obra', titulo: 'Ver avance' }).clave).toBe('proyectos.supervision');
    expect(tipoDeActividad({ ...en, coreKind: 'tarea', ticketTypeCustom: 'Otra tarea', titulo: 'Supervisión de la obra civil' }).clave).toBe('proyectos.supervision');
    expect(tipoDeActividad({ ...en, coreKind: 'obra', ticketType: 'INSTALACION', titulo: 'Retiro de cámaras viejas' }).clave).toBe('proyectos.retiro');
    expect(tipoDeActividad({ ...en, coreKind: 'tarea', ticketTypeCustom: 'Otro: Reubicación de rack', titulo: 'Rack a bodega' }).clave).toBe('proyectos.retiro');
  });

  it('fuera de proyectos esos trabajos siguen yendo donde iban', () => {
    expect(tipoDeActividad({ clientId: 8, coreKind: 'servicio', ticketType: 'CORRECTIVO', ticketTypeCustom: 'Cableado y canalización', titulo: 'Cable suelto' }).clave).toBe('servicios.correctivo');
    expect(tipoDeActividad({ coreKind: 'tarea', ticketTypeCustom: 'Cableado y canalización', titulo: 'Cableado de la bodega' }).clave).toBe('operativo.sitio');
    expect(tipoDeActividad({ clienteFinalId: 2, coreKind: 'comercial', titulo: 'Entrega de cable' }).clave).toBe('comercial.entrega');
  });

  it('el tipo pedido solo se guarda si cabe donde vive la actividad', () => {
    expect(tipoEncaja(tipoPorClave('proyectos.retiro')!, { projectId: 4 })).toBe(true);
    expect(tipoEncaja(tipoPorClave('proyectos.retiro')!, { clientId: 8, clienteDeServicio: true })).toBe(false);
    expect(tipoParaGuardar({ tipoClave: 'proyectos.cableado', projectId: 4, coreKind: 'obra' }).clave).toBe('proyectos.cableado');
    expect(tipoParaGuardar({ tipoClave: 'proyectos.cableado', coreKind: 'tarea', titulo: 'Cableado' }).clave).toBe('operativo.sitio');
  });

  it('al mover una actividad de área, el mismo trabajo cae en el tipo que le toca', () => {
    const antes = { tipoClave: 'proyectos.cableado', projectId: 4, coreKind: 'obra' };
    expect(tipoTrasMover(antes, { coreKind: 'obra', clientId: 8, clienteDeServicio: true }).area).toBe('servicios');
    expect(tipoTrasMover(antes, { coreKind: 'obra', projectId: 5 }).clave).toBe('proyectos.cableado');
  });
});

describe('«Sistema» en el catálogo (Adam, 20-12-2026)', () => {
  it('lo piden el levantamiento, el cableado, la instalación, la configuración, las pruebas, la capacitación, el retiro y los tres servicios en sitio', () => {
    expect(TIPOS_ACTIVIDAD.filter((t) => t.pideSistema).map((t) => t.clave).sort()).toEqual(
      [
        'proyectos.levantamiento', 'proyectos.cableado', 'proyectos.instalacion', 'proyectos.configuracion',
        'proyectos.pruebas', 'proyectos.capacitacion', 'proyectos.retiro', 'proyectos.correccion',
        'servicios.preventivo', 'servicios.correctivo', 'servicios.emergencia', 'servicios.mantenimiento', 'servicios.inventario',
      ].sort(),
    );
  });

  it('un tipo de oficina, de compra o de cotización no lo pide', () => {
    for (const c of ['proyectos.cotizacion', 'proyectos.planos', 'operativo.oficina', 'comercial.entrega', 'servicios.traslado']) {
      expect(tipoPorClave(c)!.pideSistema).toBe(false);
    }
  });

  it('GET activities/tipos entrega la lista de sistemas y cómo se escribe «Otro»', () => {
    const c = catalogoDeTipos();
    expect(c.sistemas).toEqual([...SISTEMAS]);
    expect(c.sistemas).toHaveLength(8);
    expect(c.sistemaOtro).toEqual({ prefijo: 'Otro: ', etiqueta: 'Otro…', min: 3, max: 60 });
    expect(JSON.parse(JSON.stringify(c)).tipos.every((t: { pideSistema: unknown }) => typeof t.pideSistema === 'boolean')).toBe(true);
  });
});
