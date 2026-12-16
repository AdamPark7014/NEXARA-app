const mockWriteFile = jest.fn();
jest.mock('../common/upload-paths', () => ({ getUploadSubdir: () => '/tmp/uploads/project-docs' }));
jest.mock('fs', () => {
  const real = jest.requireActual('fs');
  return { ...real, promises: { ...real.promises, writeFile: (...args: unknown[]) => mockWriteFile(...args) } };
});

import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PDFDocument } from 'pdf-lib';
import { PAGINA_PT, nombreDocumento, pdfDeLaminas, prefijoArchivo, revisarLaminas } from './planos-proyecto';
import { PlanosProyectoCctvService } from './planos-proyecto.service';

/** PNG de 2 × 1 px válido. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR42mP8z8DwnwEIGAAZBgIBl6p1FQAAAABJRU5ErkJggg==', 'base64');

describe('planos del diseño al proyecto: piezas', () => {
  it('acepta solo PNG de verdad', () => {
    expect(revisarLaminas([{ buffer: PNG }])).toHaveLength(1);
    expect(() => revisarLaminas([])).toThrow(BadRequestException);
    expect(() => revisarLaminas([{ buffer: Buffer.from('%PDF-1.7 no es png') }])).toThrow('La lámina 1 no es una imagen PNG.');
  });

  it('arma un PDF con una página doble carta por lámina', async () => {
    const pdf = await pdfDeLaminas([PNG, PNG, PNG], 'Planos CCTV · Prueba · R3');
    const leido = await PDFDocument.load(pdf);
    expect(leido.getPageCount()).toBe(3);
    const { width, height } = leido.getPage(0).getSize();
    expect([width, height]).toEqual([PAGINA_PT.ancho, PAGINA_PT.alto]);
    expect(leido.getTitle()).toBe('Planos CCTV · Prueba · R3');
  });

  it('el prefijo no confunde el diseño 1 con el 12', () => {
    expect(`${prefijoArchivo(12)}r1.pdf`.startsWith(prefijoArchivo(1))).toBe(false);
    expect(nombreDocumento('  IPADE   Renovación ', 4)).toBe('Planos CCTV · IPADE Renovación · R4');
  });
});

describe('PlanosProyectoCctvService.enviar', () => {
  const actor = { id: 20, roleKey: 'coord_operaciones', isSuperAdmin: false, email: null };
  function armar(extra: { diseno?: unknown; proyecto?: unknown; actividad?: unknown } = {}) {
    const prisma = {
      activity: {
        findMany: jest.fn().mockResolvedValue([{ id: 55, anNumber: 'AN-0055', titulo: 'Plano de cámaras bodega norte', projectId: 9 }]),
        findFirst: jest.fn().mockResolvedValue('actividad' in extra ? extra.actividad : { id: 55, projectId: null }),
        update: jest.fn().mockResolvedValue({}),
      },
      cctvDiseno: { findFirst: jest.fn().mockResolvedValue('diseno' in extra ? extra.diseno : { id: 3, nombre: 'CCTV test' }) },
      operationalProject: { findFirst: jest.fn().mockResolvedValue('proyecto' in extra ? extra.proyecto : { id: 9 }), findMany: jest.fn() },
      projectDocument: {
        deleteMany: jest.fn().mockReturnValue('borrar'),
        create: jest.fn().mockReturnValue('crear'),
        findFirst: jest.fn().mockResolvedValue({ id: 77, nombre: 'Planos CCTV · CCTV test · R5', fileUrl: '/uploads/project-docs/cctv-3-r5.pdf', createdAt: new Date('2026-12-14T03:00:00Z'), project: { id: 9, title: 'IPADE', client: { name: 'IPADE' } } }),
      },
      $transaction: jest.fn().mockResolvedValue([]),
    };
    const disenos = { exigirAcceso: jest.fn().mockResolvedValue(undefined) };
    return { prisma, disenos, svc: new PlanosProyectoCctvService(prisma as any, disenos as any) };
  }

  beforeEach(() => mockWriteFile.mockReset());

  it('guarda el PDF, reemplaza la revisión anterior del mismo diseño y devuelve el vínculo', async () => {
    const { prisma, svc } = armar();
    const r = await svc.enviar(actor, 3, { proyectoId: '9', version: '5' }, [{ buffer: PNG }], 1);
    expect(mockWriteFile).toHaveBeenCalledTimes(1);
    expect(String(mockWriteFile.mock.calls[0][0])).toMatch(/cctv-3-r5-\d+-[0-9a-f]{8}\.pdf$/);
    expect(prisma.projectDocument.deleteMany).toHaveBeenCalledWith({ where: { projectId: 9, fileUrl: { startsWith: '/uploads/project-docs/cctv-3-' } } });
    expect(prisma.projectDocument.create.mock.calls[0][0].data).toMatchObject({ projectId: 9, kind: 'PLANO', nombre: 'Planos CCTV · CCTV test · R5', mimeType: 'application/pdf', uploadedById: 20 });
    expect(prisma.operationalProject.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 9, companyId: 1, deletedAt: null } }));
    expect(r?.proyecto).toEqual({ id: 9, nombre: 'IPADE', cliente: 'IPADE' });
  });

  it('no cruza de empresa: proyecto ajeno o diseño ajeno es 404 y no escribe nada', async () => {
    const otro = armar({ proyecto: null });
    await expect(otro.svc.enviar(actor, 3, { proyectoId: 9 }, [{ buffer: PNG }], 1)).rejects.toBeInstanceOf(NotFoundException);
    const sinDiseno = armar({ diseno: null });
    await expect(sinDiseno.svc.enviar(actor, 3, { proyectoId: 9 }, [{ buffer: PNG }], 1)).rejects.toBeInstanceOf(NotFoundException);
    expect(mockWriteFile).not.toHaveBeenCalled();
  });

  it('pide el proyecto', async () => {
    const { svc } = armar();
    await expect(svc.enviar(actor, 3, {}, [{ buffer: PNG }], 1)).rejects.toThrow('Elige el proyecto.');
  });

  /**
   * Puntos 3.16 y 8.6 (Adam, 13-12-2026): «Cuando hace un plano uno de los arquitectos para un proyecto… tiene que
   * poder llenarlo en el sistema… y tiene que verse dentro de cada proyecto», contado como actividad con su tiempo.
   * Igual que la cotización: el plano se liga a la actividad de quien lo hizo.
   */
  describe('el plano cuenta como actividad (3.16, 8.6)', () => {
    const MIAS_Y_ABIERTAS = {
      companyId: 1,
      deletedAt: null,
      fechaFinalizacion: null,
      OR: [{ responsableId: 20 }, { assignees: { some: { userId: 20 } } }],
    };

    it('ofrece mis actividades abiertas de ese proyecto, o sin proyecto, para decir de cuál sale el plano', async () => {
      const { prisma, svc } = armar();
      const r = await svc.actividadesParaPlano(actor, 9, 1);
      expect(prisma.activity.findMany.mock.calls[0][0].where).toEqual({ ...MIAS_Y_ABIERTAS, AND: [{ OR: [{ projectId: 9 }, { projectId: null }] }] });
      expect(r).toEqual([{ id: 55, folio: 'AN-0055', titulo: 'Plano de cámaras bodega norte', delProyecto: true }]);
    });

    it('al mandar los planos con su actividad, la actividad queda ligada al diseño y al proyecto', async () => {
      const { prisma, svc } = armar();
      await svc.enviar(actor, 3, { proyectoId: '9', version: '5', actividadId: '55' }, [{ buffer: PNG }], 1);
      expect(prisma.activity.findFirst.mock.calls[0][0].where).toEqual({ ...MIAS_Y_ABIERTAS, id: 55, AND: [{ OR: [{ projectId: 9 }, { projectId: null }] }] });
      expect(prisma.activity.update).toHaveBeenCalledWith({ where: { id: 55 }, data: { cctvDisenoId: 3, projectId: 9 } });
    });

    it('una actividad que ya es del proyecto no cambia de proyecto', async () => {
      const { prisma, svc } = armar({ actividad: { id: 55, projectId: 9 } });
      await svc.enviar(actor, 3, { proyectoId: 9, actividadId: 55 }, [{ buffer: PNG }], 1);
      expect(prisma.activity.update).toHaveBeenCalledWith({ where: { id: 55 }, data: { cctvDisenoId: 3 } });
    });

    it('una actividad ajena, cerrada o de otro proyecto se rechaza antes de escribir nada', async () => {
      const { prisma, svc } = armar({ actividad: null });
      await expect(svc.enviar(actor, 3, { proyectoId: 9, actividadId: 55 }, [{ buffer: PNG }], 1)).rejects.toThrow(
        'Esa actividad no es tuya, ya se cerró o es de otro proyecto.',
      );
      expect(mockWriteFile).not.toHaveBeenCalled();
      expect(prisma.activity.update).not.toHaveBeenCalled();
    });

    it('sin actividad los planos se mandan igual que antes', async () => {
      const { prisma, svc } = armar();
      await svc.enviar(actor, 3, { proyectoId: 9 }, [{ buffer: PNG }], 1);
      expect(prisma.activity.findFirst).not.toHaveBeenCalled();
      expect(prisma.activity.update).not.toHaveBeenCalled();
      expect(mockWriteFile).toHaveBeenCalledTimes(1);
    });
  });
});
