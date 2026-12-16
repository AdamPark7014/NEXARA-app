import { randomBytes } from 'node:crypto';
import { cifrarContrasena, descifrarContrasena } from '../credential-vault/credential-vault-crypto.js';
import {
  VIGENCIA_BOVEDA_MS,
  aadSecreto,
  abreBovedaDe,
  contrasenaBovedaValida,
  correoEnmascarado,
  emitirFichaBoveda,
  fichaBovedaValida,
  generarCodigo,
  generarContrasenaBoveda,
  portalAlcanza,
  portalPuedeActivar,
  secretoEquipoValido,
  sujetoNexara,
  sujetoPortal,
} from './boveda-reglas.js';
import { revisarFilas, type FilaAlta } from './boveda.service.js';

const SECRETO = 'secreto-de-prueba';

describe('caja fuerte de clientes · quién la abre', () => {
  const cliente = { encargadoId: 7 };

  it('dirección (superadmin) la abre', () => {
    expect(abreBovedaDe({ id: 1, isSuperAdmin: true }, cliente)).toBe(true);
  });

  it('quien tiene el acceso por persona la abre (así entra Getsemaní)', () => {
    expect(abreBovedaDe({ id: 40, accesos: ['boveda.clientes'] }, cliente)).toBe(true);
  });

  it('quien lleva la cuenta la abre; otro gestor no', () => {
    expect(abreBovedaDe({ id: 7 }, cliente)).toBe(true);
    expect(abreBovedaDe({ id: 8 }, cliente)).toBe(false);
  });

  it('nadie la abre en un cliente sin encargado salvo dirección o el acceso', () => {
    expect(abreBovedaDe({ id: 7 }, { encargadoId: null })).toBe(false);
    expect(abreBovedaDe(null, cliente)).toBe(false);
  });
});

describe('caja fuerte de clientes · qué alcanza el portal', () => {
  const clienteS = { tipo: 'cliente' as const, clienteId: 5, sucursalId: null };
  const sucursalS = { tipo: 'sucursal' as const, clienteId: 5, sucursalId: 11 };

  it('el cliente ve lo suyo y lo de todas sus sucursales, nada de otro cliente', () => {
    expect(portalAlcanza(clienteS, { clienteId: 5, sucursalId: null })).toBe(true);
    expect(portalAlcanza(clienteS, { clienteId: 5, sucursalId: 99 })).toBe(true);
    expect(portalAlcanza(clienteS, { clienteId: 6, sucursalId: null })).toBe(false);
  });

  it('la sucursal solo ve lo suyo: ni lo del cliente ni otra sucursal', () => {
    expect(portalAlcanza(sucursalS, { clienteId: 5, sucursalId: 11 })).toBe(true);
    expect(portalAlcanza(sucursalS, { clienteId: 5, sucursalId: null })).toBe(false);
    expect(portalAlcanza(sucursalS, { clienteId: 5, sucursalId: 12 })).toBe(false);
    expect(portalAlcanza(sucursalS, { clienteId: 6, sucursalId: 11 })).toBe(false);
  });

  it('solo la cuenta del cliente prende o apaga sucursales, y no su propio acceso', () => {
    expect(portalPuedeActivar(clienteS, { clienteId: 5, sucursalId: 11 })).toBe(true);
    expect(portalPuedeActivar(clienteS, { clienteId: 5, sucursalId: null })).toBe(false);
    expect(portalPuedeActivar(clienteS, { clienteId: 6, sucursalId: 11 })).toBe(false);
    expect(portalPuedeActivar(sucursalS, { clienteId: 5, sucursalId: 11 })).toBe(false);
  });
});

describe('caja fuerte de clientes · ficha de 5 minutos', () => {
  it('vale para su sujeto mientras no venza', () => {
    const ahora = Date.now();
    const { ficha, venceEn } = emitirFichaBoveda(sujetoNexara(7), SECRETO, ahora);
    expect(venceEn).toBe(ahora + VIGENCIA_BOVEDA_MS);
    expect(fichaBovedaValida(ficha, sujetoNexara(7), SECRETO, ahora + 60_000)).toBe(true);
    expect(fichaBovedaValida(ficha, sujetoNexara(7), SECRETO, ahora + VIGENCIA_BOVEDA_MS + 1)).toBe(false);
  });

  it('no sirve a otra persona, a otra sucursal ni con otro secreto', () => {
    const { ficha } = emitirFichaBoveda(sujetoPortal({ tipo: 'sucursal', clienteId: 5, sucursalId: 11 }), SECRETO);
    expect(fichaBovedaValida(ficha, sujetoPortal({ tipo: 'sucursal', clienteId: 5, sucursalId: 12 }), SECRETO)).toBe(false);
    expect(fichaBovedaValida(ficha, sujetoPortal({ tipo: 'cliente', clienteId: 5, sucursalId: null }), SECRETO)).toBe(false);
    expect(fichaBovedaValida(ficha, sujetoNexara(11), SECRETO)).toBe(false);
    expect(fichaBovedaValida(ficha, sujetoPortal({ tipo: 'sucursal', clienteId: 5, sucursalId: 11 }), 'otro')).toBe(false);
  });

  it('una ficha alterada o basura no pasa', () => {
    const { ficha } = emitirFichaBoveda(sujetoNexara(1), SECRETO);
    const [cuerpo, firma] = ficha.split('.');
    const falso = Buffer.from(JSON.stringify({ sub: 'u:2', exp: Date.now() + 1e9, scope: 'servicio-boveda' })).toString('base64url');
    expect(fichaBovedaValida(`${falso}.${firma}`, 'u:2', SECRETO)).toBe(false);
    expect(fichaBovedaValida(`${cuerpo}`, sujetoNexara(1), SECRETO)).toBe(false);
    expect(fichaBovedaValida(undefined, sujetoNexara(1), SECRETO)).toBe(false);
    expect(fichaBovedaValida(123, sujetoNexara(1), SECRETO)).toBe(false);
  });
});

describe('caja fuerte de clientes · contraseñas y cifrado', () => {
  it('la del sistema sale en tres bloques, sin letras confusas, y pasa la regla', () => {
    for (let i = 0; i < 200; i += 1) {
      const c = generarContrasenaBoveda();
      expect(c).toMatch(/^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/);
      expect(c).not.toMatch(/[01OIlo]/);
      expect(c).toMatch(/[A-Z]/);
      expect(c).toMatch(/[a-z]/);
      expect(c).toMatch(/[2-9]/);
      expect(contrasenaBovedaValida(c)).toBeNull();
    }
  });

  it('el código del correo es de 6 cifras', () => {
    expect(generarCodigo()).toMatch(/^\d{6}$/);
  });

  it('reglas de contraseña de la caja y de equipos', () => {
    expect(contrasenaBovedaValida('corta1')).not.toBeNull();
    expect(contrasenaBovedaValida('sololetrassss')).not.toBeNull();
    expect(contrasenaBovedaValida('letras12345')).toBeNull();
    expect(secretoEquipoValido('12345')).toBeNull();
    expect(secretoEquipoValido('   ')).not.toBeNull();
  });

  it('cada cifrado queda atado a su cliente: movido a otro, no se lee', () => {
    const llave = randomBytes(32);
    const paquete = cifrarContrasena('Kq7m-Vt2R-w9pX', llave, aadSecreto(1, 5, 'ref-a'));
    expect(descifrarContrasena(paquete, llave, aadSecreto(1, 5, 'ref-a'))).toBe('Kq7m-Vt2R-w9pX');
    expect(descifrarContrasena(paquete, llave, aadSecreto(1, 6, 'ref-a'))).toBeNull();
    expect(descifrarContrasena(paquete, llave, aadSecreto(1, 5, 'ref-b'))).toBeNull();
  });

  it('enmascara el correo de recuperación', () => {
    expect(correoEnmascarado('luis.aguilar@nexara.com.mx')).toBe('lu•••@nexara.com.mx');
    expect(correoEnmascarado('nada')).toBe('');
  });
});

describe('caja fuerte de clientes · revisión del alta con IA', () => {
  const fila = (p: Partial<FilaAlta>): FilaAlta => ({
    nombre: 'Sucursal Centro',
    clave: '',
    ciudad: '',
    estado: '',
    direccion: '',
    contactoNombre: '',
    contactoTelefono: '',
    correo: 'centro@cliente.mx',
    equipos: [],
    ...p,
  });

  it('avisa de claves repetidas, existentes, correos faltantes o raros y direcciones iguales', () => {
    const r = revisarFilas(
      [
        fila({ clave: '101', direccion: 'Av. Juárez 100, Centro' }),
        fila({ clave: '101', nombre: 'Otra', direccion: 'Av. Juárez 100,  Centro' }),
        fila({ clave: '200' }),
        fila({ correo: '' }),
        fila({ correo: 'no-es-correo' }),
      ],
      [{ clave: '200', nombre: 'Vieja' }],
    );
    expect(r[0]!.avisos).toEqual([]);
    expect(r[1]!.avisos.join(' ')).toMatch(/Misma clave que la fila 1/);
    expect(r[1]!.avisos.join(' ')).toMatch(/Misma dirección que la fila 1/);
    expect(r[2]!.avisos.join(' ')).toMatch(/ya existe/);
    expect(r[3]!.avisos.join(' ')).toMatch(/sin acceso/);
    expect(r[4]!.avisos.join(' ')).toMatch(/no parece válido/);
  });
});
