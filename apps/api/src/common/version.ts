/**
 * Qué versión corre este proceso.
 *
 * La imagen no trae `.git`, así que el commit entra al construirla (`GIT_SHA` y `BUILD_TIME`, puestos por
 * `deploy/update.sh` y `deploy/docker/Dockerfile.api`). Sin esto no se podía saber qué commit estaba en producción
 * ni atribuir una falla a una actualización.
 *
 * Ojo al leerlo: es el commit con que se construyó ESTA imagen. Un despliegue que solo reconstruye la web no cambia
 * la versión de la API, y es lo correcto.
 */

export type VersionActual = {
  /** Commit completo, `desarrollo` si no hay variable (equipo local) o `desconocido` si la variable no es un commit. */
  sha: string;
  /** Lo que se puede enseñar en público: los primeros 8 caracteres. */
  corto: string;
  /** Hora de construcción de la imagen (ISO en UTC) o null si no se conoce. */
  construidoAt: string | null;
  /** Hora en que arrancó este proceso. */
  arranqueAt: string;
};

const FORMA_DE_COMMIT = /^[0-9a-f]{7,40}(-sucio)?$/;
const FORMA_DE_FECHA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

const ARRANQUE_AT = new Date().toISOString();

export function versionActual(env: NodeJS.ProcessEnv = process.env): VersionActual {
  const crudo = (env.GIT_SHA ?? '').trim();
  let sha: string;
  if (!crudo) sha = 'desarrollo';
  else if (crudo === 'desconocido') sha = 'desconocido';
  else sha = FORMA_DE_COMMIT.test(crudo) ? crudo : 'desconocido';

  const esCommit = FORMA_DE_COMMIT.test(sha);
  const corto = esCommit ? sha.slice(0, 8) + (sha.endsWith('-sucio') && sha.length > 14 ? '-sucio' : '') : sha;

  const fecha = (env.BUILD_TIME ?? '').trim();
  const construidoAt = FORMA_DE_FECHA.test(fecha) ? fecha : null;

  return { sha, corto, construidoAt, arranqueAt: ARRANQUE_AT };
}
