import IconoColor from "@/components/ui/IconoColor";
import { ETIQUETA_PARA, type ParaQue } from "@/lib/herramientas-api";
import s from "./herramientas.module.css";

/** «Proyecto · Bodegas VDM»: de qué proyecto, servicio o actividad es el préstamo. */
export default function ParaQueChip({ para }: { para: ParaQue }) {
  if (!para) return <span className={s.chip}>Préstamo suelto</span>;
  const { texto, icono } = ETIQUETA_PARA[para.tipo];
  return (
    <span className={s.chip}>
      <IconoColor clave={icono} size={18} />
      <span>
        <b>{texto}</b>
        {para.nombre ? ` · ${para.nombre}` : null}
      </span>
    </span>
  );
}
