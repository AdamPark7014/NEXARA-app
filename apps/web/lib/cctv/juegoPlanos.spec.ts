import { describe, expect, it } from "vitest";
import { GRABACION_POR_OMISION } from "./infraestructura";
import { cedulaDeCamaras, laminasDelJuego, notasGenerales, rumboCardinal, unifilarDelSistema } from "./juegoPlanos";
import type { CamaraPlano, Plano } from "./plano";

const camara = (numero: number, x: number, rumboDeg = 90): CamaraPlano => ({
  id: `c${numero}`,
  numero,
  nombre: `Cámara ${numero}`,
  productoId: null,
  modelo: "DS-2CD1143G2-LIUF",
  pos: { x, y: 10 },
  rumboDeg,
  distanciaM: 15,
  alturaM: 3,
  inclinacionDeg: 20,
  lentes: [{ optica: { pxHoriz: 2560, pxVert: 1440, focalMm: 2.8, sensorFormato: "1/3" }, desfaseRumboDeg: 0 }],
});

const vacio = (camaras: CamaraPlano[] = []): Plano => ({
  version: 1,
  escala: { metrosPorPx: 0.05 },
  norteDeg: 0,
  muros: [],
  aberturas: [],
  obstaculos: [],
  etiquetas: [],
  cotas: [],
  camaras,
  personas: [],
});

describe("laminasDelJuego", () => {
  it("sin cámaras solo lleva la planta", () => {
    expect(laminasDelJuego(vacio()).map((l) => l.clave)).toEqual(["CCTV-01"]);
  });
  it("con muchas cámaras la cédula ocupa varias hojas", () => {
    const muchas = Array.from({ length: 40 }, (_, i) => camara(i + 1, i * 2));
    const l = laminasDelJuego(vacio(muchas)).filter((x) => x.tipo === "cedula");
    expect(l.map((x) => [x.desde, x.hasta])).toEqual([
      [0, 34],
      [34, 40],
    ]);
  });
  it("con cámaras agrega unifilar y cédula, numeradas en orden", () => {
    const l = laminasDelJuego(vacio([camara(1, 10)]));
    expect(l.map((x) => `${x.clave} ${x.tipo}`)).toEqual(["CCTV-01 planta", "CCTV-02 unifilar", "CCTV-03 cedula"]);
  });
});

describe("rumboCardinal", () => {
  it("0° es norte, 90° este; el norte girado se descuenta", () => {
    expect(rumboCardinal(0, 0)).toBe("N");
    expect(rumboCardinal(90, 0)).toBe("E");
    expect(rumboCardinal(180, 0)).toBe("S");
    expect(rumboCardinal(90, 90)).toBe("N");
    expect(rumboCardinal(-45, 0)).toBe("NO");
  });
});

describe("cedulaDeCamaras", () => {
  it("una fila por cámara en orden de clave, sin cable si no hay gabinete", () => {
    const f = cedulaDeCamaras(vacio([camara(2, 30), camara(1, 10)]), GRABACION_POR_OMISION);
    expect(f.map((x) => x.clave)).toEqual(["CAM-01", "CAM-02"]);
    expect(f[0]).toMatchObject({ nivel: "Planta baja", mp: 3.7, alturaM: 3, orientacion: "E", cableM: null, montaje: "Muro" });
    expect(f[0].lente).toMatch(/^2\.8 mm/);
  });
});

describe("unifilarDelSistema", () => {
  it("propone switch y grabador por colocar con lo mínimo que pide el diseño", () => {
    const u = unifilarDelSistema(vacio([camara(1, 10), camara(2, 20), camara(3, 30), camara(4, 40), camara(5, 50)]), GRABACION_POR_OMISION);
    expect(u.ramas).toHaveLength(1);
    expect(u.ramas[0].camaras).toHaveLength(5);
    expect(u.switchPoe.porColocar).toBe(true);
    expect(u.switchPoe.detalle).toMatch(/^Mínimo 8 puertos/);
    expect(u.grabador.porColocar).toBe(true);
    expect(u.grabador.detalle).toMatch(/^Mínimo 8 canales/);
  });
});

describe("unifilarDelSistema con equipos colocados", () => {
  it("no repite los puertos ni los canales que el modelo ya dice", () => {
    const equipo = (tipo: "switch" | "nvr", modelo: string, datos: Record<string, number>) => ({ id: tipo, numero: 1, tipo, nombre: modelo, modelo, pos: { x: 5, y: 5 }, rumboDeg: 0, alturaM: 1, datos });
    const plano = { ...vacio([camara(1, 10)]), equipos: [equipo("switch", "Switch PoE 24 puertos", { puertos: 24, poeTotalW: 370 }), equipo("nvr", "DS-7616NXI-K2", { canales: 16 })] } as Plano;
    const u = unifilarDelSistema(plano, GRABACION_POR_OMISION);
    expect(u.switchPoe.detalle).toBe("Switch PoE 24 puertos · 370 W PoE");
    expect(u.grabador.detalle).toBe("DS-7616NXI-K2 · 16 canales");
  });
});

describe("notasGenerales", () => {
  it("dice la retención real y avisa si falta el gabinete", () => {
    const n = notasGenerales({ ...GRABACION_POR_OMISION, retencionDias: 15 }, false);
    expect(n.join(" ")).toContain("15 días");
    expect(n.join(" ")).toContain("Gabinete por colocar");
  });
});
