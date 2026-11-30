import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { FUNCIONES_PILOTO, posicionDe } from './funciones-piloto';
import { DECISIONES_PENDIENTES } from './decisiones-pendientes';

/**
 * El catálogo del Centro de control son TEXTOS sobre interruptores que leen otros archivos. Si alguien cambia un valor
 * de fábrica (o borra un interruptor) y no toca el catálogo, la pantalla diría algo falso: estas pruebas leen el código.
 */
const SRC = join(__dirname, '..', '..');

function fuentes(dir: string, salida: string[] = []): string[] {
  for (const nombre of readdirSync(dir)) {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) fuentes(ruta, salida);
    else if (nombre.endsWith('.ts') && !nombre.endsWith('.spec.ts') && !ruta.includes(join('common', 'control'))) salida.push(ruta);
  }
  return salida;
}

const CODIGO = fuentes(SRC).map((ruta) => ({ ruta, texto: readFileSync(ruta, 'utf8') }));

/** El nombre de la constante que guarda una clave literal: `export const CLAVE_X = 'piloto.x'` o `COMPUERTA: 'ia.compuerta.modo'`. */
function constantesDe(clave: string): string[] {
  const nombres = new Set<string>();
  const literal = clave.replace(/\./g, '\\.');
  for (const { texto } of CODIGO) {
    for (const m of texto.matchAll(new RegExp(`(?:const\\s+)?([A-Z][A-Z0-9_]*)\\s*[:=]\\s*'${literal}'`, 'g'))) nombres.add(m[1]!);
  }
  return [...nombres];
}

/** Los valores de fábrica con que el código lee esa clave: `leerModoPiloto(algo, CLAVE_X, 'observar')`. */
function deFabricaEnCodigo(clave: string): string[] {
  const valores = new Set<string>();
  const nombres = [...constantesDe(clave), `'${clave}'`];
  for (const { texto } of CODIGO) {
    for (const nombre of nombres) {
      const n = nombre.replace(/[.*+?^${}()|[\]\\']/g, '\\$&');
      for (const m of texto.matchAll(new RegExp(`leerModoPiloto\\([^,]+,\\s*(?:[A-Za-z_.]*\\.)?${n},\\s*'([a-z]+)'`, 'g'))) valores.add(m[1]!);
    }
  }
  return [...valores];
}

describe('catálogo de funciones del Centro de control', () => {
  it('no repite claves y cada una trae sus textos', () => {
    const claves = FUNCIONES_PILOTO.map((f) => f.clave);
    expect(new Set(claves).size).toBe(claves.length);
    for (const f of FUNCIONES_PILOTO) {
      expect(`${f.clave}: ${f.titulo.length > 3 && f.descripcion.length > 10}`).toBe(`${f.clave}: true`);
      expect(`${f.clave}: ${Boolean(f.alSubir || f.alBajar)}`).toBe(`${f.clave}: true`);
    }
  });

  it('cada clave existe en el código de la API (fuera de esta carpeta)', () => {
    const faltan = FUNCIONES_PILOTO.filter((f) => !CODIGO.some(({ texto }) => texto.includes(`'${f.clave}'`))).map((f) => f.clave);
    expect(faltan).toEqual([]);
  });

  it('el valor de fábrica de cada una es el mismo con que su dueño la lee', () => {
    const distintas: string[] = [];
    const sinLectura: string[] = [];
    for (const f of FUNCIONES_PILOTO) {
      const enCodigo = deFabricaEnCodigo(f.clave);
      if (!enCodigo.length) sinLectura.push(f.clave);
      else if (enCodigo.length !== 1 || enCodigo[0] !== f.deFabrica) distintas.push(`${f.clave}: catálogo ${f.deFabrica}, código ${enCodigo.join('|')}`);
    }
    expect(distintas).toEqual([]);
    // La compuerta de la IA lee su valor de fábrica de una constante (`MODO_IA_POR_OMISION`), no de un literal: se comprueba aparte.
    expect(sinLectura).toEqual(['ia.compuerta.modo']);
    const compuerta = CODIGO.find(({ ruta }) => ruta.endsWith(join('ai', 'claude', 'compuerta-ia.ts')))!.texto;
    expect(compuerta).toMatch(/MODO_IA_POR_OMISION: ModoIa = 'observar'/);
    expect(FUNCIONES_PILOTO.find((f) => f.clave === 'ia.compuerta.modo')!.deFabrica).toBe('observar');
  });

  it('todo interruptor de tres posiciones que lee el código está en el catálogo', () => {
    const leidas = new Set<string>();
    for (const { texto } of CODIGO) {
      for (const m of texto.matchAll(/'((?:piloto|pulso)\.[a-z_.]+|ia\.[a-z_]+\.modo)'/g)) leidas.add(m[1]!);
    }
    const catalogo = new Set(FUNCIONES_PILOTO.map((f) => f.clave));
    // Claves que no son un interruptor de tres posiciones: umbrales de la escalación y claves declaradas que nadie lee.
    const noSonFunciones = [...leidas].filter((c) => !catalogo.has(c) && deFabricaEnCodigo(c).length > 0);
    expect(noSonFunciones).toEqual([]);
  });
});

describe('posición en que corre una función', () => {
  const f = FUNCIONES_PILOTO.find((x) => x.clave === 'piloto.escalacion')!;

  it('sin fila corre en su valor de fábrica', () => {
    expect(posicionDe(f, undefined)).toEqual({ posicion: 'observar', conFila: false, ilegible: false });
    expect(posicionDe(f, null)).toEqual({ posicion: 'observar', conFila: false, ilegible: false });
  });

  it('con fila manda la fila, sin importar mayúsculas ni espacios', () => {
    expect(posicionDe(f, ' Activo ')).toEqual({ posicion: 'activo', conFila: true, ilegible: false });
    expect(posicionDe(f, 'apagado')).toEqual({ posicion: 'apagado', conFila: true, ilegible: false });
  });

  it('una fila que no se entiende vale apagado, y se dice', () => {
    expect(posicionDe(f, 'actvo')).toEqual({ posicion: 'apagado', conFila: true, ilegible: true });
    expect(posicionDe(f, '')).toEqual({ posicion: 'apagado', conFila: true, ilegible: true });
  });
});

describe('«pide tu sí»', () => {
  it('no repite claves, trae fecha válida y textos de persona', () => {
    const claves = DECISIONES_PENDIENTES.map((d) => d.clave);
    expect(new Set(claves).size).toBe(claves.length);
    for (const d of DECISIONES_PENDIENTES) {
      expect(`${d.clave}: ${/^\d{4}-\d{2}-\d{2}$/.test(d.desde) && !Number.isNaN(Date.parse(d.desde))}`).toBe(`${d.clave}: true`);
      expect(`${d.clave}: ${d.titulo.length > 8 && d.detalle.length > 20 && d.nota.length > 5}`).toBe(`${d.clave}: true`);
      // Nada de claves técnicas a la vista: son para dirección.
      expect(`${d.clave}: ${/piloto\.|reglas\.|system_settings|_/.test(d.titulo + d.detalle + d.nota)}`).toBe(`${d.clave}: false`);
    }
  });

  it('las referencias a documentos del repo existen', () => {
    const raiz = join(SRC, '..', '..', '..');
    for (const d of DECISIONES_PENDIENTES) {
      if (!d.referencia) continue;
      expect(`${d.referencia}: ${(() => { try { return statSync(join(raiz, d.referencia)).isFile(); } catch { return false; } })()}`).toBe(`${d.referencia}: true`);
    }
  });
});
