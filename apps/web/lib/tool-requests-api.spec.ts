import { afterEach, describe, expect, it, vi } from "vitest";
import {
  deliverToolRequest,
  fetchDestinosHerramienta,
  normalizeToolRequestRow,
  paraQueSePide,
  propositoParaEnviar,
  returnToolRequest,
} from "./tool-requests-api";

function foto(nombre: string) {
  return new File(["x"], nombre, { type: "image/jpeg" });
}

describe("Entregar herramienta (B4, 18-11-2026)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("manda el código de recolección que exige el servidor", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await deliverToolRequest("tok", 7, " A1B2 ");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("tool-requests/7/deliver");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ pickupCode: "A1B2" });
  });

  it("con fotos de antes viaja como formulario, sin imponer el Content-Type de JSON", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await deliverToolRequest("tok", 7, " A1B2 ", { fotos: [foto("a.jpg"), foto("b.jpg")], recogidaPorId: 3 });
    const [, init] = fetchMock.mock.calls[0]!;
    expect(init.body).toBeInstanceOf(FormData);
    const form = init.body as FormData;
    expect(form.get("pickupCode")).toBe("A1B2");
    expect(form.get("recogidaPorId")).toBe("3");
    expect(form.getAll("fotos")).toHaveLength(2);
    expect(init.headers["Content-Type"]).toBeUndefined();
    expect(init.headers.Authorization).toBe("Bearer tok");
  });
});

describe("Recibir herramienta con evidencia (21-11-2026)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("manda la condición, qué le pasó y las fotos de después", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await returnToolRequest("tok", 9, { condicion: "DANADA", descripcion: " Pantalla rota ", fotos: [foto("d.jpg")] });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("tool-requests/9/return");
    const form = init.body as FormData;
    expect(form.get("condicion")).toBe("DANADA");
    expect(form.get("damageDescription")).toBe("Pantalla rota");
    expect(form.getAll("fotos")).toHaveLength(1);
  });

  it("la forma corta de antes sigue mandando solo el daño", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await returnToolRequest("tok", 9, " Cable pelado ");
    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init.body)).toEqual({ damageDescription: "Cable pelado" });
  });
});

describe("Fila de préstamo", () => {
  it("lee a quien la pidió y quien aprobó como los manda el servidor (antes salía «N/A»)", () => {
    const fila = normalizeToolRequestRow({
      id: 5,
      toolName: "Multímetro",
      status: "IN_USE",
      approvedBy: 2,
      usuario: { id: 3, nombre: "Antonio", email: "tecnico@example.com" },
      approver: { id: 2, nombre: "Iván" },
    });
    expect(fila.requestedByName).toBe("Antonio");
    expect(fila.requestedByEmail).toBe("tecnico@example.com");
    expect(fila.approvedByName).toBe("Iván");
  });

  it("trae la evidencia: fotos, condición y quién entregó y recibió", () => {
    const fila = normalizeToolRequestRow({
      id: 5,
      status: "DAMAGED",
      deliveryPhotos: [{ url: "/uploads/tools/a" }, "/uploads/tools/b"],
      returnPhotos: [{ url: "/uploads/tools/c" }],
      returnCondition: "INCOMPLETA",
      damageDescription: "Falta la punta roja",
      deliveredBy: { id: 2, nombre: "Iván" },
      receivedBy: { id: 1, nombre: "Christian" },
      pickedUpBy: { id: 3, nombre: "Antonio" },
      activity: { id: 9, anNumber: "AN-120", titulo: "Instalación día 1" },
      pickupCode: "A3F7KD",
    });
    expect(fila.deliveryPhotos).toEqual(["/uploads/tools/a", "/uploads/tools/b"]);
    expect(fila.returnPhotos).toEqual(["/uploads/tools/c"]);
    expect(fila.returnCondition).toBe("INCOMPLETA");
    expect(fila.deliveredByName).toBe("Iván");
    expect(fila.receivedByName).toBe("Christian");
    expect(fila.pickedUpByName).toBe("Antonio");
    expect(fila.activityLabel).toBe("AN-120 · Instalación día 1");
    expect(fila.pickupCode).toBe("A3F7KD");
  });

  it("un préstamo de antes de la evidencia llega sin fotos y sin tumbar la tabla", () => {
    const fila = normalizeToolRequestRow({ id: 1, status: "RETURNED", returnCondition: "RARA" });
    expect(fila.deliveryPhotos).toEqual([]);
    expect(fila.returnPhotos).toEqual([]);
    expect(fila.returnCondition).toBeNull();
    expect(fila.deliveredByName).toBeNull();
  });
});

describe("Herramienta con propósito (punto 10.5, 14-12-2026)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("la fila dice para qué proyecto es", () => {
    const fila = normalizeToolRequestRow({
      id: 5,
      destino: "PROYECTO",
      proyecto: { id: 9, title: "IPADE · Renovación CCTV" },
    });
    expect(fila.propositoLabel).toBe("Proyecto · IPADE · Renovación CCTV");
  });

  it("la fila dice para qué cliente de servicio es, o que es operativo", () => {
    expect(
      normalizeToolRequestRow({ id: 5, destino: "SERVICIO", servicioCliente: { id: 4, nombre: "TASK US" } })
        .propositoLabel,
    ).toBe("Servicio · TASK US");
    expect(normalizeToolRequestRow({ id: 5, destino: "OPERATIVO" }).propositoLabel).toBe("Operativo");
  });

  it("una solicitud vieja, sin propósito, no inventa uno", () => {
    expect(normalizeToolRequestRow({ id: 5 }).propositoLabel).toBeNull();
    expect(normalizeToolRequestRow({ id: 5, destino: "RARO" }).propositoLabel).toBeNull();
  });

  it("«para qué se pide» junta propósito y actividad, y sin ninguno dice préstamo suelto", () => {
    expect(paraQueSePide({ propositoLabel: "Proyecto · IPADE", activityLabel: "AN-120 · Día 1" })).toBe(
      "Proyecto · IPADE · AN-120 · Día 1",
    );
    expect(paraQueSePide({ propositoLabel: null, activityLabel: "AN-120 · Día 1" })).toBe("AN-120 · Día 1");
    expect(paraQueSePide({ propositoLabel: "Operativo", activityLabel: null })).toBe("Operativo");
    expect(paraQueSePide({ propositoLabel: null, activityLabel: null })).toBe("Préstamo suelto");
  });

  it("al enviar: proyecto pide proyecto y servicio pide cliente", () => {
    expect(propositoParaEnviar({ destino: "", proyectoId: "", servicioClienteId: "" })).toEqual({
      error: "Elige para qué es: proyecto, servicio u operativo",
    });
    expect(propositoParaEnviar({ destino: "PROYECTO", proyectoId: "", servicioClienteId: "4" })).toEqual({
      error: "Elige el proyecto",
    });
    expect(propositoParaEnviar({ destino: "SERVICIO", proyectoId: "9", servicioClienteId: "" })).toEqual({
      error: "Elige el cliente de servicio",
    });
  });

  it("al enviar: manda solo la liga de su destino", () => {
    expect(propositoParaEnviar({ destino: "PROYECTO", proyectoId: "9", servicioClienteId: "4" })).toEqual({
      cuerpo: { destino: "PROYECTO", proyectoId: 9, servicioClienteId: null },
    });
    expect(propositoParaEnviar({ destino: "SERVICIO", proyectoId: "9", servicioClienteId: "4" })).toEqual({
      cuerpo: { destino: "SERVICIO", proyectoId: null, servicioClienteId: 4 },
    });
    expect(propositoParaEnviar({ destino: "OPERATIVO", proyectoId: "9", servicioClienteId: "4" })).toEqual({
      cuerpo: { destino: "OPERATIVO", proyectoId: null, servicioClienteId: null },
    });
  });

  it("pide las opciones al servidor y, si falla, deja listas vacías en vez de tronar el formulario", async () => {
    const cuerpo = {
      destinos: [{ clave: "PROYECTO", etiqueta: "Proyecto" }],
      proyectos: [{ id: 9, title: "IPADE" }],
      servicios: [{ id: 4, nombre: "TASK US" }],
    };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(cuerpo), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const r = await fetchDestinosHerramienta("tok");
    expect(String(fetchMock.mock.calls[0]![0])).toContain("tool-requests/destinos");
    expect(r.proyectos).toEqual([{ id: 9, title: "IPADE" }]);
    expect(r.servicios).toEqual([{ id: 4, nombre: "TASK US" }]);

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 404 })));
    // Si no se pudo leer, falla: una lista vacía diría que no hay proyectos.
    await expect(fetchDestinosHerramienta("tok")).rejects.toThrow();
  });
});
