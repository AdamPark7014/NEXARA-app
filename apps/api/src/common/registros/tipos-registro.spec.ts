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
});
