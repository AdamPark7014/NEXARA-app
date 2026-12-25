'use strict';
const $ = (id) => document.getElementById(id);
document.documentElement.classList.toggle('mac', window.nexara.mac);
document.addEventListener('click', (e) => {
  const accion = e.target.closest('[data-accion]')?.dataset.accion;
  if (accion) window.nexara.accion(accion);
});
const TEXTOS = {
  red: ['Sin conexión a internet', 'Revisa tu red. Nexara vuelve a entrar solo en cuanto haya señal.'],
  servidor: ['Nexara no responde por ahora', 'Puede ser una actualización en curso. Se vuelve a intentar solo en unos segundos.'],
};
window.nexara.alCambiar((estado) => {
  document.body.classList.toggle('oscuro', estado.oscuro);
  $('atras').disabled = !estado.atras;
  $('adelante').disabled = !estado.adelante;
  $('actualizar').hidden = !estado.actualizacion;
  $('cargando').hidden = Boolean(estado.falla);
  $('sin-conexion').hidden = !estado.falla;
  if (estado.falla) [$('titulo').textContent, $('detalle').textContent] = TEXTOS[estado.falla];
});
window.nexara.accion('lista');
