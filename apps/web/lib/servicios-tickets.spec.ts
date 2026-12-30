import { describe, expect, it } from "vitest";
import type { TicketFila } from "@/lib/servicios-api";
import {
  FICHAS_ABIERTOS,
  buscarSucursales,
  buscarTickets,
  cuandoCorto,
  direccionDeSucursal,
  faltanFotos,
  hora12,
  ordenarTickets,
  plazoDeTicket,
  textoDeUbicacion,
  tiempoDeCierre,
  visitasConFotos,
} from "@/lib/servicios-tickets";

const AHORA = new Date("2026-12-24T18:00:00Z"); // jueves 24, 12:00 en México
const en = (h: number) => new Date(AHORA.getTime() + h * 3_600_000).toISOString();
const fila = (x: Partial<TicketFila>): TicketFila => ({
  id: 1,
  folio: "TUS-0001",
  titulo: "Cámara 7 sin imagen",
  categoria: "CCTV",
  prioridad: "ALTA",
  estado: "ASIGNADO",
  origen: "INTERNO",
  cliente: { id: 1, nombre: "IPADE" },
  sucursal: { id: 2, nombre: "Centro de monitoreo", clave: "214", ciudad: "Puebla" },
  atiende: { id: 3, nombre: "Iván Camargo" },
  fotos: 0,
  creado: en(-20),
  resueltoEn: null,
  limite: en(4),
  vencido: false,
  ...x,
});

describe("la insignia de cada ticket", () => {
  const texto = (x: Partial<TicketFila>) => plazoDeTicket(fila(x), AHORA).texto;
  it("dice primero lo que urge", () => {
    expect(plazoDeTicket(fila({ limite: en(3) }), AHORA)).toEqual({ texto: "Vence en 3 h", tono: "danger" });
    expect(texto({ limite: en(0.5) })).toBe("Vence en 30 min");
    expect(plazoDeTicket(fila({ limite: en(8) }), AHORA)).toEqual({ texto: "Vence hoy 8 p.m.", tono: "warning" });
    expect(texto({ limite: en(20) })).toBe("Vence mañana");
    expect(texto({ limite: en(96) })).toBe("Vence lun 28");
    expect(plazoDeTicket(fila({ limite: en(-3.2), vencido: true }), AHORA)).toEqual({ texto: "Va tarde 3 h", tono: "danger" });
    // Sin asignar y vencido: gana lo tarde.
    expect(texto({ estado: "ABIERTO", limite: en(-30), vencido: true })).toBe("Va tarde 1 d 6 h");
    expect(texto({ estado: "ABIERTO" })).toBe("Sin asignar");
    expect(texto({ estado: "RESUELTO", vencido: false })).toBe("Espera visto bueno");
  });
});

describe("fichas, orden y búsqueda", () => {
  it("lo que vence antes va primero; de lo terminado, lo que espera visto bueno", () => {
    const orden = ordenarTickets([fila({ id: 1, limite: en(9) }), fila({ id: 2, limite: en(-2) }), fila({ id: 3, limite: en(4) })]).map((t) => t.id);
    expect(orden).toEqual([2, 3, 1]);
    const fin = ordenarTickets([
      fila({ id: 1, estado: "CERRADO", resueltoEn: en(-5) }),
      fila({ id: 2, estado: "CANCELADO" }),
      fila({ id: 3, estado: "RESUELTO", resueltoEn: en(-50) }),
      fila({ id: 4, estado: "CERRADO", resueltoEn: en(-1) }),
    ]).map((t) => t.id);
    expect(fin).toEqual([3, 4, 1, 2]);
  });
  it("«Vencen hoy» junta lo de hoy y lo que ya va tarde; «Asignados» incluye a quien está en sitio", () => {
    const pasa = (id: string, x: Partial<TicketFila>) => FICHAS_ABIERTOS.find((f) => f.id === id)!.pasa(fila(x));
    expect(pasa("vencen", { venceHoy: true })).toBe(true);
    expect(pasa("vencen", { vencido: true })).toBe(true);
    expect(pasa("vencen", {})).toBe(false);
    expect(pasa("asignados", { estado: "EN_SITIO" })).toBe(true);
  });
  it("busca sin acentos por folio, falla, cliente, sucursal o persona", () => {
    const todos = [fila({}), fila({ id: 2, folio: "AGA-0002", titulo: "WiFi lento", cliente: { id: 9, nombre: "Agencia" }, sucursal: null, atiende: null })];
    const ids = (q: string) => buscarTickets(todos, q).map((t) => t.id);
    expect(ids("camara ipade")).toEqual([1]);
    expect(ids("aga-0002")).toEqual([2]);
    expect(ids("ivan")).toEqual([1]);
    expect(ids("  ")).toEqual([1, 2]);
  });
});

describe("visitas y tiempos", () => {
  it("la más reciente primero, con sus fotos; las de fuera de una visita, aparte", () => {
    const visita = { persona: "Iván", entrada: en(-5), salida: null, minutos: 0, nota: null };
    const foto = { url: "/a", nota: null, creado: en(-4) };
    const r = visitasConFotos({
      visitas: [
        { ...visita, id: 10 },
        { ...visita, id: 11 },
      ],
      evidencias: [
        { ...foto, id: 1, momento: "ANTES", visitaId: 11 },
        { ...foto, id: 2, momento: "DESPUES", visitaId: null },
        { ...foto, id: 3, momento: "DESPUES", visitaId: 10 },
      ],
    });
    expect(r.visitas.map((v) => [v.numero, v.antes.length, v.despues.length])).toEqual([
      [2, 1, 0],
      [1, 0, 1],
    ]);
    expect(r.sueltas.map((e) => e.id)).toEqual([2]);
  });
  it("sucursales por número, nombre o ciudad; la exacta primero", () => {
    const suc = (clave: string, nombre: string, ciudad = "CDMX") => ({ clave, nombre, ciudad });
    const lista = [suc("1229", "Norte"), suc("4100", "Estación Sur"), suc("229", "Jardines"), suc("902", "Mercado", "Iztacalco")];
    const claves = (q: string) => buscarSucursales(lista, q).map((x) => x.clave);
    expect(claves("229")).toEqual(["229", "1229"]);
    expect(claves("estacion")).toEqual(["4100"]);
    expect(claves("mercado 902")).toEqual(["902"]);
    expect(claves("iztacalco")).toEqual(["902"]);
    expect(claves(" ")).toHaveLength(4);
    expect(claves("nada")).toEqual([]);
  });
  it("la dirección no repite la ciudad cuando el estado se llama igual", () => {
    expect(direccionDeSucursal({ direccion: "Reforma 1", ciudad: "Puebla", estado: "PUEBLA" })).toBe("Reforma 1, Puebla");
    expect(direccionDeSucursal({ direccion: "Reforma 1", ciudad: "Apizaco", estado: "Tlaxcala" })).toBe("Reforma 1, Apizaco, Tlaxcala");
    expect(direccionDeSucursal({ direccion: null, ciudad: null, estado: null })).toBe("");
  });
  it("dice qué foto falta", () => {
    const e = (momento: "ANTES" | "DESPUES") => ({ id: 1, momento, url: "/a", nota: null, creado: en(0) });
    expect(faltanFotos({ evidencias: [] })).toMatch(/antes y de después/);
    expect(faltanFotos({ evidencias: [e("ANTES")] })).toBe("Falta la foto de después.");
    expect(faltanFotos({ evidencias: [e("ANTES"), e("DESPUES")] })).toBeNull();
  });
  it("horas y tiempos en corto", () => {
    expect(hora12("2026-12-24T15:05:00Z")).toBe("9:05 a.m.");
    expect(cuandoCorto("2026-12-23T23:40:00Z", AHORA)).toBe("ayer 5:40 p.m.");
    expect(tiempoDeCierre(1680)).toBe("1 d 4 h");
    expect(tiempoDeCierre(95)).toBe("1 h 35 min");
    expect(tiempoDeCierre(null)).toBe("—");
    expect(textoDeUbicacion({ estado: "lejos", distanciaM: 1240 })).toEqual({ texto: "a 1.2 km del sitio", aviso: true });
    expect(textoDeUbicacion(null).texto).toBe("sin GPS");
  });
});
