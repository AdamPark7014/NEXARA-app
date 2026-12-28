import { describe, expect, it } from "vitest";
import { insertTokenAt, toDisplay } from "@/lib/chat-mentions";
import { consultaArroba, sugerenciasArroba, tokenDeSugerencia, type Mencionable } from "./arroba";

const gente: Mencionable[] = [
  { id: 3, nombre: "Ana López", puesto: "Soporte", enGrupo: true },
  { id: 5, nombre: "Luis Ángel Pérez", enGrupo: true },
  { id: 9, nombre: "José Ruiz", enGrupo: false },
];

describe("la @ del chat", () => {
  it("con la @ sola salen todos y Nexi hasta arriba; sin Nexi donde no se le puede arrobar", () => {
    expect(consultaArroba("Hola @", 6)).toEqual({ inicio: 5, fin: 6, texto: "" });
    expect(sugerenciasArroba("", gente, "IA").map((s) => s.id)).toEqual([0, 3, 5, 9]);
    expect(sugerenciasArroba("", gente, null).map((s) => s.id)).toEqual([3, 5, 9]);
  });

  it("busca por cualquier parte del nombre, sin acentos y con espacios", () => {
    expect(sugerenciasArroba("angel", gente, "IA").map((s) => s.id)).toEqual([5]);
    expect(sugerenciasArroba("ana lo", gente, "IA").map((s) => s.id)).toEqual([3]);
    expect(sugerenciasArroba("jose", gente, null)[0]?.detalle).toBe("No está en el grupo");
    expect(sugerenciasArroba("zzz", gente, "IA")).toEqual([]);
  });

  it("un correo o alguien ya elegido no abren la lista", () => {
    expect(consultaArroba("ana@nexara", 10)).toBeNull();
    expect(consultaArroba("hola", 4)).toBeNull();
    const markup = "[@Ana López](user:3) revisa";
    expect(consultaArroba(markup, toDisplay(markup).text.length)).toBeNull();
  });

  it("elegir a media frase cambia solo lo escrito después de la @", () => {
    const texto = "Oye @ana lo revisa";
    const c = consultaArroba(texto, 11)!;
    expect(c).toEqual({ inicio: 4, fin: 11, texto: "ana lo" });
    expect(insertTokenAt(texto, c.inicio, c.fin, tokenDeSugerencia(gente[0]!)).markup).toBe("Oye [@Ana López](user:3) revisa");
  });
});
