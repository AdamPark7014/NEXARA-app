"use client";

import { PersonaTocable } from "@/components/persona/PersonaTocable";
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
 * - «Cómo va cada puesto»: solo dirección (`conRanking`), los cinco primeros de cada rango, seguidos, y «Ver completo» para
 *   desplegar ahí mismo a todos (Adam, 27-12: «aquí se salta lugares… no enseña todos»).
 */
export default function EquipoEnInicio({
  token,
  miId,
  alcance,
  conMapa,
  conRanking,
  verTodosHref,
}: {
  token: string;
  miId: number | null;
  alcance: "todos" | "tu equipo";
  /** Solo quien puede ver dónde está alguien más; a los demás no se les pide el mapa. */
  conMapa: boolean;
  conRanking: boolean;
  verTodosHref: string;
}) {
  const [vivos, setVivos] = useState<UbicacionViva[] | null>(null);
  const [grupo, setGrupo] = useState<Grupo>("campo");
  const [ranking, setRanking] = useState<Ranking | null>(null);
  const [completo, setCompleto] = useState(false);

  useEffect(() => {
    if (!token || !conMapa) return;
    let vigente = true;
    erpFetch<UbicacionViva[]>("gps/team", token)
      .then((r) => vigente && setVivos(Array.isArray(r) ? r : []))
      .catch(() => vigente && setVivos(null));
    return () => {
      vigente = false;
    };
  }, [token, conMapa]);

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
  const filas = useMemo(() => (ranking ? filasDeInicio(ranking.filas, completo) : []), [ranking, completo]);
  const boton = ranking ? botonCompleto(ranking.filas, completo) : null;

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
            <Link href={`${DESEMPENO_PATH}?grupo=${grupo}`}>Desempeño</Link>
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
                <li key={f.persona.id}>
                  <span className={styles.rankingLugar} data-medalla={f.lugar != null && f.lugar <= 3 ? f.lugar : undefined}>
                    {f.lugar ?? <span aria-label="Sin lugar">–</span>}
                  </span>
                  <PersonaTocable foto="con-nombre" id={f.persona.id} nombre={f.persona.nombre} avatarUrl={f.persona.avatarUrl}><Avatar name={f.persona.nombre} avatarUrl={f.persona.avatarUrl} size={36} /></PersonaTocable>
                  <span className={styles.rankingTexto}>
                    <strong><PersonaTocable id={f.persona.id} nombre={f.persona.nombre} avatarUrl={f.persona.avatarUrl}>{f.persona.nombre}</PersonaTocable></strong>
                    <span>{detalleFila(f)}</span>
                  </span>
                  {f.lugar != null ? (
                    <span className={styles.rankingValor}>{f.resumen.indice ?? "—"}</span>
                  ) : (
                    <span className={styles.rankingFaltan}>{faltanParaLugar(f, ranking.minimoMedidas) ?? "—"}</span>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <p className={styles.rankingVacio}>
              <IconoColor clave="desempeno" size={22} /> Aún nadie junta las actividades medidas de esta semana.
            </p>
          )}
          {boton ? (
            <button type="button" className={styles.rankingCompleto} aria-expanded={completo} onClick={() => setCompleto((v) => !v)}>
              {boton}
            </button>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

const A_LA_VISTA = 5;

/** Cerrado, los cinco primeros con lugar y seguidos; completo, todos: primero quien tiene lugar y luego quien aún no (igual que las apps). */
export function filasDeInicio(filas: Fila[], completo: boolean): Fila[] {
  const con = filas.filter((f) => f.lugar != null);
  return completo ? [...con, ...filas.filter((f) => f.lugar == null)] : con.slice(0, A_LA_VISTA);
}

/** «Ver completo · 14 personas»; `null` si ya se ven todas. */
export function botonCompleto(filas: Fila[], completo: boolean): string | null {
  if (filas.length <= filasDeInicio(filas, false).length) return null;
  if (completo) return "Ver menos";
  return `Ver completo · ${filas.length} ${filas.length === 1 ? "persona" : "personas"}`;
}

/** «faltan 2»: actividades medidas que le faltan para tener lugar. */
export function faltanParaLugar(f: Fila, minimo: number): string | null {
  const n = minimo - f.resumen.medidas;
  if (f.lugar != null || n <= 0) return null;
  return n === 1 ? "falta 1" : `faltan ${n}`;
}

/** «8 de 10 a tiempo · 2 no cumplidas». */
export function detalleFila(f: Fila): string {
  const r = f.resumen;
  if (r.medidas === 0) {
    if (r.noCumplidas === 0) return "Sin actividades medidas esta semana";
    return r.noCumplidas === 1 ? "1 no cumplida" : `${r.noCumplidas} no cumplidas`;
  }
  const base = `${r.alto + r.enTiempo} de ${r.medidas} a tiempo`;
  if (r.noCumplidas === 1) return `${base} · 1 no cumplida`;
  if (r.noCumplidas > 1) return `${base} · ${r.noCumplidas} no cumplidas`;
  return base;
}
