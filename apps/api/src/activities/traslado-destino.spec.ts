import { esTraslado, proponerDestinoDeTraslado, type CandidatoDeTraslado } from './traslado-destino.js';

/**
 * Adam (16-12-2026): «el tema de traslado sí déjalo en operativo, pero que sí tengan que ponerle de dónde, o sea,
 * de qué proyecto es o de qué servicio… que le pongan el título traslado, Tlaxcala, y que en automático la IA
 * detecte qué cliente es y puedan cambiarlo si está mal».
 */
const PROYECTOS: CandidatoDeTraslado[] = [
  { proyectoId: 11, titulo: 'Videovigilancia planta Tlaxcala', clienteId: 4, cliente: 'Ánfora Industrial', lugares: ['Tlaxcala'] },
  { proyectoId: 12, titulo: 'Migración Centro de monitoreo', clienteId: 7, cliente: 'IPADE', lugares: ['Ciudad de México'] },
  { proyectoId: 13, titulo: 'Renovación CCTV', clienteId: 7, cliente: 'IPADE', lugares: [] },
  { proyectoId: 14, titulo: 'Control de acceso bodega', clienteId: 9, cliente: 'Bodegas VDM', lugares: ['San Martín Texmelucan'] },
];

describe('esTraslado', () => {
  it('reconoce el traslado por la palabra, con o sin acento ni mayúsculas', () => {
    expect(esTraslado('Traslado Tlaxcala')).toBe(true);
    expect(esTraslado('TRASLADO a IPADE')).toBe(true);
    expect(esTraslado('Ida y traslados de material')).toBe(true);
    expect(esTraslado('trasládo a bodega')).toBe(true);
  });

  it('no confunde otras actividades', () => {
    expect(esTraslado('Instalación de cámaras en Tlaxcala')).toBe(false);
    expect(esTraslado('')).toBe(false);
    expect(esTraslado(null)).toBe(false);
  });
});

describe('proponerDestinoDeTraslado', () => {
  it('«Traslado Tlaxcala» cae en el proyecto de Tlaxcala y dice por qué', () => {
    expect(proponerDestinoDeTraslado('Traslado Tlaxcala', PROYECTOS)).toEqual({
      proyectoId: 11,
      clienteId: 4,
      cliente: 'Ánfora Industrial',
      porque: 'Tlaxcala',
      texto: 'Proyecto «Videovigilancia planta Tlaxcala» de Ánfora Industrial (por «Tlaxcala»)',
    });
  });

  it('el nombre del cliente cuenta igual, sin acentos ni mayúsculas', () => {
    expect(proponerDestinoDeTraslado('traslado anfora', PROYECTOS)).toMatchObject({ proyectoId: 11, clienteId: 4 });
    expect(proponerDestinoDeTraslado('Traslado a Bodegas VDM', PROYECTOS)).toMatchObject({ proyectoId: 14, clienteId: 9 });
  });

  it('cuando el cliente tiene varios proyectos abiertos, gana el que mejor coincide', () => {
    expect(proponerDestinoDeTraslado('Traslado IPADE monitoreo', PROYECTOS)).toMatchObject({ proyectoId: 12, clienteId: 7 });
  });

  it('si el cliente coincide pero no se sabe cuál de sus proyectos, propone el cliente sin proyecto', () => {
    expect(proponerDestinoDeTraslado('Traslado IPADE', PROYECTOS)).toEqual({
      proyectoId: null,
      clienteId: 7,
      cliente: 'IPADE',
      porque: 'IPADE',
      texto: 'Cliente IPADE (por «IPADE»): elige cuál de sus proyectos',
    });
  });

  it('si coinciden dos clientes por igual, no adivina', () => {
    const empatados: CandidatoDeTraslado[] = [
      { proyectoId: 1, titulo: 'Cámaras Puebla centro', clienteId: 1, cliente: 'Colegio A', lugares: [] },
      { proyectoId: 2, titulo: 'Red Puebla norte', clienteId: 2, cliente: 'Hotel B', lugares: [] },
    ];
    expect(proponerDestinoDeTraslado('Traslado Puebla', empatados)).toBeNull();
  });

  it('las palabras de relleno y las muy cortas no cuentan', () => {
    expect(proponerDestinoDeTraslado('Traslado de ida a la planta', PROYECTOS)).toBeNull();
    expect(proponerDestinoDeTraslado('Traslado', PROYECTOS)).toBeNull();
    expect(proponerDestinoDeTraslado('Traslado Tlaxcala', [])).toBeNull();
  });

  it('si el título no alcanza, usa el cliente que nombran las indicaciones; un lugar suelto no liga', () => {
    expect(proponerDestinoDeTraslado('Traslado para capacitación', PROYECTOS, 'ir con Bodegas VDM a ver el sistema')).toMatchObject({ proyectoId: 14, clienteId: 9 });
    expect(proponerDestinoDeTraslado('Traslado para capacitación', PROYECTOS, 'curso en Tlaxcala')).toBeNull();
    expect(proponerDestinoDeTraslado('Traslado para capacitación', PROYECTOS, 'curso en IPADE')).toMatchObject({ proyectoId: null, clienteId: 7 });
    expect(proponerDestinoDeTraslado('Traslado Tlaxcala', PROYECTOS, 'pasar antes a IPADE')).toMatchObject({ proyectoId: 11 });
  });
});
