import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { esFalloDeSinHistorial, preguntarHistorialPermitido, useHistorialPermitido } from "./historial-permitido";
import { ErrorExpediente } from "./expediente-api";

/**
 * «¿La API me deja ver el historial de este registro?»: la pregunta que se hace una vez por registro y de la que
 * depende que aparezca (o no) la pestaña o el bloque del historial.
 *
 * Se contesta con la API real de la web (`obtenerHistorial` con `limite=1`) sobre un `fetch` falso: aquí se prueba
 * qué se pregunta, qué cuenta como «no» y, sobre todo, cuándo NO se vuelve a preguntar.
 */

const HISTORIAL = { tipo: "Viatico", registroId: 7, puedeComentar: false, entradas: [] };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

type Llamada = {
  url: string;
  authorization: string | null;
  signal: AbortSignal | null;
  responder: (r: Response) => void;
  fallar: (e: unknown) => void;
};

/**
 * Un `fetch` que no contesta solo: cada prueba decide cuándo y con qué. Con `respetarAborto` se porta como el real
 * (una pregunta cancelada rechaza con `AbortError`); sin él, ignora la cancelación y deja contestar tarde.
 */
function servidorManual({ respetarAborto = true }: { respetarAborto?: boolean } = {}) {
  const llamadas: Llamada[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((resolve, reject) => {
          const cabeceras = new Headers(init?.headers);
          llamadas.push({
            url: String(input),
            authorization: cabeceras.get("Authorization"),
            signal: init?.signal ?? null,
            responder: resolve,
            fallar: reject,
          });
          if (respetarAborto) {
            init?.signal?.addEventListener("abort", () => reject(new DOMException("cancelada", "AbortError")));
          }
        }),
    ),
  );
  return llamadas;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("preguntarHistorialPermitido", () => {
  it("pregunta por UNA entrada del registro, con la sesión de quien pregunta", async () => {
    const llamadas = servidorManual();
    const respuesta = preguntarHistorialPermitido("jwt-1", "Viatico", 7);
    llamadas[0]!.responder(json(HISTORIAL));

    expect(await respuesta).toBe(true);
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0]!.url).toContain("/api/expediente/Viatico/7?limite=1");
    expect(llamadas[0]!.authorization).toBe("Bearer jwt-1");
  });

  it.each([
    [403, "no tiene permiso"],
    [404, "no existe o no es visible"],
    [400, "ese tipo no tiene historial"],
  ])("si la API contesta %i (%s), es que no", async (estado) => {
    const llamadas = servidorManual();
    const respuesta = preguntarHistorialPermitido("jwt", "Expense", 3);
    llamadas[0]!.responder(json({ message: "no" }, estado));

    expect(await respuesta).toBe(false);
  });

  it.each([
    [401, "sesión vencida"],
    [429, "muchas peticiones"],
    [500, "el servidor falla"],
    [502, "el servidor no contesta"],
  ])("si la API contesta %i (%s), no se puede saber y se deja pasar", async (estado) => {
    const llamadas = servidorManual();
    const respuesta = preguntarHistorialPermitido("jwt", "Expense", 3);
    llamadas[0]!.responder(json({ message: "falla" }, estado));

    expect(await respuesta).toBe(true);
  });

  it("sin red tampoco se puede saber: se deja pasar", async () => {
    const llamadas = servidorManual();
    const respuesta = preguntarHistorialPermitido("jwt", "Expense", 3);
    llamadas[0]!.fallar(new TypeError("Failed to fetch"));

    expect(await respuesta).toBe(true);
  });

  it("una respuesta que no tiene la forma del historial no es un «no»", async () => {
    const llamadas = servidorManual();
    const respuesta = preguntarHistorialPermitido("jwt", "Expense", 3);
    llamadas[0]!.responder(json({ cualquier: "cosa" }));

    expect(await respuesta).toBe(true);
  });

  it("si se cancela la pregunta, rechaza con el aborto en vez de inventar una respuesta", async () => {
    servidorManual();
    const control = new AbortController();
    const respuesta = preguntarHistorialPermitido("jwt", "Viatico", 7, control.signal);
    control.abort();

    await expect(respuesta).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("esFalloDeSinHistorial", () => {
  it("solo los tres «no» de la API cuentan", () => {
    expect(esFalloDeSinHistorial(new ErrorExpediente("sin-permiso", "x", 403))).toBe(true);
    expect(esFalloDeSinHistorial(new ErrorExpediente("no-existe", "x", 404))).toBe(true);
    expect(esFalloDeSinHistorial(new ErrorExpediente("sin-historial", "x", 400))).toBe(true);
    expect(esFalloDeSinHistorial(new ErrorExpediente("servidor", "x", 500))).toBe(false);
    expect(esFalloDeSinHistorial(new ErrorExpediente("red", "x"))).toBe(false);
    expect(esFalloDeSinHistorial(new ErrorExpediente("sin-sesion", "x", 401))).toBe(false);
    expect(esFalloDeSinHistorial(new Error("otro"))).toBe(false);
    expect(esFalloDeSinHistorial(null)).toBe(false);
  });
});

type Props = { token: string | null; tipo?: string; registroId: number | null | undefined };

function montar(inicial: Props) {
  return renderHook(({ token, tipo = "Viatico", registroId }: Props) => useHistorialPermitido(token, tipo, registroId), {
    initialProps: inicial,
  });
}

describe("useHistorialPermitido", () => {
  it("es null mientras se pregunta y true cuando la API deja ver el historial", async () => {
    const llamadas = servidorManual();
    const { result } = montar({ token: "jwt", registroId: 7 });

    expect(result.current).toBeNull();
    await waitFor(() => expect(llamadas).toHaveLength(1));
    expect(result.current).toBeNull();

    await act(async () => llamadas[0]!.responder(json(HISTORIAL)));
    expect(result.current).toBe(true);
  });

  it("es false cuando la API dice que no", async () => {
    const llamadas = servidorManual();
    const { result } = montar({ token: "jwt", registroId: 7 });
    await waitFor(() => expect(llamadas).toHaveLength(1));

    await act(async () => llamadas[0]!.responder(json({ message: "No tienes permiso." }, 403)));
    expect(result.current).toBe(false);
  });

  // El defecto de la ficha de clientes: al renovarse el token la respuesta volvía a «desconocido» y la pestaña
  // desaparecía y reaparecía. La persona y el registro son los mismos: ni se borra la respuesta ni se pregunta otra vez.
  it("si el token se renueva con la misma sesión y el mismo registro, la respuesta se queda y no se vuelve a preguntar", async () => {
    const llamadas = servidorManual();
    const { result, rerender } = montar({ token: "jwt-1", registroId: 7 });
    await waitFor(() => expect(llamadas).toHaveLength(1));
    await act(async () => llamadas[0]!.responder(json(HISTORIAL)));
    expect(result.current).toBe(true);

    rerender({ token: "jwt-2", registroId: 7 });
    // En el mismo instante del cambio, sin esperar nada: no hay un momento en que sea «desconocido».
    expect(result.current).toBe(true);
    rerender({ token: "jwt-3", registroId: 7 });
    expect(result.current).toBe(true);

    await new Promise((r) => setTimeout(r, 20));
    expect(llamadas).toHaveLength(1);
    expect(result.current).toBe(true);
  });

  it("lo mismo con un «no»: renovar el token no lo convierte en «desconocido» ni vuelve a preguntar", async () => {
    const llamadas = servidorManual();
    const { result, rerender } = montar({ token: "jwt-1", registroId: 7 });
    await waitFor(() => expect(llamadas).toHaveLength(1));
    await act(async () => llamadas[0]!.responder(json({ message: "no" }, 404)));
    expect(result.current).toBe(false);

    rerender({ token: "jwt-2", registroId: 7 });
    expect(result.current).toBe(false);
    await new Promise((r) => setTimeout(r, 20));
    expect(llamadas).toHaveLength(1);
  });

  it("al cambiar de registro vuelve a null y pregunta por el nuevo", async () => {
    const llamadas = servidorManual();
    const { result, rerender } = montar({ token: "jwt", registroId: 7 });
    await waitFor(() => expect(llamadas).toHaveLength(1));
    await act(async () => llamadas[0]!.responder(json(HISTORIAL)));
    expect(result.current).toBe(true);

    rerender({ token: "jwt", registroId: 8 });
    expect(result.current).toBeNull();
    await waitFor(() => expect(llamadas).toHaveLength(2));
    expect(llamadas[1]!.url).toContain("/api/expediente/Viatico/8?limite=1");

    await act(async () => llamadas[1]!.responder(json({ message: "no" }, 404)));
    expect(result.current).toBe(false);
  });

  it("una respuesta tardía del registro anterior no se le aplica al actual", async () => {
    const llamadas = servidorManual({ respetarAborto: false });
    const { result, rerender } = montar({ token: "jwt", registroId: 7 });
    await waitFor(() => expect(llamadas).toHaveLength(1));

    rerender({ token: "jwt", registroId: 8 });
    await waitFor(() => expect(llamadas).toHaveLength(2));

    // Contesta tarde el 7 (que sí podía verse) y después el 8 (que no).
    await act(async () => llamadas[0]!.responder(json(HISTORIAL)));
    expect(result.current).toBeNull();
    await act(async () => llamadas[1]!.responder(json({ message: "no" }, 403)));
    expect(result.current).toBe(false);
  });

  it("otro tipo con el mismo número es otro registro: se pregunta de nuevo", async () => {
    const llamadas = servidorManual();
    const { result, rerender } = montar({ token: "jwt", tipo: "Viatico", registroId: 7 });
    await waitFor(() => expect(llamadas).toHaveLength(1));
    await act(async () => llamadas[0]!.responder(json(HISTORIAL)));
    expect(result.current).toBe(true);

    rerender({ token: "jwt", tipo: "Expense", registroId: 7 });
    expect(result.current).toBeNull();
    await waitFor(() => expect(llamadas).toHaveLength(2));
    expect(llamadas[1]!.url).toContain("/api/expediente/Expense/7?limite=1");
  });

  it("sin sesión no pregunta y es null; cuando llega la sesión, pregunta", async () => {
    const llamadas = servidorManual();
    const { result, rerender } = montar({ token: null, registroId: 7 });

    await new Promise((r) => setTimeout(r, 20));
    expect(llamadas).toHaveLength(0);
    expect(result.current).toBeNull();

    rerender({ token: "jwt", registroId: 7 });
    await waitFor(() => expect(llamadas).toHaveLength(1));
    expect(llamadas[0]!.authorization).toBe("Bearer jwt");
    await act(async () => llamadas[0]!.responder(json(HISTORIAL)));
    expect(result.current).toBe(true);
  });

  it("un token vacío tampoco es una sesión", async () => {
    const llamadas = servidorManual();
    const { result } = montar({ token: "", registroId: 7 });

    await new Promise((r) => setTimeout(r, 20));
    expect(llamadas).toHaveLength(0);
    expect(result.current).toBeNull();
  });

  // Si la sesión se pierde y vuelve (otra persona pudo entrar), la respuesta anterior no se hereda.
  it("si se pierde la sesión y vuelve, borra la respuesta y pregunta otra vez", async () => {
    const llamadas = servidorManual();
    const { result, rerender } = montar({ token: "jwt-1", registroId: 7 });
    await waitFor(() => expect(llamadas).toHaveLength(1));
    await act(async () => llamadas[0]!.responder(json(HISTORIAL)));
    expect(result.current).toBe(true);

    rerender({ token: null, registroId: 7 });
    expect(result.current).toBeNull();

    rerender({ token: "jwt-otra-persona", registroId: 7 });
    expect(result.current).toBeNull();
    await waitFor(() => expect(llamadas).toHaveLength(2));
    expect(llamadas[1]!.authorization).toBe("Bearer jwt-otra-persona");
    await act(async () => llamadas[1]!.responder(json({ message: "no" }, 403)));
    expect(result.current).toBe(false);
  });

  it.each([
    [null, "null"],
    [undefined, "undefined"],
    [0, "0"],
    [-3, "negativo"],
    [1.5, "decimal"],
    [Number.NaN, "NaN"],
  ] as Array<[number | null | undefined, string]>)("sin un registro válido (%s: %s) es null y no pregunta", async (registroId, _como) => {
    const llamadas = servidorManual();
    const { result } = montar({ token: "jwt", registroId });

    await new Promise((r) => setTimeout(r, 20));
    expect(llamadas).toHaveLength(0);
    expect(result.current).toBeNull();
  });

  it("si el registro se quita (el panel se cierra), vuelve a null; al volver a abrirlo pregunta otra vez", async () => {
    const llamadas = servidorManual();
    const { result, rerender } = montar({ token: "jwt", registroId: 7 });
    await waitFor(() => expect(llamadas).toHaveLength(1));
    await act(async () => llamadas[0]!.responder(json(HISTORIAL)));
    expect(result.current).toBe(true);

    rerender({ token: "jwt", registroId: null });
    expect(result.current).toBeNull();

    rerender({ token: "jwt", registroId: 7 });
    expect(result.current).toBeNull();
    await waitFor(() => expect(llamadas).toHaveLength(2));
  });

  it("al desmontar cancela la pregunta que sigue en vuelo y no actualiza nada", async () => {
    const llamadas = servidorManual({ respetarAborto: false });
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { unmount } = montar({ token: "jwt", registroId: 7 });
    await waitFor(() => expect(llamadas).toHaveLength(1));
    expect(llamadas[0]!.signal?.aborted).toBe(false);

    unmount();
    expect(llamadas[0]!.signal?.aborted).toBe(true);

    await act(async () => llamadas[0]!.responder(json(HISTORIAL)));
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
