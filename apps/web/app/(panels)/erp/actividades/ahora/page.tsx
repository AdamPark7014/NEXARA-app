"use client";

/**
 * Actividades: qué está haciendo cada quien ahora (Adam, 13-12-2026). Una fila por persona con el reloj corriendo:
 * la frase, cuánto lleva hoy y si ya se pasó del tiempo estimado. Solo lectura; se refresca cada minuto.
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import GroupsOutlinedIcon from "@mui/icons-material/GroupsOutlined";
import { Alert, Badge, ModulePage, Stat, StatRow, Tabs } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { duracion, obtenerEnCurso, type FilaEnCurso, type PanelEnCurso } from "@/lib/actividades-panel-api";
import s from "./ahora.module.css";

type Vista = "todas" | "campo" | "administrativa";

const VERTIENTE: Record<FilaEnCurso["vertiente"], string> = { PROYECTO: "Proyecto", SERVICIO: "Servicio", OPERATIVO: "Operativo" };

export default function ActividadesAhoraPage() {
  const { token } = useUser();
  const [panel, setPanel] = useState<PanelEnCurso | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vista, setVista] = useState<Vista>("todas");
  const [soloPasadas, setSoloPasadas] = useState(false);

  const cargar = useCallback(async () => {
    if (!token) return;
    try {
      setPanel(await obtenerEnCurso(token));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo leer qué hace el equipo.");
    }
  }, [token]);

  useEffect(() => {
    void cargar();
    const reloj = window.setInterval(() => void cargar(), 60_000);
    return () => window.clearInterval(reloj);
  }, [cargar]);

  const filas = useMemo(() => (panel?.enCurso ?? []).filter((f) => (vista === "todas" || f.clase === vista) && (!soloPasadas || f.pasada)), [panel, vista, soloPasadas]);
  const pasadas = (panel?.enCurso ?? []).filter((f) => f.pasada).length;

  return (
    <ModulePage
      title="Actividades"
      description="Qué está haciendo cada quien ahora."
      icon={<GroupsOutlinedIcon aria-hidden />}
      tabs={
        <Tabs
          ariaLabel="Tipo de actividad"
          value={vista}
          onChange={setVista}
          items={[
            { id: "todas", label: "Todas" },
            { id: "campo", label: "De campo" },
            { id: "administrativa", label: "Administrativas" },
          ]}
        />
      }
      stats={
        panel && panel.enCurso.length ? (
          <StatRow>
            <Stat label="Personas trabajando" value={panel.cuenta.personas} />
            <Stat label="De campo" value={panel.cuenta.campo} onClick={() => setVista("campo")} />
            <Stat label="Administrativas" value={panel.cuenta.administrativas} onClick={() => setVista("administrativa")} />
            <Stat label="Pasadas de tiempo" value={pasadas} tone={pasadas ? "danger" : "default"} onClick={pasadas || soloPasadas ? () => setSoloPasadas((v) => !v) : undefined} pressed={soloPasadas} />
          </StatRow>
        ) : null
      }
      before={error ? <Alert tone="danger">{error}</Alert> : null}
      loading={!panel && !error}
      empty={Boolean(panel) && !filas.length}
      emptyState={{
        icon: <GroupsOutlinedIcon aria-hidden />,
        title: vista === "todas" ? "Nadie tiene una actividad corriendo" : "Nadie en este tipo de actividad",
        description: "Aquí aparece cada persona en cuanto inicia su actividad.",
      }}
    >
      <ul className={s.lista}>
        {filas.map((f) => (
          <li key={`${f.userId}-${f.actividadId}`} className={s.fila}>
            <div className={s.principal}>
              <Link className={s.frase} href={`/erp/actividades/${f.actividadId}`}>
                {f.frase}
              </Link>
              <span className={s.meta}>
                {VERTIENTE[f.vertiente]} · {f.clase === "campo" ? "De campo" : "Administrativa"}
                {f.estimadoMin ? ` · estimado ${duracion(f.estimadoMin)}` : ""}
              </span>
            </div>
            <div className={s.tiempo}>
              <span className={s.cifra}>{duracion(f.minutos)}</span>
              {f.pasada ? <Badge tone="danger">Pasada</Badge> : null}
            </div>
          </li>
        ))}
      </ul>
    </ModulePage>
  );
}
