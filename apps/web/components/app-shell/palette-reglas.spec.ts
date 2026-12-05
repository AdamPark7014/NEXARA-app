import { describe, expect, it } from "vitest";
import { fichaVecina, fichasDe, resaltar, tipoDeResultado } from "./palette-reglas";

describe("tipoDeResultado", () => {
  it("separa módulos, clientes, actividades, otras entidades y acciones por su id", () => {
    expect(tipoDeResultado("mod:erp-cotizaciones")).toBe("modulo");
    expect(tipoDeResultado("entity:sales-client:12")).toBe("cliente");
    expect(tipoDeResultado("entity:cotizacion:9")).toBe("cotizacion");
    expect(tipoDeResultado("entity:activity:7")).toBe("actividad");
    expect(tipoDeResultado("entity:user:3")).toBe("otro");
    expect(tipoDeResultado("act:dark")).toBe("accion");
  });
});

describe("fichasDe", () => {
  const ids = ["mod:a", "mod:b", "entity:sales-client:1", "act:dark", "act:logout"];

  it("Todo y solo los tipos que sí tienen resultados, con su cuenta", () => {
    expect(fichasDe(ids).map((f) => `${f.etiqueta}:${f.cuantos}`)).toEqual(["Todo:5", "Módulos:2", "Clientes:1", "Acciones:2"]);
  });

  it("sin resultados queda solo «Todo»; el filtro puesto no desaparece aunque se quede en cero", () => {
    expect(fichasDe([]).map((f) => f.id)).toEqual(["todo"]);
    expect(fichasDe(["mod:a"], "cliente").map((f) => `${f.id}:${f.cuantos}`)).toEqual(["todo:1", "modulo:1", "cliente:0"]);
  });
});

describe("fichaVecina (Tab y Shift+Tab)", () => {
  const fichas = fichasDe(["mod:a", "entity:activity:1", "act:dark"]);
  it("avanza y retrocede dando la vuelta", () => {
    expect(fichaVecina(fichas, "todo", 1)).toBe("modulo");
    expect(fichaVecina(fichas, "accion", 1)).toBe("todo");
    expect(fichaVecina(fichas, "todo", -1)).toBe("accion");
  });
  it("con una sola ficha no cambia nada", () => {
    expect(fichaVecina(fichasDe([]), "todo", 1)).toBe("todo");
  });
});

describe("resaltar", () => {
  it("marca lo escrito sin distinguir mayúsculas ni acentos y conserva el texto original", () => {
    const t = resaltar("Clínica Santa Elena", "santa el");
    expect(t.map((x) => x.texto).join("")).toBe("Clínica Santa Elena");
    expect(t.filter((x) => x.marca).map((x) => x.texto)).toEqual(["Santa", "El"]);
    expect(resaltar("Clínica", "clinica").filter((x) => x.marca).map((x) => x.texto)).toEqual(["Clínica"]);
  });

  it("une marcas pegadas y no marca nada sin consulta o sin coincidencia", () => {
    expect(resaltar("Cotizaciones", "cot").map((x) => [x.texto, x.marca])).toEqual([["Cot", true], ["izaciones", false]]);
    expect(resaltar("Chat", "").every((x) => !x.marca)).toBe(true);
    expect(resaltar("Chat", "zzz").every((x) => !x.marca)).toBe(true);
  });
});
