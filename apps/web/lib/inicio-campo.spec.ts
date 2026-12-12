import { describe, expect, it } from "vitest";
import type { TeamBoardUser } from "@/lib/team-board-api";
import type { CotizacionRow } from "@/lib/cotizaciones-api";
import { actividadesAtrasadas, cotizacionesDeLaSemana, cuantoAtraso, hoyEnCampo } from "./inicio-campo";
import { rangosComparables } from "./inicio-reglas";

const AHORA = new Date("2026-12-04T15:41:00.000Z").getTime(); // viernes 09:41 en México
const u = (id: number, nombre: string, o: Partial<TeamBoardUser>) =>
  ({ id, nombre, email: `${id}@x.mx`, avatarUrl: null, puesto: null, status: "activo", currentActivity: null, clockInAt: null, workedMinutes: null, activityStartedAt: null, activityElapsedMinutes: null, ...o }) as TeamBoardUser;
const act = (id: number, titulo: string, fin: string, minutos: number) =>
  ({ id, anNumber: `AN-${id}`, titulo, estatus: "En curso", evidenceStatus: "x", progressPct: 0, coreKind: null, fechaFinalizacion: fin, atrasada: true, minutosAtraso: minutos });

describe("Inicio del dueño: bloques de campo", () => {
  it("cuenta quién trabaja y quién ya salió", () => {
    const v = hoyEnCampo(
      [
        u(1, "Ana", { entradaHoyAt: "2026-12-04T14:00:00.000Z", salidaHoyAt: null }),
        u(2, "Beto", { entradaHoyAt: "2026-12-04T13:00:00.000Z", salidaHoyAt: "2026-12-04T15:00:00.000Z", status: "inactivo" }),
      ],
      AHORA,
    );
    expect(v.trabajando).toBe(1);
    expect(v.yaSalieron).toBe(1);
  });

  it("ordena las atrasadas de la más vieja a la más nueva y junta las de equipo", () => {
    const { lista, total } = actividadesAtrasadas(
      [
        u(1, "Salvador", { openActivities: [act(10, "Mantenimiento CCTV", "2026-12-02T18:00:00.000Z", 2 * 1440)] as never }),
        u(2, "Antonio", { openActivities: [act(11, "Revisión de acceso", "2026-12-04T14:00:00.000Z", 60), act(10, "Mantenimiento CCTV", "2026-12-02T18:00:00.000Z", 2 * 1440)] as never }),
      ],
      AHORA,
    );
    expect(total).toBe(2);
    expect(lista[0]).toMatchObject({ id: 10, cuanto: "2 días", quien: "Salvador y 1 más" });
    expect(lista[1]).toMatchObject({ id: 11, cuanto: "Hoy", quien: "Antonio" });
  });

  it("dice cuánto atraso lleva en días", () => {
    expect(cuantoAtraso("2026-12-03T18:00:00.000Z", null, "2026-12-04").texto).toBe("1 día");
  });

  it("cotizaciones de la semana sin pesos: enviadas, firmadas y por vencer", () => {
    const rangos = rangosComparables("semana", "2026-12-04");
    const filas = [
      { id: 1, folio: "A", clienteEmpresa: "Hotel Cartesiano", estado: "APROBADA", total: 1, sentAt: "2026-12-01T17:00:00.000Z", aceptadaAt: "2026-12-02T17:00:00.000Z" },
      { id: 2, folio: "B", clienteEmpresa: "Colegio Andes", estado: "ENVIADA", total: 1, sentAt: "2026-11-30T17:00:00.000Z", validUntil: "2026-12-05T12:00:00.000Z" },
    ] as unknown as CotizacionRow[];
    const v = cotizacionesDeLaSemana(filas, rangos, "2026-12-04");
    expect(v).toMatchObject({ enviadas: 2, firmadas: 1, porVencer: 1 });
    expect(v.lista.map((x) => [x.titulo, x.etiqueta])).toEqual([
      ["Hotel Cartesiano", "Firmada"],
      ["Colegio Andes", "Por vencer"],
    ]);
    expect(v.lista[1]!.cuando).toBe("Vence mañana");
  });
});
