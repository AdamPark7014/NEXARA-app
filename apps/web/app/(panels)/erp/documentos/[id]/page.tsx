"use client";

import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Alert, Button, EmptyState, ModulePage, SkeletonRows } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { aDatos, obtenerDocumento, type DocumentoFicha } from "@/lib/documentos-api";
import { formatApiError } from "@/lib/erp-api";
import EditorDocumento from "../_editor/EditorDocumento";
import FichaDocumento from "../_piezas/FichaDocumento";
import s from "../_piezas/documentos.module.css";

/** Un borrador propio se abre para seguir escribiéndolo; lo emitido y lo de otra persona, para leerlo. */
export default function DocumentoPage() {
  const params = useParams<{ id: string }>();
  const id = Number(params?.id);
  const { token } = useUser();
  const router = useRouter();
  const [ficha, setFicha] = useState<DocumentoFicha | null>(null);
  const [error, setError] = useState<{ texto: string; noEsta: boolean } | null>(null);

  const cargar = useCallback(async () => {
    if (!token || !Number.isInteger(id) || id <= 0) return;
    setError(null);
    try {
      setFicha(await obtenerDocumento(token, id));
    } catch (e) {
      setError({ texto: formatApiError(e, "No se pudo abrir el documento."), noEsta: (e as { status?: number }).status === 404 });
    }
  }, [token, id]);
  useEffect(() => void cargar(), [cargar]);

  if (!Number.isInteger(id) || id <= 0 || error?.noEsta) {
    return (
      <EmptyState
        title="Documento no encontrado"
        description="Se borró o el enlace está mal."
        size="page"
        action={<Button onClick={() => router.push("/erp/documentos")}>Ver los documentos</Button>}
      />
    );
  }
  if (ficha?.acceso?.editar && token) return <EditorDocumento key={id} token={token} ficha={ficha} inicial={aDatos(ficha)} onCambio={cargar} />;
  return (
    <ModulePage card={false} title={ficha?.folio ?? "Documento"} back={{ href: "/erp/documentos", label: "Documentos" }}>
      {ficha && token ? (
        <div className={`${s.suelto} ${s.panel}`}>
          <FichaDocumento token={token} d={ficha} completa onCambio={(que) => (que === "eliminado" ? router.push("/erp/documentos") : cargar())} />
        </div>
      ) : error ? (
        <Alert
          tone="danger"
          role="alert"
          action={
            <Button size="sm" onClick={() => void cargar()}>
              Reintentar
            </Button>
          }
        >
          {error.texto}
        </Alert>
      ) : (
        <SkeletonRows rows={8} label="Abriendo el documento" />
      )}
    </ModulePage>
  );
}
