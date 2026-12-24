"use client";

import { useParams } from "next/navigation";
import { ModulePage, SkeletonRows } from "@/components/base";
import { useUser } from "@/components/UserContext";
import type { Fuente } from "@/lib/incidencias-rh";
import PanelIncidencia from "./PanelIncidencia";
import s from "./incidencias.module.css";

/** Una incidencia en su propia pantalla: lo que abre el teléfono o un aviso. */
export default function IncidenciaSola({ fuente }: { fuente: Fuente }) {
  const { token } = useUser();
  const id = Number(useParams<{ id: string }>().id);
  return (
    <ModulePage card={false} area="Recursos Humanos" title="Incidencia">
      {token ? (
        <div className={s.suelta}>
          <PanelIncidencia token={token} id={id} fuente={fuente} />
        </div>
      ) : (
        <SkeletonRows rows={7} label="Abriendo la incidencia" />
      )}
    </ModulePage>
  );
}
