"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Avatar, EmptyState, LinkButton, SkeletonRows } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { sinActividades } from "@/lib/platform-accounts";
import { formatApiError } from "@/lib/erp-api";
import { cifrasDeOperativo, evidenciasQueTeTocan } from "@/lib/inicio-cifras";
import { fetchRevisiones } from "@/lib/revisiones-api";
import { fetchTeamBoard, type TeamBoardResponse } from "@/lib/team-board-api";
import type { DeQueEsActividad } from "@/lib/team-board-api";
import TaskAltOutlinedIcon from "@mui/icons-material/TaskAltOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import WarningAmberOutlinedIcon from "@mui/icons-material/WarningAmberOutlined";
import IconoColor from "@/components/ui/IconoColor";
import s from "./ActividadesHoy.module.css";

/** El ícono a color de cada «de qué son» (los mismos de Inicio). */
const ICONO_DE: Record<DeQueEsActividad, string> = {
  PROYECTO: "proyectos",
  SERVICIO: "servicios",
  COMERCIAL: "comercial",
  TRASLADO: "operativo",
  TAREA: "pizarra",
};

const TIPOS: ReadonlyArray<{
  de: DeQueEsActividad;
  nombre: string;
  frase: string;
  vacio?: string;
}> = [
  { de: "PROYECTO", nombre: "Proyecto", frase: "Obra, levantamientos y cotizaciones" },
  {
    de: "SERVICIO",
    nombre: "Servicio",
    frase: "Pólizas y tickets de clientes",
    vacio: "Aún no hay clientes de servicio",
  },
  { de: "COMERCIAL", nombre: "Cliente comercial", frase: "Ventas, entregas y levantamientos por cliente" },
  { de: "TRASLADO", nombre: "Traslado", frase: "De un proyecto, un servicio o de oficina" },
  { de: "TAREA", nombre: "Interna", frase: "Oficina y pendientes internos" },
];

const primerNombre = (n: string) => n.trim().split(/\s+/)[0] || n;

/**
 * Operativo › Actividades (maqueta «Actividades de hoy», aprobada 16-12-2026): cuántas hay, de qué son y cómo va
 * cada persona. Lee la misma pizarra que el Inicio (`me/board`); revisar y aprobar sigue en la pizarra.
 */
export default function ActividadesHoy() {
  const { user, token } = useUser();
  const llevaActividades = !sinActividades(user);
  const [tablero, setTablero] = useState<TeamBoardResponse | null>(null);
  /** Las que esta persona puede revisar, como en Inicio y en la pizarra; `null` = no llegó («—», nunca un cero falso). */
  const [porRevisar, setPorRevisar] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!token) return;
    void fetchRevisiones(token).then((r) => setPorRevisar(evidenciasQueTeTocan(r)), () => setPorRevisar(null));
    try {
      setTablero(await fetchTeamBoard(token));
      setError(null);
    } catch (e) {
      setError(formatApiError(e, "No se pudieron cargar las actividades de hoy"));
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const cifras = useMemo(() => cifrasDeOperativo(tablero), [tablero]);

  if (error && !tablero) {
    return (
      <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
        {error}
      </Alert>
    );
  }
  if (!tablero || !cifras) return <SkeletonRows rows={4} label="Cargando actividades" />;
  if (tablero.users.length === 0) {
    return (
      <EmptyState
        tone="neutral"
        title={llevaActividades ? "Nadie a tu cargo lleva actividades hoy" : "Nadie lleva actividades hoy"}
        description={llevaActividades ? "Tus propias actividades están en Mis actividades." : undefined}
        action={llevaActividades ? <Link href="/erp/mis-actividades">Ir a Mis actividades</Link> : undefined}
      />
    );
  }

  return (
    <div className={s.vista}>
      <div className={s.cifras} role="group" aria-label="Actividades de hoy en cifras">
        {/* Cada cifra abre su lista ya filtrada en la pizarra del equipo (capataz 19-12). */}
        <Link className={s.cifra} href="/erp/pizarra?vista=equipo">
          <span className={s.icono} data-tinta="naranja" aria-hidden="true">
            <TaskAltOutlinedIcon fontSize="inherit" />
          </span>
          <span className={s.valor}>{cifras.actividades}</span>
          <span className={s.texto}>actividades abiertas</span>
        </Link>
        <Link className={s.cifra} href="/erp/pizarra?vista=revision" data-tono={porRevisar ? "aviso" : undefined}>
          <span className={s.icono} data-tinta="ambar" aria-hidden="true">
            <VisibilityOutlinedIcon fontSize="inherit" />
          </span>
          <span className={s.valor}>{porRevisar ?? "—"}</span>
          <span className={s.texto}>por revisar</span>
        </Link>
        <Link className={s.cifra} href="/erp/pizarra?vista=equipo&ver=tarde" data-tono={cifras.vanTarde > 0 ? "peligro" : undefined}>
          <span className={s.icono} data-tinta="rojo" aria-hidden="true">
            <WarningAmberOutlinedIcon fontSize="inherit" />
          </span>
          <span className={s.valor}>{cifras.vanTarde}</span>
          <span className={s.texto}>van tarde</span>
        </Link>
      </div>

      <section className={s.seccion} aria-labelledby="op-de-que">
        <header className={s.cabeza}>
          <h2 id="op-de-que" className={s.titulo}>
            De qué son
          </h2>
          <p className={s.pista}>Cada actividad es de un proyecto, de un servicio, un traslado o una tarea</p>
        </header>
        <ul className={s.tipos} aria-label="De qué son">
          {TIPOS.map((t) => {
            const n = cifras.porTipo[t.de];
            return (
              <li key={t.de}>
                <Link className={s.tipo} href={`/erp/pizarra?vista=equipo&de=${t.de}`} data-de={t.de}>
                  <span className={s.tipoIcono}>
                    <IconoColor clave={ICONO_DE[t.de]} size={30} />
                  </span>
                  <span className={s.tipoCifra}>{n}</span>
                  <span className={s.tipoNombre}>{t.nombre}</span>
                  <span className={s.tipoFrase}>{n === 0 && t.vacio ? t.vacio : t.frase}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section className={s.seccion} aria-labelledby="op-equipo">
        <header className={s.cabeza}>
          <h2 id="op-equipo" className={s.titulo}>
            Equipo hoy
          </h2>
          <p className={s.pista}>Toca a una persona para ver solo lo suyo</p>
        </header>
        <ul className={s.equipo} aria-label="Equipo hoy">
          {tablero.users.map((u) => (
            <li key={u.id}>
              <Link className={s.persona} href={`/erp/pizarra/${u.id}`}>
                <Avatar name={u.nombre} avatarUrl={u.avatarUrl} size={32} />
                <span className={s.personaNombre}>{primerNombre(u.nombre)}</span>
                <span className={s.personaCifra}>{u.kpis ? `${u.kpis.cerradas} de ${u.kpis.asignadas}` : `${u.openActivities?.length ?? 0} abiertas`}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <p className={s.pie}>
        <Link href="/erp/pizarra?vista=equipo">Abrir la pizarra del equipo</Link> para revisar evidencias, aprobar y reasignar.
      </p>
    </div>
  );
}
