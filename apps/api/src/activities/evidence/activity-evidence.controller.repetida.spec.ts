import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { deletePhotoFile, saveBase64Pdf, saveBase64Photo } from '../../common/file-upload.util';
import { ActivityEvidenceController } from './activity-evidence.controller';

/**
 * Higiene de disco: cada reenvío en base64 se escribe con un nombre nuevo. Si el envío se rechaza, o responde con lo que
 * ya estaba guardado, ese archivo es un huérfano y se borra. Solo se borra lo que ESTE envío escribió.
 */
jest.mock('../../common/file-upload.util', () => ({
  saveBase64Photo: jest.fn(),
  saveBase64Pdf: jest.fn(),
  deletePhotoFile: jest.fn(),
}));

const BASE64 = `data:image/jpeg;base64,${'A'.repeat(400)}`;
const BASE64_PDF = `data:application/pdf;base64,${'A'.repeat(400)}`;
const REQ = { user: { id: 3 } };

let escrituras = 0;
function armar(servicio: Partial<Record<string, jest.Mock>>) {
  const service: any = { archivoEnUso: jest.fn().mockResolvedValue(false), ...servicio };
  const controlador = new ActivityEvidenceController(service, {} as any, {} as any, {} as any, {} as any);
  return { controlador, service };
}

beforeEach(() => {
  escrituras = 0;
  jest.clearAllMocks();
  (saveBase64Photo as jest.Mock).mockImplementation(() => `/activities/nueva-${++escrituras}.jpg`);
  (saveBase64Pdf as jest.Mock).mockImplementation(() => `/activities/nueva-${++escrituras}.pdf`);
});

const borrados = () => (deletePhotoFile as jest.Mock).mock.calls.map(([url]) => url);

describe('foto de entrada', () => {
  const body = { photoUrl: BASE64, latitude: 19.04, longitude: -98.2 };

  it('éxito normal: la fila usa el archivo nuevo y no se borra nada', async () => {
    const fila = { id: 1, entryPhotoUrl: '/activities/nueva-1.jpg' };
    const { controlador, service } = armar({ saveEntryPhoto: jest.fn().mockResolvedValue(fila) });
    expect(await controlador.saveEntryPhoto('7', body, REQ, 1)).toBe(fila);
    expect(service.saveEntryPhoto).toHaveBeenCalledWith(7, 3, '/activities/nueva-1.jpg', 19.04, -98.2, 1, null, null);
    expect(borrados()).toEqual([]);
  });

  it('éxito por repetición: se borra el archivo nuevo y no el guardado', async () => {
    const fila = { id: 1, entryPhotoUrl: '/activities/guardada.jpg' };
    const { controlador } = armar({ saveEntryPhoto: jest.fn().mockResolvedValue(fila) });
    expect(await controlador.saveEntryPhoto('7', body, REQ, 1)).toBe(fila);
    expect(borrados()).toEqual(['/activities/nueva-1.jpg']);
    expect(borrados()).not.toContain('/activities/guardada.jpg');
  });

  it('rechazo: se borra el archivo recién escrito y el error sale igual', async () => {
    const error = new BadRequestException({ message: 'Tu foto de entrada ya quedó guardada.', code: 'FOTO_ENTRADA_YA_GUARDADA' });
    const { controlador, service } = armar({ saveEntryPhoto: jest.fn().mockRejectedValue(error) });
    await expect(controlador.saveEntryPhoto('7', body, REQ, 1)).rejects.toBe(error);
    expect(service.archivoEnUso).toHaveBeenCalledWith(7, 3, 1, '/activities/nueva-1.jpg');
    expect(borrados()).toEqual(['/activities/nueva-1.jpg']);
  });

  it('un rechazo que llega DESPUÉS de guardar no borra la foto: la evidencia ya la usa', async () => {
    const { controlador } = armar({
      saveEntryPhoto: jest.fn().mockRejectedValue(new Error('falló un aviso')),
      archivoEnUso: jest.fn().mockResolvedValue(true),
    });
    await expect(controlador.saveEntryPhoto('7', body, REQ, 1)).rejects.toThrow('falló un aviso');
    expect(borrados()).toEqual([]);
  });

  it('si no se puede saber si la evidencia la usa, el archivo se queda', async () => {
    const { controlador } = armar({
      saveEntryPhoto: jest.fn().mockRejectedValue(new ForbiddenException('no')),
      archivoEnUso: jest.fn().mockRejectedValue(new Error('base caída')),
    });
    await expect(controlador.saveEntryPhoto('7', body, REQ, 1)).rejects.toBeInstanceOf(ForbiddenException);
    expect(borrados()).toEqual([]);
  });

  it('el cliente que manda una URL (no base64) nunca borra nada, ni al rechazar ni al repetir', async () => {
    const url = { photoUrl: '/activities/de-otro-envio.jpg', latitude: 19.04, longitude: -98.2 };
    const repetido = armar({ saveEntryPhoto: jest.fn().mockResolvedValue({ entryPhotoUrl: '/activities/guardada.jpg' }) });
    await repetido.controlador.saveEntryPhoto('7', url, REQ, 1);
    const rechazado = armar({ saveEntryPhoto: jest.fn().mockRejectedValue(new BadRequestException('no')) });
    await expect(rechazado.controlador.saveEntryPhoto('7', url, REQ, 1)).rejects.toBeInstanceOf(BadRequestException);
    expect(saveBase64Photo).not.toHaveBeenCalled();
    expect(deletePhotoFile).not.toHaveBeenCalled();
    expect(rechazado.service.archivoEnUso).not.toHaveBeenCalled();
  });

  it('si no se pudo ni escribir el archivo, el error sale tal cual y no se borra nada', async () => {
    (saveBase64Photo as jest.Mock).mockImplementationOnce(() => {
      throw new BadRequestException('La foto no es válida');
    });
    const { controlador, service } = armar({ saveEntryPhoto: jest.fn() });
    await expect(controlador.saveEntryPhoto('7', body, REQ, 1)).rejects.toThrow('La foto no es válida');
    expect(service.saveEntryPhoto).not.toHaveBeenCalled();
    expect(deletePhotoFile).not.toHaveBeenCalled();
  });
});

describe('foto de salida', () => {
  const body = { photoUrl: BASE64, latitude: 19.04, longitude: -98.2, mockLocation: true };

  it('éxito normal no borra; repetición borra solo el nuevo; rechazo borra el nuevo', async () => {
    const normal = armar({ saveExitPhoto: jest.fn().mockResolvedValue({ exitPhotoUrl: '/activities/nueva-1.jpg' }) });
    await normal.controlador.saveExitPhoto('7', body, REQ, 1);
    expect(normal.service.saveExitPhoto).toHaveBeenCalledWith(7, 3, '/activities/nueva-1.jpg', 19.04, -98.2, 1, true);
    expect(borrados()).toEqual([]);

    const repetido = armar({ saveExitPhoto: jest.fn().mockResolvedValue({ exitPhotoUrl: '/activities/guardada.jpg' }) });
    await repetido.controlador.saveExitPhoto('7', body, REQ, 1);
    expect(borrados()).toEqual(['/activities/nueva-2.jpg']);

    const rechazado = armar({ saveExitPhoto: jest.fn().mockRejectedValue(new ForbiddenException('en revisión')) });
    await expect(rechazado.controlador.saveExitPhoto('7', body, REQ, 1)).rejects.toBeInstanceOf(ForbiddenException);
    expect(borrados()).toEqual(['/activities/nueva-2.jpg', '/activities/nueva-3.jpg']);
  });
});

describe('fotos de evidencia', () => {
  it('repetición: se borran los archivos nuevos y las fotos guardadas no se tocan', async () => {
    const fila = { evidencePhotos: ['/activities/g1.jpg', '/activities/g2.jpg'] };
    const { controlador, service } = armar({ saveEvidencePhotos: jest.fn().mockResolvedValue(fila) });
    await controlador.saveEvidencePhotos('7', { photoUrls: [BASE64, BASE64], photoGeo: undefined }, REQ, 1);
    expect(service.saveEvidencePhotos).toHaveBeenCalledWith(7, 3, ['/activities/nueva-1.jpg', '/activities/nueva-2.jpg'], 1, undefined);
    expect(borrados()).toEqual(['/activities/nueva-1.jpg', '/activities/nueva-2.jpg']);
  });

  it('éxito normal: las fotos nuevas quedaron en la lista y no se borra ninguna', async () => {
    const fila = { evidencePhotos: ['/activities/de-borrador.jpg', '/activities/nueva-1.jpg', '/activities/nueva-2.jpg'] };
    const { controlador } = armar({ saveEvidencePhotos: jest.fn().mockResolvedValue(fila) });
    await controlador.saveEvidencePhotos('7', { photoUrls: ['/activities/de-borrador.jpg', BASE64, BASE64] }, REQ, 1);
    expect(borrados()).toEqual([]);
  });

  it('las URLs que manda el cliente nunca se borran, aunque el envío se rechace', async () => {
    const { controlador } = armar({ saveEvidencePhotos: jest.fn().mockRejectedValue(new BadRequestException('paso')) });
    await expect(
      controlador.saveEvidencePhotos('7', { photoUrls: ['/activities/de-borrador.jpg', BASE64] }, REQ, 1),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(borrados()).toEqual(['/activities/nueva-1.jpg']);
  });

  it('si la segunda foto no se puede escribir, la primera no queda huérfana', async () => {
    (saveBase64Photo as jest.Mock)
      .mockImplementationOnce(() => '/activities/nueva-1.jpg')
      .mockImplementationOnce(() => {
        throw new BadRequestException('La foto no es válida');
      });
    const { controlador, service } = armar({ saveEvidencePhotos: jest.fn() });
    await expect(controlador.saveEvidencePhotos('7', { photoUrls: [BASE64, BASE64] }, REQ, 1)).rejects.toThrow('La foto no es válida');
    expect(service.saveEvidencePhotos).not.toHaveBeenCalled();
    expect(borrados()).toEqual(['/activities/nueva-1.jpg']);
  });

  it('sin la lista de fotos el error es el de siempre (no revienta distinto)', async () => {
    const { controlador } = armar({ saveEvidencePhotos: jest.fn() });
    await expect(controlador.saveEvidencePhotos('7', {} as any, REQ, 1)).rejects.toBeInstanceOf(TypeError);
    expect(deletePhotoFile).not.toHaveBeenCalled();
  });
});

describe('borrador de evidencia', () => {
  it('doble toque: el archivo del segundo se borra y la foto guardada se queda', async () => {
    const fila = { evidencePhotos: ['/activities/guardada.jpg'] };
    const { controlador, service } = armar({ addEvidencePhoto: jest.fn().mockResolvedValue(fila) });
    await controlador.addEvidencePhoto('7', { photoUrl: BASE64, photoGeo: null }, REQ, 1);
    expect(service.addEvidencePhoto).toHaveBeenCalledWith(7, 3, '/activities/nueva-1.jpg', null, 1);
    expect(borrados()).toEqual(['/activities/nueva-1.jpg']);
  });

  it('foto nueva de verdad: queda en la lista y no se borra', async () => {
    const fila = { evidencePhotos: ['/activities/guardada.jpg', '/activities/nueva-1.jpg'] };
    const { controlador } = armar({ addEvidencePhoto: jest.fn().mockResolvedValue(fila) });
    await controlador.addEvidencePhoto('7', { photoUrl: BASE64 }, REQ, 1);
    expect(borrados()).toEqual([]);
  });
});

describe('hoja de servicio PDF', () => {
  it('éxito normal no borra; repetición y rechazo borran el PDF nuevo', async () => {
    const normal = armar({ saveServiceSheetPdf: jest.fn().mockResolvedValue({ serviceSheetPdfUrl: '/activities/nueva-1.pdf' }) });
    await normal.controlador.saveServiceSheetPdf('7', { pdfUrl: BASE64_PDF }, REQ, 1);
    expect(borrados()).toEqual([]);

    const repetido = armar({ saveServiceSheetPdf: jest.fn().mockResolvedValue({ serviceSheetPdfUrl: '/activities/guardada.pdf' }) });
    await repetido.controlador.saveServiceSheetPdf('7', { pdfUrl: BASE64_PDF }, REQ, 1);
    expect(borrados()).toEqual(['/activities/nueva-2.pdf']);

    const rechazado = armar({ saveServiceSheetPdf: jest.fn().mockRejectedValue(new BadRequestException('paso')) });
    await expect(rechazado.controlador.saveServiceSheetPdf('7', { pdfUrl: BASE64_PDF }, REQ, 1)).rejects.toBeInstanceOf(BadRequestException);
    expect(borrados()).toEqual(['/activities/nueva-2.pdf', '/activities/nueva-3.pdf']);
  });

  it('una ruta de PDF que manda el cliente nunca se borra', async () => {
    const { controlador } = armar({ saveServiceSheetPdf: jest.fn().mockResolvedValue({ serviceSheetPdfUrl: '/activities/guardada.pdf' }) });
    await controlador.saveServiceSheetPdf('7', { pdfUrl: '/activities/otra.pdf' }, REQ, 1);
    expect(saveBase64Pdf).not.toHaveBeenCalled();
    expect(deletePhotoFile).not.toHaveBeenCalled();
  });
});
