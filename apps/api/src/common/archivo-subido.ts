import * as fs from 'fs';
import * as path from 'path';
import { resolveUploadsRoot } from './uploads-path.js';

/**
 * De la dirección guardada en la base al archivo en disco. Las filas viejas traen la dirección completa
 * (`https://…/uploads/…`), las nuevas solo la ruta (`/uploads/…`, `/api/uploads/…` o `activities/…`), y según la época
 * el archivo quedó en una de varias carpetas.
 */
function relativaDe(url: string): string | null {
  let ruta = url.replace(/\\+/g, '/').replace(/[?#].*$/, '').trim();
  if (/^https?:\/\//i.test(ruta)) {
    try {
      ruta = new URL(ruta).pathname;
    } catch {
      return null;
    }
  }
  try {
    ruta = decodeURIComponent(ruta);
  } catch {
    // Un «%» suelto en el nombre: se busca tal cual.
  }
  ruta = ruta.replace(/^\/+/, '').replace(/^api\//i, '');
  const dentro = /^uploads\//i.test(ruta) ? ruta.replace(/^uploads\/+/i, '') : /^activities\//i.test(ruta) ? ruta : null;
  // La dirección sale de la base, pero nunca debe poder salirse de la carpeta de subidas.
  return dentro && !dentro.split('/').includes('..') ? dentro : null;
}

/** Dónde está el archivo, o `null` si no se encuentra. */
export function rutaDeArchivoSubido(url?: string | null): string | null {
  const dentro = url?.trim() ? relativaDe(url.trim()) : null;
  if (!dentro) return null;
  const cwd = process.cwd();
  const raices = [
    resolveUploadsRoot(),
    path.resolve(cwd, 'uploads'),
    path.resolve(cwd, '..', 'uploads'),
    path.resolve(cwd, '..', '..', 'uploads'),
    path.resolve(cwd, 'apps', 'api', 'uploads'),
  ];
  for (const raiz of new Set(raices)) {
    try {
      const candidato = path.join(raiz, dentro);
      if (fs.existsSync(candidato)) return candidato;
    } catch {
      // Carpeta que no se puede leer: se prueba la siguiente.
    }
  }
  return null;
}

/** `sharp` se carga al usarse: si su binario faltara, el resto de la API arranca igual. */
function cargarSharp(): any {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require('sharp');
  return mod?.default ?? mod;
}

/**
 * La foto en chico y derecha, lista para un PDF. Un reporte con cien fotos de teléfono pesaría cientos de megas; así
 * pesa unos cuantos. `null` si el archivo no es una imagen que se pueda leer.
 */
export async function miniaturaDe(ruta: string, lado = 640): Promise<Buffer | null> {
  try {
    const sharp = cargarSharp();
    return await sharp(ruta, { failOn: 'none' }).rotate().resize(lado, lado, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 70 }).toBuffer();
  } catch {
    return null;
  }
}
