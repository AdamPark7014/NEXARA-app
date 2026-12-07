import { existsSync } from "node:fs";
import { join } from "node:path";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ObrasReales from "./ObrasReales";
import { OBRAS } from "./obras";

const PUBLICO = join(__dirname, "..", "..", "public");

/**
 * Etapa 3: Proyectos cuenta tres obras reales con fotos de las evidencias de la plataforma (Adam las aprobó el
 * 07-12-2026). Sin nombres de cliente; los números salen del registro de actividades.
 */
describe("Proyectos: tres obras reales", () => {
  it("son tres, cada una con su lugar, lo que se hizo y sus números del registro", () => {
    render(<ObrasReales />);
    const obras = screen.getAllByRole("article");
    expect(obras).toHaveLength(3);
    OBRAS.forEach((o, i) => {
      const caja = within(obras[i]);
      expect(caja.getByRole("heading", { level: 3 })).toHaveTextContent(o.titulo);
      expect(obras[i]).toHaveTextContent(o.lugar);
      expect(obras[i]).toHaveTextContent(`${o.actividades} actividades`);
      expect(obras[i]).toHaveTextContent(`${o.fotos} fotos de evidencia`);
    });
  });

  it("cada obra enseña cinco fotos suyas, con medidas, texto alternativo y en todos sus tamaños en public/", () => {
    const { container } = render(<ObrasReales />);
    // Cada foto trae otra copia dentro de su diálogo de «ampliar»: cuentan las de la página.
    const imgs = Array.from(container.querySelectorAll("img")).filter((i) => !i.closest("dialog"));
    expect(imgs).toHaveLength(15);
    for (const img of imgs) {
      expect(img.getAttribute("alt")?.length, img.src).toBeGreaterThan(15);
      expect(Number(img.getAttribute("width"))).toBeGreaterThan(0);
      expect(Number(img.getAttribute("height"))).toBeGreaterThan(0);
      const rutas = [img.getAttribute("src")!, ...(img.getAttribute("srcset") ?? "").split(",").map((v) => v.trim().split(/\s+/)[0])];
      for (const r of rutas.filter(Boolean)) expect(existsSync(join(PUBLICO, r)), r).toBe(true);
    }
  });

  it("solo usa las fotos de obra aprobadas, nunca escenas generadas", () => {
    for (const o of OBRAS) for (const f of o.fotosObra) expect(f.nombre).toMatch(/^obra-(tlaxcala|cuautitlan|cdmx-site)-[1-5]$/);
  });

  it("no nombra clientes", () => {
    const { container } = render(<ObrasReales />);
    expect(container.textContent).not.toMatch(/cliente \d|\[cliente\]/i);
  });
});
