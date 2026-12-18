import { clienteDeSlug, correoDeInvitacion, cuandoEs, invitaATodos, ligaDeSala, mensajeDeInvitacion, puedeInvitarCliente } from './invitar-cliente.js';
import { conversacionConCliente } from '../chat/conversacion-con-cliente.js';
import { revisarParaCliente } from '../chat/guardia-cliente.js';

describe('quién invita a un cliente (Adam, 18-12-2026)', () => {
  const base = { direccion: false, actorId: 40, encargadoId: 12, enCarrilDelCliente: false };

  it('un ingeniero o instalador que no habla con el cliente, no', () => {
    expect(puedeInvitarCliente(base)).toBe(false);
  });

  it('quien ya le habla en su sala, quien lleva la cuenta y dirección, sí', () => {
    expect(puedeInvitarCliente({ ...base, enCarrilDelCliente: true })).toBe(true);
    expect(puedeInvitarCliente({ ...base, actorId: 12 })).toBe(true);
    expect(puedeInvitarCliente({ ...base, direccion: true })).toBe(true);
  });

  it('quien administra los accesos de Servicios ve a todos los clientes', () => {
    expect(invitaATodos({ direccion: false, actorId: 7 })).toBe(true);
    expect(invitaATodos({ direccion: false, actorId: 40 })).toBe(false);
    expect(puedeInvitarCliente({ ...base, actorId: 7 })).toBe(true);
  });

  it('un cliente sin encargado no lo invita cualquiera', () => {
    expect(puedeInvitarCliente({ ...base, encargadoId: null })).toBe(false);
  });

  it('saca el cliente del nombre de su sala', () => {
    expect(clienteDeSlug('servicio-31')).toBe(31);
    expect(clienteDeSlug('general')).toBeNull();
    expect(clienteDeSlug(null)).toBeNull();
  });
});

describe('llamada grupal solo entre el equipo', () => {
  it('con un cliente en la conversación no se llama al grupo', () => {
    expect(conversacionConCliente({ slug: 'servicio-4', carrilesExternos: 0, miembrosCliente: 0 })).toBe(true);
    expect(conversacionConCliente({ slug: 'mesa-clientes', carrilesExternos: 0, miembrosCliente: 0 })).toBe(true);
    expect(conversacionConCliente({ slug: null, carrilesExternos: 1, miembrosCliente: 0 })).toBe(true);
    expect(conversacionConCliente({ slug: null, carrilesExternos: 0, miembrosCliente: 1 })).toBe(true);
  });

  it('un grupo de pura gente de NEXARA sí', () => {
    expect(conversacionConCliente({ slug: 'soporte', carrilesExternos: 0, miembrosCliente: 0 })).toBe(false);
    expect(conversacionConCliente({ slug: null, carrilesExternos: 0, miembrosCliente: 0 })).toBe(false);
  });
});

describe('el texto de la invitación', () => {
  const fecha = new Date('2026-12-18T00:00:00Z'); // columna @db.Date

  it('dice cuándo en palabras de todos los días', () => {
    expect(cuandoEs(fecha, '16:30', '2026-12-18')).toBe('hoy a las 16:30');
    expect(cuandoEs(fecha, '09:00', '2026-12-17')).toBe('mañana a las 9:00');
    expect(cuandoEs(new Date('2026-12-22T00:00:00Z'), '10:00', '2026-12-18')).toBe('el martes 22 de diciembre a las 10:00');
    expect(cuandoEs(fecha, null, '2026-12-18')).toBe('hoy');
  });

  it('el enlace es el de invitados de la reunión', () => {
    expect(ligaDeSala('K7P-42Q')).toBe('https://nexara.com.mx/sala/K7P-42Q');
  });

  it('el aviso en su sala pasa el guardia de envío al cliente', () => {
    const texto = mensajeDeInvitacion({ titulo: 'Revisión de cámaras', cuando: 'hoy a las 16:30', liga: ligaDeSala('K7P-42Q') });
    expect(texto).toContain('«Revisión de cámaras» hoy a las 16:30');
    expect(texto).toContain('https://nexara.com.mx/sala/K7P-42Q');
    expect(revisarParaCliente(texto)).toEqual([]);
    expect(mensajeDeInvitacion({ titulo: null, cuando: 'ahora mismo', liga: 'x' })).toMatch(/^Te invito a una videollamada ahora mismo\./);
  });

  it('el correo escapa lo que escribe la gente y trae el enlace en texto', () => {
    const c = correoDeInvitacion({ nombre: 'Laura <b>', titulo: 'Junta & cierre', cuando: 'hoy a las 9:00', liga: 'https://nexara.com.mx/sala/K7P-42Q', invita: 'Carla Jiménez' });
    expect(c.subject).toBe('Invitación a videollamada: Junta & cierre');
    expect(c.html).toContain('Junta &amp; cierre');
    expect(c.html).not.toContain('<b>');
    expect(c.text).toContain('https://nexara.com.mx/sala/K7P-42Q');
    expect(c.text).toContain('Carla Jiménez');
  });
});
