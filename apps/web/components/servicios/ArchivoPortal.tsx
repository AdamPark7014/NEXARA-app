"use client";

import { useEffect, useState, type ReactNode } from "react";
import { buildApiUrl } from "@/lib/api-base";
import { resolveAssetUrl } from "@/lib/evidence-display";

/**
 * Archivos del portal del cliente. Los archivos piden sesión y la del portal viaja en el encabezado, no en una cookie:
 * un `<img src>` o un enlace directo contestaban 401. Aquí se piden con la sesión y se enseñan desde la memoria.
 */
const FALLA = "No se pudo abrir el archivo. Intenta de nuevo.";

export async function traerArchivo(token: string, url: string): Promise<Blob> {
  const destino = new URL(resolveAssetUrl(url), window.location.href);
  const deCasa = [window.location.origin, new URL(buildApiUrl(""), window.location.href).origin].includes(destino.origin);
  // La sesión solo va a los archivos de la plataforma, nunca a una dirección de otro sitio.
  if (!deCasa || !/^\/(api\/)?uploads\//.test(destino.pathname)) throw new Error(FALLA);
  const res = await fetch(destino.href, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(res.status === 404 ? "Este archivo ya no está disponible." : FALLA);
  return res.blob();
}

/** Imagen con su vista previa; al tocarla se abre completa en otra pestaña. */
export function ImagenPortal({ token, url, alt, className, children }: { token: string; url: string; alt: string; className?: string; children?: ReactNode }) {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  useEffect(() => {
    let vivo = true;
    let local: string | null = null;
    setError(null);
    traerArchivo(token, url)
      .then((b) => {
        if (!vivo) return;
        local = URL.createObjectURL(b);
        setSrc(local);
      })
      .catch((e) => vivo && setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Sin conexión."));
    return () => {
      vivo = false;
      if (local) URL.revokeObjectURL(local);
    };
  }, [token, url, intento]);
  if (error) {
    return (
      <button type="button" className={className} data-estado="error" onClick={() => setIntento((n) => n + 1)} aria-label={`${alt}. ${error} Volver a intentar`}>
        {error} Reintentar
      </button>
    );
  }
  if (!src) return <span className={className} data-estado="cargando" role="img" aria-label={`Cargando ${alt}`} />;
  return (
    <a href={src} target="_blank" rel="noreferrer" className={className}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} />
      {children}
    </a>
  );
}

/** Cualquier otro archivo: se descarga con su nombre. */
export function DescargaPortal({ token, url, nombre, className }: { token: string; url: string; nombre: string; className?: string }) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bajar = async () => {
    if (ocupado) return;
    setOcupado(true);
    setError(null);
    try {
      const local = URL.createObjectURL(await traerArchivo(token, url));
      const a = document.createElement("a");
      a.href = local;
      a.download = nombre;
      a.click();
      // El navegador ya tomó el archivo; se suelta la memoria un poco después.
      window.setTimeout(() => URL.revokeObjectURL(local), 30_000);
    } catch (e) {
      setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Sin conexión. Intenta de nuevo.");
    } finally {
      setOcupado(false);
    }
  };
  return (
    <>
      <button type="button" className={className} onClick={() => void bajar()} aria-busy={ocupado}>
        {ocupado ? "Descargando…" : nombre}
      </button>
      {error ? <span role="alert">{error}</span> : null}
    </>
  );
}
