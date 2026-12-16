import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  agregarPersonaMesa,
  contactoDe,
  escribirMesa,
  esMesaDeClientes,
  inicialesDe,
  listaMesa,
  mensajesMesa,
  personalMesa,
  quienAtiende,
  quitarPersonaMesa,
  resumenDeUltimo,
  type HiloMesa,
} from "./mesa-clientes";

type Llamada = { url: string; metodo: string; cuerpo: unknown };
let llamadas: Llamada[] = [];
let respuesta: unknown = {};

beforeEach(() => {
  llamadas = [];
  respuesta = {};
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      llamadas.push({ url: String(url), metodo: (init.method ?? "GET").toUpperCase(), cuerpo: typeof init.body === "string" ? JSON.parse(init.body) : null });
      return { ok: true, status: 200, json: async () => respuesta, text: async () => JSON.stringify(respuesta) } as Response;
    }),
  );
});

const hilo = (personas: HiloMesa["personas"], mas: Partial<HiloMesa> = {}): HiloMesa => ({
  leadId: 41,
  audienciaId: 500,
  nombre: "Ana López",
  telefono: "222 123 4567",
  correo: null,
  whatsapp: "https://wa.me/522221234567",
  estado: "NEW",
  creado: "2026-12-16T14:00:00.000Z",
  personas,
  ultimo: null,
  ...mas,
});
const CHRISTIAN = { id: 1, nombre: "Christian Ruiz", puesto: "Director General", gerencia: true };
const DANIELA = { id: 9, nombre: "Daniela Soto Marín", puesto: "Ventas", gerencia: false };
const LUIS = { id: 10, nombre: "Luis Aguilar", puesto: "Operaciones", gerencia: false };
const MONICA = { id: 11, nombre: "Mónica Reyes", puesto: "Administración", gerencia: false };

describe("mesa de clientes (web)", () => {
  it("el canal de prospectos se reconoce por su slug", () => {
    expect(esMesaDeClientes("mesa-clientes")).toBe(true);
    expect(esMesaDeClientes("servicio-12")).toBe(false);
    expect(esMesaDeClientes(null)).toBe(false);
  });

  it("quién atiende: nadie mientras solo está gerencia; después, por nombre de pila", () => {
    expect(quienAtiende(hilo([CHRISTIAN]))).toEqual({ texto: "Sin asignar", asignado: false });
    expect(quienAtiende(hilo([CHRISTIAN, DANIELA]))).toEqual({ texto: "Atiende Daniela", asignado: true });
    expect(quienAtiende(hilo([CHRISTIAN, DANIELA, LUIS]))).toEqual({ texto: "Atienden Daniela y Luis", asignado: true });
    expect(quienAtiende(hilo([CHRISTIAN, DANIELA, LUIS, MONICA]))).toEqual({ texto: "Atienden Daniela y 2 más", asignado: true });
  });

  it("el dato de contacto que se enseña: WhatsApp, si no correo, si no se dice que falta", () => {
    expect(contactoDe(hilo([]))).toBe("222 123 4567");
    expect(contactoDe(hilo([], { telefono: null, correo: "ana@empresa.mx" }))).toBe("ana@empresa.mx");
    expect(contactoDe(hilo([], { telefono: null, correo: null }))).toBe("Sin datos de contacto");
  });

  it("lo último del hilo en una línea: quién lo dijo por su nombre de pila; la ficha del asistente, solo su primera línea", () => {
    const de = (ultimo: HiloMesa["ultimo"]) => resumenDeUltimo(hilo([], { ultimo }));
    expect(de({ texto: "Ya le escribí.\nMañana le marco.", cuando: "2026-12-16T15:00:00.000Z", de: "Mariana Estrada Robles" })).toBe("Mariana: Ya le escribí.");
    // La ficha repite el nombre que la fila ya trae: se queda en de dónde llegó.
    expect(de({ texto: "Prospecto nuevo desde el sitio: Luis Pérez\nCorreo: luis@empresa.mx", cuando: "2026-12-16T13:00:00.000Z", de: "Asistente NEXARA" })).toBe("Nuevo, llegó del sitio");
    expect(de({ texto: "Luis Pérez volvió a escribir desde el sitio.\n\nLo que preguntó", cuando: "2026-12-16T13:00:00.000Z", de: "Asistente NEXARA" })).toBe("Volvió a escribir desde el sitio");
    expect(de({ texto: "Mariana Estrada entra a este hilo para atender a Luis Pérez. Solo lo ven quienes están en él.", cuando: "2026-12-16T13:00:00.000Z", de: "Asistente NEXARA" })).toBe(
      "Mariana Estrada entra a este hilo para atender a Luis Pérez. Solo lo ven quienes están en él.",
    );
    expect(de(null)).toBe("Sin notas todavía");
  });

  it("iniciales para la cara del prospecto", () => {
    expect(inicialesDe("Ana López")).toBe("AL");
    expect(inicialesDe("  ana  ")).toBe("A");
    expect(inicialesDe("")).toBe("?");
  });

  it("habla con las rutas de la mesa dentro del chat", async () => {
    respuesta = { canalId: 70, lleva: true, hilos: [] };
    await expect(listaMesa("tkn")).resolves.toMatchObject({ canalId: 70, lleva: true });
    expect(llamadas[0].url).toMatch(/chat\/mesa-clientes$/);

    await mensajesMesa("tkn", 41);
    expect(llamadas[1].url).toMatch(/chat\/mesa-clientes\/41\/mensajes$/);

    await escribirMesa("tkn", 41, "  Ya le escribí  ");
    expect(llamadas[2]).toMatchObject({ metodo: "POST", cuerpo: { texto: "Ya le escribí" } });
    expect(llamadas[2].url).toMatch(/chat\/mesa-clientes\/41\/mensajes$/);

    await personalMesa("tkn");
    expect(llamadas[3].url).toMatch(/chat\/mesa-clientes\/personal$/);

    await agregarPersonaMesa("tkn", 41, 9);
    expect(llamadas[4]).toMatchObject({ metodo: "POST", cuerpo: { userId: 9 } });
    expect(llamadas[4].url).toMatch(/chat\/mesa-clientes\/41\/personas$/);

    await quitarPersonaMesa("tkn", 41, 9);
    expect(llamadas[5]).toMatchObject({ metodo: "DELETE" });
    expect(llamadas[5].url).toMatch(/chat\/mesa-clientes\/41\/personas\/9$/);
  });
});
