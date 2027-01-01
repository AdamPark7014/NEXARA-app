"use client";

import { useState } from "react";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { cambiarAreaDeCotizacion, SECCION_LABEL, type AreaDeCotizacion, type SeccionCotizacion } from "@/lib/cotizaciones-api";
import { formatApiError } from "@/lib/erp-api";
import { Desplegable, OpcionDeMenu } from "./desplegable";
import { Ico } from "./iconos";
import s from "./cotizaciones.module.css";

const AREAS: readonly AreaDeCotizacion[] = ["PROYECTO", "SERVICIO", "OPERATIVO"];

/**
 * De qué sección es la cotización, y cambiarla ahí mismo. Nace en la de quien la hace; decir otra no la manda a ningún
 * lado. La que ya vive en un proyecto solo lo dice: se mueve con «Mandar a…».
 */
export default function SeccionDeCotizacion({ id, seccion, enProyecto, alCambiar }: { id: number; seccion: SeccionCotizacion; enProyecto: boolean; alCambiar: (s: SeccionCotizacion) => void }) {
  const { token } = useUser();
  const [ocupado, setOcupado] = useState(false);
  if (enProyecto) return <span>{SECCION_LABEL[seccion]}</span>;

  const cambiar = async (area: AreaDeCotizacion) => {
    if (!token || ocupado || area === seccion) return;
    setOcupado(true);
    try {
      await cambiarAreaDeCotizacion(token, id, area);
      toast.success(`Ahora es de ${SECCION_LABEL[area]}.`);
      alCambiar(area);
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo cambiar la sección"));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Desplegable
      etiqueta={`${SECCION_LABEL[seccion]}: cambiar de sección`}
      tituloBoton="Cambiar de sección"
      alinear="inicio"
      claseBoton={s.seccion}
      boton={
        <>
          {SECCION_LABEL[seccion]}
          <Ico nombre="down" size={12} strokeWidth={2.2} />
        </>
      }
    >
      {(cerrar) =>
        AREAS.map((a) => (
          <OpcionDeMenu
            key={a}
            icono={<Ico nombre={a === seccion ? "check" : "folder"} />}
            onClick={() => {
              cerrar();
              void cambiar(a);
            }}
          >
            {SECCION_LABEL[a]}
          </OpcionDeMenu>
        ))
      }
    </Desplegable>
  );
}
