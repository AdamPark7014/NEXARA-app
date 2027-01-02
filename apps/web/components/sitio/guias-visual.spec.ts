import { describe, expect, it } from "vitest";
import { GUIAS } from "@/lib/guias";
import { foto } from "./fotos";
import { OBRAS } from "./obras";
import { CAJA_FIGURA, visualGuia } from "./guias-visual";

const mayorVariante = (nombre: string) => Math.max(...[...(foto(nombre).srcSet ?? "").matchAll(/ (\d+)w/g)].map((m) => Number(m[1])), 0);
/** Ancho que la foto ocupa de verdad al recortarse (`object-fit: cover`) en un recuadro. */
const anchoPintado = (f: { w: number; h: number }, caja: { w: number; h: number }) => f.w * Math.max(caja.w / f.w, caja.h / f.h);

function fotosDeLaGuia(slug: string): string[] {
  const guia = GUIAS.find((g) => g.slug === slug)!;
  const v = visualGuia(slug);
  const obra = OBRAS.find((o) => o.id === v.obra);
  return [
    guia.foto,
    ...v.figuras.flatMap((f) => f.fotos.map((x) => x.nombre)),
    ...(obra?.fotosObra.map((f) => f.nombre) ?? []),
    ...(v.equipo?.map((f) => f.nombre) ?? []),
    ...(v.paso ? [v.paso.nombre] : []),
    ...GUIAS.filter((g) => g.slug !== slug).slice(0, 3).map((g) => g.foto),
    v.cierre,
  ];
}

describe("lo que se ve en cada guía del blog", () => {
  it.each(GUIAS.map((g) => g.slug))("%s: ninguna foto sale dos veces y todas son trabajo real", (slug) => {
    const fotos = fotosDeLaGuia(slug);
    expect(new Set(fotos).size, fotos.join(", ")).toBe(fotos.length);
    for (const nombre of fotos) {
      expect(nombre).not.toMatch(/^(escena|render)-/);
      expect(foto(nombre).srcSet, nombre).toBeTruthy();
    }
  });

  it.each(GUIAS.map((g) => g.slug))("%s: un ícono por capítulo, figuras en capítulos que existen y seis secciones", (slug) => {
    const guia = GUIAS.find((g) => g.slug === slug)!;
    const v = visualGuia(slug);
    expect(v.iconos).toHaveLength(guia.secciones.length);
    for (const f of v.figuras) expect(f.capitulo).toBeLessThanOrEqual(guia.secciones.length);
    expect(guia.interactivo === "cctv" || Boolean(v.paso), "puente").toBe(true);
    expect(Boolean(v.obra && OBRAS.some((o) => o.id === v.obra)) || v.equipo?.length === 5, "obra o equipo").toBe(true);
  });

  it.each(GUIAS.map((g) => g.slug))("%s: las figuras no se ven suaves en retina", (slug) => {
    for (const figura of visualGuia(slug).figuras) {
      const caja = figura.fotos.length > 1 ? CAJA_FIGURA.par : figura.ancha ? CAJA_FIGURA.ancha : CAJA_FIGURA.columna;
      for (const f of figura.fotos) expect(mayorVariante(f.nombre), f.nombre).toBeGreaterThanOrEqual(anchoPintado(f, caja) * 1.8);
    }
  });
});
