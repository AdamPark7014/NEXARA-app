'use strict';
const $ = (id) => document.getElementById(id);
let elegida = null;
(async () => {
  const { fuentes, audio, oscuro } = await window.compartir.fuentes();
  document.body.classList.toggle('oscuro', oscuro);
  $('con-audio').hidden = !audio;
  for (const f of fuentes) {
    const b = document.createElement('button');
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', 'false');
    const img = document.createElement('img');
    img.src = f.imagen;
    img.alt = '';
    const nombre = document.createElement('span');
    nombre.textContent = f.nombre;
    b.append(img, nombre);
    b.onclick = () => {
      for (const otro of $('lista').children) otro.setAttribute('aria-selected', String(otro === b));
      elegida = f.id;
      $('listo').disabled = false;
    };
    b.ondblclick = () => enviar(f.id);
    $('lista').append(b);
  }
})();
const enviar = (id) => window.compartir.elegir(id, !$('con-audio').hidden && $('audio').checked);
$('listo').onclick = () => enviar(elegida);
$('cancelar').onclick = () => window.compartir.elegir(null, false);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.compartir.elegir(null, false); });
