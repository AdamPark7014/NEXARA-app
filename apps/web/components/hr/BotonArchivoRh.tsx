"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/base";
import { apiRequest } from "@/lib/api-base";
import { formatApiError } from "@/lib/erp-api";

type Props = {
  token: string | null | undefined;
  children: string;
  /** La hoja firmada queda en PDF aunque se mande la foto. */
  firmado?: boolean;
  disabled?: boolean;
  variant?: "secondary" | "tonal";
  /** Recibe la dirección del archivo ya guardado. */
  onListo: (url: string) => void | Promise<void>;
  onError: (mensaje: string) => void;
};

/** Elegir una foto o un PDF y guardarlo, en vez de pegar un enlace. */
export default function BotonArchivoRh({ token, children, firmado, disabled, variant = "secondary", onListo, onError }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [subiendo, setSubiendo] = useState(false);

  const subir = async (archivo: File) => {
    setSubiendo(true);
    try {
      const cuerpo = new FormData();
      cuerpo.append("archivo", archivo, archivo.name);
      if (firmado) cuerpo.append("firmado", "1");
      const r = await apiRequest("hr/archivos", {
        method: "POST",
        credentials: "include",
        headers: { Authorization: `Bearer ${token}` },
        body: cuerpo,
      });
      if (!r.ok) throw new Error(await r.text());
      await onListo(((await r.json()) as { url: string }).url);
    } catch (e) {
      onError(formatApiError(e, "No se pudo guardar el archivo. Vuelve a intentarlo."));
    } finally {
      setSubiendo(false);
    }
  };

  return (
    <>
      <input
        ref={input}
        className="ui-sr-only"
        type="file"
        accept="image/*,.pdf"
        aria-label={children}
        tabIndex={-1}
        disabled={disabled || subiendo}
        onChange={(e) => {
          const archivo = e.target.files?.[0];
          e.target.value = "";
          if (archivo) void subir(archivo);
        }}
      />
      <Button size="sm" variant={variant} loading={subiendo} disabled={disabled} onClick={() => input.current?.click()}>
        {children}
      </Button>
    </>
  );
}
