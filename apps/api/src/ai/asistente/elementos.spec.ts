import {
  avisoCantidadPorConfirmar,
  camposDeElementos,
  elementosDelTexto,
  equiposSinCantidad,
  lineaAlcanceEvidencia,
} from './elementos.js';

describe('camposDeElementos', () => {
  it('expande 4 cámaras del plan IA con notas, Grabador y Pruebas y entrega', () => {
    const c = camposDeElementos({ titulo: 'x', elementos: [{ nombre: 'Cámara', cantidad: 4 }] }, 'proyecto', null);
    expect(c.map((x) => x.nombre)).toEqual([
      'Cámara 1',
      'Cámara 2',
      'Cámara 3',
      'Cámara 4',
      'Grabador (NVR)',
      'Pruebas y entrega',
    ]);
    expect(c[0]).toMatchObject({
      nombre: 'Cámara 1',
      momentos: ['ANTES', 'EN_PROGRESO', 'DESPUES'],
    });
    expect(c[0]!.notas).toMatch(/montaje/i);
    expect(c[0]!.notas).toMatch(/Durante/i);
    expect(c[4]).toMatchObject({ nombre: 'Grabador (NVR)', momentos: ['ANTES', 'DESPUES'] });
    expect(c[4]!.notas).toMatch(/configurado/i);
    expect(c[5]).toMatchObject({ nombre: 'Pruebas y entrega', momentos: ['DESPUES'] });
    expect(c[5]!.notas).toMatch(/entregados/i);
  });

  it('respaldo por título sin elem', () => {
    const c = camposDeElementos({ titulo: 'Instalar 4 cámaras en IPADE' }, 'proyecto', null);
    expect(c.map((x) => x.nombre)).toEqual([
      'Cámara 1',
      'Cámara 2',
      'Cámara 3',
      'Cámara 4',
      'Grabador (NVR)',
      'Pruebas y entrega',
    ]);
  });

  it('con NVR mencionado no duplica Grabador', () => {
    const c = camposDeElementos(
      { elementos: [{ nombre: 'Cámara', cantidad: 4 }, { nombre: 'NVR', cantidad: 1 }] },
      'proyecto',
      null,
    );
    expect(c.map((x) => x.nombre)).toEqual([
      'Cámara 1',
      'Cámara 2',
      'Cámara 3',
      'Cámara 4',
      'NVR',
      'Pruebas y entrega',
    ]);
  });

  it('tope 40: 45 cámaras un solo campo y cierre si cabe', () => {
    const c = camposDeElementos({ elementos: [{ nombre: 'Cámara', cantidad: 45 }] }, 'obra', null);
    expect(c[0]).toMatchObject({
      nombre: 'Cámaras (45)',
      momentos: ['ANTES', 'EN_PROGRESO', 'DESPUES'],
    });
    expect(c.map((x) => x.nombre)).toEqual(['Cámaras (45)', 'Grabador (NVR)', 'Pruebas y entrega']);
    expect(c.length).toBeLessThanOrEqual(40);
  });

  it('mantenimiento preventivo: ANTES y DESPUES con notas de mantenimiento', () => {
    const c = camposDeElementos({ elementos: [{ nombre: 'NVR', cantidad: 1 }] }, 'tarea', 'Mantenimiento preventivo');
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ nombre: 'NVR', momentos: ['ANTES', 'DESPUES'] });
    expect(c[0]!.notas).toMatch(/estado/i);
    expect(c[0]!.notas).toMatch(/limpio/i);
    expect(c.some((x) => x.nombre === 'Pruebas y entrega')).toBe(false);
  });

  it('junta con campo Junta', () => {
    const c = camposDeElementos(
      { titulo: 'Junta con cliente', elementos: [{ nombre: 'Cámara', cantidad: 2 }] },
      'tarea',
      'Junta',
    );
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ nombre: 'Junta', momentos: ['EN_PROGRESO', 'DESPUES'] });
    expect(c[0]!.notas).toMatch(/minuta/i);
    expect(lineaAlcanceEvidencia(c)).toMatch(/junta/i);
  });

  it('facturación: Capturas de pantalla + Archivo entregable', () => {
    const c = camposDeElementos({ titulo: 'Timbrar factura' }, 'tarea', 'Facturación y contabilidad');
    expect(c.map((x) => x.nombre)).toEqual(['Capturas de pantalla', 'Archivo entregable']);
    expect(c[0]).toMatchObject({ momentos: ['ANTES', 'EN_PROGRESO', 'DESPUES'] });
    expect(c[0]!.notas).toMatch(/celular/i);
    expect(c[1]).toMatchObject({ momentos: ['DESPUES'] });
    expect(c[1]!.notas).toMatch(/Adjunta/i);
    expect(lineaAlcanceEvidencia(c)).toMatch(/capturas de pantalla/i);
  });

  it('comercial: mismas capturas y archivo', () => {
    const c = camposDeElementos({ titulo: 'Cotizar CCTV' }, 'comercial', null);
    expect(c.map((x) => x.nombre)).toEqual(['Capturas de pantalla', 'Archivo entregable']);
  });

  it('administrativa: capturas y archivo como comercial', () => {
    const c = camposDeElementos({ titulo: 'Factura anticipo BUAP' }, 'administrativa', null);
    expect(c.map((x) => x.nombre)).toEqual(['Capturas de pantalla', 'Archivo entregable']);
  });

  it('entrega: Trabajo realizado con texto de entrega', () => {
    const c = camposDeElementos({ titulo: 'Entregar material' }, 'tarea', 'Entrega');
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ nombre: 'Trabajo realizado', momentos: ['ANTES', 'EN_PROGRESO', 'DESPUES'] });
    expect(c[0]!.notas).toMatch(/recibido y firmado/i);
  });

  it('servicio correctivo sin equipos: Trabajo realizado antes/después', () => {
    const c = camposDeElementos({ titulo: 'Revisar falla en sitio' }, 'servicio', 'CORRECTIVO');
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ nombre: 'Trabajo realizado', momentos: ['ANTES', 'DESPUES'] });
    expect(c[0]!.notas).toMatch(/cómo se encontró/i);
    expect(lineaAlcanceEvidencia(c)).toMatch(/antes y después/i);
  });

  it('proyecto sin equipos: Trabajo realizado, nunca vacío', () => {
    const c = camposDeElementos({ titulo: 'Obra general' }, 'proyecto', null);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ nombre: 'Trabajo realizado', momentos: ['ANTES', 'EN_PROGRESO', 'DESPUES'] });
  });

  it('ningún tipo queda con camposEvidencia vacío', () => {
    const casos: Array<[string, string | null]> = [
      ['tarea', 'Facturación y contabilidad'],
      ['tarea', 'Junta'],
      ['tarea', 'Entrega'],
      ['tarea', 'Otro'],
      ['comercial', null],
      ['administrativa', null],
      ['proyecto', null],
      ['servicio', 'CORRECTIVO'],
      ['servicio', 'INSTALACION'],
    ];
    for (const [tipo, sub] of casos) {
      expect(camposDeElementos({ titulo: 'x' }, tipo, sub).length).toBeGreaterThan(0);
    }
  });

  it('vago sin cantidad: Cámaras (cantidad por confirmar) + aviso', () => {
    expect(equiposSinCantidad('poner cámaras en IPADE')).toEqual([{ nombre: 'Cámara', plural: true }]);
    expect(equiposSinCantidad('revisar el DVR de la entrada')).toEqual([{ nombre: 'DVR', plural: false }]);
    // Singular sin número es uno, no «por confirmar».
    expect(camposDeElementos({ titulo: 'Revisar DVR' }, 'servicio', 'CORRECTIVO').map((c) => c.nombre)).toEqual(['DVR']);
    const c = camposDeElementos({ titulo: 'poner cámaras en IPADE' }, 'proyecto', null);
    expect(c[0]!.nombre).toBe('Cámaras (cantidad por confirmar)');
    expect(c[0]!.momentos).toEqual(['ANTES', 'EN_PROGRESO', 'DESPUES']);
    expect(c.map((x) => x.nombre)).toContain('Grabador (NVR)');
    expect(c.map((x) => x.nombre)).toContain('Pruebas y entrega');
    expect(avisoCantidadPorConfirmar(c)).toBe('No dijiste cuántas cámaras: ajusta los campos de evidencia.');
  });

  it('linea de alcance para 4 cámaras', () => {
    const c = camposDeElementos({ elementos: [{ nombre: 'Cámara', cantidad: 4 }] }, 'proyecto', null);
    const linea = lineaAlcanceEvidencia(c);
    expect(linea).toMatch(/Alcance: 4 cámaras \(Cámara 1–4\)/);
    expect(linea).toMatch(/pruebas y entrega/i);
  });
});

describe('elementosDelTexto', () => {
  it('lee varios equipos, en número o palabra, y suma repetidos', () => {
    expect(camposDeElementos({ titulo: 'Instalar dos lectoras y un torniquete' }, 'proyecto', null).map((c) => c.nombre)).toEqual([
      'Lector 1',
      'Lector 2',
      'Torniquete',
      'Pruebas y entrega',
    ]);
  });
  it('servicio correctivo: antes y después sin cierre de instalación', () => {
    expect(camposDeElementos({ titulo: 'Revisar 1 NVR' }, 'servicio', 'CORRECTIVO')).toEqual([
      expect.objectContaining({ nombre: 'NVR', momentos: ['ANTES', 'DESPUES'] }),
    ]);
  });
});

/**
 * Un solo estándar de evidencia (Adam, 15-12-2026): «homologa los estándares y adaptabilidad de la asignación
 * con IA… el tema de tubería y racks… campos personalizables a la hora de asignar; si ponen algo distinto, la
 * IA lo interprete a la perfección».
 */
describe('metros de cable y tubería: por tramos, también al asignar con IA', () => {
  const nombres = (c: { nombre: string }[]) => c.map((x) => x.nombre);

  it('lee los metros dichos de varias formas y no los confunde con piezas', () => {
    const e = elementosDelTexto('Tirar 40 metros de tubería y 120 m de cable UTP para 4 cámaras; cableado de 15 mts en el site');
    expect(e).toEqual(
      expect.arrayContaining([
        { nombre: 'Cámara', cantidad: 4 },
        { nombre: 'Tubería', cantidad: 40, unidad: 'm' },
        { nombre: 'Cable', cantidad: 135, unidad: 'm' },
      ]),
    );
    expect(e).toHaveLength(3);
  });

  it('canaleta, fibra y charola también se miden en metros', () => {
    expect(elementosDelTexto('20 metros de canaleta, 300 m de fibra óptica y 12 metros de charola')).toEqual([
      { nombre: 'Canaleta', cantidad: 20, unidad: 'm' },
      { nombre: 'Fibra óptica', cantidad: 300, unidad: 'm' },
      { nombre: 'Charola', cantidad: 12, unidad: 'm' },
    ]);
  });

  it('parte cada recorrido en tramos de 30 m, con sus metros, antes que los equipos', () => {
    const c = camposDeElementos({ titulo: 'Instalar 2 cámaras y tirar 70 m de tubería' }, 'proyecto', null);
    expect(nombres(c)).toEqual([
      'Tubería · tramo 1 (0 a 30 m)',
      'Tubería · tramo 2 (30 a 60 m)',
      'Tubería · tramo 3 (60 a 70 m)',
      'Cámara 1',
      'Cámara 2',
      'Grabador (NVR)',
      'Pruebas y entrega',
    ]);
    expect(c[0]).toMatchObject({ momentos: ['ANTES', 'EN_PROGRESO', 'DESPUES'] });
    expect(c[0]!.notas).toMatch(/Antes:.*Durante:.*Después:.*de extremo a extremo/);
  });

  it('el tramo es el de la empresa (Parámetros) y fuera de 5 a 100 m rige el de fábrica', () => {
    const tramos = (tramoMaxM: unknown) =>
      camposDeElementos({ elementos: [{ nombre: 'Cable', cantidad: 60, unidad: 'm' }] }, 'proyecto', null, { tramoMaxM }).filter((x) => /tramo/.test(x.nombre));
    expect(tramos(20)).toHaveLength(3);
    expect(tramos(undefined)).toHaveLength(2);
    expect(tramos(900)).toHaveLength(2);
  });

  it('en mantenimiento el tramo pide antes y después', () => {
    const [c] = camposDeElementos({ elementos: [{ nombre: 'Cable', cantidad: 20, unidad: 'm' }] }, 'tarea', 'Mantenimiento preventivo');
    expect(c).toMatchObject({ nombre: 'Cable · tramo 1 (0 a 20 m)', momentos: ['ANTES', 'DESPUES'] });
    expect(c!.notas).not.toMatch(/Durante/);
  });

  it('un recorrido que no cabe por tramos queda en un solo campo que dice cada cuánto va la foto', () => {
    const c = camposDeElementos({ elementos: [{ nombre: 'Cable', cantidad: 2000, unidad: 'm' }] }, 'proyecto', null);
    expect(nombres(c)).toEqual(['Cable (2000 m, una foto cada 30 m)', 'Pruebas y entrega']);
  });

  it('la línea de alcance cuenta los tramos en vez de listarlos', () => {
    const c = camposDeElementos(
      { elementos: [{ nombre: 'Tubería', cantidad: 70, unidad: 'm' }, { nombre: 'Cámara', cantidad: 4 }] },
      'proyecto',
      null,
    );
    expect(lineaAlcanceEvidencia(c)).toMatch(/Alcance: 4 cámaras \(Cámara 1–4\) y tubería en 3 tramos\./);
    const soloTuberia = camposDeElementos({ elementos: [{ nombre: 'Tubería', cantidad: 70, unidad: 'm' }] }, 'proyecto', null);
    expect(lineaAlcanceEvidencia(soloTuberia)).toMatch(/^Alcance: tubería en 3 tramos\. Evidencia:/);
  });
});

describe('lo que manda la IA se junta con lo que el texto dice en metros', () => {
  it('«Cable, 120» sin unidad son metros si el texto dice «120 m de cable»', () => {
    const c = camposDeElementos(
      { titulo: 'Tirar 120 m de cable en bodega', elementos: [{ nombre: 'Cable', cantidad: 120 }] },
      'tarea',
      'Cableado y canalización',
    );
    expect(c.filter((x) => /^Cable · tramo/.test(x.nombre))).toHaveLength(4);
    expect(c.some((x) => /^Cables? \(120\)$/.test(x.nombre))).toBe(false);
  });

  it('un recorrido dicho en el texto que la IA no listó no se pierde', () => {
    const c = camposDeElementos(
      { titulo: 'Instalar 2 cámaras', indicaciones: 'Llevar 40 metros de tubería.', elementos: [{ nombre: 'Cámara', cantidad: 2 }] },
      'proyecto',
      null,
    );
    expect(c.map((x) => x.nombre).slice(0, 4)).toEqual(['Tubería · tramo 1 (0 a 30 m)', 'Tubería · tramo 2 (30 a 40 m)', 'Cámara 1', 'Cámara 2']);
  });

  it('la IA puede medir en metros algo que no está en el catálogo', () => {
    const c = camposDeElementos({ elementos: [{ nombre: 'manguera corrugada', cantidad: 45, unidad: 'm' }] }, 'proyecto', null);
    expect(c.map((x) => x.nombre)).toEqual(['Manguera corrugada · tramo 1 (0 a 30 m)', 'Manguera corrugada · tramo 2 (30 a 45 m)', 'Pruebas y entrega']);
  });

  it('la cantidad pegada al final de la frase también cuenta', () => {
    expect(elementosDelTexto('Instalar 4 cámaras.')).toEqual([{ nombre: 'Cámara', cantidad: 4 }]);
  });
});

describe('trabajos fuera del catálogo: la IA dice qué foto los comprueba', () => {
  it('un trabajo que no es equipo lleva su propio campo con la nota que mandó la IA', () => {
    const c = camposDeElementos(
      {
        elementos: [
          { nombre: 'pintura de pared', cantidad: 1, nota: 'Antes: pared como está. · Durante: pintando. · Después: pared pintada y área limpia.' },
          { nombre: 'Escritorio', cantidad: 3, nota: 'Antes: lugar vacío. · Después: escritorio acomodado.' },
        ],
      },
      'tarea',
      'Instalación',
    );
    expect(c.map((x) => x.nombre)).toEqual(['Pintura de pared', 'Escritorio 1', 'Escritorio 2', 'Escritorio 3', 'Pruebas y entrega']);
    expect(c[0]!.notas).toBe('Antes: pared como está. · Durante: pintando. · Después: pared pintada y área limpia.');
    expect(c[2]!.notas).toBe('Antes: lugar vacío. · Después: escritorio acomodado.');
  });

  it('sin nota de la IA usa la genérica, y la nota se recorta a 500 caracteres', () => {
    const [sin] = camposDeElementos({ elementos: [{ nombre: 'Escritorio', cantidad: 1 }] }, 'tarea', 'Instalación');
    expect(sin!.notas).toMatch(/sitio y materiales sin intervenir/i);
    const [larga] = camposDeElementos({ elementos: [{ nombre: 'Escritorio', cantidad: 1, nota: 'x'.repeat(900) }] }, 'tarea', 'Instalación');
    expect(larga!.notas).toHaveLength(500);
  });

  it('un equipo del catálogo conserva la nota de la empresa aunque la IA mande otra', () => {
    const [cam] = camposDeElementos({ elementos: [{ nombre: 'Cámara', cantidad: 1, nota: 'cualquier cosa' }] }, 'proyecto', null);
    expect(cam!.notas).toMatch(/punto de montaje/i);
  });
});
