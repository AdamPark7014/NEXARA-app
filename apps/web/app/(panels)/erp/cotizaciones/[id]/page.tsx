"use client";

import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { Alert, Button, ButtonLink, Historial, SkeletonRows } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { obtenerCotizacion, type CotizacionDetalle } from "@/lib/cotizaciones-api";
import { formatApiError } from "@/lib/erp-api";
import EditorCotizacion from "../_editor/EditorCotizacion";
import styles from "../cotizaciones-core.module.css";
import {
  EVENTO_COTIZACION_GUARDADA,
  ESPERA_REFRESCO_HISTORIAL_MS,
  hayNotaSinEnviar,
  type DetalleCotizacionGuardada,
} from "./eventos";
import zona from "./historial.module.css";

/**
 * Una cotización de Core: se abre directo en el editor que refleja la propuesta técnica.
 * Debajo del editor va su historial (quién cambió qué y cuándo), para que no estorbe a lo que se edita.
 * El historial se vuelve a pedir cuando el editor avisa que guardó (ver `./eventos`).
 */
export default function CotizacionDetallePage() {
  const params = useParams<{ id: string }>();
  const id = Number(params?.id);
  const { token } = useUser();
  const [detalle, setDetalle] = useState<CotizacionDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    if (!token || !Number.isFinite(id)) return;
    setCargando(true);
    setError(null);
    try {
      setDetalle(await obtenerCotizacion(token, id));
    } catch (e) {
      setError(formatApiError(e, "No se pudo cargar la cotización"));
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

  return (
    <div className={styles.carga}>
      <ButtonLink className={styles.cargaVolver} variant="ghost" size="sm" href="/erp/cotizaciones" iconStart={<ArrowBackRoundedIcon />}>
        Cotizaciones
      </ButtonLink>
      {cargando ? (
        <div className={styles.cargaTarjeta}>
          <SkeletonRows rows={4} label="Cargando la cotización" />
        </div>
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
