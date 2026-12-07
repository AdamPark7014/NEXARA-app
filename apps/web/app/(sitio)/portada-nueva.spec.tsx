import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MARCA_NOCHE } from "@/components/sitio/tienda/servicios";
import Inicio, { generateMetadata } from "./page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, back: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/page-content-api", async (original) => ({
  ...(await original<typeof import("@/lib/page-content-api")>()),
  fetchPageSection: async () => null,
}));
vi.mock("@/lib/page-seo", () => ({
  buildStudioPageMetadata: async () => ({ title: "NEXARA | CCTV, redes y soporte TI", description: "Integramos tecnología." }),
}));

type Consulta = { portada?: string | string[] };

/** La portada tal como la manda el servidor para esa dirección. */
async function pintar(consulta: Consulta): Promise<HTMLElement> {
  const caja = document.createElement("div");
  caja.innerHTML = renderToStaticMarkup(await Inicio({ searchParams: Promise.resolve(consulta) }));
  document.body.append(caja);
  return caja;
}

const TITULAR = "Todo conectado. Un solo responsable.";
const titulares = (caja: HTMLElement) => Array.from(caja.querySelectorAll("h1")).map((h) => h.textContent?.replace(/\s+/g, " ").trim());

/**
 * La portada del sitio es la nueva («del plano a la operación»): el dueño la aprobó como portada para todos el
 * 6 de diciembre de 2026. La anterior se conserva un tiempo para compararlas y solo se abre pidiéndola con
 * `/?portada=anterior`, una dirección que nadie enlaza y que no se indexa.
 */
describe("la portada del sitio es la nueva", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("sin pedir nada abre el recorrido de la tienda, con el titular de siempre", async () => {
    const caja = await pintar({});

    expect(caja.querySelector("[data-tienda-tira]")).not.toBeNull();
    expect(titulares(caja)).toEqual([TITULAR]);
  });

  // El recorrido ya enseña los cinco servicios y un tablero de ejemplo: repetirlos debajo sería contar lo mismo dos veces.
  it("no repite debajo el tablero ni las baldosas de servicio", async () => {
    const caja = await pintar({});

    expect(caja.querySelector("#tablero-titulo")).toBeNull();
    expect(caja.querySelector("#servicios-inicio")).toBeNull();
  });

  it("lo demás de la portada sigue en su lugar debajo de la nueva", async () => {
    const caja = await pintar({});

    for (const marca of ['[aria-label="Fabricantes"]', "#equipo-inicio", "#cobertura-titulo", "#industrias-titulo", "#gente-titulo", "#pasos-titulo", "#faq-titulo"]) {
      expect(caja.querySelector(marca), marca).not.toBeNull();
    }
  });

  it("con ?portada=anterior abre la de antes: el puente con el tablero y las baldosas de servicio", async () => {
    const caja = await pintar({ portada: "anterior" });

    expect(caja.querySelector("[data-tienda-tira]")).toBeNull();
    expect(caja.querySelector("#tablero-titulo")).not.toBeNull();
    expect(caja.querySelector("#servicios-inicio")).not.toBeNull();
    expect(titulares(caja)).toEqual([TITULAR]);
  });

  // La marca hace que el documento nazca marino desde el primer pintado (HeroTienda.spec.tsx). La portada anterior
  // abre en claro: con la marca, su página nacería de noche y brincaría al claro.
  it("solo la portada nueva lleva la marca de que la página abre de noche", async () => {
    const marca = `meta[name="${MARCA_NOCHE.name}"][content="${MARCA_NOCHE.content}"]`;

    expect((await pintar({})).querySelectorAll(marca)).toHaveLength(1);
    expect((await pintar({ portada: "anterior" })).querySelector(`meta[name="${MARCA_NOCHE.name}"]`)).toBeNull();
  });

  // `nueva` es la liga con que se enseñó mientras estuvo escondida: sigue abriendo la misma portada.
  it.each([{ portada: "nueva" }, { portada: "vieja" }, { portada: "" }, { portada: ["otra", "anterior"] }])("otro valor (%j) deja la portada nueva", async (consulta) => {
    const caja = await pintar(consulta);

    expect(caja.querySelector("[data-tienda-tira]")).not.toBeNull();
    expect(caja.querySelector("#tablero-titulo")).toBeNull();
  });

  it("la portada se indexa con sus metadatos de siempre; la dirección de la anterior no se indexa", async () => {
    const portada = await generateMetadata({ searchParams: Promise.resolve({}) });
    const anterior = await generateMetadata({ searchParams: Promise.resolve({ portada: "anterior" }) });

    expect(portada.robots).toBeUndefined();
    expect(portada.title).toBe("NEXARA | CCTV, redes y soporte TI");
    expect(anterior.robots).toEqual({ index: false, follow: true });
    expect(anterior.title).toBe("NEXARA | CCTV, redes y soporte TI");
  });

  it("la liga con que se enseñó escondida (?portada=nueva) ya no lleva noindex: es la misma portada", async () => {
    const meta = await generateMetadata({ searchParams: Promise.resolve({ portada: "nueva" }) });

    expect(meta.robots).toBeUndefined();
  });
});
