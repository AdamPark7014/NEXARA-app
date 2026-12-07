import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COOKIE_CONSENT_OPEN_EVENT, necessaryOnlyConsent, setCookieConsent } from "@/lib/cookie-consent";
import { ENTRADA_LISTA } from "./entrada";
import ExtrasSitio from "./ExtrasSitio";

// El aviso y la medición llegan aparte (`next/dynamic`): aquí cada uno es una marca, y lo que se prueba es cuándo
// decide ExtrasSitio montar el aviso.
vi.mock("next/dynamic", () => ({
  default: (cargar: () => Promise<unknown>) => {
    const marca = String(cargar).includes("CookieConsentBanner") ? "aviso" : "medicion";
    return () => <div data-testid={marca} />;
  },
}));

const html = document.documentElement;

/** La portada que hoy está en producción: su escenario lleva `data-nx-escenario`. */
function conPortadaActual() {
  const escenario = document.createElement("section");
  escenario.setAttribute("data-nx-escenario", "");
  document.body.append(escenario);
}

/**
 * El aviso de cookies no se le atraviesa a la entrada de la portada: en la primera visita espera a que el emblema
 * termine de armarse. Nada se mide antes del consentimiento, así que esperar no cambia lo que se guarda.
 */
describe("extras del sitio: cuándo sale el aviso de cookies", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
    html.removeAttribute("data-intro");
    html.removeAttribute("data-tienda");
  });

  it("en una página sin entrada sale de una vez, y la medición se monta siempre", () => {
    render(<ExtrasSitio />);

    expect(screen.getByTestId("aviso")).toBeInTheDocument();
    expect(screen.getByTestId("medicion")).toBeInTheDocument();
  });

  it("en la primera visita a la portada espera tres segundos, lo que tarda la entrada con un respiro", () => {
    conPortadaActual();
    render(<ExtrasSitio />);

    expect(screen.queryByTestId("aviso")).toBeNull();
    expect(screen.getByTestId("medicion")).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(2999));
    expect(screen.queryByTestId("aviso")).toBeNull();
    act(() => void vi.advanceTimersByTime(1));
    expect(screen.getByTestId("aviso")).toBeInTheDocument();
  });

  it("en la portada nueva la entrada empieza cuando la escena 3D termina de bajar: el aviso espera a que ella diga que el emblema quedó armado", () => {
    html.setAttribute("data-tienda", "3d");
    render(<ExtrasSitio />);

    // En un teléfono con datos la escena tarda en llegar: a los tres segundos el emblema apenas se está armando.
    act(() => void vi.advanceTimersByTime(5000));
    expect(screen.queryByTestId("aviso")).toBeNull();

    act(() => void window.dispatchEvent(new Event(ENTRADA_LISTA)));
    // Con un respiro, igual que en la portada anterior.
    act(() => void vi.advanceTimersByTime(549));
    expect(screen.queryByTestId("aviso")).toBeNull();
    act(() => void vi.advanceTimersByTime(1));
    expect(screen.getByTestId("aviso")).toBeInTheDocument();
  });

  it("si la escena nunca avisa (la pestaña quedó escondida, la red se cayó a medias), el aviso sale al cumplirse el tope", () => {
    html.setAttribute("data-tienda", "3d");
    render(<ExtrasSitio />);

    act(() => void vi.advanceTimersByTime(7999));
    expect(screen.queryByTestId("aviso")).toBeNull();
    act(() => void vi.advanceTimersByTime(1));
    expect(screen.getByTestId("aviso")).toBeInTheDocument();
  });

  it("el anuncio de la escena no le importa a la portada anterior: su entrada corre en CSS y dura lo de siempre", () => {
    conPortadaActual();
    render(<ExtrasSitio />);

    act(() => void window.dispatchEvent(new Event(ENTRADA_LISTA)));
    act(() => void vi.advanceTimersByTime(2999));
    expect(screen.queryByTestId("aviso")).toBeNull();
    act(() => void vi.advanceTimersByTime(1));
    expect(screen.getByTestId("aviso")).toBeInTheDocument();
  });

  it("sin 3D la portada nueva no tiene entrada que cuidar: el aviso sale de una vez", () => {
    const escenario = document.createElement("section");
    escenario.setAttribute("data-hero-noche", "");
    document.body.append(escenario);
    render(<ExtrasSitio />);

    expect(screen.getByTestId("aviso")).toBeInTheDocument();
  });

  it("quien ya vio la entrada en esta sesión encuentra el emblema armado, y el aviso no espera", () => {
    html.setAttribute("data-tienda", "3d");
    html.setAttribute("data-intro", "visto");
    render(<ExtrasSitio />);

    expect(screen.getByTestId("aviso")).toBeInTheDocument();
  });

  it("con movimiento reducido no hay entrada: el aviso no espera", () => {
    conPortadaActual();
    vi.spyOn(window, "matchMedia").mockImplementation((q) => ({ matches: q === "(prefers-reduced-motion: reduce)", media: q }) as MediaQueryList);
    render(<ExtrasSitio />);

    expect(screen.getByTestId("aviso")).toBeInTheDocument();
  });

  it("con una elección ya guardada se monta de una vez (nace escondido), para que «Gestionar cookies» lo encuentre", () => {
    html.setAttribute("data-tienda", "3d");
    setCookieConsent(necessaryOnlyConsent());
    render(<ExtrasSitio />);

    expect(screen.getByTestId("aviso")).toBeInTheDocument();
  });

  it("si alguien toca «Configurar cookies» en el pie durante la espera, el aviso sale en ese momento", () => {
    html.setAttribute("data-tienda", "3d");
    render(<ExtrasSitio />);
    expect(screen.queryByTestId("aviso")).toBeNull();

    act(() => void window.dispatchEvent(new Event(COOKIE_CONSENT_OPEN_EVENT)));

    expect(screen.getByTestId("aviso")).toBeInTheDocument();
  });
});
