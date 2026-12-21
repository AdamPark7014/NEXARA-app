"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { Avatar } from "@/components/base";
import IconoColor from "@/components/ui/IconoColor";
import { erpFetch } from "@/lib/erp-api";
import { chipMapa, personasDeUbicaciones, type UbicacionViva } from "@/lib/recorridos-equipo";
import { DESEMPENO_PATH, fetchRanking, hoyMx, periodoDe, type Fila, type Grupo, type Ranking } from "@/lib/desempeno-ranking";
import styles from "./inicio.module.css";

// MapLibre pesa: el mapa se baja solo cuando el Inicio lo pinta.
const MapaEquipo = dynamic(() => import("@/components/asistencias/MapaEquipo"), { ssr: false });

/**
 * Inicio por perfil (maqueta aprobada 21-12, «Exacto de eso hablo»), igual que las apps:
 * - «Tu equipo en el mapa»: dirección y Tere ven a todos, supervisión a su equipo. El API decide a quién trae `gps/team`;
 *   a quien no lo lee le contesta 403 y la sección no sale. Con nadie en campo sale el mapa igual, con «Nadie en campo ahora».
 * - «Cómo va cada puesto»: solo dirección (`conRanking`), los tres primeros y el último de cada rango, con su índice.
 */
export default function EquipoEnInicio({
  token,
  miId,
  alcance,
  conRanking,
  verTodosHref,
}: {
  token: string;
  miId: number | null;
  alcance: "todos" | "tu equipo";
  conRanking: boolean;
  verTodosHref: string;
}) {
  const [vivos, setVivos] = useState<UbicacionViva[] | null>(null);
  const [grupo, setGrupo] = useState<Grupo>("campo");
  const [ranking, setRanking] = useState<Ranking | null>(null);

  useEffect(() => {
    if (!token) return;
    let vigente = true;
    erpFetch<UbicacionViva[]>("gps/team", token)
      .then((r) => vigente && setVivos(Array.isArray(r) ? r : []))
      .catch(() => vigente && setVivos(null));
    return () => {
      vigente = false;
    };
  }, [token]);

  useEffect(() => {
    if (!token || !conRanking) return;
    let vigente = true;
    fetchRanking(token, periodoDe("semana", hoyMx()), grupo)
      .then((r) => vigente && setRanking(r))
      .catch(() => undefined);
    return () => {
      vigente = false;
    };
  }, [token, conRanking, grupo]);

  const personas = useMemo(() => (vivos ? personasDeUbicaciones(vivos, miId) : []), [vivos, miId]);
  const filas = useMemo(() => (ranking ? filasDeInicio(ranking.filas) : []), [ranking]);

  if (vivos == null && !(conRanking && ranking)) return null;

  return (
    <div className={styles.equipoInicio} data-dos={vivos != null && conRanking && ranking ? "" : undefined}>
      {vivos != null ? (
        <section className={styles.bloqueMaqueta} aria-labelledby="inicio-mapa-titulo">
          <header className={styles.bloqueCabeza}>
            <h2 id="inicio-mapa-titulo">Tu equipo en el mapa</h2>
            <Link href={verTodosHref}>Ver a todos</Link>
          </header>
          <div className={styles.mapaInicio}>
            <span className={styles.mapaChip} data-vacio={personas.length === 0 ? "" : undefined}>
              <span aria-hidden="true" />
              {chipMapa(personas.length, alcance)}
            </span>
            <MapaEquipo personas={personas} elegido={null} onElegir={() => undefined} ruta={null} foco={null} altura={260} avisoVacio={null} />
          </div>
        </section>
      ) : null}

      {conRanking && ranking ? (
        <section className={styles.bloqueMaqueta} aria-labelledby="inicio-ranking-titulo">
          <header className={styles.bloqueCabeza}>
            <h2 id="inicio-ranking-titulo">Cómo va cada puesto</h2>
            <Link href={DESEMPENO_PATH}>Ranking completo</Link>
          </header>
          <div className={styles.rankingChips} role="group" aria-label="Rango">
            {ranking.grupos.map((g) => (
              <button key={g.id} type="button" aria-pressed={g.id === grupo} onClick={() => setGrupo(g.id)}>
                {g.id === "campo" ? "Campo y soporte" : g.id === "mandos" ? "Administración y mandos" : g.titulo}
              </button>
            ))}
          </div>
          {filas.length ? (
            <ol className={styles.rankingLista}>
              {filas.map((f) => (
                <li key={f.persona.id} data-ultimo={f.ultimo ? "" : undefined}>
                  <span className={styles.rankingLugar} data-medalla={f.lugar <= 3 && !f.ultimo ? f.lugar : undefined}>
                    {f.lugar}
                  </span>
                  <Avatar name={f.persona.nombre} avatarUrl={f.persona.avatarUrl} size={36} />
                  <span className={styles.rankingTexto}>
                    <strong>{f.persona.nombre}</strong>
                    <span>{detalleFila(f)}</span>
                  </span>
                  <span className={styles.rankingValor}>{f.resumen.indice ?? "—"}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className={styles.rankingVacio}>
              <IconoColor clave="desempeno" size={22} /> Aún nadie junta las actividades medidas de esta semana.
            </p>
          )}
        </section>
      ) : null}
    </div>
  );
}

type FilaInicio = Fila & { lugar: number; ultimo: boolean };

/** Los tres primeros y el último con lugar (igual que las apps). */
export function filasDeInicio(filas: Fila[]): FilaInicio[] {
  const con = filas.filter((f): f is Fila & { lugar: number } => f.lugar != null);
  const salida: FilaInicio[] = con.slice(0, 3).map((f) => ({ ...f, ultimo: false }));
  if (con.length > 3) salida.push({ ...con[con.length - 1], ultimo: true });
  return salida;
}

/** «8 de 10 a tiempo · 2 no cumplidas». */
export function detalleFila(f: Fila): string {
  const r = f.resumen;
  const base = `${r.alto + r.enTiempo} de ${r.medidas} a tiempo`;
  if (r.noCumplidas === 1) return `${base} · 1 no cumplida`;
  if (r.noCumplidas > 1) return `${base} · ${r.noCumplidas} no cumplidas`;
  return base;
}
