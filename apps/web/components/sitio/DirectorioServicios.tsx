import type { CSSProperties } from "react";
import PublicIcon from "@/app/components/PublicIcon";
import { SENALES, type Senal } from "./senales";
import Flecha from "./Flecha";
import d from "./directorio-servicios.module.css";

/** Qué resuelve cada servicio, en una línea que se lee en el teléfono sin partirse en tres. */
const LINEA: Record<Senal["id"], string> = {
  cctv: "Cobertura por zona de riesgo y grabación verificada.",
  redes: "Cableado certificado, switching y Wi‑Fi que no se cae.",
  computo: "Racks, servidores y energía con su memoria técnica.",
  soporte: "Mesa de ayuda con tiempos de respuesta e historial.",
  software: "Sistemas a la medida que ordenan tu operación.",
};

/**
 * La primera pantalla de Servicios: la página es para escoger un servicio, así que abre con los cinco a la mano.
 * Cada uno lleva su señal (el mismo icono y color que en la portada) y baja a su sección.
 */
export default function DirectorioServicios() {
  return (
    <nav aria-label="Los cinco servicios">
      <ol className={d.lista}>
        {SENALES.map((sv) => (
          <li key={sv.id} className={d.pieza} style={{ "--c": sv.color } as CSSProperties} data-luz="">
            <a href={`#${sv.id}`} className={d.liga}>
              <span className={d.icono} aria-hidden="true">
                <PublicIcon name={sv.icono} size={20} />
              </span>
              <span className={d.texto}>
                <span className={d.nombre}>{sv.nombre}</span>
                <span className={d.linea} data-linea="">
                  {LINEA[sv.id]}
                </span>
              </span>
              <Flecha />
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
