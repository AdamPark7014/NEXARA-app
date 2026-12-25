import { ForbiddenException } from '@nestjs/common';
import { partesDelRol } from '../../common/rbac/partes-del-perfil.js';
import { IaNoDisponibleException } from '../claude/compuerta-ia.js';
import { armarPerfil, enLista, esquemaPerfil, perfilPorRegla, peticionPerfil, type OpcionesDePerfil } from './perfil-propuesto.js';
import { PerfilPropuestoService } from './perfil-propuesto.service.js';

const OPCIONES: OpcionesDePerfil = {
  tipos: [
    { roleKey: 'arquitecto', etiqueta: 'Arquitecto (encargado de obra)' },
    { roleKey: 'ing_campo', etiqueta: 'Instalador' },
    { roleKey: 'ing_soporte', etiqueta: 'Soporte' },
    { roleKey: 'contabilidad', etiqueta: 'Contador(a) General' },
    { roleKey: 'administrativo', etiqueta: 'Administrativo' },
    { roleKey: 'coord_ventas', etiqueta: 'Coordinador de ventas' },
    { roleKey: 'vendedor', etiqueta: 'Vendedor' },
  ],
  departamentos: [{ id: 30, nombre: 'Proyectos' }],
  jefes: [{ id: 3, nombre: 'David Prueba' }],
};
const todas = (rol: string) => partesDelRol(rol).map((p) => p.id);

describe('perfilPorRegla: las frases de Adam, sin IA', () => {
  it('«necesito un arquitecto, genérame su perfil»', () => {
    const p = perfilPorRegla('Necesito un arquitecto, genérame su perfil', OPCIONES);
    expect(p).toMatchObject({ origen: 'regla', roleKey: 'arquitecto', puesto: 'Arquitecto', ocultas: [], avisos: [], nombre: null, email: null });
    expect(p.resumen).toBe('Ve todo lo de Arquitecto (encargado de obra).');
  });

  it.each([
    'Que vea todo lo que tiene un rol de arquitecto menos diseño de cámaras',
    'necesito un arquitecto pero no quiero que vea, no sé, el diseño de cámaras',
    'Arquitecto sin videovigilancia',
    'un arquitecto, excepto cámaras',
  ])('«%s» quita solo Diseños de cámaras', (texto) => {
    const p = perfilPorRegla(texto, OPCIONES);
    expect(p).toMatchObject({ roleKey: 'arquitecto', ocultas: ['erp-videovigilancia'] });
    expect(p.resumen).toContain('menos Diseños de cámaras');
  });

  it('varias a la vez', () => {
    expect(perfilPorRegla('Un instalador que no vea vehículos, viáticos ni desempeño', OPCIONES).ocultas).toEqual(['erp-vehiculos', 'viatics-admin', 'kpis-equipo']);
  });

  it('«que solo vea proyectos y documentos» quita lo demás', () => {
    const p = perfilPorRegla('Un arquitecto que solo vea proyectos y documentos', OPCIONES);
    expect(p.ocultas).toEqual(todas('arquitecto').filter((id) => !['erp-proyectos', 'erp-documentos'].includes(id)));
    expect(p.resumen).toBe(`Ve 2 de las ${todas('arquitecto').length} partes de Arquitecto (encargado de obra).`);
  });

  it('una segunda frase corrige lo que ya estaba', () => {
    const actual = { roleKey: 'arquitecto', puesto: 'Arquitecto', departmentId: 30, managerId: 3, ocultas: ['erp-videovigilancia'] };
    expect(perfilPorRegla('que tampoco vea costos', OPCIONES, actual).ocultas).toEqual(['erp-videovigilancia', 'erp-costos']);
    const igual = perfilPorRegla('que no vea lo de siempre', OPCIONES, actual);
    expect(igual.ocultas).toEqual(['erp-videovigilancia']);
    expect(igual.avisos.join()).toContain('No quedó claro qué cambiar');
    expect(perfilPorRegla('tampoco quiero que no vea costos', OPCIONES, actual)).toMatchObject({ roleKey: 'arquitecto', departmentId: 30, managerId: 3, ocultas: ['erp-videovigilancia', 'erp-costos'] });
    expect(perfilPorRegla('mejor sí que vea cámaras', OPCIONES, actual).ocultas).toEqual([]);
    expect(perfilPorRegla('mejor un vendedor', OPCIONES, actual)).toMatchObject({ roleKey: 'vendedor', puesto: 'Vendedor', ocultas: [] });
  });

  it('el puesto más largo gana: «coordinadora de ventas» no es vendedora ni soporte', () => {
    expect(perfilPorRegla('Ocupo una coordinadora de ventas', OPCIONES)).toMatchObject({ roleKey: 'coord_ventas', puesto: 'Coordinadora de ventas' });
  });

  it('sin puesto reconocible no inventa: pide que lo digan', () => {
    expect(perfilPorRegla('necesito a alguien que ayude', OPCIONES)).toMatchObject({ roleKey: null, ocultas: [], resumen: expect.stringContaining('No quedó claro') });
  });

  it('lo de todo el personal se queda y se avisa', () => {
    const p = perfilPorRegla('un instalador sin chat', OPCIONES);
    expect(p.ocultas).toEqual([]);
    expect(p.avisos).toEqual(['Chat se queda: lo usa todo el personal.']);
  });
});

describe('armarPerfil: lo que dice la IA se revisa', () => {
  it('un puesto que quien pide no puede dar de alta no pasa', () => {
    expect(armarPerfil({ roleKey: 'ceo', puesto: 'Director' }, OPCIONES, 'ia').roleKey).toBeNull();
  });

  it('área, jefe, correo y teléfono que no existen o no valen quedan vacíos', () => {
    expect(armarPerfil({ roleKey: 'arquitecto', areaId: 99, jefeId: 3, correo: 'ana arroba', telefono: '123' }, OPCIONES, 'ia')).toMatchObject({ departmentId: null, managerId: 3, email: null, telefono: null });
    expect(armarPerfil({ roleKey: 'arquitecto', correo: ' Ana@Ejemplo.com ', telefono: '55 1234 5678' }, OPCIONES, 'ia')).toMatchObject({ email: 'ana@ejemplo.com', telefono: '5512345678' });
  });

  it('nunca agrega: lo que el puesto no trae se avisa', () => {
    const p = armarPerfil({ roleKey: 'ing_campo', quitar: ['erp-contabilidad'], soloVer: [], noSePuede: ['Ver precios.'], rolParecido: true }, OPCIONES, 'ia');
    expect(p.ocultas).toEqual([]);
    expect(p.avisos).toEqual([
      'No hay un tipo con ese nombre: se eligió «Instalador», el más parecido.',
      'Contabilidad ya no viene en este perfil.',
      'Esto no se ajusta desde aquí: Ver precios.',
    ]);
  });

  it('una respuesta vacía no truena', () => {
    expect(armarPerfil(null, OPCIONES, 'ia').roleKey).toBeNull();
  });

  it('las listas se leen bien en español', () => {
    expect(enLista(['Costos', 'Incidencias y sanciones'])).toBe('Costos e Incidencias y sanciones');
    expect(enLista(['Costos', 'Ventas', 'Almacén'])).toBe('Costos, Ventas y Almacén');
  });
});

describe('petición a la IA', () => {
  it('solo ofrece los puestos permitidos y manda el pedido aparte de las reglas', () => {
    const p = peticionPerfil('un arquitecto', OPCIONES, { roleKey: 'arquitecto', ocultas: ['erp-costos'] });
    expect((esquemaPerfil(OPCIONES) as any).properties.roleKey.enum).toEqual([...OPCIONES.tipos.map((t) => t.roleKey), 'ninguno']);
    expect(p.usuario).toContain('Pedido: un arquitecto');
    expect(p.usuario).toContain('"quitar":["erp-costos"]');
    expect(p.sistema.join()).not.toContain('un arquitecto\n');
  });
});

describe('PerfilPropuestoService', () => {
  const crear = (contexto: object, claude: object) => new PerfilPropuestoService(claude as never, { contexto: jest.fn(async () => contexto) } as never);
  const completo = { ...OPCIONES, puede: true, formulario: 'completo' };

  it('solo dirección y Recursos Humanos', async () => {
    const json = jest.fn();
    const s = crear({ ...completo, formulario: 'basico' }, { disponible: () => true, json });
    await expect(s.proponer({ id: 2 }, 7, { texto: 'un arquitecto' })).rejects.toBeInstanceOf(ForbiddenException);
    expect(json).not.toHaveBeenCalled();
  });

  it('sin IA o con la IA caída contesta la regla', async () => {
    const texto = 'un arquitecto sin cámaras';
    await expect(crear(completo, { disponible: () => false }).proponer({ id: 1 }, 7, { texto })).resolves.toMatchObject({ origen: 'regla', ocultas: ['erp-videovigilancia'] });
    for (const error of [new IaNoDisponibleException('sin_saldo' as never), new Error('red')]) {
      const s = crear(completo, { disponible: () => true, json: async () => { throw error; } });
      await expect(s.proponer({ id: 1 }, 7, { texto })).resolves.toMatchObject({ origen: 'regla', roleKey: 'arquitecto' });
    }
  });

  it('con IA usa su respuesta ya revisada', async () => {
    const s = crear(completo, { disponible: () => true, json: async () => ({ datos: { roleKey: 'arquitecto', puesto: 'Arquitecta', quitar: ['erp-videovigilancia', 'x'] } }) });
    await expect(s.proponer({ id: 1 }, 7, { texto: 'una arquitecta' })).resolves.toMatchObject({ origen: 'ia', puesto: 'Arquitecta', ocultas: ['erp-videovigilancia'] });
  });
});
