import { createInMemoryRateLimiter, esRutaDeAutenticacion } from './security.utils';

describe('esRutaDeAutenticacion · qué rutas usan el limitador estricto de login', () => {
  it('el inicio de sesión de cada tipo de cuenta, como siempre (sin distinguir mayúsculas)', () => {
    for (const ruta of [
      '/api/auth/login',
      '/api/AUTH/login/',
      '/api/auth',
      '/api/client-auth/login',
      '/api/branch-auth/pin',
      '/api/portal/login',
      '/API/Portal/x',
    ]) {
      expect(`${ruta}: ${esRutaDeAutenticacion(ruta)}`).toBe(`${ruta}: true`);
    }
  });

  it('el cambio de contraseña propia (me/contrasena) también: pide la actual, adivinarla tiene el tope del login', () => {
    for (const ruta of [
      '/api/me/contrasena',
      '/api/Me/Contrasena',
      '/API/ME/CONTRASENA/',
      '/api/me/contrasena//',
      '/api/me/contrasena?x=1',
    ]) {
      expect(`${ruta}: ${esRutaDeAutenticacion(ruta)}`).toBe(`${ruta}: true`);
    }
  });

  it('la entrada del portal de servicio también; lo demás de ese portal no', () => {
    expect(esRutaDeAutenticacion('/api/servicios/portal/entrar')).toBe(true);
    expect(esRutaDeAutenticacion('/API/Servicios/Portal/Entrar/')).toBe(true);
    expect(esRutaDeAutenticacion('/api/servicios/portal/tickets')).toBe(false);
    expect(esRutaDeAutenticacion('/api/servicios/portal/entrar/otra')).toBe(false);
  });

  it('el resto de me/ y de la API sigue en el limitador global', () => {
    for (const ruta of [
      '/api/me/avisos',
      '/api/me/dispositivos/4',
      '/api/me/foto',
      '/api/me/resumen-mes',
      '/api/me/contrasena/otra',
      '/api/me/contrasenas',
      '/api/authors',
      '/api/attendance',
      '/auth/login',
      '',
    ]) {
      expect(`${ruta}: ${esRutaDeAutenticacion(ruta)}`).toBe(`${ruta}: false`);
    }
    expect(esRutaDeAutenticacion(undefined)).toBe(false);
    expect(esRutaDeAutenticacion(null)).toBe(false);
  });

  it('con el tope de intentos, las variantes de mayúsculas de me/contrasena cuentan en un solo contador', () => {
    // main.ts pasa la ruta ya en minúsculas y sin barra final al limitador: todas comparten llave.
    const limitador = createInMemoryRateLimiter({ maxHits: 3, windowMs: 60_000 });
    const normal = (p: string) => p.toLowerCase().replace(/\/+$/, '') || '/';
    const variantes = ['/api/me/contrasena', '/api/Me/Contrasena', '/API/ME/CONTRASENA/'];
    const resultados = variantes.concat(variantes).map((v) => limitador('1.2.3.4', normal(v)).allowed);
    expect(resultados).toEqual([true, true, true, false, false, false]);
  });
});
