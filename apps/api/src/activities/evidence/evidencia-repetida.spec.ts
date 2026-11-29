import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  archivoEnFila,
  candidataARepeticion,
  crearComparador,
  esRepeticion,
  huellaDeBytes,
  leerFotoGuardada,
  mismoArchivo,
  mismosDatos,
  pasoYaPasado,
  rutaDeFotoGuardada,
  type LectorDeArchivos,
} from './evidencia-repetida';

/** Archivos de verdad en una carpeta temporal: `UPLOADS_ROOT` es lo que usa `getUploadSubdir`. */
let raiz: string;
let carpeta: string;
const antes = process.env.UPLOADS_ROOT;

const bytes = (texto: string) => Buffer.from(texto, 'utf8');
function guardar(nombre: string, contenido: string | Buffer): string {
  fs.writeFileSync(path.join(carpeta, nombre), contenido);
  return `/activities/${nombre}`;
}

beforeAll(() => {
  raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'evidencia-repetida-'));
  process.env.UPLOADS_ROOT = raiz;
  carpeta = path.join(raiz, 'activities');
  fs.mkdirSync(carpeta, { recursive: true });
});

afterAll(() => {
  if (antes === undefined) delete process.env.UPLOADS_ROOT;
  else process.env.UPLOADS_ROOT = antes;
  fs.rmSync(raiz, { recursive: true, force: true });
});

describe('huellaDeBytes', () => {
  it('es el SHA-256 en hexadecimal', () => {
    expect(huellaDeBytes(bytes('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('rutaDeFotoGuardada: solo lo que el servidor escribió', () => {
  it('acepta las formas propias y las resuelve dentro de uploads/activities', () => {
    for (const url of [
      '/activities/1758150000000-abc.jpg',
      '/uploads/activities/1758150000000-abc.jpg',
      '/api/uploads/activities/1758150000000-abc.jpg',
      '/api/activities/1758150000000-abc.jpg',
    ]) {
      expect(rutaDeFotoGuardada(url)).toBe(path.join(carpeta, '1758150000000-abc.jpg'));
    }
  });

  it('cualquier otra forma es null: nunca sale de la carpeta', () => {
    for (const url of [
      '/activities/../secreto.jpg',
      '/activities/..',
      '/activities/.',
      '/activities/.env',
      '/activities/a/b.jpg',
      '/activities/a\\b.jpg',
      '/activities/..\\x.jpg',
      '/activities/%2e%2e%2fx.jpg',
      '/activities/',
      '/users/avatar.jpg',
      '/clients/doc.pdf',
      '/other/activities/a.jpg',
      'activities/a.jpg',
      'https://app.nexara.com.mx/uploads/activities/a.jpg',
      'C:/activities/a.jpg',
      '/activities/a.jpg\n',
      '/activities/a.jpg?x=1',
      `/activities/${'a'.repeat(121)}`,
      '',
      null,
      undefined,
      42,
      {},
    ]) {
      expect(`${String(url)} → ${rutaDeFotoGuardada(url)}`).toBe(`${String(url)} → null`);
    }
  });
});

describe('leerFotoGuardada', () => {
  it('lee un archivo guardado y da null si falta o no es una ruta propia', async () => {
    const url = guardar('leer.jpg', bytes('contenido'));
    expect((await leerFotoGuardada(url))?.toString('utf8')).toBe('contenido');
    expect(await leerFotoGuardada('/activities/no-existe.jpg')).toBeNull();
    expect(await leerFotoGuardada('/activities/../leer.jpg')).toBeNull();
    expect(await leerFotoGuardada('https://otro.sitio/activities/leer.jpg')).toBeNull();
  });
});

describe('mismoArchivo', () => {
  it('la misma foto con otro nombre de archivo es la misma', async () => {
    const a = guardar('foto-1.jpg', bytes('misma foto'));
    const b = guardar('foto-2.jpg', bytes('misma foto'));
    expect(await mismoArchivo(a, b)).toBe(true);
  });

  it('fotos distintas no lo son (aunque pesen igual)', async () => {
    const a = guardar('d1.jpg', bytes('foto AAAA'));
    const b = guardar('d2.jpg', bytes('foto BBBB'));
    expect(await mismoArchivo(a, b)).toBe(false);
  });

  it('la misma URL es la misma sin leer nada', async () => {
    const lector: LectorDeArchivos = { leer: jest.fn(async () => null), tamano: jest.fn(async () => null) };
    expect(await mismoArchivo('/activities/x.jpg', '/activities/x.jpg', lector)).toBe(true);
    expect(lector.leer).not.toHaveBeenCalled();
    expect(lector.tamano).not.toHaveBeenCalled();
  });

  it('falta alguno, no es una ruta propia o está fuera de /activities/: falso', async () => {
    const a = guardar('existe.jpg', bytes('x'));
    expect(await mismoArchivo(a, null)).toBe(false);
    expect(await mismoArchivo(undefined, a)).toBe(false);
    expect(await mismoArchivo('', '')).toBe(false);
    expect(await mismoArchivo(a, '/activities/../existe.jpg')).toBe(false);
    expect(await mismoArchivo(a, '/users/existe.jpg')).toBe(false);
  });

  it('un archivo borrado no coincide con nada, ni con otro borrado', async () => {
    const a = guardar('borrado-1.jpg', bytes('x'));
    const b = guardar('borrado-2.jpg', bytes('x'));
    fs.unlinkSync(path.join(carpeta, 'borrado-1.jpg'));
    expect(await mismoArchivo(a, b)).toBe(false);
    fs.unlinkSync(path.join(carpeta, 'borrado-2.jpg'));
    expect(await mismoArchivo(a, b)).toBe(false);
  });

  it('si el lector falla no lanza: es falso', async () => {
    const lector: LectorDeArchivos = {
      leer: async () => {
        throw new Error('disco');
      },
      tamano: async () => {
        throw new Error('disco');
      },
    };
    expect(await mismoArchivo('/activities/a.jpg', '/activities/b.jpg', lector)).toBe(false);
  });

  it('tamaños distintos se descartan sin abrir los archivos', async () => {
    const leer = jest.fn(async () => bytes('x'));
    const lector: LectorDeArchivos = { leer, tamano: async (u) => (u.endsWith('a.jpg') ? 10 : 11) };
    expect(await mismoArchivo('/activities/a.jpg', '/activities/b.jpg', lector)).toBe(false);
    expect(leer).not.toHaveBeenCalled();
  });

  it('comparar una foto con varias guardadas la lee una sola vez', async () => {
    const leer = jest.fn(async (u: string) => bytes(u.includes('nueva') ? 'N' : `g-${u}`));
    const comparador = crearComparador({ leer });
    for (const g of ['/activities/g1.jpg', '/activities/g2.jpg', '/activities/g3.jpg']) {
      expect(await comparador.mismo(g, '/activities/nueva.jpg')).toBe(false);
    }
    expect(leer.mock.calls.filter(([u]) => u === '/activities/nueva.jpg')).toHaveLength(1);
  });
});

describe('mismosDatos', () => {
  it('las mismas llaves en otro orden son los mismos datos, también anidadas', () => {
    expect(mismosDatos({ a: 1, b: { x: 1, y: [1, { p: 1, q: 2 }] } }, { b: { y: [1, { q: 2, p: 1 }], x: 1 }, a: 1 })).toBe(true);
  });

  it('un valor distinto, una llave de más o un arreglo en otro orden: no', () => {
    expect(mismosDatos({ a: 1, b: 2 }, { a: 1, b: 3 })).toBe(false);
    expect(mismosDatos({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(mismosDatos({ l: [1, 2] }, { l: [2, 1] })).toBe(false);
    expect(mismosDatos({ a: '1' }, { a: 1 })).toBe(false);
  });

  it('una llave sin valor cuenta como ausente (igual que JSON) y sin datos nunca coincide', () => {
    expect(mismosDatos({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(mismosDatos(null, null)).toBe(false);
    expect(mismosDatos(undefined, {})).toBe(false);
    expect(mismosDatos({}, null)).toBe(false);
  });

  it('datos absurdamente profundos no lanzan: son distintos', () => {
    let hondo: any = { fin: true };
    for (let i = 0; i < 200; i++) hondo = { dentro: hondo };
    expect(mismosDatos(hondo, hondo)).toBe(false);
  });
});

describe('pasoYaPasado', () => {
  it('solo cuenta lo que quedó atrás; el paso en que está o los anteriores no', () => {
    expect(pasoYaPasado('entrada', 'ENTRY_PHOTO')).toBe(false);
    expect(pasoYaPasado('entrada', 'EVIDENCE_PHOTOS')).toBe(true);
    expect(pasoYaPasado('entrada', 'COMPLETED')).toBe(true);
    expect(pasoYaPasado('fotos', 'ENTRY_PHOTO')).toBe(false);
    expect(pasoYaPasado('fotos', 'EVIDENCE_PHOTOS')).toBe(false);
    expect(pasoYaPasado('fotos', 'SERVICE_SHEET_DATA')).toBe(true);
    expect(pasoYaPasado('salida', 'EXIT_PHOTO')).toBe(false);
    expect(pasoYaPasado('salida', 'COMPLETED')).toBe(true);
  });

  it('un status que no se conoce nunca es «ya pasó»', () => {
    expect(pasoYaPasado('entrada', 'OTRA_COSA')).toBe(false);
    expect(pasoYaPasado('entrada', null)).toBe(false);
    expect(pasoYaPasado('entrada', undefined)).toBe(false);
  });
});

describe('esRepeticion', () => {
  const FECHA = new Date('2026-11-20T15:00:00Z');

  it('entrada: status distinto y la misma foto → sí', async () => {
    const a = guardar('en-1.jpg', bytes('entrada'));
    const b = guardar('en-2.jpg', bytes('entrada'));
    expect(await esRepeticion('entrada', { status: 'EVIDENCE_PHOTOS', entryPhotoUrl: a }, { photoUrl: b })).toBe(true);
  });

  it('entrada: otra foto → no', async () => {
    const a = guardar('en-3.jpg', bytes('entrada uno'));
    const b = guardar('en-4.jpg', bytes('entrada dos'));
    expect(await esRepeticion('entrada', { status: 'EVIDENCE_PHOTOS', entryPhotoUrl: a }, { photoUrl: b })).toBe(false);
  });

  it('entrada: volvió al paso (status ENTRY_PHOTO) con la misma foto → NO es repetición', async () => {
    const a = guardar('en-5.jpg', bytes('entrada'));
    const b = guardar('en-6.jpg', bytes('entrada'));
    expect(await esRepeticion('entrada', { status: 'ENTRY_PHOTO', entryPhotoUrl: a }, { photoUrl: b })).toBe(false);
  });

  it('entrada: sin foto guardada → no', async () => {
    const b = guardar('en-7.jpg', bytes('entrada'));
    expect(await esRepeticion('entrada', { status: 'EVIDENCE_PHOTOS', entryPhotoUrl: null }, { photoUrl: b })).toBe(false);
  });

  it('salida: COMPLETED y la misma foto → sí; en su paso (EXIT_PHOTO) → no', async () => {
    const a = guardar('sa-1.jpg', bytes('salida'));
    const b = guardar('sa-2.jpg', bytes('salida'));
    expect(await esRepeticion('salida', { status: 'COMPLETED', exitPhotoUrl: a }, { photoUrl: b })).toBe(true);
    expect(await esRepeticion('salida', { status: 'EXIT_PHOTO', exitPhotoUrl: a }, { photoUrl: b })).toBe(false);
  });

  it('fotos: un subconjunto de las guardadas → sí; una foto nueva entre ellas → no', async () => {
    const guardadas = ['f-1', 'f-2', 'f-3', 'f-4'].map((n) => guardar(`${n}.jpg`, bytes(n)));
    const fila = { status: 'SERVICE_SHEET_PDF', evidencePhotosUploadedAt: FECHA, evidencePhotos: guardadas };
    const reenvio = ['f-2', 'f-4'].map((n) => guardar(`${n}-r.jpg`, bytes(n)));
    expect(await esRepeticion('fotos', fila, { photoUrls: reenvio })).toBe(true);
    const todas = ['f-1', 'f-2', 'f-3', 'f-4'].map((n) => guardar(`${n}-t.jpg`, bytes(n)));
    expect(await esRepeticion('fotos', fila, { photoUrls: todas })).toBe(true);
    const conUnaNueva = [...todas.slice(0, 3), guardar('f-5-t.jpg', bytes('f-5'))];
    expect(await esRepeticion('fotos', fila, { photoUrls: conUnaNueva })).toBe(false);
  });

  it('fotos: en su paso, sin fecha de envío o sin lista → no', async () => {
    const g = guardar('fp-1.jpg', bytes('fp'));
    const n = guardar('fp-2.jpg', bytes('fp'));
    expect(await esRepeticion('fotos', { status: 'EVIDENCE_PHOTOS', evidencePhotosUploadedAt: FECHA, evidencePhotos: [g] }, { photoUrls: [n] })).toBe(false);
    expect(await esRepeticion('fotos', { status: 'EXIT_PHOTO', evidencePhotosUploadedAt: null, evidencePhotos: [g] }, { photoUrls: [n] })).toBe(false);
    expect(await esRepeticion('fotos', { status: 'EXIT_PHOTO', evidencePhotosUploadedAt: FECHA, evidencePhotos: [g] }, {})).toBe(false);
  });

  it('borrador: la misma foto ya está en la lista → sí, también en el paso actual', async () => {
    const g = guardar('b-1.jpg', bytes('borrador'));
    const n = guardar('b-2.jpg', bytes('borrador'));
    const otra = guardar('b-3.jpg', bytes('otra'));
    const fila = { status: 'EVIDENCE_PHOTOS', evidencePhotos: [guardar('b-0.jpg', bytes('cero')), g] };
    expect(await esRepeticion('borrador', fila, { photoUrl: n })).toBe(true);
    expect(await esRepeticion('borrador', fila, { photoUrl: otra })).toBe(false);
    expect(await esRepeticion('borrador', { ...fila, evidencePhotos: [] }, { photoUrl: n })).toBe(false);
  });

  it('borrador: no cuenta si la persona está en un paso anterior a las fotos', async () => {
    const g = guardar('bp-1.jpg', bytes('borrador'));
    const n = guardar('bp-2.jpg', bytes('borrador'));
    expect(await esRepeticion('borrador', { status: 'ENTRY_PHOTO', evidencePhotos: [g] }, { photoUrl: n })).toBe(false);
  });

  it('hoja PDF: el mismo PDF con el paso ya pasado → sí; otro PDF → no; sin fecha → no', async () => {
    const a = guardar('h-1.pdf', bytes('%PDF hoja'));
    const b = guardar('h-2.pdf', bytes('%PDF hoja'));
    const c = guardar('h-3.pdf', bytes('%PDF otra'));
    const fila = { status: 'SERVICE_SHEET_DATA', serviceSheetUploadedAt: FECHA, serviceSheetPdfUrl: a };
    expect(await esRepeticion('hoja_pdf', fila, { pdfUrl: b })).toBe(true);
    expect(await esRepeticion('hoja_pdf', fila, { pdfUrl: c })).toBe(false);
    expect(await esRepeticion('hoja_pdf', { ...fila, serviceSheetUploadedAt: null }, { pdfUrl: b })).toBe(false);
    expect(await esRepeticion('hoja_pdf', { ...fila, status: 'SERVICE_SHEET_PDF' }, { pdfUrl: b })).toBe(false);
  });

  it('formulario: los mismos datos con otro orden de llaves, con el paso ya pasado → sí; otro valor → no', async () => {
    const fila = { status: 'EXIT_PHOTO', serviceSheetCompletedAt: FECHA, serviceSheetData: { cliente: 'ACME', horas: 2, nota: { a: 1, b: 2 } } };
    expect(await esRepeticion('formulario', fila, { data: { nota: { b: 2, a: 1 }, horas: 2, cliente: 'ACME' } })).toBe(true);
    expect(await esRepeticion('formulario', fila, { data: { cliente: 'ACME', horas: 3, nota: { a: 1, b: 2 } } })).toBe(false);
    expect(await esRepeticion('formulario', { ...fila, status: 'SERVICE_SHEET_DATA' }, { data: fila.serviceSheetData })).toBe(false);
    expect(await esRepeticion('formulario', fila, {})).toBe(false);
  });

  it('candidataARepeticion no lee archivos: un primer envío normal no es candidato', () => {
    expect(candidataARepeticion('entrada', { status: 'ENTRY_PHOTO' })).toBe(false);
    expect(candidataARepeticion('fotos', { status: 'EVIDENCE_PHOTOS' })).toBe(false);
    expect(candidataARepeticion('salida', { status: 'EXIT_PHOTO' })).toBe(false);
  });
});

describe('archivoEnFila', () => {
  const fila = {
    entryPhotoUrl: '/activities/e.jpg',
    exitPhotoUrl: '/activities/s.jpg',
    serviceSheetPdfUrl: '/activities/h.pdf',
    evidencePhotos: ['/activities/f1.jpg', '/activities/f2.jpg'],
  };

  it('dice si la evidencia usa el archivo, en cualquiera de sus campos', () => {
    for (const url of ['/activities/e.jpg', '/activities/s.jpg', '/activities/h.pdf', '/activities/f2.jpg']) {
      expect(archivoEnFila(fila, url)).toBe(true);
    }
    expect(archivoEnFila(fila, '/activities/otra.jpg')).toBe(false);
  });

  it('sin fila o sin URL no hay uso', () => {
    expect(archivoEnFila(null, '/activities/e.jpg')).toBe(false);
    expect(archivoEnFila(undefined, '/activities/e.jpg')).toBe(false);
    expect(archivoEnFila(fila, '')).toBe(false);
  });
});
