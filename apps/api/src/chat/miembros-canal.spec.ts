import { ChatChannelKind } from '@prisma/client';
import { motivoParaNoQuitar, puedeAgregar } from './miembros-canal.js';
import { SLUG_MESA } from '../ai/mesa-clientes/mesa-clientes.js';

const grupo = { kind: ChatChannelKind.PRIVATE, slug: 'obra-ipade' };
const quien = (x: object = {}) => ({ id: 1, rol: 'member', direccion: false, soloLectura: false, ...x });
const otro = { id: 2, rol: 'member' };

describe('quién agrega y quién quita gente de un grupo', () => {
  it('agrega cualquiera que escribe ahí; quien supervisa en solo lectura, no', () => {
    expect(puedeAgregar(grupo, quien())).toBe(true);
    expect(puedeAgregar(grupo, quien({ soloLectura: true }))).toBe(false);
  });

  it('quita quien lo creó y dirección; los demás no', () => {
    expect(motivoParaNoQuitar(grupo, quien({ rol: 'owner' }), otro)).toBeNull();
    expect(motivoParaNoQuitar(grupo, quien({ direccion: true, rol: null }), otro)).toBeNull();
    expect(motivoParaNoQuitar(grupo, quien(), otro)).toMatch(/quien creó el grupo/);
  });

  it('nadie se quita a sí mismo por aquí, ni a otro de un directo', () => {
    expect(motivoParaNoQuitar(grupo, quien({ rol: 'owner' }), { id: 1, rol: 'owner' })).toMatch(/Salir del grupo/);
    expect(motivoParaNoQuitar({ kind: ChatChannelKind.DIRECT, slug: null }, quien({ direccion: true }), otro)).toMatch(/directo/);
  });

  it('de #general y #anuncios no se quita a nadie, ni dirección', () => {
    for (const slug of ['general', 'anuncios']) {
      expect(motivoParaNoQuitar({ kind: ChatChannelKind.PUBLIC, slug }, quien({ direccion: true }), otro)).toMatch(/toda la empresa/);
    }
  });

  it('las salas de cliente o proyecto y Prospectos se manejan desde su módulo', () => {
    for (const slug of ['servicio-4', 'proyecto-9', SLUG_MESA]) {
      const sala = { kind: ChatChannelKind.PRIVATE, slug };
      expect(puedeAgregar(sala, quien({ direccion: true }))).toBe(false);
      expect(motivoParaNoQuitar(sala, quien({ direccion: true }), otro)).toMatch(/desde el cliente o el proyecto/);
    }
  });
});
