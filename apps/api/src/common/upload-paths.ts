import * as fs from 'fs';
import * as path from 'path';

/**
 * Calcula la ruta raíz del proyecto basándose en __dirname
 * Funciona tanto en desarrollo como en producción
 */
export function resolveProjectRoot(dirname: string): string {
  const segments = dirname.split(path.sep);
  const appsIndex = segments.lastIndexOf('apps');
  if (appsIndex > 0) {
    const root = segments.slice(0, appsIndex).join(path.sep) || path.sep;
    return root;
  }
  return path.resolve(dirname, '../../..');
}

/** Donde se guarda es donde `/uploads` lee (`main.ts`): `UPLOADS_ROOT` si está, y si no la carpeta del repo. */
function carpetaDeArchivos(dirname: string, subcarpeta: string): string {
  const raiz = process.env.UPLOADS_ROOT?.trim() || path.join(resolveProjectRoot(dirname), 'uploads');
  return path.join(raiz, subcarpeta);
}

/**
 * Calcula la ruta dinámica para guardar avatares de usuarios
 */
export function getUsersUploadDir(dirname: string): string {
  return carpetaDeArchivos(dirname, 'users');
}

/**
 * Calcula la ruta dinámica para guardar documentos de usuarios
 */
export function getUserDocsUploadDir(dirname: string): string {
  return carpetaDeArchivos(dirname, 'user-docs');
}

/**
 * Calcula la ruta dinámica para guardar documentos de clientes
 */
export function getClientDocsUploadDir(dirname: string): string {
  return carpetaDeArchivos(dirname, 'clients');
}

export function getCvsUploadDir(dirname: string): string {
  return carpetaDeArchivos(dirname, 'cvs');
}

export function getUploadSubdir(dirname: string, subdir: string): string {
  const dir = carpetaDeArchivos(dirname, subdir);

  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  return dir;
}
