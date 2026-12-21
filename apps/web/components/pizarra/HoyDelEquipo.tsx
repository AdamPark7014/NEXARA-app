"use client";

import Link from "next/link";
import { useMemo } from "react";
import AssignmentOutlinedIcon from "@mui/icons-material/AssignmentOutlined";
import BoltOutlinedIcon from "@mui/icons-material/BoltOutlined";
import FolderOutlinedIcon from "@mui/icons-material/FolderOutlined";
import GroupsOutlinedIcon from "@mui/icons-material/GroupsOutlined";
import RouteOutlinedIcon from "@mui/icons-material/RouteOutlined";
import StorefrontOutlinedIcon from "@mui/icons-material/StorefrontOutlined";
import TaskAltOutlinedIcon from "@mui/icons-material/TaskAltOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import WarningAmberOutlinedIcon from "@mui/icons-material/WarningAmberOutlined";
import { Avatar } from "@/components/base";
import { NOMBRE_DE_QUE_ES, contarPorVer, type RenglonActividad, type VerActividades } from "@/lib/actividades-lista";
import type { DeQueEsActividad, TeamBoardUser } from "@/lib/team-board-api";
import s from "./HoyDelEquipo.module.css";

const TIPOS: ReadonlyArray<{ de: DeQueEsActividad; frase: string; vacio?: string; Icono: typeof FolderOutlinedIcon }> = [
  { de: "PROYECTO", frase: "Obra, levantamientos y cotizaciones", Icono: FolderOutlinedIcon },
  { de: "SERVICIO", frase: "Pólizas y tickets", vacio: "Aún no hay clientes de servicio", Icono: GroupsOutlinedIcon },
  { de: "COMERCIAL", frase: "Ventas y entregas por cliente", Icono: StorefrontOutlinedIcon },
  { de: "TRASLADO", frase: "De un proyecto, un servicio u oficina", Icono: RouteOutlinedIcon },
  { de: "TAREA", frase: "Oficina y pendientes internos", Icono: AssignmentOutlinedIcon },
];

const primerNombre = (n: string) => n.trim().split(/\s+/)[0] || n;

/** Rayitas de avance: una por actividad (hasta 6), llenas las cerradas. */
function Rayitas({ hechas, total }: { hechas: number; total: number }) {
  const n = Math.min(Math.max(total, 1), 6);
  const llenas = total ? Math.round((Math.min(hechas, total) / total) * n) : 0;
  return (
    <span className={s.rayitas} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={s.rayita} data-llena={i < llenas ? "si" : undefined} />
      ))}
    </span>
  );
}

/**
 * Cabecera de «Hoy» como la maqueta «Actividades de hoy» aprobada (16-12-2026): cifras, de qué son y el equipo con la
 * foto de cada quien (Adam, 17-12: «ya no tiene su pizarra bonita con fotos de todos»). Tocar un tipo o una persona
 * filtra la lista de abajo; tocarlo otra vez lo quita.
 */
export default function HoyDelEquipo({
  users,
  renglones,
  ver,
  onVer,
  persona,
  onPersona,
  enCursoHref,
  porRevisar: porRevisarBandeja,
}: {
  users: readonly TeamBoardUser[];
  renglones: readonly RenglonActividad[];
  ver: VerActividades;
  onVer: (v: VerActividades) => void;
  persona: number | null;
  onPersona: (id: number | null) => void;
  /** «Qué hace cada quien» (`/erp/actividades/ahora`), solo para quien la API le contesta. */
  enCursoHref?: string;
  /** Lo mismo que cuenta la pestaña «Por revisar» (la bandeja); sin ella, lo que trae el tablero por persona. */
  porRevisar?: number;
}) {
  const conteo = useMemo(() => contarPorVer(renglones), [renglones]);
  const enCurso = renglones.filter((r) => r.estado === "En curso").length;
  const tarde = renglones.filter((r) => r.tono === "bad").length;
  const porRevisar = porRevisarBandeja ?? users.reduce((n, u) => n + (u.enEsperaAprobacion ?? 0), 0);
  const sabeDeQue = renglones.some((r) => r.deQueEs || r.vertiente);

  return (
    <div className={s.hoy}>
      <div className={s.cifras} role="group" aria-label="Actividades de hoy en cifras">
        {/* Cada cifra abre su lista ya filtrada (capataz 19-12). */}
        <button
          type="button"
          className={s.cifra}
          onClick={() => {
            onVer("todas");
            onPersona(null);
            irALista();
          }}
        >
          <span className={s.icono} data-tinta="naranja" aria-hidden="true">
            <TaskAltOutlinedIcon fontSize="inherit" />
          </span>
          <span className={s.valor}>{renglones.length}</span>
          <span className={s.texto}>actividades hoy</span>
        </button>
        <Link className={s.cifra} href="/erp/pizarra?vista=revision">
          <span className={s.icono} data-tinta="ambar" aria-hidden="true">
            <VisibilityOutlinedIcon fontSize="inherit" />
          </span>
          <span className={s.valor}>{porRevisar}</span>
          <span className={s.texto}>por revisar</span>
        </Link>
        {enCursoHref ? (
          <Link className={s.cifra} href={enCursoHref} title="Qué hace cada quien ahora">
            <CifraEnCurso valor={enCurso} />
          </Link>
        ) : (
          <div className={s.cifra}>
            <CifraEnCurso valor={enCurso} />
          </div>
        )}
        <button
          type="button"
          className={s.cifra}
          data-tono={tarde ? "peligro" : undefined}
          aria-pressed={ver === "tarde"}
          onClick={() => {
            onVer(ver === "tarde" ? "todas" : "tarde");
            irALista();
          }}
        >
          <span className={s.icono} data-tinta="rojo" aria-hidden="true">
            <WarningAmberOutlinedIcon fontSize="inherit" />
          </span>
          <span className={s.valor}>{tarde}</span>
          <span className={s.texto}>van tarde</span>
        </button>
      </div>

      {sabeDeQue ? (
        <section className={s.seccion} aria-labelledby="hoy-de-que">
          <header className={s.cabeza}>
            <h2 id="hoy-de-que" className={s.titulo}>
              De qué son
            </h2>
            <p className={s.pista}>Cada actividad es de un proyecto, de un cliente o interna</p>
          </header>
          <div className={s.tipos}>
            {TIPOS.map(({ de, frase, vacio, Icono }) => {
              const n = conteo[de];
              const activo = ver === de;
              return (
                <button key={de} type="button" className={s.tipo} data-de={de} aria-pressed={activo} onClick={() => onVer(activo ? "todas" : de)}>
                  <span className={s.icono} aria-hidden="true">
                    <Icono fontSize="inherit" />
                  </span>
                  <span className={s.tipoCifra}>{n}</span>
                  <span className={s.tipoNombre}>{NOMBRE_DE_QUE_ES[de]}</span>
                  <span className={s.tipoFrase}>{n === 0 && vacio ? vacio : frase}</span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {users.length ? (
        <section className={s.seccion} aria-labelledby="hoy-equipo">
          <header className={s.cabeza}>
            <h2 id="hoy-equipo" className={s.titulo}>
              Equipo hoy
            </h2>
            <p className={s.pista}>Toca a una persona para ver solo lo suyo</p>
          </header>
          <ul className={s.equipo} aria-label="Equipo hoy">
            {users.map((u) => {
              const total = u.kpis?.asignadas ?? u.openActivities?.length ?? 0;
              const hechas = u.kpis?.cerradas ?? 0;
              const activo = persona === u.id;
              return (
                <li key={u.id}>
                  <button
                    type="button"
                    className={s.persona}
                    aria-pressed={activo}
                    data-estado={u.status}
                    title={u.puesto ? `${u.nombre} · ${u.puesto}` : u.nombre}
                    onClick={() => onPersona(activo ? null : u.id)}
                  >
                    <span className={s.marco}>
                      <Avatar name={u.nombre} avatarUrl={u.avatarUrl} size={64} className={s.foto} />
                    </span>
                    <span className={s.nombre}>{primerNombre(u.nombre)}</span>
                    <Rayitas hechas={hechas} total={total} />
                    <span className={s.cuenta}>{total ? `${hechas} de ${total}` : "sin nada"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** Baja a la lista de actividades (la cifra ya dejó puesto su filtro). */
function irALista() {
  document.querySelector("[data-lista-actividades]")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function CifraEnCurso({ valor }: { valor: number }) {
  return (
    <>
      <span className={s.icono} data-tinta="cielo" aria-hidden="true">
        <BoltOutlinedIcon fontSize="inherit" />
      </span>
      <span className={s.valor}>{valor}</span>
      <span className={s.texto}>en curso</span>
    </>
  );
}
