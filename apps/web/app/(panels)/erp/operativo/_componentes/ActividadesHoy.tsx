"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import BoltOutlinedIcon from "@mui/icons-material/BoltOutlined";
import TaskAltOutlinedIcon from "@mui/icons-material/TaskAltOutlined";
import WarningAmberOutlinedIcon from "@mui/icons-material/WarningAmberOutlined";
import { Alert, EmptyState, LinkButton, SkeletonRows, Stat, StatRow } from "@/components/base";
import { useUser } from "@/components/UserContext";
import ListaActividades from "@/components/pizarra/ListaActividades";
import { deQueEsDe, renglonesDeHoy, type RenglonActividad, type VerActividades } from "@/lib/actividades-lista";
import { sinActividades } from "@/lib/platform-accounts";
import { formatApiError } from "@/lib/erp-api";
import { fetchTeamBoard, type TeamBoardResponse } from "@/lib/team-board-api";
import s from "./ActividadesHoy.module.css";

/** Lo interno: tareas de oficina y traslados que no son de un proyecto, un servicio ni un cliente (como cuenta el Inicio). */
const esInterna = (r: RenglonActividad) => {
  const de = deQueEsDe(r) ?? "TAREA";
  return de === "TAREA" || (de === "TRASLADO" && (r.vertiente ?? "OPERATIVO") === "OPERATIVO");
};

/**
 * Operativo › Actividades: las internas de hoy y, aquí mismo, su lista; las cifras la filtran. Antes contaba las de todas
 * las áreas y cada cifra mandaba a la pizarra (Adam, 25-12-2026: todo embebido en la pantalla). Las de proyectos,
 * servicios y clientes están en Actividades. Lee la misma pizarra que el Inicio (`me/board`).
 */
export default function ActividadesHoy() {
  const { user, token } = useUser();
  const llevaActividades = !sinActividades(user);
  const [tablero, setTablero] = useState<TeamBoardResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ver, setVer] = useState<VerActividades>("todas");
  const [enCurso, setEnCurso] = useState(false);

  const cargar = useCallback(async () => {
    if (!token) return;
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

  const renglones = useMemo(() => (tablero ? renglonesDeHoy(tablero.users).filter(esInterna) : null), [tablero]);

  if (error && !tablero) {
    return (
      <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
        {error}
      </Alert>
    );
  }
  if (!tablero || !renglones) return <SkeletonRows rows={4} label="Cargando actividades" />;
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

  const tarde = renglones.filter((r) => r.tono === "bad").length;
  const corriendo = renglones.filter((r) => r.estado === "En curso");

  return (
    <div className={s.vista}>
      <StatRow cols={3} ariaLabel="Actividades internas de hoy en cifras">
        <Stat
          label="internas abiertas"
          value={renglones.length}
          icon={<TaskAltOutlinedIcon />}
          iconTone="brand"
          onClick={() => {
            setVer("todas");
            setEnCurso(false);
          }}
          ariaLabel="Ver todas las internas"
        />
        <Stat
          label="en curso"
          value={corriendo.length}
          icon={<BoltOutlinedIcon />}
          iconTone="info"
          pressed={enCurso}
          onClick={() => {
            setVer("todas");
            setEnCurso(!enCurso);
          }}
          ariaLabel="Ver las que están en curso"
        />
        <Stat
          label="van tarde"
          value={tarde}
          icon={<WarningAmberOutlinedIcon />}
          iconTone="danger"
          pressed={ver === "tarde"}
          onClick={() => {
            setEnCurso(false);
            setVer(ver === "tarde" ? "todas" : "tarde");
          }}
          ariaLabel="Ver las que van tarde"
        />
      </StatRow>
      <ListaActividades
        renglones={enCurso ? corriendo : renglones}
        cargando={false}
        error={error}
        onReintentar={() => void cargar()}
        vacio={enCurso ? "Ninguna está en curso." : "No hay nada interno abierto hoy."}
        etiqueta="Actividades internas de hoy"
        onLigado={() => void cargar()}
        ver={ver}
        onVer={setVer}
      />
    </div>
  );
}
