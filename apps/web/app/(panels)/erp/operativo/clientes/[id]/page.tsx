"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ModulePage, SkeletonRows } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { anunciarArea } from "@/lib/area-activa";
import PanelCliente from "../../_componentes/PanelCliente";
import s from "../../_componentes/clientes.module.css";

/** Un cliente final en su propia pantalla: lo que abre el teléfono o un enlace directo. */
export default function ClienteFinalPage() {
  const { token } = useUser();
  const id = Number(useParams<{ id: string }>().id);
  const [nombre, setNombre] = useState("Cliente final");
  useEffect(() => {
    anunciarArea({ clave: "comercial", nombre: "Comercial", seccion: "Clientes finales" });
    return () => anunciarArea(null);
  }, []);
  return (
    <ModulePage card={false} area="Comercial · Clientes finales" title={nombre}>
      {token ? (
        <div className={s.suelta}>
          <PanelCliente token={token} id={id} conNombre={false} onDatos={(c) => setNombre(c.nombre)} />
        </div>
      ) : (
        <SkeletonRows rows={7} label="Abriendo el cliente" />
      )}
    </ModulePage>
  );
}
