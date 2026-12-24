import { MODULES, getModuleUrl, type ModuleEntry, type ModuleId } from "@/lib/access-matrix";

/** Pantallas que son parte de un módulo aunque su dirección no cuelgue de él: la pre-nómina es Nómina. */
const PARTE_DE: Array<[RegExp, ModuleId]> = [[/^\/erp\/(finance|hr)\/prenomina(\/|$)/, "employee-payments"]];

/**
 * Pantalla de «Sin acceso» cuando alguien entra por la dirección a un módulo que su rol no puede leer
 * (07-12-2026). La API ya lo quita del menú y lo manda en `hiddenModuleIds` de /me/navigation; aquí
 * solo se decide qué módulo es la página abierta. Se toma el más específico: «/erp/almacen/herramientas»
 * es Herramientas aunque «/erp/almacen» sea Almacén.
 */
export function moduloDeRuta(pathname: string | null | undefined): ModuleEntry | null {
  const ruta = (pathname ?? "").split(/[?#]/)[0].replace(/\/+$/, "");
  if (!ruta) return null;
  const parte = PARTE_DE.find(([patron]) => patron.test(ruta));
  if (parte) return MODULES[parte[1]];
  let mejor: { m: ModuleEntry; largo: number } | null = null;
  for (const id of Object.keys(MODULES) as ModuleId[]) {
    const url = getModuleUrl(id).replace(/\/+$/, "");
    if (!url || url.split("/").length < 3) continue; // «/erp» solo no es un módulo
    if (ruta === url || ruta.startsWith(`${url}/`)) {
      if (!mejor || url.length > mejor.largo) mejor = { m: MODULES[id], largo: url.length };
    }
  }
  return mejor?.m ?? null;
}

/** El módulo de la página si la API lo tiene oculto para esta persona; si no, null. */
export function moduloSinAcceso(
  pathname: string | null | undefined,
  ocultos: readonly string[] | null | undefined,
): ModuleEntry | null {
  if (!ocultos?.length) return null;
  const m = moduloDeRuta(pathname);
  return m && ocultos.includes(m.id) ? m : null;
}
