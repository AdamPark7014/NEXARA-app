import { LecturaVehiculoService } from './lectura-vehiculo.service.js';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const sharp = require('sharp');

const datos = { total: 663, fecha: '2026-12-10', comercio: 'La Fonda', folio: 'T-20450', litros: null, precioLitro: null, esTicket: true, legible: true, dudosos: [] };
const claude = { disponible: () => true, json: jest.fn() };
const nueva = () => new LecturaVehiculoService(claude as never);
let foto: Buffer;

beforeAll(async () => {
  foto = await sharp({ create: { width: 900, height: 1600, channels: 3, background: '#333' } })
    .composite([{ input: await sharp({ create: { width: 500, height: 1300, channels: 3, background: '#f5f5f5' } }).png().toBuffer(), left: 200, top: 150 }])
    .jpeg().toBuffer();
});
beforeEach(() => claude.json.mockReset());

describe('leer un ticket', () => {
  it('lo lee dos veces con la foto preparada distinto, y una sola vez paga', async () => {
    claude.json.mockResolvedValue({ datos });
    const s = nueva();
    expect(await s.leerTicket(1, foto)).toMatchObject({ importe: 663, folio: 'T-20450', dudosos: [] });
    await s.leerTicket(1, foto);
    expect(claude.json).toHaveBeenCalledTimes(2);
    const [a, b] = claude.json.mock.calls.map(([p]) => p.imagenes[0].base64);
    expect(a).not.toBe(b);
    const tam = await Promise.all([a, b].map((x) => sharp(Buffer.from(x, 'base64')).metadata()));
    expect(tam[0].width).toBeLessThan(700); // recortada al papel
    expect(tam[1]).toMatchObject({ width: 900, height: 1600 }); // entera
  });

  it('lo que no coincide queda dudoso', async () => {
    claude.json.mockResolvedValueOnce({ datos }).mockResolvedValueOnce({ datos: { ...datos, folio: 'T-20456' } });
    expect(await nueva().leerTicket(1, foto)).toMatchObject({ dudosos: ['folio'] });
  });

  it('una segunda lectura que se atora no hace esperar: queda la primera', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    try {
      claude.json.mockResolvedValueOnce({ datos }).mockReturnValueOnce(new Promise(() => undefined));
      const r = nueva().leerTicket(1, foto);
      while (jest.getTimerCount() === 0) await new Promise((l) => setImmediate(l));
      await jest.advanceTimersByTimeAsync(5_000);
      expect(await r).toMatchObject({ importe: 663 });
    } finally {
      jest.useRealTimers();
    }
  });

  it('si una lectura falla vale la otra; si fallan las dos, se dice el error', async () => {
    claude.json.mockResolvedValueOnce({ datos }).mockRejectedValueOnce(new Error('tarde'));
    expect(await nueva().leerTicket(1, foto)).toMatchObject({ importe: 663 });
    claude.json.mockRejectedValueOnce(new Error('sin saldo')).mockResolvedValueOnce({ datos });
    expect(await nueva().leerTicket(1, foto)).toMatchObject({ importe: 663 });
    claude.json.mockRejectedValue(new Error('sin saldo'));
    await expect(nueva().leerTicket(1, foto)).rejects.toThrow('sin saldo');
  });
});
