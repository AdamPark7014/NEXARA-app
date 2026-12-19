import { bloquesDelCuerpo } from '../../../documentos/documentos-reglas.js';
import {
  arranqueDe,
  cifrasDe,
  cuerpoDeResumen,
  entradaParaIA,
  fraseDeEquipos,
  fraseDeEquiposDetalle,
  fraseDeMateriales,
  fraseDeTipos,
  grupoDe,
  nombreArchivo,
  parrafoPorReglas,
  plural,
  sinGritos,
  type ActividadResumen,
  type Logros,
} from './resumen-trabajo.js';
import { metrosDe } from './nexi-acciones.service.js';
import { destinosEfectivos, nombreBonito } from './nexi-acciones.service.js';

const AHORA = new Date('2026-12-19T20:00:00Z');
const fila = (x: Partial<ActividadResumen>): ActividadResumen => ({
  anNumber: 'AN-0001',
  titulo: 'Revisar cámaras',
  estatus: 'EN_PROCESO',
  responsable: 'Raúl Pérez',
  fechaAsignacion: new Date('2026-12-01T16:00:00Z'),
  fechaFinalizacion: null,
  limite: null,
  proyecto: 'IPADE Santa Fe',
  sitio: null,
  ...x,
});

describe('Nexi: cuerpo del informe', () => {
  const filas = [
    fila({ anNumber: 'AN-0010', estatus: 'FINALIZADA', fechaFinalizacion: new Date('2026-12-05T18:00:00Z') }),
    fila({ anNumber: 'AN-0011', estatus: 'EN_VALIDACION', responsable: 'Ana Ruiz' }),
    fila({ anNumber: 'AN-0012', estatus: 'PENDIENTE', limite: new Date('2026-12-10T18:00:00Z') }),
    fila({ anNumber: 'AN-0013', estatus: 'CANCELADA' }),
  ];

  it('agrupa por estatus y cuenta vencidas', () => {
    expect(grupoDe('FINALIZADA')).toBe('terminadas');
    expect(grupoDe('EN_VALIDACION')).toBe('revision');
    expect(grupoDe('CANCELADA')).toBe('canceladas');
    expect(grupoDe('ASIGNADA')).toBe('curso');
    const c = cifrasDe(filas, AHORA);
    expect(c).toMatchObject({ total: 4, terminadas: 1, revision: 1, curso: 1, canceladas: 1, vencidas: 1 });
    expect(c.personas).toEqual(['Raúl Pérez', 'Ana Ruiz']);
  });

  const logros: Logros = {
    equipos: [
      { familia: 'camaras', nombre: 'Cámara domo', cantidad: 12, metros: 0 },
      { familia: 'camaras', nombre: 'Cámara bala', cantidad: 5, metros: 0 },
      { familia: 'red', nombre: 'Switch PoE', cantidad: 2, metros: 0 },
      { familia: 'cableado', nombre: 'Tubería', cantidad: 4, metros: 300 },
    ],
    materiales: [
      { nombre: 'Cable UTP Cat6', cantidad: 2, unidad: 'Bobina' },
      { nombre: 'Conector RJ45', cantidad: 40, unidad: 'PZA' },
    ],
  };

  it('cuenta lo hecho como persona: equipos, metros, material y tipos', () => {
    expect(fraseDeEquipos(logros)).toBe('instalamos 17 cámaras y 2 equipos de red, y tendimos 300 metros de tubería');
    expect(fraseDeEquipos({ equipos: [], materiales: [] })).toBe('');
    expect(fraseDeMateriales(logros)).toBe('Del almacén salieron 40 piezas de conector RJ45 y 2 bobinas de cable UTP Cat6.');
    expect(fraseDeEquiposDetalle(logros)).toBe('quedaron 12 cámaras domo, 5 cámaras bala y 2 switches PoE, con 300 metros de tubería');
    expect(fraseDeTipos([fila({ tipo: 'Pruebas y puesta en marcha' })])).toBe('1 trabajo de pruebas y puesta en marcha');
    expect(plural('NVR', 2)).toBe('NVR');
    expect(fraseDeTipos([fila({ tipo: 'Instalación' }), fila({ tipo: 'Instalación' }), fila({ tipo: 'Preventivo' })])).toBe('2 instalaciones y 1 preventivo');
    expect(fraseDeTipos([fila({}), fila({})])).toBe('');
    expect(plural('Levantamiento', 3)).toBe('levantamientos');
    expect(plural('Cámara domo', 2)).toBe('cámaras domo');
    expect(arranqueDe('últimos 30 días')).toBe('En los últimos 30 días');
    expect(arranqueDe('este mes')).toBe('Este mes');
    expect(arranqueDe('todo el historial')).toBe('Desde que hay registro');
    expect(metrosDe([{ metros: 120 }, { metros: '80' }, { ruta: 'x' }])).toBe(200);
    expect(metrosDe(null)).toBe(0);
    expect(sinGritos('ELABORACION DE PLANEACION PARA CCTV DE IPADE')).toBe('Elaboracion de planeacion para CCTV de IPADE');
    expect(sinGritos('Junta IPADE')).toBe('Junta IPADE');
  });

  it('el párrafo por reglas se lee como relato y no inventa nada', () => {
    const p = parrafoPorReglas('IPADE', 'últimos 30 días', cifrasDe(filas, AHORA), logros);
    expect(p).toBe(
      'En los últimos 30 días en IPADE instalamos 17 cámaras y 2 equipos de red, y tendimos 300 metros de tubería. En total cerramos 2 trabajos; uno espera la revisión de evidencias. Queda 1 en marcha, uno ya pasó su fecha límite.',
    );
    expect(parrafoPorReglas('IPADE', 'este mes', cifrasDe(filas, AHORA))).toBe(
      'Este mes en IPADE sacamos adelante 2 trabajos; uno espera la revisión de evidencias. Queda 1 en marcha, uno ya pasó su fecha límite.',
    );
  });

  it('sale en el formato de Documentos, en prosa, con los folios al final y la nota de permisos', () => {
    const cuerpo = cuerpoDeResumen({ tema: 'IPADE', periodo: 'este mes', filas, parrafo: 'Párrafo.', logros, pedidoPor: 'Adam', ahora: AHORA });
    const bloques = bloquesDelCuerpo(cuerpo);
    const titulos = bloques.filter((b) => b.tipo === 'titulo').map((b) => b.texto);
    expect(titulos).toEqual(['En pocas palabras', 'Lo que hicimos', 'Lo que sigue', 'Quién lo hizo', 'Folios para consulta', 'Nota']);
    expect(cuerpo).toContain('Cerramos 2 trabajos.');
    expect(cuerpo).toContain('En sitio quedaron 12 cámaras domo');
    expect(cuerpo).toContain('Ojo: «Revisar cámaras» tenía como límite el 10 de diciembre y sigue abierto.');
    expect(cuerpo).toContain('Se canceló 1 trabajo.');
    expect(cuerpo).toContain('Participaron Raúl Pérez (3) y Ana Ruiz (1).');
    expect(cuerpo).toContain('- AN-0010 · Revisar cámaras — terminada, Raúl Pérez');
    expect(cuerpo).toContain('a pedido de Adam, con lo que su perfil permite ver');
    // Los folios solo van en el anexo: el relato no es una lista de AN.
    const relato = cuerpo.slice(0, cuerpo.indexOf('## Folios'));
    expect(relato).not.toMatch(/AN-\d/);
  });

  it('a la IA solo le llegan cifras, equipos y títulos: sin nombres', () => {
    const e = entradaParaIA('IPADE', 'este mes', filas, AHORA, logros);
    expect(e).not.toContain('Raúl');
    expect(e).toContain('Cerrados 2');
    expect(e).toContain('instalamos 17 cámaras');
  });

  it('nombre bonito, archivo y destinos', () => {
    expect(nombreBonito('ipade', filas)).toBe('IPADE Santa Fe');
    expect(nombreBonito('obra norte', [fila({ proyecto: null })])).toBe('Obra Norte');
    expect(nombreArchivo('IPADE Santa Fé', AHORA)).toBe('Informe-IPADE-Santa-Fe-2026-12-19.pdf');
    expect(destinosEfectivos([{ tipo: 'aqui' }], { modo: 'privado', canalId: null })).toEqual([{ tipo: 'privado' }]);
    expect(destinosEfectivos([{ tipo: 'aqui' }], { modo: 'grupo', canalId: 9 })).toEqual([{ tipo: 'aqui' }]);
  });
});
