import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { conReintentos, esNegativa } from "./reintentar";

describe("conReintentos", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const correr = async (ms = 0) => void (await vi.advanceTimersByTimeAsync(ms));

  it("si falla la conexión vuelve a preguntar solo y avisa del fallo una vez", async () => {
    const pedir = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockRejectedValueOnce(new Error("HTTP 502")).mockResolvedValue("sí");
    const llega = vi.fn();
    const falla = vi.fn();
    conReintentos(pedir, llega, falla);
    await correr();
    expect(falla).toHaveBeenCalledTimes(1);
    await correr(2_000);
    expect(pedir).toHaveBeenCalledTimes(2);
    await correr(8_000);
    expect(llega).toHaveBeenCalledWith("sí");
    expect(falla).toHaveBeenCalledTimes(1);
    await correr(120_000);
    expect(pedir).toHaveBeenCalledTimes(3);
  });

  it("agotados los intentos, al volver la señal pregunta otra vez", async () => {
    const pedir = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const llega = vi.fn();
    conReintentos(pedir, llega);
    await correr(60_000);
    expect(pedir).toHaveBeenCalledTimes(4);
    pedir.mockResolvedValue("sí");
    window.dispatchEvent(new Event("online"));
    await correr();
    expect(llega).toHaveBeenCalledWith("sí");
  });

  it("un «no» del servidor no se repite, ni se pregunta después de desmontar", async () => {
    const no = vi.fn().mockRejectedValue(new Error('{"statusCode":403,"message":"No"}'));
    conReintentos(no, vi.fn());
    await correr(120_000);
    window.dispatchEvent(new Event("online"));
    await correr();
    expect(no).toHaveBeenCalledTimes(1);

    const caida = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const dejar = conReintentos(caida, vi.fn());
    await correr();
    dejar();
    await correr(120_000);
    window.dispatchEvent(new Event("online"));
    expect(caida).toHaveBeenCalledTimes(1);
  });

  it("reconoce la negativa por el código, no por un número suelto", () => {
    expect(esNegativa(new Error("HTTP 401"))).toBe(true);
    expect(esNegativa(new Error("HTTP 503"))).toBe(false);
    expect(esNegativa(new Error('{"statusCode":500,"message":"fila 403"}'))).toBe(false);
  });
});
