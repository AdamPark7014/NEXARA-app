import {
  citaDeRespuesta,
  MENSAJE_ELIMINADO,
  motivoParaNoEliminarPropio,
  PLAZO_ELIMINAR_PROPIO_MS,
  puedeEliminarMensajesDeChat,
} from './chat-delete-permission.js';

describe('permiso para eliminar mensajes del chat', () => {
  it('solo el usuario 1 (Christian)', () => {
    expect(puedeEliminarMensajesDeChat(1)).toBe(true);
    expect(puedeEliminarMensajesDeChat(2)).toBe(false);
    expect(puedeEliminarMensajesDeChat(0)).toBe(false);
    expect(puedeEliminarMensajesDeChat(null)).toBe(false);
    expect(puedeEliminarMensajesDeChat(undefined)).toBe(false);
  });

  it('la cita de un padre borrado no incluye el texto', () => {
    expect(citaDeRespuesta(9, { id: 9, deletedAt: new Date(), body: 'secreto' } as never)).toEqual({
      id: 9,
      deleted: true,
      body: MENSAJE_ELIMINADO,
    });
    expect(citaDeRespuesta(4, null)).toEqual({ id: 4, deleted: true, body: MENSAJE_ELIMINADO });
    expect(citaDeRespuesta(3, { id: 3, deletedAt: null })).toBeNull();
    expect(citaDeRespuesta(null, null)).toBeNull();
  });
});

describe('motivoParaNoEliminarPropio', () => {
  const ahora = Date.parse('2026-12-20T12:00:00Z');
  const hace = (ms: number) => new Date(ahora - ms);

  it('el autor, dentro de las 24 h: puede', () => {
    expect(motivoParaNoEliminarPropio({ authorId: 5, createdAt: hace(60_000) }, 5, ahora)).toBeNull();
    expect(motivoParaNoEliminarPropio({ authorId: 5, createdAt: hace(PLAZO_ELIMINAR_PROPIO_MS) }, 5, ahora)).toBeNull();
  });

  it('después de las 24 h, no', () => {
    expect(motivoParaNoEliminarPropio({ authorId: 5, createdAt: hace(PLAZO_ELIMINAR_PROPIO_MS + 1) }, 5, ahora)).toMatch(/24 horas/);
  });

  it('lo de otra persona, o sin sesión, no', () => {
    expect(motivoParaNoEliminarPropio({ authorId: 5, createdAt: hace(1000) }, 6, ahora)).toMatch(/tus mensajes/);
    expect(motivoParaNoEliminarPropio({ authorId: 5, createdAt: hace(1000) }, null, ahora)).toMatch(/tus mensajes/);
    expect(motivoParaNoEliminarPropio({ authorId: null, createdAt: hace(1000) }, 5, ahora)).toMatch(/tus mensajes/);
  });

  it('la respuesta del asistente no se borra', () => {
    expect(motivoParaNoEliminarPropio({ authorId: 5, asistente: true, createdAt: hace(1000) }, 5, ahora)).toMatch(/asistente/);
  });

  it('el mensaje que escribió el cliente del portal no se borra, aunque figure a nombre del encargado que lo atiende', () => {
    expect(motivoParaNoEliminarPropio({ authorId: 5, portalAutor: 'Plaza Dorada', createdAt: hace(1000) }, 5, ahora)).toMatch(/portal/);
    // Un mensaje normal del mismo encargado sigue pudiéndose borrar.
    expect(motivoParaNoEliminarPropio({ authorId: 5, portalAutor: null, createdAt: hace(1000) }, 5, ahora)).toBeNull();
  });

  it('una fecha ilegible cuenta como vencida', () => {
    expect(motivoParaNoEliminarPropio({ authorId: 5, createdAt: 'no es fecha' }, 5, ahora)).toMatch(/24 horas/);
  });
});
