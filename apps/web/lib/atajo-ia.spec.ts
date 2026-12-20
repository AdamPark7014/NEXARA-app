import { describe, expect, it, vi } from "vitest";
import type { PropuestaActividad } from "@/lib/asistente-ia-api";
import {
  aplicarPropuesta,
  faltaParaInterpretar,
  lineaEntendida,
  MENSAJE_ATAJO_CORTO,
  MENSAJE_SIN_PERSONA,
  revisarPropuesta,
  textoParaPersona,
  type DepsAplicar,
  type PersonaAtajo,
} from "./atajo-ia";

const ANA: PersonaAtajo = { id: 10, nombre: "Ana Ruiz", email: "ana.ruiz@nexara.com.mx", horaEntrada: "08:00" };

const JOAN: PersonaAtajo = { id: 12, nombre: "Joan Sánchez", email: "joan.sanchez@nexara.com.mx", horaEntrada: "08:00" };

const propuesta = (extra: Partial<PropuestaActividad> = {}, payload: Record<string, unknown> = {}): PropuestaActividad => ({
  tipo: "tarea",
  tipoEtiqueta: "Tarea · Instalación",
  razonTipo: "Dijo instalar",
  resumen: "Instalar 6 cámaras en Toks Angelópolis",
  titulo: "Instalar 6 cámaras en Toks Angelópolis",
  textoResponsable: "Ana",
  responsable: { id: 99, nombre: "Otra Persona" },
  responsableCandidatos: [],
  textoCliente: null,
  cliente: null,
  clienteCandidatos: [],
  sucursal: null,
  proyecto: null,
  proyectoCandidatos: [],
  fechaInicio: null,
  agenda: { dia: "2026-12-21", hora: "08:00", hasta: null, horaDicha: false, horaPorEntrada: true },
  duracionMin: 180,
  faltantes: [],
  avisos: [],
  payload: {
    titulo: "Instalar 6 cámaras en Toks Angelópolis",
    responsableId: 99,
    coreKind: "tarea",
    ticketTypeCustom: "Instalación",
    tiempoEstimadoMin: 180,
    ...payload,
  },
  ...extra,
});

const deps = (cambios: Partial<DepsAplicar> = {}): DepsAplicar => ({
  crearActividad: vi.fn().mockResolvedValue({ id: 501, anNumber: "AN-0501" }),
  sumarAlEquipo: vi.fn().mockResolvedValue({}),
  ligarActividad: vi.fn().mockResolvedValue({}),
  definirCamposEvidencia: vi.fn().mockResolvedValue([]),
  definirRequisitos: vi.fn().mockResolvedValue({}),
  ...cambios,
});

describe("textoParaPersona", () => {
  it("pone a la persona elegida por delante, como al aclarar una duda", () => {
    expect(textoParaPersona("Ana Ruiz", "  instalar   6 cámaras en Toks el lunes ")).toBe(
      "Que Ana Ruiz: instalar 6 cámaras en Toks el lunes",
    );
  });

  it("sin persona o sin texto no hay nada que mandar", () => {
    expect(textoParaPersona("", "instalar")).toBeNull();
    expect(textoParaPersona(null, "instalar")).toBeNull();
    expect(textoParaPersona("Ana", "   ")).toBeNull();
  });
});

describe("faltaParaInterpretar", () => {
  it("pide primero a la persona y luego un texto con sentido", () => {
    expect(faltaParaInterpretar(null, "instalar cámaras en Toks")).toBe(MENSAJE_SIN_PERSONA);
    expect(faltaParaInterpretar(ANA, "hola")).toBe(MENSAJE_ATAJO_CORTO);
    expect(faltaParaInterpretar(ANA, "instalar cámaras en Toks")).toBeNull();
  });
});

describe("revisarPropuesta", () => {
  it("una actividad completa queda lista y siempre a nombre de la persona elegida", () => {
    const r = revisarPropuesta(propuesta(), { persona: ANA, creadorEmail: "jefe@nexara.com.mx" });
    expect(r.motivos).toEqual([]);
    expect(r.lista).toBe(true);
    expect(r.payload.responsableId).toBe(10);
    expect(r.payload.ticketTypeCustom).toBe("Instalación");
  });

  it("una duda de la IA no se aplica y se dice cuál es", () => {
    const r = revisarPropuesta(propuesta({ duda: "¿De qué es el curso?" }), { persona: ANA });
    expect(r.lista).toBe(false);
    expect(r.motivos[0]).toBe("La IA pregunta: ¿De qué es el curso?");
  });

  it("un cliente por dar de alta o un proyecto nuevo van a «Asignar con IA»", () => {
    const cliente = revisarPropuesta(propuesta({ clienteNuevo: "Toks" }), { persona: ANA });
    expect(cliente.lista).toBe(false);
    expect(cliente.motivos).toContain("Falta dar de alta al cliente «Toks».");

    const proyecto = revisarPropuesta(
      propuesta({ tipo: "proyecto", proyectoNuevo: "Cámaras Toks Angelópolis", cliente: { id: 3, nombre: "Toks" } }, { coreKind: "proyecto", clientId: 3 }),
      { persona: ANA },
    );
    expect(proyecto.lista).toBe(false);
    expect(proyecto.motivos).toContain("Falta crear el proyecto «Cámaras Toks Angelópolis».");
  });

  it("lo que dura varios días no se crea aquí", () => {
    const r = revisarPropuesta(
      propuesta({ agenda: { dia: "2026-12-21", hora: "08:00", hasta: "2026-12-23", horaDicha: false } }),
      { persona: ANA },
    );
    expect(r.lista).toBe(false);
    expect(r.motivos.join(" ")).toMatch(/varios días/);
  });

  it("lo que la API no pudo proponer se repite tal cual", () => {
    const r = revisarPropuesta(propuesta({ faltantes: ["No encontré el proyecto «Sur»"] }), { persona: ANA });
    expect(r.lista).toBe(false);
    expect(r.motivos).toContain("No encontré el proyecto «Sur»");
  });

  it("un servicio sin cliente registrado se queda en revisión", () => {
    const r = revisarPropuesta(
      propuesta({ tipo: "servicio" }, { coreKind: "servicio", ticketType: "CORRECTIVO", fechaInicio: "2026-12-21T14:00:00.000Z" }),
      { persona: ANA },
    );
    expect(r.motivos).toContain("Un servicio necesita un cliente registrado.");
  });

  it("a quien no puede recibir ese tipo no se le aplica", () => {
    const r = revisarPropuesta(
      propuesta({ tipo: "obra", cliente: { id: 3, nombre: "Toks" } }, { coreKind: "obra", clientId: 3, projectId: 77, fechaInicio: "2026-12-21T14:00:00.000Z" }),
      { persona: ANA },
    );
    expect(r.motivos).toContain("A esta persona no se le puede asignar obra.");
  });

  it("si el cliente tiene un solo proyecto, la obra se liga a ese", () => {
    const r = revisarPropuesta(
      propuesta({ tipo: "obra", cliente: { id: 3, nombre: "Toks" } }, { coreKind: "obra", clientId: 3, fechaInicio: "2026-12-21T14:00:00.000Z" }),
      { persona: JOAN, creadorEmail: "operaciones@nexara.com.mx", opciones: { clientes: [], proyectos: [{ id: 77, nombre: "Cámaras Toks", clientId: 3 }] } },
    );
    expect(r.payload.projectId).toBe(77);
    expect(r.motivos).toEqual([]);
  });
});

describe("lineaEntendida", () => {
  it("usa el resumen de la IA y arma dónde y cuándo aparte", () => {
    const p = propuesta({ destinoEtiqueta: "Proyectos · Toks" });
    const rev = revisarPropuesta(p, { persona: ANA });
    const l = lineaEntendida(p, rev, "2026-12-20");
    expect(l.titulo).toBe("Instalar 6 cámaras en Toks Angelópolis");
    expect(l.detalle).toMatch(/^Proyectos · Toks · Mañana, 8:00 a\. m\./);
  });

  it("sin resumen, el título y el tipo", () => {
    const p = propuesta({ resumen: "  " });
    const l = lineaEntendida(p, { agenda: { dia: null, hora: null, hasta: null, horaDicha: false } }, "2026-12-20");
    expect(l).toEqual({ titulo: "Instalar 6 cámaras en Toks Angelópolis · Tarea · Instalación", detalle: "" });
  });
});

describe("aplicarPropuesta", () => {
  it("crea la actividad y suma a la persona al equipo con su tiempo", async () => {
    const d = deps();
    const p = propuesta();
    const rev = revisarPropuesta(p, { persona: ANA });
    const r = await aplicarPropuesta("tok", p, rev, ANA, d);
    expect(d.crearActividad).toHaveBeenCalledWith("tok", rev.payload);
    expect(d.sumarAlEquipo).toHaveBeenCalledWith("tok", 501, { userId: 10, rol: "LEAD", horasPlan: 3 });
    expect(r).toEqual({ id: 501, folio: "AN-0501", avisos: [] });
  });

  it("si el alta falla, no toca nada más", async () => {
    const d = deps({ crearActividad: vi.fn().mockRejectedValue(new Error("Sin permiso")) });
    const p = propuesta();
    await expect(aplicarPropuesta("tok", p, revisarPropuesta(p, { persona: ANA }), ANA, d)).rejects.toThrow("Sin permiso");
    expect(d.sumarAlEquipo).not.toHaveBeenCalled();
  });

  it("si falla algo de después, la actividad ya existe y se avisa", async () => {
    const d = deps({ sumarAlEquipo: vi.fn().mockRejectedValue(new Error("Failed to fetch")) });
    const p = propuesta();
    const r = await aplicarPropuesta("tok", p, revisarPropuesta(p, { persona: ANA }), ANA, d);
    expect(r.id).toBe(501);
    expect(r.avisos).toHaveLength(1);
    expect(r.avisos[0]).toMatch(/No se guardó el equipo/);
  });

  it("guarda los campos de evidencia y las herramientas que propuso la IA", async () => {
    const d = deps();
    const p = propuesta({
      camposEvidencia: [{ nombre: "Cámara 1", momentos: ["ANTES", "DESPUES"] }],
      herramientas: [{ descripcion: "Escalera", cantidad: 1 }],
      ayudantes: [{ id: 11, nombre: "Beto Díaz" }],
    });
    await aplicarPropuesta("tok", p, revisarPropuesta(p, { persona: ANA }), ANA, d);
    expect(d.definirCamposEvidencia).toHaveBeenCalledWith("tok", 501, [expect.objectContaining({ nombre: "Cámara 1", momentos: ["ANTES", "DESPUES"] })]);
    expect(d.definirRequisitos).toHaveBeenCalledWith("tok", 501, [{ descripcion: "Escalera", cantidad: 1 }], [10, 11], false);
    expect(d.sumarAlEquipo).toHaveBeenCalledTimes(2);
  });

  it("una actividad comercial con cliente del padrón se liga a él", async () => {
    const d = deps();
    const p = propuesta({ tipo: "comercial", clienteComercial: { id: 5, nombre: "Crepería Luna" } }, { coreKind: "comercial" });
    await aplicarPropuesta("tok", p, revisarPropuesta(p, { persona: ANA }), ANA, d);
    expect(d.ligarActividad).toHaveBeenCalledWith("tok", 501, { destino: "COMERCIAL", clienteFinalId: 5 });
  });
});
