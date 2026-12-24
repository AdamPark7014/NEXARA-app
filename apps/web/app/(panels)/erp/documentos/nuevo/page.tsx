"use client";

import { useEffect, useState } from "react";
import { ModulePage, SkeletonRows } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { DOCUMENTO_VACIO, aDatos, obtenerDocumento, type DocumentoDatos } from "@/lib/documentos-api";
import EditorDocumento from "../_editor/EditorDocumento";

/** `?desde=12` copia ese documento; `?proyecto=`, `?cliente=` y `?servicio=` ya lo traen ligado. */
export default function NuevoDocumentoPage() {
  const { token } = useUser();
  const [inicial, setInicial] = useState<{ datos: DocumentoDatos; deOtro: string | null } | null>(null);

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    const q = new URLSearchParams(window.location.search);
    const id = (clave: string) => (Number(q.get(clave)) > 0 ? Number(q.get(clave)) : null);
    const poner = (datos: Partial<DocumentoDatos>, deOtro: string | null = null) => vivo && setInicial({ datos: { ...DOCUMENTO_VACIO, ...datos }, deOtro });
    const desde = id("desde");
    if (desde) {
      obtenerDocumento(token, desde)
        .then((f) => poner(aDatos(f), f.folio))
        .catch(() => poner({}));
    } else if (id("proyecto")) poner({ destino: "PROYECTO", proyectoId: id("proyecto") });
    else if (id("cliente")) poner({ destino: "OPERATIVO", clienteFinalId: id("cliente") });
    else if (id("servicio")) poner({ destino: "SERVICIO", servicioClienteId: id("servicio") });
    else poner({});
    return () => {
      vivo = false;
    };
  }, [token]);

  if (!inicial || !token) {
    return (
      <ModulePage card={false} title="Nuevo documento" back={{ href: "/erp/documentos", label: "Documentos" }}>
        <SkeletonRows rows={8} label="Preparando el documento" />
      </ModulePage>
    );
  }
  return <EditorDocumento token={token} ficha={null} inicial={inicial.datos} deOtro={inicial.deOtro} />;
}
