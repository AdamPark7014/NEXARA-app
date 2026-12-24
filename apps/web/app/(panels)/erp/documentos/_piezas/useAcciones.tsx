"use client";

import { useState, type ReactNode } from "react";
import { toast } from "@/components/Toast";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import { eliminarDocumento, emitirDocumento, pdfDocumento, type DocumentoFicha } from "@/lib/documentos-api";
import { formatApiError } from "@/lib/erp-api";
import { triggerBlobDownload } from "@/lib/file-download";

type Cual = "pdf" | "emitir" | "eliminar";
type Doc = Pick<DocumentoFicha, "id" | "folio">;

/** Emitir, borrar y bajar el PDF, iguales en el panel y en la pantalla del documento. Uno a la vez: un doble toque no repite. */
export function useAccionesDeDocumento(token: string | null | undefined, alCambiar: (que: "emitido" | "eliminado") => void | Promise<void>) {
  const [ocupado, setOcupado] = useState<Cual | null>(null);
  const [pregunta, setPregunta] = useState<ConfirmState | null>(null);

  const hacer = async (cual: Cual, fn: (token: string) => Promise<void>, falla: string) => {
    if (!token || ocupado) return;
    setOcupado(cual);
    try {
      await fn(token);
    } catch (e) {
      toast.error({ message: formatApiError(e, falla) });
    } finally {
      setOcupado(null);
    }
  };

  return {
    ocupado,
    pdf: (d: Doc) =>
      void hacer(
        "pdf",
        async (t) => triggerBlobDownload(await pdfDocumento(t, d.id), `${d.folio}.pdf`, { mimeType: "application/pdf" }),
        "No se pudo descargar el PDF.",
      ),
    /** `antes`: lo que falte guardar; si no se puede, no se emite. */
    emitir: (d: Doc, antes?: () => Promise<boolean>) =>
      setPregunta({
        title: `Emitir ${d.folio}`,
        message: "Lleva la fecha de hoy y ya no se edita. Si después hay que cambiar algo, haces otro a partir de este.",
        confirmLabel: "Emitir",
        danger: false,
        fn: () =>
          hacer(
            "emitir",
            async (t) => {
              if (antes && !(await antes())) return;
              await emitirDocumento(t, d.id);
              toast.success(`${d.folio} emitido.`);
              await alCambiar("emitido");
            },
            "No se pudo emitir.",
          ),
      }),
    eliminar: (d: Doc) =>
      setPregunta({
        title: `Borrar ${d.folio}`,
        message: "Es un borrador: se quita de la lista de todos.",
        confirmLabel: "Borrar",
        fn: () =>
          hacer(
            "eliminar",
            async (t) => {
              await eliminarDocumento(t, d.id);
              toast.success(`Se borró ${d.folio}.`);
              await alCambiar("eliminado");
            },
            "No se pudo borrar.",
          ),
      }),
    dialogo: (<ConfirmDialog state={pregunta} onClose={() => setPregunta(null)} />) as ReactNode,
  };
}
