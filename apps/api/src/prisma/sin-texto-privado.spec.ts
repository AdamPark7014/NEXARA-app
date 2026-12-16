import { buildAuditChanges, sinTextoPrivado } from './prisma.service.js';

describe('auditoría sin el texto de los mensajes del chat', () => {
  it('tapa el cuerpo de un mensaje y deja lo demás', () => {
    const c = sinTextoPrivado('ChatMessage', buildAuditChanges('create', { data: { body: 'La contraseña del NVR', channelId: 6, audienciaId: 4 } }, { id: 1 }));
    expect(c).toEqual({ body: '[redacted]', channelId: 6, audienciaId: 4 });
  });
  it('también en una edición masiva', () => {
    const c = sinTextoPrivado('ChatMessage', buildAuditChanges('updateMany', { data: { body: 'x' }, where: { id: 3 } }, { count: 1 })) as any;
    expect(c.data.body).toBe('[redacted]');
    expect(c.where).toEqual({ id: 3 });
  });
  it('no toca otros modelos', () => {
    expect(sinTextoPrivado('Ticket', { body: 'visible' })).toEqual({ body: 'visible' });
  });
});
