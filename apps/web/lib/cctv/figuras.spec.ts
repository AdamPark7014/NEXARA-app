import { describe, expect, it } from "vitest";
import { agregarAbertura, agregarCamara, agregarMuro, borrar, mover, moverExtremo } from "./editor";
import {
  actualizarMarca,
  agregarFigura,
  agregarMarca,
  cambiarAltoHueco,
  cambiarDiametro,
  cambiarHueco,
  cambiarLargoMuro,
  cambiarMedidas,
  cambiarMuro,
  diametroDelCirculo,
  dibujoDeMarca,
  escalonesDe,
  medidasDeFigura,
  medidasDeHueco,
  puntosCirculo,
  puntosRectangulo,
  rumboEnPalabras,
} from "./figuras";
import { distancia, planoVacio, problemasDelPlano, type Plano, type Punto } from "./plano";
import { borrarVarios, moverVarios, CAPAS_INICIALES } from "./seleccionMultiple";
import { ejesDelPlano } from "./planoTecnico";

// 50 px por metro.
const px = (m: number) => m * 50;
const P = (x: number, y: number): Punto => ({ x: px(x), y: px(y) });

/** Cuarto de 4 × 3 m: arriba, derecha, abajo, izquierda. */
function cuarto(): Plano {
  let p = planoVacio();
  for (const [a, b] of [
    [P(0, 0), P(4, 0)],
    [P(4, 0), P(4, 3)],
    [P(4, 3), P(0, 3)],
    [P(0, 3), P(0, 0)],
  ]) p = agregarMuro(p, a, b).plano;
  return p;
}
const largo = (p: Plano, i: number) => distancia(p.muros[i].a, p.muros[i].b) / 50;

describe("largo exacto de un muro", () => {
  it("un muro suelto queda del largo escrito y con su mismo rumbo", () => {
    const p = agregarMuro(planoVacio(), P(1, 1), P(3, 3)).plano;
    const r = cambiarLargoMuro(p, p.muros[0].id, 5).plano;
    expect(largo(r, 0)).toBeCloseTo(5);
    expect(r.muros[0].a).toEqual(P(1, 1));
    expect(r.muros[0].b.x - r.muros[0].a.x).toBeCloseTo(r.muros[0].b.y - r.muros[0].a.y);
  });

  it("al ensanchar un cuarto las esquinas siguen cerradas y los otros muros siguen derechos", () => {
    const p = cuarto();
    const r = cambiarLargoMuro(p, p.muros[0].id, 6.25).plano;
    expect(largo(r, 0)).toBeCloseTo(6.25);
    expect(largo(r, 1)).toBeCloseTo(3);
    expect(largo(r, 2)).toBeCloseTo(6.25);
    expect(largo(r, 3)).toBeCloseTo(3);
    for (let i = 0; i < 4; i++) expect(distancia(r.muros[i].b, r.muros[(i + 1) % 4].a)).toBeCloseTo(0);
    expect(r.muros[3]).toEqual(p.muros[3]);
  });

  it("con el otro extremo fijo, crece hacia el lado contrario", () => {
    const p = cuarto();
    const r = cambiarLargoMuro(p, p.muros[0].id, 5, "b").plano;
    expect(r.muros[0].b).toEqual(P(4, 0));
    expect(r.muros[0].a.x).toBeCloseTo(px(-1));
    expect(r.muros[3].b.x).toBeCloseTo(px(-1));
  });

  it("un muro divisorio que llega a medio muro se va con él", () => {
    let p = cuarto();
    p = agregarMuro(p, P(4, 1.5), P(7, 1.5)).plano;
    const r = cambiarLargoMuro(p, p.muros[0].id, 5).plano;
    // Va en la misma dirección que se estira: su otro extremo se queda y él se acorta.
    expect(r.muros[4].a.x).toBeCloseTo(px(5));
    expect(r.muros[4].b).toEqual(P(7, 1.5));
  });

  it("las puertas conservan su ancho y su lugar desde el extremo fijo; si no caben, lo dice y no cambia nada", () => {
    let p = cuarto();
    p = agregarAbertura(p, p.muros[0].id, 0.25, "puerta").plano;
    const r = cambiarLargoMuro(p, p.muros[0].id, 8);
    const m = medidasDeHueco(r.plano, p.aberturas[0].id)!;
    expect(m.anchoM).toBeCloseTo(0.9);
    expect(m.alInicioM).toBeCloseTo(0.55);
    const corto = cambiarLargoMuro(p, p.muros[0].id, 0.5);
    expect(corto.error).toMatch(/ya no caben/);
    expect(corto.plano).toBe(p);
  });

  it("no voltea el muro de enfrente si el largo no cabe", () => {
    let p = agregarMuro(planoVacio(), P(0, 0), P(4, 0)).plano;
    p = agregarMuro(p, P(4, 0), P(4, 3)).plano;
    p = agregarMuro(p, P(4, 3), P(3, 3)).plano; // un metro, de regreso
    const r = cambiarLargoMuro(p, p.muros[0].id, 2);
    expect(r.error).toMatch(/sin espacio/);
    expect(r.plano).toBe(p);
  });

  it("la cámara pegada al muro que se recorre se va con él y la del muro quieto no", () => {
    let p = cuarto();
    p = agregarCamara(p, P(3.9, 2)).plano;
    p = agregarCamara(p, P(0.1, 2)).plano;
    const r = cambiarLargoMuro(p, p.muros[0].id, 5).plano;
    expect(r.camaras[0].pos.x).toBeCloseTo(px(4.9));
    expect(r.camaras[1].pos).toEqual(p.camaras[1].pos);
  });

  it("jalar un extremo a mano tampoco cambia el ancho de la puerta", () => {
    let p = agregarMuro(planoVacio(), P(0, 0), P(4, 0)).plano;
    p = agregarAbertura(p, p.muros[0].id, 0.5, "puerta").plano;
    const r = moverExtremo(p, p.muros[0].id, "b", P(6, 0));
    expect(medidasDeHueco(r, p.aberturas[0].id)!.anchoM).toBeCloseTo(0.9);
  });
});

describe("figuras base", () => {
  const cuadro = puntosRectangulo(P(5, 5), P(1, 2));
  const extra = { alturaM: 3, grosorM: 0.15 };

  it("un cuadrado de muros son cuatro muros cerrados, con su medida", () => {
    const r = agregarFigura(planoVacio(), cuadro, "cuadrado", "muros", extra);
    expect(r.plano.muros).toHaveLength(4);
    expect(largo(r.plano, 0)).toBeCloseTo(4);
    expect(largo(r.plano, 1)).toBeCloseTo(3);
    expect(problemasDelPlano(r.plano)).toEqual([]);
  });

  it("el círculo mide su diámetro de lado a lado, también en los ejes del plano técnico", () => {
    const pts = puntosCirculo(P(5, 5), px(3), 20);
    expect(medidasDeFigura(pts, "circulo", 0.02)).toEqual({ tipo: "circulo", diametroM: expect.closeTo(6) });
    const r = agregarFigura(planoVacio(), pts, "circulo", "muros", extra).plano;
    const ejes = ejesDelPlano(r);
    expect(ejes.x[ejes.x.length - 1].m - ejes.x[0].m).toBeCloseTo(6);
  });

  it("un muro circular se mide, se mueve, cambia de altura y se borra completo", () => {
    let p = agregarFigura(planoVacio(), puntosCirculo(P(5, 5), px(3), 20), "circulo", "muros", extra).plano;
    p = agregarAbertura(p, p.muros[2].id, 0.5, "puerta", { anchoM: 0.7 }).plano;
    const id = p.muros[0].circuloId!;
    expect(diametroDelCirculo(p, id)).toBeCloseTo(6);
    const r = cambiarDiametro(p, id, 9).plano;
    expect(diametroDelCirculo(r, id)).toBeCloseTo(9);
    expect(medidasDeHueco(r, p.aberturas[0].id)!.anchoM).toBeCloseTo(0.7);
    expect(cambiarDiametro(p, id, 1).error).toMatch(/ya no caben/);
    const sel = { tipo: "muro" as const, id: p.muros[4].id };
    const movido = moverVarios(p, [sel, { tipo: "muro", id: p.muros[5].id }], P(1, 0), CAPAS_INICIALES);
    expect(movido.muros[0].a.x - p.muros[0].a.x).toBeCloseTo(px(1));
    expect(mover(p, sel, P(1, 0)).muros[9].a.x - p.muros[9].a.x).toBeCloseTo(px(1));
    expect(cambiarMuro(p, sel.id, { alturaM: 5 }).muros.every((m) => m.alturaM === 5)).toBe(true);
    const nada = borrar(p, sel);
    expect(nada.muros).toHaveLength(0);
    expect(nada.aberturas).toHaveLength(0);
  });

  it("cambia el ancho, el fondo y el giro de un rectángulo sin deformarlo", () => {
    let pts = cambiarMedidas(cuadro, null, 0.02, { anchoM: 2.5 });
    pts = cambiarMedidas(pts, null, 0.02, { fondoM: 1.2 });
    pts = cambiarMedidas(pts, null, 0.02, { giroDeg: 30 });
    const m = medidasDeFigura(pts, null, 0.02);
    expect(m).toEqual({ tipo: "rectangulo", anchoM: expect.closeTo(2.5), fondoM: expect.closeTo(1.2), giroDeg: expect.closeTo(30) });
  });

  it("un polígono libre no tiene ancho ni fondo que cambiar", () => {
    expect(medidasDeFigura([P(0, 0), P(4, 0), P(3, 2), P(0, 2)], null, 0.02)).toBeNull();
  });
});

describe("escaleras y vacíos", () => {
  it("la escalera sube a lo largo y sus escalones salen del largo", () => {
    const { plano, marca } = agregarMarca(planoVacio(), puntosRectangulo(P(0, 0), P(1.2, 2.8)), "escalera");
    expect(marca!.haciaLado).toBe(0);
    const e = escalonesDe(marca!, 0.02)!;
    expect(e.franjas).toHaveLength(10);
    expect(e.fin.y).toBeLessThan(e.inicio.y);
    const d = dibujoDeMarca(marca!, 0.02);
    expect(d.texto).toBe("SUBE");
    expect(d.lineas).toHaveLength(9);
    const otra = actualizarMarca(plano, marca!.id, { haciaLado: 2, sentido: "baja", escalones: 5 }).marcas![0];
    expect(escalonesDe(otra, 0.02)!.fin.y).toBeGreaterThan(escalonesDe(otra, 0.02)!.inicio.y);
    expect(dibujoDeMarca(otra, 0.02).texto).toBe("BAJA");
  });

  it("el vacío va cruzado con sus dos diagonales, y se borra con Supr", () => {
    const { plano, marca } = agregarMarca(planoVacio(), puntosRectangulo(P(0, 0), P(3, 2)), "vacio");
    const d = dibujoDeMarca(marca!, 0.02);
    expect(d.lineas).toEqual([
      [P(0, 0), P(3, 2)],
      [P(3, 0), P(0, 2)],
    ]);
    expect(borrarVarios(plano, [{ tipo: "marca", id: marca!.id }], CAPAS_INICIALES).marcas).toHaveLength(0);
  });

  it("un clic sin arrastre no deja marcas de tamaño cero", () => {
    expect(agregarMarca(planoVacio(), puntosRectangulo(P(1, 1), P(1.1, 1.1)), "vacio").marca).toBeNull();
  });
});

describe("medidas de una puerta", () => {
  function conPuerta() {
    let p = agregarMuro(planoVacio(), P(0, 0), P(5, 0)).plano;
    p = agregarAbertura(p, p.muros[0].id, 0.5, "puerta").plano;
    return { p, id: p.aberturas[0].id };
  }

  it("los fijos se agregan a los lados sin mover ni achicar la puerta", () => {
    const { p, id } = conPuerta();
    let r = cambiarHueco(p, id, { fijoInicioM: 0.6 }).plano;
    r = cambiarHueco(r, id, { fijoFinM: 0.4 }).plano;
    const m = medidasDeHueco(r, id)!;
    expect(m.anchoM).toBeCloseTo(0.9);
    expect(m.fijoInicioM).toBeCloseTo(0.6);
    expect(m.fijoFinM).toBeCloseTo(0.4);
    expect(m.alInicioM + m.fijoInicioM).toBeCloseTo(2.05); // donde estaba la puerta
    expect(medidasDeHueco(cambiarHueco(r, id, { fijoInicioM: 0 }).plano, id)!.fijoInicioM).toBe(0);
  });

  it("se pone a la distancia escrita de cualquiera de los extremos", () => {
    const { p, id } = conPuerta();
    expect(medidasDeHueco(cambiarHueco(p, id, { alInicioM: 0.2 }).plano, id)!.alInicioM).toBeCloseTo(0.2);
    expect(medidasDeHueco(cambiarHueco(p, id, { alFinM: 0 }).plano, id)!.alFinM).toBeCloseTo(0);
    expect(cambiarHueco(p, id, { alInicioM: 4.5 }).error).toMatch(/Se sale del muro/);
  });

  it("dice por qué no cabe en lugar de encimarse o salirse", () => {
    const { p, id } = conPuerta();
    expect(cambiarHueco(p, id, { anchoM: 6 }).error).toBe("No cabe: el muro mide 5.00 m.");
    const dos = agregarAbertura(p, p.muros[0].id, 0.9, "ventana").plano;
    expect(cambiarHueco(dos, id, { anchoM: 3.5 }).error).toMatch(/Se encima/);
    expect(cambiarAltoHueco(p, id, { fijoArribaM: 1 }).error).toMatch(/2\.80 m de alto/);
    const alta = cambiarAltoHueco(p, id, { fijoArribaM: 0.5 }).plano.aberturas[0];
    expect(alta.alturaM).toBeCloseTo(2.6);
    expect(alta.fijoArribaM).toBeCloseTo(0.5);
  });
});

it("nombra los rumbos como se leen en el dibujo", () => {
  expect(rumboEnPalabras({ x: 0, y: -1 })).toBe("arriba");
  expect(rumboEnPalabras({ x: 1, y: 0 })).toBe("la derecha");
  expect(rumboEnPalabras({ x: -1, y: 1 })).toBe("abajo a la izquierda");
});
