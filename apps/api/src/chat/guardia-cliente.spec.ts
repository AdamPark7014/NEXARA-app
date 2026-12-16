import { revisarParaCliente } from './guardia-cliente.js';

describe('guardia de envío al cliente', () => {
  it('deja pasar un mensaje normal', () => {
    expect(revisarParaCliente('Hola, mañana a las 10 pasa Iván a revisar la cámara 3 de la sucursal 214.')).toEqual([]);
    expect(revisarParaCliente('Ya quedó el NVR, reinicié el canal 4.')).toEqual([]);
  });

  it('detiene montos y márgenes', () => {
    expect(revisarParaCliente('El disco sale en $2,450 más IVA').map((m) => m.clave)).toEqual(['dinero']);
    expect(revisarParaCliente('cuesta 1200 pesos').map((m) => m.clave)).toEqual(['dinero']);
    expect(revisarParaCliente('con ese precio el margen queda en 30%').map((m) => m.clave)).toContain('margen');
    expect(revisarParaCliente('el precio de proveedor subió').map((m) => m.clave)).toContain('margen');
  });

  it('detiene contraseñas', () => {
    expect(revisarParaCliente('La contraseña es Hik12345').map((m) => m.clave)).toEqual(['contrasena']);
    expect(revisarParaCliente('entra con password: abcd1234').map((m) => m.clave)).toEqual(['contrasena']);
    expect(revisarParaCliente('rtsp://admin:Secreta99@192.168.1.20').map((m) => m.clave)).toContain('contrasena');
  });

  it('detiene notas internas y dice qué fragmento', () => {
    const r = revisarParaCliente('Nota interna: no le digas que fue el técnico');
    expect(r.map((m) => m.clave)).toEqual(['interno']);
    expect(r[0].fragmento.toLowerCase()).toContain('nota interna');
  });
});
