import { audienciaParaGuardar, destinatariosDeAudiencia, filtroAudiencia, veMensaje, vistaPreviaPublica } from './chat-audiencias.js';

describe('audiencias del chat', () => {
  it('dirección no lleva filtro; los demás ven lo de todo el canal y sus carriles', () => {
    expect(filtroAudiencia(1, true)).toEqual({});
    expect(filtroAudiencia(9, false)).toEqual({ OR: [{ audienciaId: null }, { audiencia: { miembros: { some: { userId: 9 } } } }] });
  });

  it('ve un mensaje de carril solo quien está en el carril o dirección', () => {
    expect(veMensaje({ audienciaId: null }, 9, false, [])).toBe(true);
    expect(veMensaje({ audienciaId: 3 }, 9, false, [7, 8])).toBe(false);
    expect(veMensaje({ audienciaId: 3 }, 8, false, [7, 8])).toBe(true);
    expect(veMensaje({ audienciaId: 3 }, 1, true, [7, 8])).toBe(true);
  });

  it('solo avisa a los miembros del canal que están en el carril', () => {
    expect(destinatariosDeAudiencia([1, 7, 8, 9], null)).toEqual([1, 7, 8, 9]);
    expect(destinatariosDeAudiencia([1, 7, 8, 9], { id: 3, miembros: [7, 9, 50] })).toEqual([7, 9]);
  });

  it('una respuesta hereda el carril de su padre y no lo cambia ni lo ensancha', () => {
    expect(audienciaParaGuardar({ pedida: undefined, padre: { audienciaId: 3 } })).toEqual({ audienciaId: 3 });
    expect(audienciaParaGuardar({ pedida: null, padre: { audienciaId: 3 } })).toEqual({ audienciaId: 3 });
    expect(audienciaParaGuardar({ pedida: 4, padre: { audienciaId: 3 } })).toHaveProperty('error');
    expect(audienciaParaGuardar({ pedida: 4, padre: { audienciaId: null } })).toHaveProperty('error');
    expect(audienciaParaGuardar({ pedida: 4, padre: null })).toEqual({ audienciaId: 4 });
    expect(audienciaParaGuardar({ pedida: -1, padre: null })).toHaveProperty('error');
  });

  it('la vista previa del canal no deja ver el texto de un carril', () => {
    expect(vistaPreviaPublica('hola', null)).toBe('hola');
    expect(vistaPreviaPublica('la clave del NVR', 3, 'Administración')).toBe('Mensaje en «Administración»');
    expect(vistaPreviaPublica('x', 3)).toBe('Mensaje privado');
  });
});
