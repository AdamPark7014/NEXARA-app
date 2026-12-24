"use client";

import { Button } from "@/components/base";
import type { RenglonVisto } from "@/lib/supervision-api";
import { diaDe } from "@/lib/supervision-plan";
import { Aviso } from "./FilaRenglon";

const y = (nombres: string[]) => (nombres.length > 1 ? `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}` : (nombres[0] ?? ""));

/** Lo que hay que saber de un renglón antes de programarlo. Null si no hay nada que decir. */
export function avisosDe(r: RenglonVisto, fecha: string, decidir?: { ocupado: string | null; onDecidir: (mover: boolean) => void }) {
  const lineas = [];
  const c = r.choque;
  if (!r.actividadCreadaId && !r.personaId) lineas.push(<Aviso key="persona">Falta elegir a la persona.</Aviso>);
  if (r.seCancelo && !r.actividadCreadaId) lineas.push(<Aviso key="cancelada">Su actividad se canceló. Se puede volver a programar.</Aviso>);
  if (r.ausente) lineas.push(<Aviso key="ausente">{r.personaNombre || "Esa persona"} tiene permiso, vacaciones o falta justificada ese día.</Aviso>);
  if (c) {
    const clave = `mover-${r.id}`;
    const botones =
      decidir && c.puedoDecidir ? (
        <>
          <Button size="sm" loading={decidir.ocupado === `${clave}-si`} disabled={Boolean(decidir.ocupado) || (c.resuelto && Boolean(c.decidio))} onClick={() => decidir.onDecidir(true)}>
            Sí se mueve
          </Button>
          <Button size="sm" loading={decidir.ocupado === `${clave}-no`} disabled={Boolean(decidir.ocupado) || c.negado} onClick={() => decidir.onDecidir(false)}>
            No se mueve
          </Button>
        </>
      ) : null;
    lineas.push(
      c.negado ? (
        <Aviso key="choque" acciones={botones}>
          {c.decidio} dijo que se queda en «{c.proyecto}». Elige a otra persona.
        </Aviso>
      ) : c.resuelto ? (
        <Aviso key="choque" tono="nota" acciones={c.decidio ? botones : null}>
          Ese día también está en «{c.proyecto}». {c.decidio ? `${c.decidio} dijo que sí se mueve.` : "Al programarlo se le avisa a su responsable."}
        </Aviso>
      ) : (
        <Aviso key="choque" acciones={botones}>
          Ya está planeado el {diaDe(fecha)} en «{c.proyecto}». Solo lo {c.deciden.length > 1 ? "pueden" : "puede"} mover {y(c.deciden.map((p) => p.nombre))}.
        </Aviso>
      ),
    );
  }
  return lineas.length ? <>{lineas}</> : null;
}
