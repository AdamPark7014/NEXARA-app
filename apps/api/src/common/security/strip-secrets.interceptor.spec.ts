import { stripSecrets } from './strip-secrets.interceptor';

describe('stripSecrets · nada de hashes ni secretos MFA en las respuestas', () => {
  it('quita passwordHash y mfaSecret del usuario y de sus anidados', () => {
    const user = {
      id: 1,
      email: 'demo@nexara.mx',
      passwordHash: '$2a$10$abc',
      mfaSecret: 'JBSWY3DP',
      manager: { id: 2, passwordHash: '$2a$10$def' },
      equipo: [{ id: 3, passwordHash: 'x' }, { id: 4 }],
    };
    const limpio = stripSecrets(user);
    expect(limpio).toEqual({ id: 1, email: 'demo@nexara.mx', manager: { id: 2 }, equipo: [{ id: 3 }, { id: 4 }] });
  });

  it('quita el enlace de firma: con él se firma como el cliente', () => {
    const version = { snapshot: { publicToken: 'tok-1', total: 116 } };
    const cotizacion = { id: 50, publicToken: 'tok-1', versiones: [version] };
    expect(stripSecrets(cotizacion)).toEqual({ id: 50, versiones: [{ snapshot: { total: 116 } }] });
  });

  it('el mismo usuario en dos lugares queda limpio en los dos', () => {
    const user = { id: 1, passwordHash: 'x' };
    expect(stripSecrets({ usuario: user, createdBy: user, equipo: [user, user] })).toEqual({ usuario: { id: 1 }, createdBy: { id: 1 }, equipo: [{ id: 1 }, { id: 1 }] });
  });

  it('no muta el original (puede venir de una caché que se usa para autenticar)', () => {
    const user = { id: 1, passwordHash: 'hash' };
    stripSecrets(user);
    expect(user.passwordHash).toBe('hash');
  });

  it('devuelve la misma referencia si no hay nada que quitar y respeta fechas', () => {
    const fecha = new Date('2026-09-17T10:00:00Z');
    const body = { items: [{ id: 1, createdAt: fecha }] };
    const limpio = stripSecrets(body);
    expect(limpio).toBe(body);
    expect(limpio.items[0].createdAt).toBe(fecha);
  });
});
