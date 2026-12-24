import { describe, expect, it } from "vitest";
import type { Minuta } from "./grabacion-api";
import type { FilaHistorial } from "./llamadas-api";
import type { AhoraReunion, MeetingRow } from "./meetings-api";
import {
  FILTROS_MINUTAS,
  asuntosDe,
  buscarReuniones,
  diaDeLlamada,
  duracionDe,
  guionDeVoz,
  horaDeLlamada,
  insigniaDeFila,
  insigniaDeLlamada,
  lineaDeFila,
  lineaDeLlamada,
  porDia,
  primeraQueImporta,
  rotuloDia,
  tituloDeLlamada,
} from "./reuniones-tablero";

const HOY = "2026-12-16";
const fila = (x: Partial<MeetingRow> = {}): MeetingRow =>
  ({
    id: 1,
    tipo: "REVISION_AVANCES",
    titulo: "Arranque",
    fecha: `${HOY}T00:00:00.000Z`,
    estado: "REALIZADA",
    asistentes: 6,
    acuerdos: 0,
    medio: "PERSONA",
    minuta: null,
    ...x,
  }) as MeetingRow;
const llamada = (x: Partial<FilaHistorial> = {}): FilaHistorial =>
  ({
    id: 1,
    origen: "INTERNA",
    estado: "TERMINADA",
    video: false,
    inicio: `${HOY}T18:00:00.000Z`,
    contestadaAt: `${HOY}T18:00:05.000Z`,
    duracionSeg: 360,
    personas: [],
    cliente: null,
    ticketFolio: null,
    minuta: null,
    ...x,
  }) as unknown as FilaHistorial;

describe("el día de cada reunión", () => {
  it("dice hoy, mañana, ayer o el día completo", () => {
    expect([HOY, "2026-12-17", "2026-12-15", "2026-12-21"].map((d) => rotuloDia(d, HOY))).toEqual(["Hoy", "Mañana", "Ayer", "Lunes 21 dic"]);
    expect(rotuloDia("2025-12-31", HOY)).toBe("Miércoles 31 dic 2025");
  });

  it("junta por día sin cambiar el orden", () => {
    const g = porDia([fila({ id: 1 }), fila({ id: 2 }), fila({ id: 3, fecha: "2026-12-17T00:00:00.000Z" })], HOY);
    expect(g.map((x) => [x.titulo, x.filas.map((f) => f.id)])).toEqual([
      ["Hoy", [1, 2]],
      ["Mañana", [3]],
    ]);
  });
});

describe("la línea de cada renglón", () => {
  it("la que ya pasó: por dónde, cuánto duró y cuántos", () => {
    expect(lineaDeFila(fila({ duracionMin: 34 }), HOY)).toBe("En persona · 34 min · 6 personas");
    expect(lineaDeFila(fila({ deQueEs: { destino: "PROYECTO", id: 2, nombre: "Biblioteca", etiqueta: "" } as never }), HOY)).toBe(
      "En persona · 6 personas · Biblioteca",
    );
  });
  it("la videollamada de hoy avisa a quién le va a sonar", () => {
    expect(lineaDeFila(fila({ estado: "PROGRAMADA", medio: "VIDEO", horaInicio: "17:00" }), HOY)).toBe("Timbra a 6 personas en su app a las 17:00");
  });
  it("en curso cuenta a los que están dentro", () => {
    expect(lineaDeFila(fila({ medio: "VIDEO" }), HOY, { llamadaId: 7, dentro: [{}, {}] } as unknown as AhoraReunion)).toBe("Videollamada · 2 dentro");
  });
});

describe("la insignia", () => {
  it("cancelada gana, luego lo que está pasando, luego la minuta", () => {
    expect(insigniaDeFila(fila({ estado: "CANCELADA", minuta: "POR_APROBAR" }), HOY).texto).toBe("Cancelada");
    expect(insigniaDeFila(fila({ enCurso: true, minuta: "GRABANDO" }), HOY).texto).toBe("En curso");
    expect(insigniaDeFila(fila({ minuta: "POR_APROBAR" }), HOY)).toEqual({ texto: "Minuta por aprobar", tono: "warning" });
    expect(insigniaDeFila(fila({ minuta: "A_MANO" }), HOY).texto).toBe("Minuta lista");
  });
  it("una programada que ya pasó queda «Sin cerrar»", () => {
    const p = (fecha: string) => insigniaDeFila(fila({ estado: "PROGRAMADA", fecha }), HOY).texto;
    expect([p(HOY), p("2026-12-17"), p("2026-12-20"), p("2026-12-10")]).toEqual(["Programada", "Mañana", "Programada", "Sin cerrar"]);
  });
});

describe("minutas", () => {
  it("cada reunión cae en un solo filtro, aparte de «Todas»", () => {
    for (const minuta of ["POR_APROBAR", "REPARTIENDO", "SIN_CONCLUIR", "ERROR", "ESCRIBIENDO", "GRABANDO", "APROBADA", "A_MANO", null] as const) {
      expect(FILTROS_MINUTAS.filter((f) => f.id !== "todas" && f.pasa(fila({ minuta }))).length, String(minuta)).toBe(1);
    }
  });
  it("busca sin acentos en el título, de qué fue y quién estuvo", () => {
    const filas = [fila({ id: 1, titulo: "Revisión de obra" }), fila({ id: 2, personas: [{ id: 9, nombre: "Mónica García", avatarUrl: null }] })];
    expect(buscarReuniones(filas, "revision").map((f) => f.id)).toEqual([1]);
    expect(buscarReuniones(filas, " MONICA ").map((f) => f.id)).toEqual([2]);
    expect(buscarReuniones(filas, "")).toHaveLength(2);
  });
  it("abre primero la que está por aprobar, luego la que está pasando y luego la que sigue", () => {
    const a = fila({ id: 1 });
    const b = fila({ id: 2, estado: "PROGRAMADA" });
    const c = fila({ id: 3, enCurso: true });
    const d = fila({ id: 4, minuta: "POR_APROBAR" });
    expect(primeraQueImporta([a, b, c, d])?.id).toBe(4);
    expect(primeraQueImporta([a, b, c])?.id).toBe(3);
    expect(primeraQueImporta([a, b])?.id).toBe(2);
    expect(primeraQueImporta([])).toBeNull();
  });
});

describe("los asuntos y lo que se escucha", () => {
  const m = {
    resumenEjecutivo: "Va al 80 %",
    loMasImportante: ["El rack llega el lunes."],
    asuntos: [],
    temas: [{ asunto: "Bodega" }, { asunto: "bodega" }],
    acuerdos: [{ asunto: "Biblioteca" }],
  } as unknown as Minuta;
  it("una minuta vieja los saca de sus temas, sin repetir", () => {
    expect(asuntosDe(m).map((a) => a.nombre)).toEqual(["Bodega", "Biblioteca"]);
  });
  it("lee el resumen, lo importante y los acuerdos con su dueño", () => {
    expect(
      guionDeVoz("Avance", m, [
        { descripcion: "Mandar el plano", quien: "David Morales" },
        { descripcion: "Pedir la fibra", quien: null },
      ]),
    ).toBe("Avance. Va al 80 %. Lo más importante. El rack llega el lunes. Acuerdos. David: Mandar el plano. Pedir la fibra.");
  });
});

describe("las llamadas", () => {
  it("el día y la hora son los de México aunque en UTC ya sea mañana", () => {
    expect(diaDeLlamada("2026-12-17T04:30:00.000Z")).toBe(HOY);
    expect(horaDeLlamada("2026-12-17T04:30:00.000Z")).toBe("22:30");
    expect(horaDeLlamada("2026-12-17T06:05:00.000Z")).toBe("0:05");
  });
  it("dice cuánto duró", () => {
    expect([40, 360, 3600, 3900, null].map(duracionDe)).toEqual(["40 s", "6 min", "1 h", "1 h 5 min", null]);
  });
  it("lleva el nombre del cliente, de la reunión o de los demás", () => {
    const p = (userId: number, nombre: string) => ({ userId, nombre, rol: "PARTICIPANTE", estado: "SALIO" });
    expect(tituloDeLlamada(llamada({ origen: "CLIENTE", cliente: "Biblioteca" } as never), 1)).toBe("Llamada de Biblioteca");
    expect(tituloDeLlamada(llamada({ origen: "REUNION", reunion: "Cierre" } as never), 1)).toBe("Cierre");
    expect(tituloDeLlamada(llamada({ personas: [p(1, "Yo Mismo"), p(2, "David Morales")] } as never), 1)).toBe("David Morales");
    expect(tituloDeLlamada(llamada({ personas: [p(2, "David Morales"), p(3, "Karen Elizalde"), p(4, "Joan S"), p(5, "Iván C")] } as never), 1)).toBe(
      "David, Karen y 2 más",
    );
  });
  it("la de un cliente dice quién la tomó", () => {
    expect(
      lineaDeLlamada(
        llamada({
          origen: "CLIENTE",
          ticketFolio: "TK-1",
          personas: [{ userId: 3, nombre: "Carolina Juárez", rol: "PARTICIPANTE", estado: "SALIO" }],
        } as never),
      ),
    ).toBe("Contestó NEXARA · la tomó Carolina · 6 min · TK-1");
  });
  it("sin contestar no es lo mismo que perder a un cliente", () => {
    expect(insigniaDeLlamada(llamada({ contestadaAt: null } as never), HOY)).toEqual({ texto: "Sin contestar", tono: "warning" });
    expect(insigniaDeLlamada(llamada({ contestadaAt: null, origen: "CLIENTE" } as never), HOY)).toEqual({ texto: "Perdida", tono: "danger" });
    expect(insigniaDeLlamada(llamada({ minuta: "POR_APROBAR" } as never), HOY).texto).toBe("Minuta por aprobar");
  });
});
