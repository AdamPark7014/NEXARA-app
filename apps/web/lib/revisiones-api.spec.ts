import { describe, expect, it } from "vitest";
import {
  coincideBusqueda,
  contarPrevia,
  decisionUi,
  filtrarPrevia,
  filtroPrevioInicial,
  textoPrevio,
  type RevisionPendiente,
  minutosEsperando,
  pieRevisadas,
  textoEspera,
} from "./revisiones-api";

describe("pie de «Revisadas por ti»", () => {
  it("con el tope de la API lleno no afirma un total", () => {
    expect(pieRevisadas(100)).toBe("Las 100 más recientes de los últimos 30 días");
    expect(pieRevisadas(1)).toBe("1 revisión en los últimos 30 días");
    expect(pieRevisadas(42)).toBe("42 revisiones en los últimos 30 días");
  });
});

const ahora = new Date("2026-10-28T20:00:00Z").getTime();
const antes = (min: number) => new Date(ahora - min * 60_000).toISOString();

describe("cuánto lleva esperando", () => {
  it("cuenta minutos desde el envío", () => {
    expect(minutosEsperando(antes(95), ahora)).toBe(95);
    expect(minutosEsperando(null, ahora)).toBeNull();
    expect(minutosEsperando("no es fecha", ahora)).toBeNull();
  });

  it("un reloj adelantado no da espera negativa", () => {
    expect(minutosEsperando(new Date(ahora + 60_000).toISOString(), ahora)).toBe(0);
  });

  it("se dice en la unidad que importa", () => {
    expect(textoEspera(0)).toBe("hace un momento");
    expect(textoEspera(25)).toBe("hace 25 min");
    expect(textoEspera(3 * 60 + 40)).toBe("hace 3 h");
    expect(textoEspera(26 * 60)).toBe("hace 1 día");
    expect(textoEspera(3 * 24 * 60)).toBe("hace 3 días");
    expect(textoEspera(null)).toBe("Sin fecha de envío");
  });
});

describe("decisión de la revisión", () => {
  it("en palabras y con su tono", () => {
    expect(decisionUi("APROBADA")).toEqual({ label: "Aprobada", tone: "success" });
    expect(decisionUi("DEVUELTA_TODO").tone).toBe("warning");
    expect(decisionUi("OTRA")).toEqual({ label: "OTRA", tone: "neutral" });
  });
});

describe("búsqueda", () => {
  const item = { anNumber: "AN-0331", titulo: "Instalación de cámaras", persona: { nombre: "Iván Domínguez" } };

  it("por folio, actividad o persona, sin acentos ni mayúsculas", () => {
    expect(coincideBusqueda(item, "an-0331")).toBe(true);
    expect(coincideBusqueda(item, "instalacion")).toBe(true);
    expect(coincideBusqueda(item, "IVAN")).toBe(true);
    expect(coincideBusqueda(item, "carolina")).toBe(false);
    expect(coincideBusqueda(item, "  ")).toBe(true);
  });
});

describe('revisión previa en la bandeja', () => {
  const item = (id: number, estado?: 'revisalo' | 'bien') =>
    ({
      activityId: id,
      persona: { id, nombre: `P${id}`, avatarUrl: null, puesto: null },
      ...(estado ? { prerevision: { estado, motivos: [estado === 'bien' ? 'Están las 4 fotos pedidas.' : 'Falta la foto de salida.'], fuente: 'regla', iaPendiente: true } } : {}),
    }) as unknown as RevisionPendiente;

  it('sin revisión previa cuenta como «Revísalo» y nunca entra al lote de «Se ven bien»', () => {
    const l = [item(1, 'bien'), item(2), item(3, 'revisalo'), item(4, 'bien')];
    expect(contarPrevia(l)).toEqual({ revisalo: 2, bien: 2, todas: 4 });
    expect(filtrarPrevia(l, 'bien').map((p) => p.activityId)).toEqual([1, 4]);
    expect(filtrarPrevia(l, 'todas').map((p) => p.activityId)).toEqual([2, 3, 1, 4]);
  });

  it('entra en «Revísalo primero» si hay algo ahí', () => {
    expect(filtroPrevioInicial([item(1, 'bien'), item(2, 'revisalo')])).toBe('revisalo');
    expect(filtroPrevioInicial([item(1, 'bien')])).toBe('bien');
    expect(filtroPrevioInicial([])).toBe('todas');
  });

  it('la celda dice el primer motivo y el título todos', () => {
    const t = textoPrevio(item(1, 'revisalo'));
    expect(t.titulo).toBe('Revísalo');
    expect(t.detalle).toBe('Falta la foto de salida.');
    expect(t.todos).toContain('La IA aún no mira las fotos.');
  });
});
