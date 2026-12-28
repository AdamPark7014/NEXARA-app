/**
 * Arreglo de React traído a nuestra versión de Next (27-12-2026).
 *
 * Next 15.5 compila el sitio con React 19.2.0-canary-20250818. Esa versión, si la página se activa mientras sus datos
 * aún llegan, detiene un elemento a medias y al reanudarlo no regresa a su lugar en el HTML: React da el error 418,
 * tira la página y la dibuja de nuevo (parpadeo; 3 de cada 60 cargas de Inicio y Blog). React lo corrigió y el arreglo
 * viene en Next 16; la línea 15.5 no lo trae ni en 15.5.31. Aquí van solo esas líneas, copiadas de Next 16.5.3.
 *
 * Si el archivo de React cambia, la compilación se detiene a propósito: al subir a Next 16, se borra este archivo y su
 * regla en `next.config.js`.
 */
const BUSCA = /(case 5:\s+resetHooksOnUnwind\((\w+)\);)(\s+default:\s+unwindInterruptedWork\()/g;

function reanudarHidratacion(fuente) {
  const veces = [...fuente.matchAll(BUSCA)].length;
  if (veces !== 1) {
    throw new Error(
      `reanudar-hidratacion: se esperaba 1 punto que corregir en react-dom y hay ${veces}. ` +
        "Si se actualizó Next, revisa si ya trae el arreglo y quita esta regla de next.config.js.",
    );
  }
  return fuente.replace(
    BUSCA,
    (_, antes, fibra, despues) =>
      `${antes}
      ${fibra} === hydrationParentFiber &&
        (isHydrating
          ? (popToNextHostParent(${fibra}),
            null != ${fibra}.stateNode && (nextHydratableInstance = ${fibra}.stateNode))
          : (popToNextHostParent(${fibra}), (isHydrating = !0)));${despues}`,
  );
}

module.exports = function cargador(fuente) {
  return reanudarHidratacion(fuente);
};
module.exports.reanudarHidratacion = reanudarHidratacion;
