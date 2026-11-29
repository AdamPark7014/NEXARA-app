import { readFileSync } from 'fs';
import { join } from 'path';
import { CLAVES_TIPO, TIPOS_REGISTRO } from './tipos-registro';

/** Los campos escalares de cada modelo, leídos del esquema de verdad. */
function camposDelEsquema(): Map<string, Set<string>> {
  const esquema = readFileSync(join(__dirname, '..', '..', '..', 'prisma', 'schema.prisma'), 'utf8').replace(/\r\n/g, '\n');
  const mapa = new Map<string, Set<string>>();
  for (const m of esquema.matchAll(/^model (\w+) \{(.*?)^\}/gms)) {
    const campos = new Set<string>();
    for (const linea of m[2]!.split('\n')) {
      const c = /^\s+([a-zA-Z_]\w*)\s+\w/.exec(linea);
      if (c) campos.add(c[1]!);
    }
    mapa.set(m[1]!, campos);
  }
  return mapa;
}

describe('catálogo de tipos de registro contra el esquema', () => {
  const esquema = camposDelEsquema();

  it('cada clave es un modelo que existe', () => {
    for (const clave of CLAVES_TIPO) expect(`${clave}: ${esquema.has(clave)}`).toBe(`${clave}: true`);
  });

  it('cada campo seguido y cada folio existen en su modelo (un campo inventado nunca registraría nada)', () => {
    for (const clave of CLAVES_TIPO) {
      const t = TIPOS_REGISTRO[clave];
      const campos = esquema.get(clave)!;
      const inventados = [...t.camposSeguidos, ...(t.campoFolio ? [t.campoFolio] : [])].filter((c) => !campos.has(c));
      expect(`${clave}: ${inventados.join(', ')}`).toBe(`${clave}: `);
    }
  });

  it('cada campo seguido tiene su etiqueta en español, y no sobra ninguna', () => {
    for (const clave of CLAVES_TIPO) {
      const t = TIPOS_REGISTRO[clave];
      const sinEtiqueta = t.camposSeguidos.filter((c) => !t.campos[c]?.etiqueta?.trim());
      expect(`${clave}: ${sinEtiqueta.join(', ')}`).toBe(`${clave}: `);
      const sobran = Object.keys(t.campos).filter((c) => !t.camposSeguidos.includes(c));
      expect(`${clave}: ${sobran.join(', ')}`).toBe(`${clave}: `);
    }
  });

  it('cada campo declara artículo y clase de valor conocidos, y el tipo su género', () => {
    const articulos = ['el', 'la', 'los', 'las'];
    const clases = ['texto', 'numero', 'booleano', 'estado', 'opcion', 'instante', 'dia', 'minutos', 'dinero', 'persona', 'proyecto', 'cliente', 'clienteVentas', 'departamento'];
    for (const clave of CLAVES_TIPO) {
      const t = TIPOS_REGISTRO[clave];
      expect(['f', 'm']).toContain(t.genero);
      for (const [campo, def] of Object.entries(t.campos)) {
        expect(`${clave}.${campo}: ${articulos.includes(def.articulo)}`).toBe(`${clave}.${campo}: true`);
        expect(`${clave}.${campo}: ${clases.includes(def.clase)}`).toBe(`${clave}.${campo}: true`);
      }
    }
  });

  it('los campos de dinero están marcados como tales: sin eso quien no ve montos los vería', () => {
    const dinero = (clave: keyof typeof TIPOS_REGISTRO) =>
      Object.entries(TIPOS_REGISTRO[clave].campos).filter(([, d]) => d.clase === 'dinero').map(([c]) => c).sort();
    expect(dinero('Cotizacion')).toEqual(['subtotal', 'total']);
    expect(dinero('OperationalProject')).toEqual(['budgetAmount']);
    expect(dinero('Viatico')).toEqual(['montoAprobado', 'montoComprobado', 'montoSolicitado']);
    expect(dinero('Expense')).toEqual(['montoSolicitado']);
    expect(dinero('EmployeePayment')).toEqual(['amount']);
  });

  it('las etiquetas pedidas por el Historial', () => {
    const a = TIPOS_REGISTRO.Activity.campos;
    expect(a['estatus']!.etiqueta).toBe('Estado');
    expect(a['responsableId']!.etiqueta).toBe('La lleva');
    expect(a['fechaMaxima']!.etiqueta).toBe('Entrega');
    expect(a['fechaEntregaEsperada']!.etiqueta).toBe('Entrega');
    expect(a['periodoInicio']!.etiqueta).toBe('Día');
    expect(a['periodoFin']!.etiqueta).toBe('Día');
    expect(a['tiempoEstimadoMin']!.etiqueta).toBe('Tiempo');
    expect(a['complejidad']!.etiqueta).toBe('Complejidad');
    expect(a['prioridad']!.etiqueta).toBe('Prioridad');
    expect(a['titulo']!.etiqueta).toBe('Título');
    expect(a['projectId']!.etiqueta).toBe('Proyecto');
    expect(a['clientId']!.etiqueta).toBe('Cliente');
    expect(TIPOS_REGISTRO.Cotizacion.campos['total']!.etiqueta).toBe('Total');
    expect(TIPOS_REGISTRO.Cotizacion.campos['validUntil']!.etiqueta).toBe('Vigencia');
  });
});
