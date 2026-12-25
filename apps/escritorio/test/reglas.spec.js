'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const r = require('../src/reglas');

test('solo la plataforma se queda dentro; lo demás sale al navegador', () => {
  assert.equal(r.destino('https://app.nexara.com.mx/erp/chat'), 'dentro');
  assert.equal(r.destino('https://maps.google.com/?q=1'), 'fuera');
  assert.equal(r.destino('mailto:a@b.mx'), 'fuera');
  assert.equal(r.destino('https://app.nexara.com.mx.malo.com/'), 'fuera');
  assert.equal(r.esPlataforma('https://app.nexara.com.mx.malo.com/'), false);
  assert.equal(r.esPlataforma('http://app.nexara.com.mx/'), false);
});

test('los archivos se abren y los protocolos raros se niegan', () => {
  assert.equal(r.destino('about:blank'), 'archivo');
  assert.equal(r.destino('blob:https://app.nexara.com.mx/123'), 'archivo');
  assert.equal(r.destino('blob:https://malo.com/123'), 'no');
  for (const malo of ['file:///C:/Windows', 'javascript:alert(1)', 'ms-settings:', 'no es url']) assert.equal(r.destino(malo), 'no');
});

test('un enlace nexara:// nunca saca de la plataforma', () => {
  assert.equal(r.rutaDeEnlace('nexara://erp/chat?sala=1'), 'https://app.nexara.com.mx/erp/chat?sala=1');
  assert.equal(
    r.rutaDeEnlace('nexara://api/auth/oidc/callback?state=esc.a&code=4%2F0b'),
    'https://app.nexara.com.mx/api/auth/oidc/callback?state=esc.a&code=4%2F0b',
  );
  assert.equal(r.rutaDeEnlace('nexara:////malo.com/x'), 'https://app.nexara.com.mx/malo.com/x');
  assert.equal(r.rutaDeEnlace('nexara://\\\\malo.com'), null);
  assert.equal(r.rutaDeEnlace('https://malo.com'), null);
  assert.equal(r.enlaceEnArgumentos(['Nexara.exe', '--x', 'nexara://erp/viaticos']), 'https://app.nexara.com.mx/erp/viaticos');
  assert.equal(r.enlaceEnArgumentos(['Nexara.exe']), null);
});

test('la ventana no se abre en una pantalla que ya no está', () => {
  const pantalla = [{ x: 0, y: 0, width: 1920, height: 1040 }];
  const buena = { x: 100, y: 50, width: 1200, height: 800 };
  assert.equal(r.ventanaVisible(buena, pantalla), buena);
  assert.equal(r.ventanaVisible({ ...buena, x: 2500 }, pantalla), null);
  assert.equal(r.ventanaVisible({ ...buena, y: -500 }, pantalla), null);
  assert.equal(r.ventanaVisible(undefined, pantalla), null);
});

test('pendientes y reintentos', () => {
  assert.deepEqual([0, -1, NaN, 1, 9, 10].map(r.textoPendientes), ['', '', '', '1', '9', '9+']);
  assert.deepEqual([0, 1, 2, 3, 9].map(r.esperaReintento), [3000, 6000, 12000, 24000, 30000]);
});
