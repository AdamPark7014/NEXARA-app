import { ForbiddenException } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  EXCEPCIONES_BORRADO,
  SOLO_NIVEL_ALTO,
  assertBorradoDefinitivo,
  puedeBorrarDefinitivo,
} from './borrado-definitivo';

const SRC = path.resolve(__dirname, '..');

function controladores(dir: string): string[] {
  const salida: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) salida.push(...controladores(p));
    else if (e.name.endsWith('.controller.ts')) salida.push(p);
  }
  return salida;
}

/** Cada `@Delete('ruta')` de la API como `archivo:ruta`, con las líneas de su método. */
function rutasDelete(): Array<{ clave: string; cuerpo: string }> {
  const salida: Array<{ clave: string; cuerpo: string }> = [];
  for (const archivo of controladores(SRC)) {
    const rel = path.relative(SRC, archivo).split(path.sep).join('/');
    const lineas = fs.readFileSync(archivo, 'utf8').split(/\r?\n/);
    lineas.forEach((l, i) => {
      const m = l.trim().match(/^@Delete\((?:'([^']*)')?\)$/);
      if (!m) return;
      salida.push({ clave: `${rel}:${m[1] ?? ''}`, cuerpo: lineas.slice(i, i + 25).join('\n') });
    });
  }
  return salida;
}

describe('borrado definitivo: solo nivel alto', () => {
  it('Christian, Getzemani y Adam borran; Iván, la cuenta de pruebas y los demás no', () => {
    expect(puedeBorrarDefinitivo({ email: 'gerencia@nexara.com.mx' })).toBe(true);
    expect(puedeBorrarDefinitivo({ email: ' Getzemani.DelValle@nexara.com.mx ' })).toBe(true);
    expect(puedeBorrarDefinitivo({ email: 'developer@nexara.com.mx' })).toBe(true);
    expect(puedeBorrarDefinitivo({ id: 1 })).toBe(true);
    expect(puedeBorrarDefinitivo({ id: 7, email: 'administracion.ventas@nexara.com.mx' })).toBe(false);
    expect(puedeBorrarDefinitivo({ id: 9, email: 'claudia.bernal@nexara.com.mx' })).toBe(false);
    expect(puedeBorrarDefinitivo({ id: 5, email: 'lizeth.antonio@nexara.com.mx' })).toBe(false);
    expect(puedeBorrarDefinitivo(null)).toBe(false);
    expect(() => assertBorradoDefinitivo({ id: 7, email: 'administracion.ventas@nexara.com.mx' }, 'artículos')).toThrow(
      ForbiddenException,
    );
    expect(() => assertBorradoDefinitivo({ email: 'getzemani.delvalle@nexara.com.mx' })).not.toThrow();
  });

  it('todo @Delete de la API está clasificado en la lista única', () => {
    const sinClasificar = rutasDelete()
      .map((r) => r.clave)
      .filter((c) => !(c in SOLO_NIVEL_ALTO) && !(c in EXCEPCIONES_BORRADO));
    expect(sinClasificar).toEqual([]);
  });

  it('ninguna ruta está en las dos listas y ninguna clave sobra', () => {
    const existentes = new Set(rutasDelete().map((r) => r.clave));
    expect(Object.keys(SOLO_NIVEL_ALTO).filter((c) => c in EXCEPCIONES_BORRADO)).toEqual([]);
    expect(Object.keys(EXCEPCIONES_BORRADO).filter((c) => !existentes.has(c))).toEqual([]);
    expect(Object.keys(SOLO_NIVEL_ALTO).filter((c) => !existentes.has(c))).toEqual([]);
  });

  it('cada ruta de nivel alto exige assertBorradoDefinitivo en su método', () => {
    const sinGuardia = rutasDelete()
      .filter((r) => r.clave in SOLO_NIVEL_ALTO)
      .filter((r) => !/assertBorradoDefinitivo\(/.test(r.cuerpo))
      .map((r) => r.clave);
    expect(sinGuardia).toEqual([]);
  });

  it('el alias POST :id/delete de proyectos también lo exige', () => {
    const txt = fs.readFileSync(path.join(SRC, 'projects/projects.controller.ts'), 'utf8');
    const i = txt.indexOf("@Post(':id/delete')");
    expect(i).toBeGreaterThan(0);
    expect(txt.slice(i, i + 500)).toMatch(/assertBorradoDefinitivo\(/);
  });
});
