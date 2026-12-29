"use client";

import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { Alert, Button, ButtonLink, EmptyState, Historial, Skeleton } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { obtenerCotizacion, type CotizacionDetalle } from "@/lib/cotizaciones-api";
import { formatApiError } from "@/lib/erp-api";
import { esSinPermiso } from "@/lib/inicio-api";
import EditorCotizacion from "../_editor/EditorCotizacion";
import styles from "../cotizaciones-core.module.css";
import DetalleCotizacion from "./DetalleCotizacion";
import d from "./detalle.module.css";
import {
  EVENTO_COTIZACION_GUARDADA,
  ESPERA_REFRESCO_HISTORIAL_MS,
  hayNotaSinEnviar,
  type DetalleCotizacionGuardada,
} from "./eventos";
import zona from "./historial.module.css";

/**
 * Una cotización de Core. Por omisión se abre su ficha (dirección visual v2: total, datos para decidir, partidas,
 * etapas, botones del flujo e historial al lado). Con `?editar=1` se abre el editor que refleja la propuesta
 * técnica, y debajo de él va su historial (quién cambió qué y cuándo), para que no estorbe a lo que se edita.
 * El historial del editor se vuelve a pedir cuando avisa que guardó (ver `./eventos`).
 */
export default function CotizacionDetallePage() {
  return (
    <Suspense fallback={<EsqueletoDeDetalle />}>
      <Contenido />
    </Suspense>
  );
}

/** Lo que se ve mientras llega la cotización: la forma real de la ficha (cabecera, resumen, partidas, historial). */
function EsqueletoDeDetalle() {
  return (
    <div className={d.pagina} role="status" aria-busy="true" aria-label="Cargando la cotización">
      <div className={d.cabeza}>
        <Skeleton width={36} height={36} radius={8} />
        <Skeleton width={280} height={24} />
        <Skeleton width={84} height={22} radius={999} />
      </div>
      <div className={d.acciones}>
        <Skeleton width={140} height={36} radius={8} />
        <Skeleton width={96} height={36} radius={8} />
      </div>
      <div className={d.cuerpo}>
        <div className={d.principal}>
          <div className={d.esqueletoBloque} style={{ minHeight: 132 }}>
            <Skeleton width={160} height={14} />
            <Skeleton width={220} height={28} />
          </div>
          <div className={d.esqueletoBloque} style={{ minHeight: 220 }}>
            <Skeleton width={120} height={14} />
            <Skeleton height={12} />
            <Skeleton height={12} />
            <Skeleton height={12} />
          </div>
        </div>
        <div className={d.esqueletoBloque} style={{ minHeight: 320 }}>
          <Skeleton width={110} height={14} />
          <Skeleton height={12} />
          <Skeleton width="80%" height={12} />
        </div>
      </div>
    </div>
  );
}

function Contenido() {
  const editando = useSearchParams()?.get("editar") === "1";
  const params = useParams<{ id: string }>();
  const id = Number(params?.id);
  const { token } = useUser();
  const [detalle, setDetalle] = useState<CotizacionDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sinPermiso, setSinPermiso] = useState(false);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    if (!token || !Number.isFinite(id)) return;
    setCargando(true);
    setError(null);
    setSinPermiso(false);
    try {
      setDetalle(await obtenerCotizacion(token, id));
    } catch (e) {
      if (esSinPermiso(e)) setSinPermiso(true);
      else setError(formatApiError(e, "No se pudo cargar la cotización"));
    } finally {
      setCargando(false);
    }
  }, [token, id]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // Cada guardado del editor deja una línea en el historial: al avisar, se vuelve a pedir (con `key` se monta de
  // nuevo). Se espera a que pasen unos segundos sin otro aviso para no parpadear con cada pausa del autoguardado.
  // Montarlo de nuevo borra lo que tiene dentro: si alguien está escribiendo una nota (o su envío va en camino), el
  // refresco espera y se intenta otra vez cuando pase el mismo plazo. La nota nunca se pierde por un refresco.
  const idAbierto = detalle?.id ?? null;
  const [versionHistorial, setVersionHistorial] = useState(0);
  const zonaRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (idAbierto === null) return;
    let espera: ReturnType<typeof setTimeout> | null = null;
    const refrescar = () => {
      espera = null;
      if (hayNotaSinEnviar(zonaRef.current)) {
        espera = setTimeout(refrescar, ESPERA_REFRESCO_HISTORIAL_MS);
        return;
      }
      setVersionHistorial((n) => n + 1);
    };
    const alGuardar = (ev: Event) => {
      const deCual = (ev as CustomEvent<DetalleCotizacionGuardada | null | undefined>).detail?.id;
      if (typeof deCual === "number" && deCual !== idAbierto) return;
      if (espera) clearTimeout(espera);
      espera = setTimeout(refrescar, ESPERA_REFRESCO_HISTORIAL_MS);
    };
    window.addEventListener(EVENTO_COTIZACION_GUARDADA, alGuardar);
    return () => {
      window.removeEventListener(EVENTO_COTIZACION_GUARDADA, alGuardar);
      if (espera) clearTimeout(espera);
    };
  }, [idAbierto]);

  // La de otra persona sin margen no se edita, aunque se llegue por el enlace del editor.
  if (detalle && (!editando || detalle.margenReservado)) {
    return <DetalleCotizacion key={detalle.id} detalle={detalle} alActualizar={setDetalle} />;
  }

  if (detalle) {
    return (
      <>
        <EditorCotizacion key={detalle.id} inicial={detalle} />
        <div ref={zonaRef} className={`${styles.carga} ${zona.zona}`}>
          <Historial key={versionHistorial} tipo="Cotizacion" registroId={detalle.id} />
        </div>
      </>
    );
  }

  if (cargando) return <EsqueletoDeDetalle />;

  return (
    <div className={`${styles.carga} ${d.centro}`}>
      <ButtonLink className={styles.cargaVolver} variant="ghost" size="sm" href="/erp/cotizaciones" iconStart={<ArrowBackRoundedIcon />}>
        Cotizaciones
      </ButtonLink>
      {sinPermiso ? (
        <EmptyState
          tone="warning"
          title="No tienes permiso para ver esta cotización"
          description="Si la necesitas, pídesela a quien la elaboró o a la dirección: pueden pasártela o darte acceso."
          action={
            <ButtonLink variant="primary" href="/erp/cotizaciones">
              Volver a cotizaciones
            </ButtonLink>
          }
        />
      ) : (
        <Alert
          tone="danger"
          role="alert"
          action={
            <Button size="sm" onClick={() => void cargar()}>
              Reintentar
            </Button>
          }
        >
          {error ?? "No se encontró la cotización."}
        </Alert>
      )}
    </div>
  );
}
