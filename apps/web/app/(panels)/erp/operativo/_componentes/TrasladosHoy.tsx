"use client";

import { PersonaTocable } from "@/components/persona/PersonaTocable";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Avatar, Badge, EmptyState, FilterChip, FilterChips, LinkButton, SkeletonRows } from "@/components/base";
import type { Tone } from "@/components/base/piezas";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import {
  fetchTrasladosDeHoy,
  filtrarTraslados,
  lineaDeTiempo,
  pasaje,
  quePasaCon,
  type EstadoTraslado,
  type FiltroTraslados,
  type TrasladoEquipo,
  type TrasladosDeHoy,
} from "@/lib/traslados-equipo-api";
import s from "./TrasladosHoy.module.css";

/** Cada minuto: es «en vivo», pero sin martillar al servidor. Solo mientras la pestaña se ve. */
const REFRESCO_MS = 60_000;

const ESTADO: Record<EstadoTraslado, { texto: string; tono: Tone }> = {
  fuera_de_ruta: { texto: "Fuera de ruta", tono: "danger" },
  en_ruta: { texto: "En ruta", tono: "info" },
  por_salir: { texto: "Por salir", tono: "neutral" },
  llego: { texto: "Llegó", tono: "success" },
  termino: { texto: "Terminó", tono: "neutral" },
};

/**
 * Operativo › Traslados (maqueta «Traslados en vivo», aprobada por Adam el 16-12-2026): quién va en camino,
 * quién se salió de la ruta, quién está por salir y cuánto se lleva de pasajes. El mapa de la maqueta queda
 * para cuando el servidor tenga la llave de Google con Routes; mientras, la ruta se lee por pasos.
 */
export default function TrasladosHoy() {
  const { token } = useUser();
  const [datos, setDatos] = useState<TrasladosDeHoy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<FiltroTraslados>("todos");
  const [abierto, setAbierto] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!token) return;
    try {
      setDatos(await fetchTrasladosDeHoy(token));
      setError(null);
    } catch (e) {
      setError(formatApiError(e, "No se pudieron cargar los traslados"));
    }
  }, [token]);

  useEffect(() => {
    void cargar();
    const t = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") void cargar();
    }, REFRESCO_MS);
    return () => clearInterval(t);
  }, [cargar]);

  const lista = useMemo(() => filtrarTraslados(datos?.traslados ?? [], filtro), [datos, filtro]);

  if (error && !datos) {
    return (
      <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
        {error}
      </Alert>
    );
  }
  if (!datos) return <SkeletonRows rows={4} label="Cargando traslados" />;

  const r = datos.resumen;
  return (
    <div className={s.vista}>
      <div className={s.cifras} role="group" aria-label="Traslados de hoy en cifras">
        <Cifra valor={String(r.enRuta + r.fueraDeRuta)} texto="en traslado ahora" />
        <Cifra valor={String(r.fueraDeRuta)} texto="fuera de ruta" tono={r.fueraDeRuta > 0 ? "danger" : undefined} />
        <Cifra valor={pasaje(r.pasajesHoy)} texto="pasajes de hoy, cada uno a su proyecto" />
        <Cifra valor={r.llegadasATiempoMes == null ? "—" : `${r.llegadasATiempoMes} %`} texto="llegadas a tiempo este mes" />
      </div>

      {r.todos === 0 ? (
        <EmptyState
          tone="neutral"
          title="Nadie tiene traslados hoy"
          description="Cuando alguien de tu equipo inicie un trayecto desde su teléfono, aquí verás su ruta, si se sale de ella y su pasaje."
        />
      ) : (
        <>
          <FilterChips ariaLabel="Filtrar traslados">
            <FilterChip active={filtro === "todos"} count={r.todos} onClick={() => setFiltro("todos")}>
              Todos
            </FilterChip>
            <FilterChip active={filtro === "en_ruta"} count={r.enRuta} dot="info" onClick={() => setFiltro("en_ruta")}>
              En ruta
            </FilterChip>
            <FilterChip active={filtro === "fuera_de_ruta"} count={r.fueraDeRuta} dot="danger" onClick={() => setFiltro("fuera_de_ruta")}>
              Fuera de ruta
            </FilterChip>
            <FilterChip active={filtro === "por_salir"} count={r.porSalir} onClick={() => setFiltro("por_salir")}>
              Por salir
            </FilterChip>
            <FilterChip active={filtro === "llegaron"} count={r.llegaron} dot="success" onClick={() => setFiltro("llegaron")}>
              Llegaron
            </FilterChip>
          </FilterChips>

          <ul className={s.lista} aria-label="Traslados">
            {lista.map((t) => {
              const clave = `${t.activityId}:${t.persona.id}`;
              return <Renglon key={clave} t={t} abierto={abierto === clave} onAlternar={() => setAbierto(abierto === clave ? null : clave)} />;
            })}
          </ul>
        </>
      )}

      <p className={s.reglas}>
        Fuera de ruta es estar a más de {datos.reglas.desvioMetros} m del camino por varios minutos. La distancia y la tarifa del pasaje (
        {pasaje(datos.reglas.tarifa)}) se cambian en Parámetros › Traslados. Solo se sigue a la persona durante el traslado, nunca fuera de jornada.
      </p>
    </div>
  );
}

function Cifra({ valor, texto, tono }: { valor: string; texto: string; tono?: "danger" }) {
  return (
    <div className={s.cifra} data-tono={tono}>
      <span className={s.cifraValor}>{valor}</span>
      <span className={s.cifraTexto}>{texto}</span>
    </div>
  );
}

function Renglon({ t, abierto, onAlternar }: { t: TrasladoEquipo; abierto: boolean; onAlternar: () => void }) {
  const estado = ESTADO[t.estado];
  const deQue = t.proyecto ?? t.cliente;
  const nota = quePasaCon(t);
  const idRuta = `ruta-${t.activityId}-${t.persona.id}`;
  return (
    <li className={s.renglon} data-estado={t.estado}>
      <div className={s.cabeza}>
        <PersonaTocable foto="con-nombre" id={t.persona.id} nombre={t.persona.nombre} avatarUrl={t.persona.avatarUrl}><Avatar name={t.persona.nombre} avatarUrl={t.persona.avatarUrl} size={40} /></PersonaTocable>
        <div className={s.texto}>
          <p className={s.quien}>
            <span className={s.nombre}><PersonaTocable id={t.persona.id} nombre={t.persona.nombre} avatarUrl={t.persona.avatarUrl}>{t.persona.nombre}</PersonaTocable></span>
            {t.destino ? <span className={s.destino}>a {t.destino}</span> : null}
          </p>
          <p className={s.tiempo}>{lineaDeTiempo(t)}</p>
          {deQue ? <p className={s.deQue}>{deQue}</p> : null}
        </div>
        <Badge tone={estado.tono} dot size="sm">
          {estado.texto}
        </Badge>
      </div>

      {t.estado === "fuera_de_ruta" && nota ? <p className={s.aviso}>{nota}</p> : null}

      {t.pasos.length > 0 || (nota && t.estado !== "fuera_de_ruta") ? (
        <button type="button" className={s.alternar} aria-expanded={abierto} aria-controls={idRuta} onClick={onAlternar}>
          {abierto ? "Ocultar la ruta" : "Ver la ruta"}
          <span className={s.oculto}> de {t.persona.nombre}</span>
        </button>
      ) : null}

      {abierto ? (
        <div id={idRuta} className={s.ruta}>
          {t.pasos.length > 0 ? (
            <ol className={s.pasos}>
              {t.pasos.map((p, i) => (
                <li key={i} className={s.paso} data-tipo={p.tipo}>
                  <span className={s.pasoTexto}>{p.texto}</span>
                  <span className={s.pasoDato}>
                    {[p.paradas ? `${p.paradas} paradas` : null, `${p.minutos} min`, !p.paradas && p.metros ? `${p.metros} m` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </li>
              ))}
            </ol>
          ) : null}
          {nota && t.estado !== "fuera_de_ruta" ? <p className={s.nota}>{nota}</p> : null}
          <Link className={s.abrir} href={`/erp/actividades/${t.activityId}`}>
            Abrir la actividad
          </Link>
        </div>
      ) : null}
    </li>
  );
}
