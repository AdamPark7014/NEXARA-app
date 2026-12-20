import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ErrorDeRecibos,
  anularRecibo,
  bajarPdfRecibo,
  conformidadDe,
  emitirRecibo,
  errorDeCorreo,
  estadoDeRecibo,
  correosApagados,
  fechaHora,
  firmarRecibo,
  htmlDeCorreo,
  lineaDeTiempoDeCorreo,
  misRecibos,
  ordenarRecibos,
  periodoLargo,
  puedeEmitirA,
  reciboPath,
  reciboVigenteDe,
  recibosDeSemana,
  reenviarRecibo,
  textoConformidad,
  type CorreoDeRecibo,
  type ReciboNomina,
} from "./recibos-nomina";

const recibo = (extra: Partial<ReciboNomina> = {}): ReciboNomina => ({
  id: 1,
  folio: "RN-2026-00001",
  estado: "PENDIENTE_FIRMA",
  userId: 5,
  nombre: "Efraín Pérez",
  puesto: "Instalador",
  semana: "2026-12-14",
  fin: "2026-12-20",
  total: 2790,
  totalLetra: "(dos mil setecientos noventa pesos 00/100 M.N.)",
  moneda: "MXN",
  pagos: [],
  emitidoAt: "2026-12-20T15:00:00Z",
  emitidoPor: "Christian",
  firmadoAt: null,
  firmaEmpleadoUrl: null,
  anuladoAt: null,
  motivoAnulacion: null,
  huella: "ABCD1234",
  correos: [],
  puedeFirmar: true,
  puedeAnular: false,
  puedeReenviar: false,
  ...extra,
});

const correo = (extra: Partial<CorreoDeRecibo> = {}): CorreoDeRecibo => ({
  id: 9,
  tipo: "EMITIDO",
  para: "efrain@example.com",
  asunto: "Tu recibo",
  modo: "real",
  estado: "ENVIADO",
  enviadoAt: null,
  entregadoAt: null,
  abiertoAt: null,
  error: null,
  ...extra,
});

describe("recibos de nómina: orden y estado", () => {
  it("por firmar arriba, luego firmados y al final anulados; lo más reciente primero", () => {
    const lista = ordenarRecibos([
      recibo({ id: 1, estado: "FIRMADO", emitidoAt: "2026-12-06T15:00:00Z" }),
      recibo({ id: 2, estado: "ANULADO", emitidoAt: "2026-12-13T15:00:00Z" }),
      recibo({ id: 3, estado: "PENDIENTE_FIRMA", emitidoAt: "2026-12-13T15:00:00Z" }),
      recibo({ id: 4, estado: "FIRMADO", emitidoAt: "2026-11-29T15:00:00Z" }),
      recibo({ id: 5, estado: "PENDIENTE_FIRMA", emitidoAt: "2026-12-20T15:00:00Z" }),
    ]);
    expect(lista.map((r) => r.id)).toEqual([5, 3, 1, 4, 2]);
  });

  it("no cambia la lista original", () => {
    const original = [recibo({ id: 1, estado: "FIRMADO" }), recibo({ id: 2 })];
    ordenarRecibos(original);
    expect(original.map((r) => r.id)).toEqual([1, 2]);
  });

  it("el recibo vigente de una persona es el que no está anulado", () => {
    const items = [recibo({ id: 1, userId: 5, estado: "ANULADO" }), recibo({ id: 2, userId: 5 }), recibo({ id: 3, userId: 6 })];
    expect(reciboVigenteDe(items, 5)?.id).toBe(2);
    expect(reciboVigenteDe(items, 6)?.id).toBe(3);
    expect(reciboVigenteDe(items, 7)).toBeNull();
    expect(reciboVigenteDe([recibo({ id: 1, userId: 5, estado: "ANULADO" })], 5)).toBeNull();
  });

  it("«Emitir recibo» solo si puede emitir, la semana quedó pagada completa y no hay uno vigente", () => {
    const ok = { puedeEmitir: true, saldo: 0, pagado: 2790, vigente: null };
    expect(puedeEmitirA(ok)).toBe(true);
    expect(puedeEmitirA({ ...ok, puedeEmitir: false })).toBe(false);
    expect(puedeEmitirA({ ...ok, saldo: 1290 })).toBe(false);
    expect(puedeEmitirA({ ...ok, pagado: 0 })).toBe(false);
    expect(puedeEmitirA({ ...ok, vigente: recibo() })).toBe(false);
    expect(puedeEmitirA({ ...ok, saldo: undefined })).toBe(false);
  });

  it("dice «Sin recibo» o el estado del vigente", () => {
    expect(estadoDeRecibo(null)).toEqual({ texto: "Sin recibo", tono: "neutral" });
    expect(estadoDeRecibo(recibo({ estado: "PENDIENTE_FIRMA" }))).toEqual({ texto: "Por firmar", tono: "warning" });
    expect(estadoDeRecibo(recibo({ estado: "FIRMADO" }))).toEqual({ texto: "Firmado", tono: "success" });
  });

  it("la liga del recibo", () => {
    expect(reciboPath(12)).toBe("/erp/recibos-nomina/12");
  });
});

describe("recibos de nómina: palabras", () => {
  it("el periodo se dice como en el PDF", () => {
    expect(periodoLargo("2026-12-14", "2026-12-20")).toBe("14 al 20 de diciembre de 2026");
    expect(periodoLargo("2026-11-30", "2026-12-06")).toBe("30 de noviembre al 6 de diciembre de 2026");
    expect(periodoLargo("2026-12-28", "2027-01-03")).toBe("28 de diciembre de 2026 al 3 de enero de 2027");
  });

  it("el texto de conformidad es el mismo que firma el PDF", () => {
    const t = conformidadDe(recibo(), "NEXARA");
    expect(t).toBe(
      "Yo, Efraín Pérez, recibí de NEXARA la cantidad de $2,790.00 (dos mil setecientos noventa pesos 00/100 M.N.) por concepto de mi pago " +
        "de nómina del periodo 14 al 20 de diciembre de 2026, con el detalle de este recibo. Estoy de acuerdo con el importe y lo firmo de conformidad.",
    );
    expect(textoConformidad({ nombre: "A", total: "$1.00", totalLetra: "uno", periodo: "p", empresa: "E" })).toContain("(uno)");
  });

  it("si el API manda el texto de conformidad, se muestra tal cual y no se arma en el navegador", () => {
    const texto = "Yo, Efraín Pérez, recibí de NEXARA Sistemas S.A. la cantidad de $2,790.00 (texto exacto del PDF).";
    expect(conformidadDe(recibo({ conformidad: texto, empresa: "NEXARA Sistemas S.A." }), "OTRA")).toBe(texto);
    // Vacío o solo espacios = no vino: se arma como antes.
    expect(conformidadDe(recibo({ conformidad: "  " }), "NEXARA")).toContain("recibí de NEXARA la cantidad de $2,790.00");
  });

  it("si solo viene la empresa del recibo, esa gana sobre la consultada aparte", () => {
    expect(conformidadDe(recibo({ empresa: "NEXARA Sistemas S.A." }), "NEXARA")).toContain("recibí de NEXARA Sistemas S.A. la cantidad");
  });

  it("la hora va en México y vacía si no hay fecha", () => {
    expect(fechaHora(null)).toBe("");
    expect(fechaHora("no es fecha")).toBe("");
    expect(fechaHora("2026-12-20T15:41:00Z")).toMatch(/^20 dic(?: 2026)?, 09:41 a\. m\.$/);
    expect(fechaHora("2026-12-20T21:05:00Z")).toMatch(/^20 dic(?: 2026)?, 03:05 p\. m\.$/);
    // En otro año se dice el año.
    expect(fechaHora("2024-03-05T15:41:00Z")).toBe("5 mar 2024, 09:41 a. m.");
  });

  it("la línea de tiempo de un correo va en orden y solo con lo que pasó", () => {
    expect(lineaDeTiempoDeCorreo(correo())).toEqual([]);
    const partes = lineaDeTiempoDeCorreo(
      correo({ enviadoAt: "2026-12-20T15:00:00Z", entregadoAt: "2026-12-20T15:01:00Z", abiertoAt: "2026-12-20T16:00:00Z" }),
    );
    expect(partes).toHaveLength(3);
    expect(partes[0]).toMatch(/^Enviado /);
    expect(partes[1]).toMatch(/^Entregado /);
    expect(partes[2]).toMatch(/^Abierto /);
  });

  it("«correos apagados» solo cuando todos quedaron sin mandar por el envío apagado", () => {
    const apagado = correo({ estado: "NO_ENVIADO", modo: "apagado" });
    expect(correosApagados([])).toBe(false);
    expect(correosApagados([apagado, apagado])).toBe(true);
    expect(correosApagados([apagado, correo({ estado: "ENTREGADO" })])).toBe(false);
    expect(correosApagados([correo({ estado: "REBOTADO", modo: "real" })])).toBe(false);
  });

  it("el error de un correo se dice en español sencillo", () => {
    expect(errorDeCorreo(correo({ estado: "ENTREGADO" }))).toBeNull();
    expect(errorDeCorreo(correo({ estado: "NO_ENVIADO" }))).toMatch(/apagados/);
    expect(errorDeCorreo(correo({ estado: "REBOTADO" }))).toBe("El correo no llegó.");
    expect(errorDeCorreo(correo({ estado: "ERROR", error: "Buzón lleno" }))).toBe("Buzón lleno");
  });
});

describe("recibos de nómina: llamadas al API", () => {
  const respuestas: Array<{ status: number; body: unknown; texto?: string }> = [];
  let llamadas: Array<{ url: string; init: RequestInit }>;

  beforeEach(() => {
    llamadas = [];
    respuestas.length = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit = {}) => {
        llamadas.push({ url: String(url), init });
        const r = respuestas.shift() ?? { status: 200, body: {} };
        const texto = r.texto ?? JSON.stringify(r.body);
        return {
          ok: r.status >= 200 && r.status < 300,
          status: r.status,
          text: async () => texto,
          arrayBuffer: async () => new TextEncoder().encode(texto).buffer,
        } as unknown as Response;
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  const ruta = (i = 0) => llamadas[i]!.url;
  const auth = (i = 0) => new Headers(llamadas[i]!.init.headers).get("Authorization");

  it("lee mis recibos con la sesión", async () => {
    respuestas.push({ status: 200, body: { items: [recibo()], pendientes: 1 } });
    const r = await misRecibos("tok");
    expect(r.pendientes).toBe(1);
    expect(ruta()).toMatch(/me\/recibos-nomina$/);
    expect(auth()).toBe("Bearer tok");
  });

  it("firma como multipart: el PNG y «acepto», sin fijar el Content-Type a mano", async () => {
    respuestas.push({ status: 200, body: recibo({ estado: "FIRMADO" }) });
    const png = new Blob([new Uint8Array(900)], { type: "image/png" });
    const r = await firmarRecibo("tok", 7, png);
    expect(r.estado).toBe("FIRMADO");
    expect(ruta()).toMatch(/me\/recibos-nomina\/7\/firmar$/);
    expect(llamadas[0]!.init.method).toBe("POST");
    const form = llamadas[0]!.init.body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect(form.get("acepto")).toBe("true");
    expect((form.get("firma") as File).name).toBe("firma.png");
    expect(new Headers(llamadas[0]!.init.headers).get("Content-Type")).toBeNull();
  });

  it("un 409 llega con su código y el mensaje del servidor", async () => {
    respuestas.push({ status: 409, body: { message: "Este recibo ya está firmado" } });
    const png = new Blob([new Uint8Array(900)], { type: "image/png" });
    const e = await firmarRecibo("tok", 7, png).catch((x) => x);
    expect(e).toBeInstanceOf(ErrorDeRecibos);
    expect(e.status).toBe(409);
    expect(e.message).toBe("Este recibo ya está firmado");
  });

  it("un 400 con varios mensajes los junta", async () => {
    respuestas.push({ status: 400, body: { message: ["La firma está vacía", "Falta aceptar"] } });
    const e = await firmarRecibo("tok", 7, new Blob(["x"])).catch((x) => x);
    expect(e.status).toBe(400);
    expect(e.message).toBe("La firma está vacía, Falta aceptar");
  });

  it("baja el PDF como bytes y el correo como texto", async () => {
    respuestas.push({ status: 200, body: null, texto: "%PDF-1.4" });
    const bytes = await bajarPdfRecibo("tok", 3);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(new TextDecoder().decode(bytes)).toBe("%PDF-1.4");
    expect(ruta()).toMatch(/me\/recibos-nomina\/3\/pdf$/);
    respuestas.push({ status: 200, body: null, texto: "<p>Hola</p>" });
    expect(await htmlDeCorreo("tok", 3, 11)).toBe("<p>Hola</p>");
    expect(ruta(1)).toMatch(/me\/recibos-nomina\/3\/correos\/11\/html$/);
  });

  it("las rutas de dirección: recibos de la semana, emitir, reenviar y anular", async () => {
    respuestas.push({ status: 200, body: { items: [], puedeEmitir: true } });
    expect((await recibosDeSemana("tok", "2026-12-14")).puedeEmitir).toBe(true);
    expect(ruta(0)).toMatch(/employee-payments\/control-semanal\/recibos\?semana=2026-12-14$/);

    respuestas.push({ status: 200, body: recibo() });
    await emitirRecibo("tok", { semana: "2026-12-14", userId: 5 });
    expect(ruta(1)).toMatch(/control-semanal\/recibos\/emitir$/);
    expect(JSON.parse(String(llamadas[1]!.init.body))).toEqual({ semana: "2026-12-14", userId: 5 });

    respuestas.push({ status: 200, body: recibo() });
    await reenviarRecibo("tok", 4);
    expect(ruta(2)).toMatch(/control-semanal\/recibos\/4\/reenviar$/);

    respuestas.push({ status: 200, body: recibo({ estado: "ANULADO" }) });
    await anularRecibo("tok", 4, "El importe estaba mal");
    expect(ruta(3)).toMatch(/control-semanal\/recibos\/4\/anular$/);
    expect(JSON.parse(String(llamadas[3]!.init.body))).toEqual({ motivo: "El importe estaba mal" });
    expect(new Headers(llamadas[3]!.init.headers).get("Content-Type")).toBe("application/json");
  });
});

describe("recibos de nómina: nombre de la empresa del texto de conformidad", () => {
  afterEach(() => vi.unstubAllGlobals());

  const conRespuesta = (status: number, body: unknown) => {
    const fetchMock = vi.fn(async () => ({ ok: status < 300, status, text: async () => JSON.stringify(body) }) as unknown as Response);
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };

  it("usa el nombre comercial, si no la razón social, y lo recuerda", async () => {
    vi.resetModules();
    const { nombreEmpresaActiva } = await import("./recibos-nomina");
    const f = conRespuesta(200, [{ id: 1, tradeName: " ", legalName: "NEXARA Sistemas S.A. de C.V.", isPrimary: true }]);
    expect(await nombreEmpresaActiva("tok-1234567890abcdef")).toBe("NEXARA Sistemas S.A. de C.V.");
    expect(await nombreEmpresaActiva("tok-1234567890abcdef")).toBe("NEXARA Sistemas S.A. de C.V.");
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("si no se puede consultar, NEXARA (igual que el PDF)", async () => {
    vi.resetModules();
    const { nombreEmpresaActiva } = await import("./recibos-nomina");
    conRespuesta(500, { message: "caído" });
    expect(await nombreEmpresaActiva("tok-otro-0987654321")).toBe("NEXARA");
  });
});
