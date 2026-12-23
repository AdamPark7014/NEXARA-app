import { describe, expect, it } from "vitest";
import { agregarAbertura, agregarMuro } from "./editor";
import { cambiarHueco, diametroDelCirculo, medidasDeHueco } from "./figuras";
import { distancia, planoVacio, type Plano, type Punto } from "./plano";
import { OPCIONES_DIBUJO, colocarFigura, finDeMuro, lugarDeHueco, previaDeFigura, previaDeHueco } from "./trazo";

const P = (x: number, y: number): Punto => ({ x: x * 50, y: y * 50 });
const muroDe5 = (): Plano => agregarMuro(planoVacio(), P(0, 0), P(5, 0)).plano;

describe("a dónde llega el muro", () => {
  it("con el largo escrito mide justo eso hacia donde apunta el cursor, enderezado", () => {
    const fin = finDeMuro(planoVacio(), P(1, 1), P(9, 1.2), { radio: 10, largoM: 3.47 });
    expect(distancia(P(1, 1), fin) / 50).toBeCloseTo(3.47);
    expect(fin.y).toBeCloseTo(50);
  });

  it("sin largo llega al cursor, con su imán", () => {
    expect(finDeMuro(muroDe5(), P(0, 3), P(0.1, 0.05), { radio: 10, largoM: null })).toEqual(P(0, 0));
  });
});

describe("vista previa de un hueco", () => {
  it("enseña el ancho y lo que queda de muro a cada lado, y el clic pone lo mismo", () => {
    const p = muroDe5();
    const previa = previaDeHueco(p, "puerta", OPCIONES_DIBUJO, P(2, 0.1), 40)!;
    expect(previa.textos.map((t) => t.texto)).toEqual(["0.90 m", "1.55 m", "2.55 m"]);
    expect(previa.trazos.some((t) => t.clase === "arco")).toBe(true);
    expect(previa.error).toBeUndefined();
    const l = lugarDeHueco(p, "puerta", OPCIONES_DIBUJO, P(2, 0.1), 40)!;
    const r = agregarAbertura(p, l.muroId, l.t, "puerta", l.extra);
    expect(medidasDeHueco(r.plano, r.abertura!.id)!.alInicioM).toBeCloseTo(1.55);
  });

  it("la puerta abre hacia el lado del cursor", () => {
    const p = muroDe5();
    expect(lugarDeHueco(p, "puerta", OPCIONES_DIBUJO, P(2, 0.2), 40)!.extra.sentido).toBe(1);
    expect(lugarDeHueco(p, "puerta", OPCIONES_DIBUJO, P(2, -0.2), 40)!.extra.sentido).toBe(-1);
  });

  it("en un muro circular la puerta entra completa, en un tramo recto, y el círculo mide lo mismo", () => {
    const p = colocarFigura(planoVacio(), "circulo", { ...OPCIONES_DIBUJO, diametroM: 5 }, P(5, 5), null, 10).plano;
    const l = lugarDeHueco(p, "puerta", OPCIONES_DIBUJO, P(7.5, 5), 40)!;
    const r = agregarAbertura(l.plano, l.muroId, l.t, "puerta", l.extra).plano;
    expect(medidasDeHueco(r, r.aberturas[0].id)!.anchoM).toBeCloseTo(0.9);
    expect(diametroDelCirculo(r, r.muros[0].circuloId!)).toBeCloseTo(5);
    // Al ensancharla se junta otro tramo; la vuelta sigue cerrada.
    const ancha = cambiarHueco(r, r.aberturas[0].id, { anchoM: 1.8 }).plano;
    expect(medidasDeHueco(ancha, r.aberturas[0].id)!.anchoM).toBeCloseTo(1.8);
    ancha.muros.forEach((m, i) => expect(distancia(m.b, ancha.muros[(i + 1) % ancha.muros.length].a)).toBeCloseTo(0));
  });

  it("si se encima con otro hueco lo marca, y lejos de un muro no hay vista previa", () => {
    let p = muroDe5();
    p = agregarAbertura(p, p.muros[0].id, 0.4, "puerta").plano;
    expect(previaDeHueco(p, "ventana", OPCIONES_DIBUJO, P(2, 0), 40)!.error).toMatch(/otra abertura/);
    expect(previaDeHueco(p, "puerta", OPCIONES_DIBUJO, P(2, 4), 40)).toBeNull();
  });
});

describe("figuras con medidas", () => {
  it("un clic la pone con lo escrito; arrastrar la hace del tamaño del arrastre", () => {
    const o = { ...OPCIONES_DIBUJO, cuadrado: { anchoM: 2.5, fondoM: 6 } };
    const clic = colocarFigura(planoVacio(), "cuadrado", o, P(1, 1), P(1, 1), 10).plano;
    expect(clic.muros.map((m) => Math.round((distancia(m.a, m.b) / 50) * 100) / 100)).toEqual([2.5, 6, 2.5, 6]);
    const jalado = colocarFigura(planoVacio(), "cuadrado", o, P(1, 1), P(4, 2), 10).plano;
    expect(distancia(jalado.muros[0].a, jalado.muros[0].b) / 50).toBeCloseTo(3);
  });

  it("sale con la altura de los muros que ya hay", () => {
    const p = agregarMuro(planoVacio(), P(0, 0), P(5, 0), { alturaM: 6 }).plano;
    expect(colocarFigura(p, "circulo", OPCIONES_DIBUJO, P(10, 10), null, 10).plano.muros[5].alturaM).toBe(6);
  });

  it("el círculo puede ser una columna, y la vista previa dice su diámetro", () => {
    const o = { ...OPCIONES_DIBUJO, figuraComo: "obstaculo" as const, diametroM: 0.6 };
    const r = colocarFigura(planoVacio(), "circulo", o, P(3, 3), null, 10);
    expect(r.seleccion?.tipo).toBe("obstaculo");
    expect(r.plano.obstaculos[0].nombre).toBe("Columna");
    expect(previaDeFigura(planoVacio(), "circulo", o, P(3, 3), null, 10).textos[0].texto).toBe("Ø 0.60 m");
  });
});
