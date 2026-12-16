import { describe, expect, it } from "vitest";
import { filtrarProspectos, quienEs, razonEnPalabras, tituloSugerido, type ProspectoFila } from "./operativo-api";

const BASE: ProspectoFila = {
  id: 1,
  nombre: "Ana Ruiz",
  empresa: "TaskUs",
  correo: "ana@taskus.com",
  telefono: "2221234567",
  origen: "contacto-page",
  estado: "NEW",
  mensaje: "Dos cámaras del piso 3 no dan imagen. ¿Pueden venir mañana?",
  creado: "2026-12-15T18:00:00.000Z",
  tomadoPor: null,
  yaEsCliente: [],
};

describe("prospectos de Operativo", () => {
  it("dice con palabras por qué lo reconocimos", () => {
    expect(razonEnPalabras("correo")).toBe("mismo correo");
    expect(razonEnPalabras("telefono")).toBe("mismo teléfono");
    expect(razonEnPalabras("nombre")).toBe("mismo nombre");
    expect(razonEnPalabras("dominio")).toBe("correo de la misma empresa");
  });

  it("propone el título con la primera frase de lo que escribió", () => {
    expect(tituloSugerido(BASE.mensaje)).toBe("Dos cámaras del piso 3 no dan imagen");
    expect(tituloSugerido("  Cotizar CCTV\npara bodega  ")).toBe("Cotizar CCTV");
    expect(tituloSugerido("")).toBe("");
  });

  it("un mensaje largo se corta en una palabra completa", () => {
    const largo = "Necesitamos renovar todo el sistema de videovigilancia de nuestras tres sucursales de Puebla antes de que termine el año fiscal";
    const t = tituloSugerido(largo);
    expect(t.length).toBeLessThanOrEqual(80);
    expect(largo.startsWith(t)).toBe(true);
    expect(largo.charAt(t.length)).toBe(" ");
  });

  it("nombra a quien escribe con lo que haya", () => {
    expect(quienEs(BASE)).toBe("Ana Ruiz · TaskUs");
    expect(quienEs({ ...BASE, empresa: null })).toBe("Ana Ruiz");
    expect(quienEs({ ...BASE, nombre: null })).toBe("TaskUs");
    expect(quienEs({ ...BASE, nombre: null, empresa: null })).toBe("ana@taskus.com");
    expect(quienEs({ ...BASE, nombre: null, empresa: null, correo: null, telefono: null })).toBe("Sin nombre");
  });

  it("busca por nombre, empresa, correo o teléfono, sin fijarse en acentos", () => {
    const filas = [BASE, { ...BASE, id: 2, nombre: "Raúl Méndez", empresa: "Ferretería El Clavo", correo: "raul@elclavo.mx", telefono: "5511223344" }];
    expect(filtrarProspectos(filas, "").map((f) => f.id)).toEqual([1, 2]);
    expect(filtrarProspectos(filas, "ferreteria").map((f) => f.id)).toEqual([2]);
    expect(filtrarProspectos(filas, "RAUL").map((f) => f.id)).toEqual([2]);
    expect(filtrarProspectos(filas, "taskus.com").map((f) => f.id)).toEqual([1]);
    expect(filtrarProspectos(filas, "5511").map((f) => f.id)).toEqual([2]);
  });
});
