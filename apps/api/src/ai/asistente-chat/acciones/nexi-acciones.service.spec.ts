import { NexiAccionesService } from './nexi-acciones.service.js';
import { detectarPedidoDocumento } from './pedido-documento.js';

const AHORA = new Date('2026-12-19T20:00:00Z');

function armar(opts: { omnisciente?: boolean; actividades?: number } = {}) {
  const filas = Array.from({ length: opts.actividades ?? 2 }, (_, i) => ({
    id: 100 + i,
    tipoClave: 'servicios.preventivo',
    anNumber: `AN-00${i + 1}`,
    titulo: `Mantenimiento ${i + 1}`,
    estatus: i === 0 ? 'FINALIZADA' : 'PENDIENTE',
    fechaAsignacion: new Date('2026-12-02T16:00:00Z'),
    fechaFinalizacion: i === 0 ? new Date('2026-12-03T16:00:00Z') : null,
    fechaMaxima: null,
    fechaEntregaEsperada: null,
    branchName: null,
    projectId: 5,
    responsable: { nombre: 'Raúl Pérez' },
    project: { title: 'IPADE Santa Fe' },
  }));
  const prisma = {
    activity: { findMany: jest.fn().mockResolvedValue(filas) },
    actividadEquipo: {
      findMany: jest.fn().mockResolvedValue([
        { familia: 'camaras', nombre: 'Cámara domo', cantidad: 17, valores: [] },
        { familia: 'cableado', nombre: 'Tubería', cantidad: 3, valores: [{ metros: 120 }, { metros: 100 }, { metros: 80 }] },
      ]),
    },
    stockMovement: { findMany: jest.fn().mockResolvedValue([]) },
    activityEvidence: { findMany: jest.fn().mockResolvedValue([{ entryPhotoUrl: 'x', evidencePhotos: ['a', 'b'] }]) },
    evidence: { count: jest.fn().mockResolvedValue(2) },
    chatChannel: {
      findMany: jest.fn().mockResolvedValue([
        { id: 30, name: 'Obras', slug: 'obras' },
        { id: 31, name: 'Obras Puebla', slug: 'obras-puebla' },
      ]),
    },
    user: {
      findMany: jest.fn().mockResolvedValue([
        { id: 7, nombre: 'Raúl Pérez' },
        { id: 8, nombre: 'Raúl Gómez' },
        { id: 9, nombre: 'Ana Ruiz' },
      ]),
    },
  };
  const chat = {
    resolveChatScope: jest.fn().mockResolvedValue({ isOmniscient: Boolean(opts.omnisciente), reportIds: [11, 12] }),
    saveAttachment: jest.fn().mockResolvedValue({ url: '/uploads/chat/1-x-Informe.pdf' }),
    publicarComoAsistente: jest.fn().mockResolvedValue({}),
    openDirect: jest.fn().mockResolvedValue({ id: 99 }),
  };
  const documentos = { crear: jest.fn().mockResolvedValue({ id: 44, folio: 'DOC-2026-0044' }) };
  const claude = { disponible: jest.fn().mockReturnValue(false), json: jest.fn() };
  const svc = new NexiAccionesService(prisma as never, chat as never, documentos as never, claude as never);
  return { svc, prisma, chat, documentos, claude };
}

const tecnico = { id: 3, nombre: 'Luis', roleKey: 'tecnico', permissions: [] };
const ceo = { id: 1, nombre: 'Adam', isSuperAdmin: true };
const sinIA = { permitir: () => false };

describe('Nexi: acciones con los permisos de quien pide', () => {
  it('solo busca actividades de su alcance (él, su equipo o donde está asignado)', async () => {
    const { svc, prisma } = armar();
    const pedido = detectarPedidoDocumento('haz un pdf de lo trabajado en IPADE', AHORA)!;
    await svc.actividadesDe(tecnico, 2, pedido);
    const where = prisma.activity.findMany.mock.calls[0][0].where;
    expect(where.companyId).toBe(2);
    expect(JSON.stringify(where.AND)).toContain('"responsableId":{"in":[3,11,12]}');
    expect(JSON.stringify(where.AND)).toContain('"assignees":{"some":{"userId":3');
  });

  it('dirección (omnisciente) ve todo, sin filtro de alcance', async () => {
    const { svc, prisma } = armar({ omnisciente: true });
    await svc.actividadesDe(ceo, 2, detectarPedidoDocumento('haz un pdf de lo trabajado en IPADE', AHORA)!);
    expect(JSON.stringify(prisma.activity.findMany.mock.calls[0][0].where.AND)).not.toContain('responsableId');
  });

  it('«compártelo aquí» publica el PDF en el grupo donde lo pidieron, a nombre de quien lo pidió', async () => {
    const { svc, chat, prisma } = armar();
    const r = await svc.informe(ceo, 2, detectarPedidoDocumento('haz un pdf de lo trabajado en IPADE y compártelo aquí', AHORA)!, { modo: 'grupo', canalId: 30 }, sinIA);
    expect(chat.publicarComoAsistente).toHaveBeenCalledWith(30, 1, expect.stringContaining('IPADE Santa Fe'), 2, null, {
      url: '/uploads/chat/1-x-Informe.pdf',
      nombre: expect.stringMatching(/^Informe-IPADE-Santa-Fe-\d{4}-\d{2}-\d{2}\.pdf$/),
    });
    expect(r.texto).toContain('Lo compartí en este chat.');
    // Se cuenta como persona: lo tangible primero.
    expect(r.texto).toContain('instalamos 17 cámaras, y tendimos 300 metros de tubería');
    expect(r.texto).toContain('cerramos 1 trabajo, documentado con 5 fotos de evidencia');
    expect(prisma.actividadEquipo.findMany.mock.calls[0][0].where.activityId).toEqual({ in: [100] });
    expect(r.archivo?.url).toBe('/uploads/chat/1-x-Informe.pdf');
  });

  it('en su chat privado no publica nada en ningún canal', async () => {
    const { svc, chat } = armar();
    await svc.informe(ceo, 2, detectarPedidoDocumento('haz un pdf de lo trabajado en IPADE y compártelo aquí', AHORA)!, { modo: 'privado', canalId: null }, sinIA);
    expect(chat.publicarComoAsistente).not.toHaveBeenCalled();
  });

  it('Mis documentos: con Documentos lo guarda como informe del proyecto; sin el módulo, no', async () => {
    const con = armar();
    const r = await con.svc.informe(ceo, 2, detectarPedidoDocumento('haz un pdf de lo trabajado en IPADE y déjalo en mis documentos', AHORA)!, { modo: 'privado', canalId: null }, sinIA);
    expect(con.documentos.crear).toHaveBeenCalledWith({ id: 1, isSuperAdmin: true }, 2, expect.objectContaining({ tipo: 'INFORME', destino: 'PROYECTO', proyectoId: 5 }));
    expect(r.texto).toContain('DOC-2026-0044');

    const sin = armar();
    jest.spyOn(sin.svc, 'puedeUrl').mockImplementation((_u, url) => !url.startsWith('/api/documentos'));
    const r2 = await sin.svc.informe(tecnico, 2, detectarPedidoDocumento('haz un pdf de lo trabajado en IPADE y déjalo en mis documentos', AHORA)!, { modo: 'privado', canalId: null }, sinIA);
    expect(sin.documentos.crear).not.toHaveBeenCalled();
    expect(r2.texto).toContain('tu perfil no tiene ese módulo');
  });

  it('sin Actividades en su perfil no arma nada', async () => {
    const { svc, prisma } = armar();
    jest.spyOn(svc, 'puedeUrl').mockReturnValue(false);
    const r = await svc.informe(tecnico, 2, detectarPedidoDocumento('haz un pdf de lo trabajado en IPADE', AHORA)!, { modo: 'privado', canalId: null }, sinIA);
    expect(prisma.activity.findMany).not.toHaveBeenCalled();
    expect(r.archivo).toBeNull();
  });

  it('a una persona: si el nombre es ambiguo pregunta; si es único manda por directo', async () => {
    const { svc, chat } = armar();
    const r = await svc.informe(ceo, 2, detectarPedidoDocumento('haz un pdf de lo trabajado en IPADE y mándaselo en privado a Raúl', AHORA)!, { modo: 'privado', canalId: null }, sinIA);
    expect(chat.openDirect).not.toHaveBeenCalled();
    expect(r.texto).toContain('Hay 2 personas');
    await svc.informe(ceo, 2, detectarPedidoDocumento('haz un pdf de lo trabajado en IPADE y mándaselo en privado a Ana', AHORA)!, { modo: 'privado', canalId: null }, sinIA);
    expect(chat.openDirect).toHaveBeenCalledWith(1, 9, 2);
    expect(chat.publicarComoAsistente).toHaveBeenCalledWith(99, 1, expect.any(String), 2, null, expect.any(Object));
  });

  it('a un canal suyo por nombre exacto; «compártelo» después reusa el mismo PDF', async () => {
    const { svc, chat } = armar();
    await svc.informe(ceo, 2, detectarPedidoDocumento('haz un pdf de lo trabajado en IPADE y compártelo en #obras', AHORA)!, { modo: 'privado', canalId: null }, sinIA);
    expect(chat.publicarComoAsistente).toHaveBeenCalledWith(30, 1, expect.any(String), 2, null, expect.any(Object));
    const r = await svc.compartirUltimo(ceo, 2, [{ tipo: 'canal', nombre: 'Obras Puebla' }], { modo: 'privado', canalId: null });
    expect(chat.saveAttachment).toHaveBeenCalledTimes(1);
    expect(chat.publicarComoAsistente).toHaveBeenLastCalledWith(31, 1, expect.any(String), 2, null, expect.any(Object));
    expect(r?.texto).toContain('#Obras Puebla');
  });

  it('sin actividades visibles lo dice, sin PDF', async () => {
    const { svc } = armar({ actividades: 0 });
    const r = await svc.informe(ceo, 2, detectarPedidoDocumento('haz un pdf de lo trabajado en IPADE', AHORA)!, { modo: 'privado', canalId: null }, sinIA);
    expect(r.archivo).toBeNull();
    expect(r.texto).toContain('No encontré actividades');
  });
});
