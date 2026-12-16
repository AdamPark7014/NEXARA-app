import { describe, expect, it } from "vitest";
import { DESTINOS_DE_ETAPA, ORIGENES_PROSPECTO, etiquetaEstadoProspecto, etiquetaOrigen, faltaEnProspecto, textoCierre } from "./ventas-api";

describe("Ventas: textos y reglas de pantalla", () => {
  it("dice el estado del prospecto con palabras", () => {
    expect(["NEW", "NURTURING", "QUALIFIED", "LOST", "CONVERTED"].map(etiquetaEstadoProspecto)).toEqual(["Nuevo", "En seguimiento", "Calificado", "Perdido", "Convertido"]);
  });

  it("los orígenes que puede elegir el vendedor, y los del sitio con su nombre", () => {
    expect(ORIGENES_PROSPECTO.map((o) => o.id)).toEqual(["recomendacion", "visita", "llamada", "redes", "evento", "cliente_actual", "otro"]);
    expect(etiquetaOrigen("recomendacion")).toBe("Recomendación");
    expect(etiquetaOrigen("contacto-page")).toBe("Sitio web");
    expect(etiquetaOrigen("web.nexara.com.mx")).toBe("Sitio web");
    expect(etiquetaOrigen(null)).toBe("Sin origen");
  });

  it("una oportunidad se puede mover a cualquier etapa, ganarla o perderla", () => {
    expect(DESTINOS_DE_ETAPA.map((d) => d.etiqueta)).toEqual(["Primer contacto", "Levantamiento", "Cotización enviada", "Negociación", "Por cerrar", "Ganada", "Perdida"]);
  });

  it("avisa qué falta para dar de alta a un prospecto, igual que el servidor", () => {
    expect(faltaEnProspecto({ nombre: "", empresa: "", telefono: "", correo: "" })).toBe("escribe el nombre de la persona o de la empresa");
    expect(faltaEnProspecto({ nombre: "Ana", empresa: "", telefono: "", correo: "" })).toBe("deja un teléfono o un correo");
    expect(faltaEnProspecto({ nombre: "Ana", empresa: "", telefono: "123", correo: "" })).toBe("el teléfono lleva al menos 7 dígitos");
    expect(faltaEnProspecto({ nombre: "Ana", empresa: "", telefono: "", correo: "ana@" })).toBe("el correo no se ve bien escrito");
    expect(faltaEnProspecto({ nombre: "", empresa: "Bodegas del Sur", telefono: "222 123 4567", correo: "" })).toBeNull();
  });

  it("dice cuándo se espera cerrar", () => {
    const hoy = new Date("2026-12-16T18:00:00Z");
    expect(textoCierre(null, hoy)).toEqual({ texto: "Sin fecha de cierre", vencida: false });
    expect(textoCierre("2027-01-20T12:00:00.000Z", hoy)).toEqual({ texto: "Cierra 20 ene", vencida: false });
    expect(textoCierre("2026-12-10T12:00:00.000Z", hoy)).toEqual({ texto: "Debió cerrar 10 dic", vencida: true });
  });
});
