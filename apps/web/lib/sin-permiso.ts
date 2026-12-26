/** ¿El error es «no tienes permiso»? Así la pantalla no ofrece un «Reintentar» inútil. */
export function esSinPermiso(e: unknown): boolean {
  const status = (e as { status?: unknown } | null)?.status;
  if (status === 403) return true;
  const raw = (e instanceof Error ? e.message : typeof e === "string" ? e : "").trim();
  if (!raw) return false;
  if (/^HTTP 403\b/.test(raw)) return true;
  try {
    const j = JSON.parse(raw) as { statusCode?: unknown };
    if (j?.statusCode === 403) return true;
  } catch {
    /* texto plano */
  }
  return /forbidden|no tienes permiso|no puede acceder/i.test(raw);
}

/**
 * Para las listas de un campo opcional: a quien su puesto no se la enseña le llega vacía, porque reintentar no la va a
 * traer. Cualquier otro fallo sigue siendo un fallo y se avisa.
 */
export function vaciaSinPermiso<T>(peticion: Promise<T[]>): Promise<T[]> {
  return peticion.catch((e: unknown) => {
    if (esSinPermiso(e)) return [];
    throw e;
  });
}
