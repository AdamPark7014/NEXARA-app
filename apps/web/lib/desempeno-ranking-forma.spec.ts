import { describe, expect, it } from "vitest";
import { columnasDelPeriodo, etiquetaLarga, motivosDelPeriodo, semanaDelAnio, textoCambio, tonoPct, type ActividadMedida, type FormaActividad } from "@/lib/desempeno-ranking";

const acto = (dia: string, forma: Partial<FormaActividad> = {}, x: Partial<ActividadMedida> = {}): ActividadMedida => ({
  id: 1,
  folio: "AN-1",
  titulo: "Instalar cámara",
  dia,
  estatus: "Finalizada",
  resultado: "EN_TIEMPO",
  desviacionPct: 0,
  planMin: 60,
  realMin: 60,
  forma: { forma: "cumplida", motivos: [], detalle: null, evidencia: "completa", estrellas: null, ...forma },
  ...x,
});
const cierre = (dia: string) => acto(dia, { forma: "no_cumplida", motivos: ["cierre"] });

describe("Desempeño: periodo, bloques y motivos", () => {
  it("semana del año y fechas en palabras", () => {
    expect(semanaDelAnio("2026-12-14")).toBe(51);
    expect(semanaDelAnio("2026-12-28")).toBe(53);
    expect(semanaDelAnio("2027-01-04")).toBe(1);
    expect(etiquetaLarga("semana", "2026-12-14", "2026-12-20")).toBe("14 al 20 de diciembre");
    expect(etiquetaLarga("semana", "2026-12-28", "2027-01-03")).toBe("28 de diciembre al 3 de enero");
    expect(etiquetaLarga("mes", "2026-12-01", "2026-12-31")).toBe("Diciembre 2026");
  });

  it("la semana va de lunes a viernes y suma el sábado solo si hubo algo", () => {
    const base = [acto("2026-12-14"), cierre("2026-12-14"), acto("2026-12-15", { forma: "observada", motivos: ["tarde"] })];
    const c = columnasDelPeriodo("semana", "2026-12-14", "2026-12-20", base);
    expect(c.map((x) => x.corta).join("")).toBe("LMMJV");
    expect(c[0]).toMatchObject({ nombre: "lunes 14", cumplidas: 1, noCumplidas: 1 });
    expect(c[1]).toMatchObject({ observadas: 1 });
    const sinRevisar = columnasDelPeriodo("semana", "2026-12-14", "2026-12-20", [{ ...acto("2026-12-14"), estatus: "Por Validar" }]);
    expect(sinRevisar[0]).toMatchObject({ cumplidas: 0, porRevisar: 1 });
    expect(columnasDelPeriodo("semana", "2026-12-14", "2026-12-20", [acto("2026-12-19")]).map((x) => x.corta).join("")).toBe("LMMJVS");
  });

  it("el mes va por semanas", () => {
    const c = columnasDelPeriodo("mes", "2026-12-01", "2026-12-31", [acto("2026-12-06"), acto("2026-12-07"), cierre("2026-12-31")]);
    expect(c.map((x) => x.corta)).toEqual(["1", "7", "14", "21", "28"]);
    expect(c.map((x) => x.cumplidas + x.noCumplidas)).toEqual([1, 1, 0, 0, 1]);
  });

  it("los motivos van del que más pesa al que menos, y dicen qué días", () => {
    const m = motivosDelPeriodo([
      cierre("2026-12-17"),
      cierre("2026-12-18"),
      cierre("2026-12-18"),
      acto("2026-12-15", { forma: "observada", motivos: ["evidencia"] }),
      acto("2026-12-14", {}, { resultado: "BAJO", desviacionPct: 40 }),
      acto("2026-12-14", {}, { resultado: "BAJO", desviacionPct: 20 }),
      acto("2026-12-16"),
    ]);
    expect(m.map((x) => [x.clave, x.actividades.length, x.sub])).toEqual([
      ["cierre", 3, "Jueves y viernes"],
      ["despues", 2, "Lunes"],
      ["evidencia", 1, "Martes"],
    ]);
    expect(m[0]!.titulo).toBe("Se cerraron solas al terminar la jornada");
    expect(m[2]!.titulo).toBe("Quedó sin su evidencia completa");
    const conCausa = motivosDelPeriodo([acto("2026-12-14", { forma: "no_cumplida", motivos: ["registrada"], detalle: "Otra causa" }), acto("2026-12-28", { forma: "no_cumplida", motivos: ["registrada"], detalle: "Otra causa" })]);
    expect(conCausa[0]!.sub).toBe("14 dic y 28 dic · Otra causa");
    expect(motivosDelPeriodo([acto("2026-12-14")])).toEqual([]);
  });

  it("colores y signo del cambio", () => {
    expect([null, 90, 89, 79].map(tonoPct)).toEqual(["neutral", "success", "warning", "danger"]);
    expect([4, 0, -6].map(textoCambio)).toEqual(["+4", "igual", "−6"]);
  });
});
