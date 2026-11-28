import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "../middleware";

/**
 * /version.json lo escribe la imagen de la web al construirse (deploy/docker/Dockerfile.web) y dice qué commit
 * corre. Tiene que llegar tal cual: si el middleware lo redirige o lo reescribe, no se puede saber qué versión
 * de la web está en producción.
 */
const pedir = (url: string) =>
  middleware(new NextRequest(url, { headers: { host: new URL(url).host } })) as Response;

describe("middleware · /version.json llega sin redirección ni reescritura", () => {
  for (const host of ["app.nexara.com.mx", "nexara.com.mx", "www.nexara.com.mx"]) {
    it(host, () => {
      const res = pedir(`https://${host}/version.json`);
      expect(res.headers.get("location")).toBeNull();
      expect(res.headers.get("x-middleware-rewrite")).toBeNull();
      expect(res.status).toBeLessThan(300);
    });
  }
});
