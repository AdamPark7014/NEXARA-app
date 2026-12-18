import { describe, expect, it, vi } from "vitest";
import { avisoDeInvitacion, comoLlegaInvitacion, cronometro, iniciales, notasEnVivo, recordarEntradaDeSala } from "./llamadas-api";
import type { NotasGuardadas } from "./grabacion-api";

const tramo = (decisiones: string[], pendientes: string[] = []): NotasGuardadas => ({
  desde: 1,
  hasta: 1,
  inicioMs: 0,
  finMs: 60_000,
  palabras: 100,
  notas: {
    temas: [{ titulo: "NVR", puntos: ["no graba desde el lunes", "disco lleno"] }],
    decisiones,
    acuerdos: [{ que: "Visita mañana", responsable: "Carolina", fecha: null, prioridad: "alta" }],
    pendientes,
    preguntas: [],
    riesgos: [],
    cifras: [],
    lecciones: [],
    avancesPrevios: [],
  },
});

describe("llamadas: ayudas de la pantalla", () => {
  it("el reloj de la llamada cuenta desde que contestaron", () => {
    const desde = new Date(Date.UTC(2026, 11, 16, 8, 0, 0)).toISOString();
    expect(cronometro(desde, Date.UTC(2026, 11, 16, 8, 2, 14))).toBe("02:14");
    expect(cronometro(desde, Date.UTC(2026, 11, 16, 9, 0, 5))).toBe("1:00:05");
    expect(cronometro(null)).toBe("00:00");
  });

  it("iniciales sin acentos raros ni vacías", () => {
    expect(iniciales("Carolina Juárez Álvarez")).toBe("CJ");
    expect(iniciales("David")).toBe("D");
    expect(iniciales("  ")).toBe("·");
  });

  it("notas en vivo: lo más nuevo primero, sin repetir, con tope", () => {
    const n = notasEnVivo([tramo(["Cambiar disco"]), tramo(["Cambiar disco", "Mandar cotización"], ["Confirmar acceso"])], 5);
    expect(n[0]).toBe("Decisión: Cambiar disco");
    expect(n).toContain("Decisión: Mandar cotización");
    expect(n).toContain("Acuerdo: Visita mañana (Carolina)");
    expect(n.length).toBe(5);
    expect(new Set(n).size).toBe(n.length);
    expect(notasEnVivo(undefined)).toEqual([]);
  });
});

describe("invitar cliente (18-12-2026)", () => {
  it("dice por dónde le llega la invitación", () => {
    expect(comoLlegaInvitacion({ conPortal: true, conCorreo: true })).toBe("Le llega a su portal y a su correo");
    expect(comoLlegaInvitacion({ conPortal: false, conCorreo: true })).toBe("Le llega a su correo");
    expect(comoLlegaInvitacion({ conPortal: false, conCorreo: false })).toBe("Sin portal ni correo: comparte el enlace");
  });

  it("le dice a quien invitó qué pasó, y el enlace si no se pudo avisar", () => {
    const base = { cliente: "Clínica Norte", link: "https://nexara.com.mx/sala/K7P-42Q", codigo: "K7P-42Q" };
    expect(avisoDeInvitacion({ ...base, enSala: true, porCorreo: true })).toBe("Listo. Clínica Norte ya tiene el enlace en su portal y en su correo.");
    expect(avisoDeInvitacion({ ...base, enSala: false, porCorreo: true })).toBe("Listo. Clínica Norte ya tiene el enlace en su correo.");
    expect(avisoDeInvitacion({ ...base, enSala: false, porCorreo: false })).toContain(base.link);
  });

  it("deja la entrada del portal donde la lee la página de la sala", () => {
    const guardado: Record<string, string> = {};
    vi.stubGlobal("window", { sessionStorage: { setItem: (k: string, v: string) => (guardado[k] = v) } });
    recordarEntradaDeSala({ codigo: "k7p-42q", participanteId: 9, clave: "abc" });
    expect(JSON.parse(guardado["nexara_sala_invitado"])).toEqual({ c: "K7P-42Q", p: 9, k: "abc" });
    vi.unstubAllGlobals();
  });
});
