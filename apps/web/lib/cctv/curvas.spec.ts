import { describe, expect, it } from "vitest";
import { bandaDeCurva, contornoLiso, curvasDeMuros, huecosDePiso, rachasDeCurva, restarHuecos, restarHuecosATramo, trazoDeCurva } from "./curvas";
import { agregarAbertura } from "./editor";
import { agregarFigura, agregarMarca, abrirCirculo, puntosCirculo, puntosRectangulo } from "./figuras";
import { distancia, planoVacio, type Punto } from "./plano";

const K = 0.02;
const m = (x: number, y: number): Punto => ({ x: x / K, y: y / K });
const area = (p: readonly Punto[]) => Math.abs(p.reduce((s, a, i) => s + a.x * p[(i + 1) % p.length].y - p[(i + 1) % p.length].x * a.y, 0)) / 2;
const neta = (piezas: ReturnType<typeof restarHuecos>) => piezas.reduce((s, z) => s + area(z.puntos) - z.hoyos.reduce((t, h) => t + area(h), 0), 0);
const rect = (x0: number, y0: number, x1: number, y1: number) => puntosRectangulo({ x: x0, y: y0 }, { x: x1, y: y1 });

const circular = () => agregarFigura(planoVacio(), puntosCirculo(m(5, 5), 2 / K), "circulo", "muros", { alturaM: 3, grosorM: 0.15 }).plano;

describe("círculos lisos", () => {
  it("el contorno liso mide el diámetro pedido y no toca los polígonos libres", () => {
    const liso = contornoLiso(puntosCirculo({ x: 0, y: 0 }, 2), "circulo");
    expect(liso.length).toBe(96);
    for (const p of liso) expect(Math.hypot(p.x, p.y)).toBeCloseTo(2);
    const libre = rect(0, 0, 2, 1);
    expect(contornoLiso(libre, null)).toBe(libre);
  });

  it("un muro circular sin puertas es un solo arco cerrado de su diámetro", () => {
    const p = circular();
    const curvas = curvasDeMuros(p);
    expect(curvas.size).toBe(p.muros.length);
    const rachas = rachasDeCurva(p, curvas);
    expect(rachas).toHaveLength(1);
    expect(rachas[0].completa).toBe(true);
    expect(rachas[0].curva.radio * K).toBeCloseTo(2);
    expect(Math.abs(rachas[0].curva.a1 - rachas[0].curva.a0)).toBeCloseTo(2 * Math.PI);
    expect(trazoDeCurva(rachas[0].curva).match(/A/g)).toHaveLength(2);
    expect(bandaDeCurva(rachas[0].curva, 0.15 / K, true).match(/Z/g)).toHaveLength(2);
  });

  it("con una puerta, el tramo de la puerta es recto y lo demás un solo arco que llega a sus dos orillas", () => {
    const base = circular();
    const q = abrirCirculo(base, base.muros[0].id, 0.9);
    const p = agregarAbertura(q, base.muros[0].id, 0.5, "puerta").plano;
    expect(q.muros.length).toBeLessThan(32);
    const curvas = curvasDeMuros(p);
    expect(curvas.has(base.muros[0].id)).toBe(false);
    const rachas = rachasDeCurva(p, curvas);
    expect(rachas).toHaveLength(1);
    expect(rachas[0].completa).toBe(false);
    expect(rachas[0].ids).toHaveLength(p.muros.length - 1);
    const recto = p.muros.find((x) => x.id === base.muros[0].id)!;
    const c = rachas[0].curva;
    const orilla = (t: number) => ({ x: c.centro.x + Math.cos(t) * c.radio, y: c.centro.y + Math.sin(t) * c.radio });
    expect(distancia(orilla(c.a0), recto.b) * K).toBeLessThan(0.015);
    expect(distancia(orilla(c.a1), recto.a) * K).toBeLessThan(0.015);
  });
});

describe("huecos en el piso", () => {
  it("abren el piso los vacíos y las escaleras que bajan, no las que suben", () => {
    let p = agregarMarca(planoVacio(), puntosRectangulo(m(0, 0), m(3, 2)), "vacio").plano;
    p = agregarMarca(p, puntosRectangulo(m(5, 0), m(6, 3)), "escalera").plano;
    expect(huecosDePiso(p)).toHaveLength(1);
    p = { ...p, marcas: p.marcas!.map((x) => (x.tipo === "escalera" ? { ...x, sentido: "baja" as const } : x)) };
    expect(huecosDePiso(p)).toHaveLength(2);
    expect(area(huecosDePiso(p)[0])).toBeCloseTo(6);
    expect(huecosDePiso(planoVacio())).toEqual([]);
  });

  it("el que cabe completo queda como hoyo", () => {
    const r = restarHuecos(rect(0, 0, 10, 10), [rect(2, 2, 4, 4), rect(6, 6, 8, 9)]);
    expect(r).toHaveLength(1);
    expect(r[0].hoyos).toHaveLength(2);
    expect(neta(r)).toBeCloseTo(90);
    // Alineados entre sí pero separados: también caben los dos.
    expect(restarHuecos(rect(0, 0, 20, 10), [rect(2, 2, 5, 4), rect(8, 2, 11, 3)])[0].hoyos).toHaveLength(2);
  });

  it("el que se sale o queda en la orilla parte la superficie sin perder ni repetir área", () => {
    expect(neta(restarHuecos(rect(0, 0, 10, 10), [rect(8, 4, 12, 6)]))).toBeCloseTo(96);
    expect(neta(restarHuecos(rect(0, 0, 10, 10), [rect(0, 0, 3, 3)]))).toBeCloseTo(91);
    expect(neta(restarHuecos(rect(0, 0, 10, 10), [rect(2, 2, 5, 5), rect(4, 4, 7, 7)]))).toBeCloseTo(100 - 17);
    // También en una superficie enorme, como el suelo de la maqueta, con dos huecos alineados que se tocan.
    expect(neta(restarHuecos(rect(-900, -900, 900, 900), [rect(2, 2, 5, 4), rect(5, 2, 8, 3)]))).toBeCloseTo(1800 * 1800 - 9, 3);
    expect(neta(restarHuecos(rect(-900, -900, 900, 900), [rect(2, 2, 5, 4), rect(5, 2, 8, 3), rect(12, 2, 15, 3)]))).toBeCloseTo(1800 * 1800 - 12, 3);
    // En sentido contrario da lo mismo.
    expect(neta(restarHuecos([...rect(0, 0, 10, 10)].reverse(), [[...rect(8, 4, 12, 6)].reverse()]))).toBeCloseTo(96);
  });

  it("si no lo toca, la superficie se queda entera; si lo cubre todo, no queda nada", () => {
    const base = rect(0, 0, 4, 4);
    expect(restarHuecos(base, [rect(6, 6, 8, 8)])).toEqual([{ puntos: base, hoyos: [] }]);
    expect(neta(restarHuecos(base, [rect(-1, -1, 5, 5)]))).toBeCloseTo(0);
  });

  it("la retícula se corta sobre el hueco", () => {
    const t = restarHuecosATramo({ x: 0, y: 3 }, { x: 10, y: 3 }, [rect(2, 2, 4, 4)]);
    expect(t.map(([a, b]) => [a.x, b.x])).toEqual([[0, 2], [4, 10]].map((v) => v.map((x) => expect.closeTo(x))));
    expect(restarHuecosATramo({ x: 0, y: 8 }, { x: 10, y: 8 }, [rect(2, 2, 4, 4)])).toHaveLength(1);
  });
});
