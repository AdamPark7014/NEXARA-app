"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Alert,
  Button,
  ButtonLink,
  EmptyState,
  LinkButton,
  ListaDeTarjetas,
  MaestroDetalle,
  ModulePage,
  Segmented,
  SkeletonRows,
  useConDetalle,
  useFilaAbierta,
} from "@/components/base";
import FilaIncidencia from "@/components/incidencias/FilaIncidencia";
import MesANavegar from "@/components/incidencias/MesANavegar";
import PanelIncidencia from "@/components/incidencias/PanelIncidencia";
import s from "@/components/incidencias/incidencias.module.css";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import { RUTA_INCIDENCIAS, RUTA_MIS_INCIDENCIAS, cargarMias, hoyMx, nombreDelMes, type MisIncidencias } from "@/lib/incidencias-rh";
import { useFiltrosEnUrl } from "@/lib/regreso";

type De = "mias" | "equipo";
const ES_MES = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Lo que me levantaron, con lugar para mi versión; y, si llevo gente, lo de ellos para enterarme. */
export default function MisIncidenciasPage() {
  const { token } = useUser();
  const router = useRouter();
  const conDetalle = useConDetalle();
  const [de, setDe] = useState<De>("mias");
  const [mes, setMes] = useState(() => hoyMx().slice(0, 7));
  const [elegida, setElegida] = useState<number | null>(null);
  const [datos, setDatos] = useState<MisIncidencias | null>(null);
  const [error, setError] = useState<string | null>(null);
  const peticion = useRef(0);

  useFiltrosEnUrl({ de: de === "mias" ? null : de, mes: mes === hoyMx().slice(0, 7) ? null : mes, id: elegida ? String(elegida) : null }, (leidos) => {
    if (leidos.de === "equipo") setDe("equipo");
    if (leidos.mes && ES_MES.test(leidos.mes)) setMes(leidos.mes);
    const id = Number(leidos.id);
    if (!Number.isSafeInteger(id) || id <= 0) return;
    if (new URLSearchParams(window.location.search).has("id") && window.matchMedia?.("(max-width: 899px)").matches)
      router.replace(`${RUTA_MIS_INCIDENCIAS}/${id}`);
    else setElegida(id);
  });

  const cargar = useCallback(async () => {
    if (!token) return;
    const n = ++peticion.current;
    try {
      const r = await cargarMias(token, mes);
      if (n !== peticion.current) return;
      setDatos(r);
      setError(null);
    } catch (e) {
      if (n === peticion.current) setError(formatApiError(e, "No se pudieron cargar tus incidencias."));
    }
  }, [token, mes]);
  useEffect(() => void cargar(), [cargar]);

  const conGente = Boolean(datos?.tieneGente);
  const vista: De = conGente ? de : "mias";
  const filas = useMemo(() => datos?.[vista] ?? [], [datos, vista]);
  const { abierta, retener } = useFilaAbierta({ activo: conDetalle, todas: filas, visibles: filas, elegida, filtro: `${vista}|${mes}` });

  return (
    <ModulePage
      card={false}
      area="Recursos Humanos"
      title={vista === "equipo" ? "Incidencias de mi gente" : "Mis incidencias"}
      description={
        vista === "equipo"
          ? "Para que estés al tanto. Las decide Recursos Humanos."
          : "Lo que quedó registrado y en qué va. Antes de que se decida puedes contar qué pasó."
      }
      secondaryActions={
        conGente ? (
          <Segmented
            ariaLabel="De quién"
            items={[
              { id: "mias" as const, label: "Mías" },
              { id: "equipo" as const, label: "De mi gente" },
            ]}
            value={vista}
            onChange={(v) => {
              setDe(v);
              setElegida(null);
            }}
          />
        ) : null
      }
      primaryAction={
        datos?.gestiona ? (
          <ButtonLink variant="primary" href={RUTA_INCIDENCIAS}>
            Abrir Incidencias y sanciones
          </ButtonLink>
        ) : null
      }
      before={
        error ? (
          <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
            {error}
          </Alert>
        ) : null
      }
    >
      {vista === "equipo" ? (
        <div className={s.filtros}>
          <MesANavegar
            mes={mes}
            onCambio={(m) => {
              setMes(m);
              setElegida(null);
            }}
          />
        </div>
      ) : null}
      {!datos ? (
        error ? null : (
          <SkeletonRows rows={5} label="Cargando incidencias" />
        )
      ) : filas.length || abierta ? (
        <MaestroDetalle
          etiqueta="La incidencia elegida"
          detalle={
            abierta && token ? (
              <PanelIncidencia
                key={abierta.id}
                token={token}
                id={abierta.id}
                fuente="propias"
                onCambio={() => {
                  retener(abierta);
                  void cargar();
                }}
              />
            ) : null
          }
        >
          <ListaDeTarjetas etiqueta={vista === "equipo" ? "Incidencias de mi gente" : "Mis incidencias"}>
            {filas.map((i) => (
              <FilaIncidencia
                key={i.id}
                i={i}
                propia={vista === "mias"}
                href={`${RUTA_MIS_INCIDENCIAS}/${i.id}`}
                activa={abierta?.id === i.id}
                onElegir={conDetalle ? () => setElegida(i.id) : undefined}
              />
            ))}
          </ListaDeTarjetas>
        </MaestroDetalle>
      ) : (
        <EmptyState
          tone="neutral"
          title={vista === "equipo" ? `Tu gente no tiene incidencias en ${nombreDelMes(mes).toLowerCase()}` : "No tienes incidencias"}
          description={vista === "equipo" ? undefined : "Si algo queda registrado a tu nombre lo ves aquí y puedes contar qué pasó."}
          action={vista === "equipo" ? <Button onClick={() => setMes(hoyMx().slice(0, 7))}>Ver este mes</Button> : undefined}
        />
      )}
    </ModulePage>
  );
}
