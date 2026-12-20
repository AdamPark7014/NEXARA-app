"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import { Alert, Button, SkeletonRows } from "@/components/base";
import Modal from "@/components/ui/Modal";
import { buildApiUrl } from "@/lib/api-base";
import { formatApiError } from "@/lib/erp-api";
import { triggerBlobDownload } from "@/lib/file-download";
import { bajarPdfRecibo } from "@/lib/recibos-nomina";
import s from "./recibos.module.css";

const PDFViewer = dynamic(() => import("@/components/PDFViewer"), {
  ssr: false,
  loading: () => <SkeletonRows rows={6} label="Cargando el visor" />,
});

/** Ancho a partir del cual el recibo se lee dentro de la página; debajo se abre en una hoja a pantalla completa. */
const TELEFONO = "(max-width: 640px)";

/** `matchMedia` no existe en jsdom ni en el servidor: ahí se muestra el visor en línea. */
function esTelefono(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(TELEFONO).matches;
}

function useEsTelefono(): boolean {
  const [telefono, setTelefono] = useState(esTelefono);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(TELEFONO);
    const alCambiar = () => setTelefono(mq.matches);
    alCambiar();
    mq.addEventListener("change", alCambiar);
    return () => mq.removeEventListener("change", alCambiar);
  }, []);
  return telefono;
}

/**
 * El recibo en PDF dentro de la pantalla. Se baja con la sesión (`GET me/recibos-nomina/:id/pdf`, no tiene liga
 * pública) y se dibuja con el visor pdf.js de la web, que ya trae acercar, alejar y descargar: la CSP no deja
 * `<object>` ni el visor del navegador en un iframe. `version` cambia cuando el PDF cambia (al firmar se vuelve a
 * generar con las dos firmas) y fuerza la descarga nueva.
 *
 * En el teléfono el PDF no se apila entre el encabezado y la firma (una tarjeta de más de una pantalla de alto,
 * con su propio desplazamiento adentro): se muestra una tarjeta del documento con «Ver recibo» y «Descargar», y el
 * visor se abre en una hoja a pantalla completa. Así lo que sigue —la firma— queda a un dedo.
 */
export default function ReciboPdf({ reciboId, folio, token, version }: { reciboId: number; folio: string; token: string; version: string }) {
  const [estado, setEstado] = useState<{ datos: Uint8Array | null; error: string | null }>({ datos: null, error: null });
  const [visorAbierto, setVisorAbierto] = useState(false);
  const telefono = useEsTelefono();
  const ruta = buildApiUrl(`me/recibos-nomina/${reciboId}/pdf`);
  const nombre = `${folio}.pdf`;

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
  // El esqueleto ocupa lo mismo que el visor: al llegar el PDF no empuja lo de abajo.
  if (!estado.datos) {
    return (
      <div className={telefono ? s.reservaDocumento : s.reservaVisor}>
        <SkeletonRows rows={telefono ? 2 : 6} label="Abriendo el recibo" />
      </div>
    );
  }

  const datos = estado.datos;
  // El visor crece hasta la hoja entera (carta, 792 pt): sin reservar su alto, la firma de abajo subía y bajaba
  // mientras bajaba el código, mientras pdf.js abría el archivo y cuando pintaba la página (CLS 0.2–0.3 en tablet).
  if (!telefono) {
    return (
      <div className={s.reservaVisor}>
        <PDFViewer pdfUrl={ruta} pdfData={datos} fileName={nombre} height="720px" />
      </div>
    );
  }

  const descargar = () => {
    void triggerBlobDownload(new Blob([new Uint8Array(datos)], { type: "application/pdf" }), nombre, { mimeType: "application/pdf" });
  };
  return (
    <>
      <div className={s.documento}>
        <span className={s.documentoIcono} aria-hidden="true">
          <ReceiptLongOutlinedIcon fontSize="inherit" />
        </span>
        <span className={s.documentoTexto}>
          <strong className={s.documentoNombre}>{nombre}</strong>
          <span className={s.documentoMeta}>Recibo de pago en PDF</span>
        </span>
        <span className={s.documentoAcciones}>
          <Button variant="secondary" fullWidth onClick={() => setVisorAbierto(true)}>
            Ver recibo
          </Button>
          <Button variant="secondary" fullWidth iconStart={<FileDownloadOutlinedIcon fontSize="inherit" />} onClick={descargar}>
            Descargar
          </Button>
        </span>
      </div>
      <Modal open={visorAbierto} onClose={() => setVisorAbierto(false)} title={nombre} size="xl">
        <PDFViewer pdfUrl={ruta} pdfData={datos} fileName={nombre} height="600px" />
      </Modal>
    </>
  );
}
