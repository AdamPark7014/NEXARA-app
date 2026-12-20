"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { Alert, Button, SkeletonRows } from "@/components/base";
import { buildApiUrl } from "@/lib/api-base";
import { formatApiError } from "@/lib/erp-api";
import { bajarPdfRecibo } from "@/lib/recibos-nomina";

const PDFViewer = dynamic(() => import("@/components/PDFViewer"), {
  ssr: false,
  loading: () => <SkeletonRows rows={4} label="Cargando el visor" />,
});

/**
 * El recibo en PDF dentro de la pantalla. Se baja con la sesión (`GET me/recibos-nomina/:id/pdf`, no tiene liga
 * pública) y se dibuja con el visor pdf.js de la web, que ya trae acercar, alejar y descargar: la CSP no deja
 * `<object>` ni el visor del navegador en un iframe. `version` cambia cuando el PDF cambia (al firmar se vuelve a
 * generar con las dos firmas) y fuerza la descarga nueva.
 */
export default function ReciboPdf({ reciboId, folio, token, version }: { reciboId: number; folio: string; token: string; version: string }) {
  const [estado, setEstado] = useState<{ datos: Uint8Array | null; error: string | null }>({ datos: null, error: null });
  const ruta = buildApiUrl(`me/recibos-nomina/${reciboId}/pdf`);

  const bajar = useCallback(async () => {
    setEstado({ datos: null, error: null });
    try {
      setEstado({ datos: await bajarPdfRecibo(token, reciboId), error: null });
    } catch (e) {
      setEstado({ datos: null, error: formatApiError(e, "No se pudo abrir el recibo en PDF.") });
    }
  }, [token, reciboId]);

  useEffect(() => {
    void bajar();
    // `version` fuerza la descarga cuando el recibo cambia de estado.
  }, [bajar, version]);

  if (estado.error) {
    return (
      <Alert
        tone="danger"
        role="alert"
        title="No se pudo abrir el recibo"
        action={
          <Button size="sm" onClick={() => void bajar()}>
            Reintentar
          </Button>
        }
      >
        {estado.error}
      </Alert>
    );
  }
  if (!estado.datos) return <SkeletonRows rows={6} label="Abriendo el recibo" />;
  return <PDFViewer pdfUrl={ruta} pdfData={estado.datos} fileName={`${folio}.pdf`} height="720px" />;
}
