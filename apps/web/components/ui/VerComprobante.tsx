"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, type ReactNode } from "react";
import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import ZoomInRoundedIcon from "@mui/icons-material/ZoomInRounded";
import ZoomOutRoundedIcon from "@mui/icons-material/ZoomOutRounded";
import { Alert, Button, SkeletonRows } from "@/components/base";
import Modal from "@/components/ui/Modal";
import { getApiAssetOrigin } from "@/lib/api-base";
import s from "./VerComprobante.module.css";

const PDFViewer = dynamic(() => import("@/components/PDFViewer"), {
  ssr: false,
  loading: () => <SkeletonRows rows={6} label="Cargando el visor" />,
});

export const esPdf = (url: string) => /\.pdf(\?|$)/i.test(url);

/** Un archivo guardado en Nexara. Una liga de fuera (Drive, el portal del proveedor) no se puede ver aquí adentro. */
export function urlDeComprobante(crudo: string): string | null {
  const url = crudo.trim();
  const origen = getApiAssetOrigin();
  if (/^https?:/i.test(url)) return origen && url.startsWith(`${origen}/uploads/`) ? url : null;
  return url.startsWith("/") ? `${origen}${url}` : null;
}

/** El comprobante (foto o PDF) dentro de Nexara. Con varios papeles del mismo gasto se pasa de uno a otro. */
export function VisorComprobantes({
  archivos,
  titulo,
  onCerrar,
  acciones,
}: {
  archivos: string[];
  titulo: string;
  onCerrar: () => void;
  /** Lo que se puede decidir con el comprobante a la vista (aprobarlo o rechazarlo). Recibe con qué cerrar la ventana. */
  acciones?: (cerrar: () => void) => ReactNode;
}) {
  const [i, setI] = useState(0);
  const [acercado, setAcercado] = useState(false);
  const [fallo, setFallo] = useState(false);
  const url = urlDeComprobante(archivos[i] ?? "") ?? "";

  useEffect(() => {
    setAcercado(false);
    setFallo(false);
  }, [i]);

  const pdf = esPdf(url);
  return (
    <Modal
      open
      onClose={onCerrar}
      title={titulo}
      description={archivos.length > 1 ? `Papel ${i + 1} de ${archivos.length} del mismo gasto` : undefined}
      size="xl"
      footer={
        <div className={s.pie}>
          {acciones ? acciones(onCerrar) : null}
          {archivos.length > 1 ? (
            <span className={s.grupo}>
              <Button icon aria-label="Papel anterior" disabled={i === 0} onClick={() => setI(i - 1)}>
                <ChevronLeftRoundedIcon fontSize="small" />
              </Button>
              <Button icon aria-label="Papel siguiente" disabled={i === archivos.length - 1} onClick={() => setI(i + 1)}>
                <ChevronRightRoundedIcon fontSize="small" />
              </Button>
            </span>
          ) : null}
          {!pdf && !fallo ? (
            <Button
              iconStart={acercado ? <ZoomOutRoundedIcon /> : <ZoomInRoundedIcon />}
              aria-pressed={acercado}
              onClick={() => setAcercado(!acercado)}
            >
              {acercado ? "Ver completo" : "Acercar"}
            </Button>
          ) : null}
          <a className={s.aparte} href={url} target="_blank" rel="noreferrer">
            Abrir en otra pestaña
          </a>
        </div>
      }
    >
      {pdf ? (
        <PDFViewer key={url} pdfUrl={url} fileName={`${titulo}.pdf`} height="600px" />
      ) : fallo ? (
        <Alert tone="danger" title="No se pudo abrir la foto">
          Puede que el archivo ya no esté en el servidor. Pide que lo vuelvan a subir.
        </Alert>
      ) : (
        <div className={s.marco} data-acercado={acercado || undefined} tabIndex={0} role="region" aria-label="Foto del comprobante">
          {/* eslint-disable-next-line @next/next/no-img-element -- archivo con sesión, sin optimizador */}
          <img key={url} src={url} alt={titulo} onError={() => setFallo(true)} />
        </div>
      )}
    </Modal>
  );
}

/**
 * «Ver ticket», «Ver PDF»… abre el comprobante aquí mismo. Si es una liga de fuera de Nexara, sigue abriendo aparte.
 */
export default function VerComprobante({
  archivos,
  titulo,
  className,
  children,
  acciones,
  "aria-label": ariaLabel,
}: {
  archivos: Array<string | null | undefined>;
  titulo: string;
  className?: string;
  children: ReactNode;
  acciones?: (cerrar: () => void) => ReactNode;
  "aria-label"?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const lista = archivos.filter((a): a is string => Boolean(a?.trim()));
  if (!lista.length) return null;
  const propios = lista.filter((a) => urlDeComprobante(a));
  if (!propios.length) {
    return (
      <a href={lista[0]} target="_blank" rel="noreferrer" className={className} aria-label={ariaLabel}>
        {children}
      </a>
    );
  }
  return (
    <>
      <button type="button" className={`${s.liga} ${className ?? ""}`} aria-label={ariaLabel} onClick={() => setAbierto(true)}>
        {children}
      </button>
      {abierto ? <VisorComprobantes archivos={propios} titulo={titulo} onCerrar={() => setAbierto(false)} acciones={acciones} /> : null}
    </>
  );
}
