import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let camino = "/servicios";
vi.mock("next/navigation", () => ({ usePathname: () => camino }));

import AsistenteSitio from "./AsistenteSitio";

const ESTADO = {
  activo: true,
  vistaPrevia: false,
  nombre: "Asistente NEXARA",
  saludo: "Hola, soy el asistente de NEXARA. ¿Qué necesitas resolver?",
  sugerencias: ["¿Qué servicios ofrecen?", "Quiero una cotización"],
  whatsapp: "https://wa.me/522226960350",
  aviso: "Asistente con inteligencia artificial. No da precios.",
};

type Llamada = { url: string; metodo: string; cuerpo: any };
let llamadas: Llamada[] = [];
let respuestas: Record<string, { estado?: number; cuerpo: unknown } | Error>;

const responder = (ruta: string, cuerpo: unknown, estado = 200) => {
  respuestas[ruta] = { estado, cuerpo };
};

beforeEach(() => {
  camino = "/servicios";
  llamadas = [];
  respuestas = {};
  sessionStorage.clear();
  window.history.replaceState(null, "", "/servicios");
  responder("estado", ESTADO);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const ruta = url.includes("/estado") ? "estado" : url.endsWith("/contacto") ? "contacto" : "preguntar";
      llamadas.push({ url, metodo: init?.method ?? "GET", cuerpo: init?.body ? JSON.parse(String(init.body)) : null });
      const r = respuestas[ruta];
      if (!r) throw new Error(`sin respuesta para ${ruta}`);
      if (r instanceof Error) throw r;
      return { ok: (r.estado ?? 200) < 400, status: r.estado ?? 200, json: async () => r.cuerpo } as Response;
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const abrir = async () => {
  render(<AsistenteSitio />);
  const boton = await screen.findByRole("button", { name: /Pregúntale a NEXARA/ });
  await userEvent.click(boton);
  return screen.getByRole("dialog", { name: "Asistente NEXARA" });
};

const preguntar = async (texto: string) => {
  await userEvent.type(screen.getByRole("textbox", { name: "Tu pregunta" }), texto);
  await userEvent.click(screen.getByRole("button", { name: "Enviar pregunta" }));
};

describe("AsistenteSitio (asistente de la página pública)", () => {
  it("apagado no pinta nada", async () => {
    responder("estado", { activo: false });
    const { container } = render(<AsistenteSitio />);
    await waitFor(() => expect(llamadas).toHaveLength(1));
    expect(llamadas[0].url).toMatch(/asistente-publico\/estado$/);
    expect(container).toBeEmptyDOMElement();
  });

  it("si el servidor no contesta el estado, tampoco pinta nada", async () => {
    respuestas.estado = new Error("sin red");
    const { container } = render(<AsistenteSitio />);
    await waitFor(() => expect(llamadas).toHaveLength(1));
    expect(container).toBeEmptyDOMElement();
  });

  it("no sale en los trámites (firmar una cotización, registrar un equipo)", async () => {
    camino = "/cotizaciones/abc";
    const { container } = render(<AsistenteSitio />);
    await act(async () => {});
    expect(container).toBeEmptyDOMElement();
    expect(llamadas).toHaveLength(0);
  });

  it("encendido: el botón abre el panel con el saludo, las sugerencias y el aviso", async () => {
    const panel = await abrir();
    expect(panel).toHaveAttribute("open");
    expect(screen.getByText(ESTADO.saludo)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "¿Qué servicios ofrecen?" })).toBeInTheDocument();
    expect(screen.getByText(/No da precios/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Tu pregunta" })).toHaveFocus();
  });

  it("tiene presencia: el orbe con el emblema vive en el botón, recibe en grande y pasa a la cabecera al conversar", async () => {
    render(<AsistenteSitio />);
    const boton = await screen.findByRole("button", { name: /Pregúntale a NEXARA/ });
    expect(boton.querySelector("[data-presencia]")).not.toBeNull();
    await userEvent.click(boton);
    const panel = screen.getByRole("dialog", { name: "Asistente NEXARA" });
    // Conversación vacía: una sola presencia, grande, con el saludo.
    expect(panel.querySelectorAll("[data-presencia]")).toHaveLength(1);
    expect(panel.querySelector("[data-bienvenida] [data-presencia]")).not.toBeNull();
    expect(screen.getByText(ESTADO.saludo)).toBeInTheDocument();

    responder("preguntar", { fuente: "codigo", texto: "Hola.", enlace: null, pedirDatos: false, sugerencias: [], fueraDeTema: false, limite: false });
    await preguntar("hola");
    await screen.findByText("Hola.");
    // Ya conversando: la presencia está en la cabecera y el saludo queda como primer mensaje.
    expect(panel.querySelector("[data-bienvenida]")).toBeNull();
    expect(panel.querySelector("header [data-presencia]")).not.toBeNull();
    expect(screen.getByText(ESTADO.saludo)).toBeInTheDocument();
  });

  it("mientras busca la respuesta se le nota: la presencia piensa y la cabecera lo dice; al contestar, habla", async () => {
    await abrir();
    let soltar: (r: Response) => void = () => undefined;
    const espera = new Promise<Response>((ok) => {
      soltar = ok;
    });
    const fetchReal = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => (init?.method === "POST" ? espera : fetchReal(url, init))),
    );
    await preguntar("¿Atienden en Mérida?");
    const panel = screen.getByRole("dialog", { name: "Asistente NEXARA" });
    await waitFor(() => expect(panel.querySelector("header [data-presencia]")).toHaveAttribute("data-estado", "pensando"));
    expect(within(panel).getByText("Pensando…")).toBeInTheDocument();
    await act(async () => {
      soltar({
        ok: true,
        status: 200,
        json: async () => ({ fuente: "ia", texto: "Sí, en toda la República.", enlace: null, pedirDatos: false, sugerencias: [], fueraDeTema: false, limite: false }),
      } as Response);
    });
    await screen.findByText("Sí, en toda la República.");
    expect(panel.querySelector("header [data-presencia]")).toHaveAttribute("data-estado", "hablando");
    expect(within(panel).getByText("Responde al momento")).toBeInTheDocument();
  });

  it("manda la pregunta con la página y la conversación de la visita, y pinta la respuesta con su enlace", async () => {
    await abrir();
    responder("preguntar", {
      fuente: "ia", texto: "Sí, hacemos proyectos en toda la República.", enlace: { href: "/cobertura", etiqueta: "Ver cobertura" },
      pedirDatos: false, sugerencias: [], fueraDeTema: false, limite: false,
    });
    await preguntar("¿Atienden en Mérida?");
    expect(await screen.findByText("Sí, hacemos proyectos en toda la República.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver cobertura" })).toHaveAttribute("href", "/cobertura");
    const envio = llamadas.find((l) => l.metodo === "POST")!;
    expect(envio.cuerpo).toMatchObject({ texto: "¿Atienden en Mérida?", pagina: "/servicios", historial: [] });
    expect(envio.cuerpo.sesion).toMatch(/^[A-Za-z0-9-]{8,40}$/);
    expect(envio.cuerpo.vistaPrevia).toBeUndefined();

    await preguntar("¿y en Cancún?");
    await waitFor(() => expect(llamadas.filter((l) => l.metodo === "POST")).toHaveLength(2));
    const segundo = llamadas.filter((l) => l.metodo === "POST")[1];
    expect(segundo.cuerpo.historial).toEqual([
      { rol: "visitante", texto: "¿Atienden en Mérida?" },
      { rol: "asistente", texto: "Sí, hacemos proyectos en toda la República." },
    ]);
    expect(segundo.cuerpo.sesion).toBe(envio.cuerpo.sesion);
  });

  it("una sugerencia se manda con un toque", async () => {
    await abrir();
    responder("preguntar", { fuente: "codigo", texto: "CCTV, redes, cómputo, soporte y plataformas.", enlace: null, pedirDatos: false, sugerencias: [], fueraDeTema: false, limite: false });
    await userEvent.click(screen.getByRole("button", { name: "¿Qué servicios ofrecen?" }));
    expect(await screen.findByText("CCTV, redes, cómputo, soporte y plataformas.")).toBeInTheDocument();
    expect(llamadas.find((l) => l.metodo === "POST")!.cuerpo.texto).toBe("¿Qué servicios ofrecen?");
  });

  it("cuando hay que cotizar pide nombre y WhatsApp, los manda y confirma", async () => {
    await abrir();
    responder("preguntar", { fuente: "codigo", texto: "No manejamos lista de precios.", enlace: null, pedirDatos: true, sugerencias: [], fueraDeTema: false, limite: false });
    await preguntar("¿Cuánto cuesta?");
    const nombre = await screen.findByRole("textbox", { name: "Tu nombre" });
    await userEvent.type(nombre, "Ana López");
    await userEvent.type(screen.getByRole("textbox", { name: "Tu WhatsApp" }), "2221234567");
    responder("contacto", { ok: true, texto: "Listo, Ana. Una persona de NEXARA te contacta." });
    await userEvent.click(screen.getByRole("button", { name: "Que me contacten" }));
    expect(await screen.findByText("Listo, Ana. Una persona de NEXARA te contacta.")).toBeInTheDocument();
    const envio = llamadas.find((l) => l.url.endsWith("/contacto"))!;
    expect(envio.cuerpo).toMatchObject({ nombre: "Ana López", telefono: "2221234567", pagina: "/servicios", sitio: "" });
    expect(screen.queryByRole("textbox", { name: "Tu nombre" })).not.toBeInTheDocument();
  });

  it("si el servidor rechaza los datos, enseña por qué y deja corregir", async () => {
    await abrir();
    await userEvent.click(screen.getByRole("button", { name: "Dejar mis datos" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Tu nombre" }), "Ana");
    await userEvent.type(screen.getByRole("textbox", { name: "Tu WhatsApp" }), "123");
    responder("contacto", { message: "Revisa tu WhatsApp: son 10 dígitos." }, 400);
    await userEvent.click(screen.getByRole("button", { name: "Que me contacten" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Revisa tu WhatsApp: son 10 dígitos.");
    expect(screen.getByRole("textbox", { name: "Tu WhatsApp" })).toHaveValue("123");
  });

  it("al llegar al tope deja de preguntar y ofrece WhatsApp", async () => {
    await abrir();
    responder("preguntar", { fuente: "codigo", texto: "Por hoy ya te contesté todo lo que puedo por aquí.", enlace: null, pedirDatos: true, sugerencias: [], fueraDeTema: false, limite: true });
    await preguntar("otra");
    expect(await screen.findByText(/Por hoy ya te contesté/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Tu pregunta" })).toBeDisabled();
    expect(screen.getAllByRole("link", { name: /WhatsApp/ })[0]).toHaveAttribute("href", expect.stringContaining("https://wa.me/522226960350?text="));
  });

  it("si falla la red lo dice, no pierde lo escrito y deja reintentar", async () => {
    await abrir();
    respuestas.preguntar = new Error("sin red");
    await preguntar("¿Atienden en Mérida?");
    expect(await screen.findByRole("alert")).toHaveTextContent(/No pude conectarme/);
    expect(screen.getByRole("textbox", { name: "Tu pregunta" })).toHaveValue("¿Atienden en Mérida?");
    expect(screen.queryByText("¿Atienden en Mérida?", { selector: "p" })).not.toBeInTheDocument();
  });

  it("vista previa: con /?asistente=1 se puede revisar aunque esté apagado, y se avisa que es vista previa", async () => {
    window.history.replaceState(null, "", "/servicios?asistente=1");
    responder("estado", { ...ESTADO, vistaPrevia: true });
    await abrir();
    expect(llamadas[0].url).toMatch(/estado\?vista=1$/);
    expect(screen.getByText(/Vista previa/)).toBeInTheDocument();
    responder("preguntar", { fuente: "codigo", texto: "Hola.", enlace: null, pedirDatos: false, sugerencias: [], fueraDeTema: false, limite: false });
    await preguntar("hola");
    await waitFor(() => expect(llamadas.some((l) => l.metodo === "POST")).toBe(true));
    expect(llamadas.find((l) => l.metodo === "POST")!.cuerpo.vistaPrevia).toBe(true);
  });

  it("Escape cierra el panel y regresa el foco al botón", async () => {
    const panel = await abrir();
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Pregúntale a NEXARA/ })).toHaveFocus();
  });

  it("mientras el aviso de cookies está abierto lo marca, para que en el teléfono el botón le ceda el lugar", async () => {
    render(<AsistenteSitio />);
    await screen.findByRole("button", { name: /Pregúntale a NEXARA/ });
    const raiz = document.querySelector("[data-asistente-sitio]")!;
    expect(raiz).not.toHaveAttribute("data-aviso");
    const aviso = document.createElement("h2");
    aviso.id = "nexara-cookie-consent-title";
    await act(async () => {
      document.body.appendChild(aviso);
    });
    await waitFor(() => expect(raiz).toHaveAttribute("data-aviso"));
    await act(async () => {
      aviso.remove();
    });
    await waitFor(() => expect(raiz).not.toHaveAttribute("data-aviso"));
  });

  describe("frente a la primera pantalla de la página", () => {
    type Aviso = (entradas: Array<{ target: Element; isIntersecting: boolean }>) => void;
    let observadores: Array<{ aviso: Aviso; vistos: Set<Element> }> = [];
    const real = window.IntersectionObserver;
    const ver = (el: Element, dentro: boolean) =>
      act(async () => {
        for (const o of observadores) if (o.vistos.has(el)) o.aviso([{ target: el, isIntersecting: dentro }]);
      });
    const caja = (izq: number, arriba: number, ancho: number, alto: number) =>
      ({ left: izq, top: arriba, right: izq + ancho, bottom: arriba + alto, width: ancho, height: alto, x: izq, y: arriba, toJSON: () => ({}) }) as DOMRect;

    beforeEach(() => {
      observadores = [];
      window.IntersectionObserver = class {
        vistos = new Set<Element>();
        constructor(aviso: Aviso) {
          observadores.push({ aviso, vistos: this.vistos });
        }
        observe(el: Element) {
          this.vistos.add(el);
        }
        unobserve(el: Element) {
          this.vistos.delete(el);
        }
        disconnect() {
          this.vistos.clear();
        }
        takeRecords() {
          return [];
        }
      } as unknown as typeof IntersectionObserver;
      // jsdom: ventana de 1024 × 768.
      document.body.innerHTML = `<section data-hero-noche id="hero"><a id="cta" href="/contacto">Agenda</a><button id="pausa">Pausar</button></section>`;
    });

    afterEach(() => {
      window.IntersectionObserver = real;
    });

    it("marca que la primera pantalla está a la vista (en el teléfono el botón espera a que la dejes atrás)", async () => {
      render(<AsistenteSitio />);
      await screen.findByRole("button", { name: /Pregúntale a NEXARA/ });
      const raiz = document.querySelector<HTMLElement>("[data-asistente-sitio]")!;
      const hero = document.getElementById("hero")!;
      // El observador se registra en un efecto: con la máquina cargada puede llegar después del botón, así que se
      // repite el aviso hasta que haya quien lo escuche (falló 1 vez en la corrida completa del 16-12).
      await waitFor(async () => {
        await ver(hero, true);
        expect(raiz).toHaveAttribute("data-en-hero");
      });
      expect(raiz.style.getPropertyValue("--asistente-sube")).toBe("0px");
      await ver(hero, false);
      expect(raiz).not.toHaveAttribute("data-en-hero");
    });

    it("sube sobre los botones que el escenario tiene en su esquina, y baja al dejarlo atrás", async () => {
      // «Pausar las animaciones» de la portada: abajo a la derecha, justo donde va el botón.
      document.getElementById("pausa")!.getBoundingClientRect = () => caja(880, 704, 104, 44);
      // Un botón grande a media pantalla no cuenta.
      document.getElementById("cta")!.getBoundingClientRect = () => caja(120, 400, 230, 46);
      render(<AsistenteSitio />);
      await screen.findByRole("button", { name: /Pregúntale a NEXARA/ });
      const raiz = document.querySelector<HTMLElement>("[data-asistente-sitio]")!;
      const hero = document.getElementById("hero")!;
      // Igual que arriba: el observador se registra en un efecto y puede llegar después del botón (falló así en el CI
      // de 8a09fc3, 17-12), así que se repite el aviso hasta que haya quien lo escuche.
      // 768 − 704 = 64 de alto ocupado, más 12 de aire.
      await waitFor(async () => {
        await ver(hero, true);
        expect(raiz.style.getPropertyValue("--asistente-sube")).toBe("76px");
      });
      await ver(hero, false);
      expect(raiz.style.getPropertyValue("--asistente-sube")).toBe("0px");
    });
  });

  it("la conversación sigue al recargar la página en la misma visita", async () => {
    const primero = render(<AsistenteSitio />);
    await userEvent.click(await screen.findByRole("button", { name: /Pregúntale a NEXARA/ }));
    responder("preguntar", { fuente: "codigo", texto: "CCTV, redes y soporte.", enlace: null, pedirDatos: false, sugerencias: [], fueraDeTema: false, limite: false });
    await preguntar("¿Qué hacen?");
    await screen.findByText("CCTV, redes y soporte.");
    primero.unmount();
    render(<AsistenteSitio />);
    await userEvent.click(await screen.findByRole("button", { name: /Pregúntale a NEXARA/ }));
    expect(screen.getByText("CCTV, redes y soporte.")).toBeInTheDocument();
    expect(screen.getByText("¿Qué hacen?")).toBeInTheDocument();
  });
});
