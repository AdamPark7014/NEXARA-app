import { describe, expect, it, vi } from "vitest";
import GestionViaticosPage from "./page";

const redirect = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ redirect }));

/** Se unió a Viáticos el 24-12-2026; los avisos ya enviados y las apps anteriores siguen usando esta dirección. */
describe("Gestión de viáticos lleva a Viáticos", () => {
  it.each([
    [{}, "/erp/finance/viatics"],
    [{ vista: "tickets" }, "/erp/finance/viatics?vista=tickets"],
    [{ vista: "por-facturar", id: "4" }, "/erp/finance/viatics?vista=por-facturar&id=4"],
  ])("%j", async (query, destino) => {
    redirect.mockClear();
    await GestionViaticosPage({ searchParams: Promise.resolve(query) });
    expect(redirect).toHaveBeenCalledWith(destino);
  });
});
