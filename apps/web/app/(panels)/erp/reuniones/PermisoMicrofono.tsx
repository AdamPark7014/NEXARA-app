"use client";

import { useState } from "react";
import type { EstadoPermiso } from "@/lib/use-permiso-microfono";
import AvisoPermiso, { avisoPermisoEstilos } from "@/components/AvisoPermiso";

/**
 * Tarjeta del permiso del micrófono, con el mismo estilo que la de notificaciones
 * (`components/WebPushConsentBanner.tsx`): explica para qué es y el botón principal abre el aviso
 * del navegador en ese toque. Si se negó, explica cómo volver a permitirlo.
 */
export default function PermisoMicrofono({
  estado,
  onPermitir,
  onReconsultar,
  onCerrar,
}: {
  estado: Extract<EstadoPermiso, "prompt" | "denied">;
  /** Llama a `getUserMedia` en este mismo toque (y, si había una grabación esperando, la arranca). */
  onPermitir: () => Promise<void>;
  /** «Ya lo permití»: vuelve a consultar el permiso. */
  onReconsultar: () => Promise<void>;
  onCerrar: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const negado = estado === "denied";
  const correr = (fn: () => Promise<void>) => async () => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <AvisoPermiso
      idTitulo="nexara-mic-titulo"
      idDescripcion="nexara-mic-desc"
      titulo={negado ? "El micrófono está bloqueado para NEXARA" : "NEXARA necesita tu micrófono para grabar la reunión"}
      tituloCorto={negado ? undefined : "¿Usar el micrófono?"}
      descripcionSoloAncho={!negado}
      descripcion={
        negado ? (
          <>
            <p>Para volver a permitirlo:</p>
            <ol>
              <li>Toca el candado (o el ícono de ajustes) junto a la dirección de la página.</li>
              <li>En «Micrófono», elige «Permitir». En Safari: Safari › Ajustes para este sitio web › Micrófono › Permitir.</li>
              <li>Recarga la página y toca «Ya lo permití».</li>
            </ol>
          </>
        ) : (
          <p>
            Sirve para tomar la minuta. El audio se pasa a texto en nuestro servidor y se borra en cuanto se transcribe. El
            siguiente paso es el permiso de tu navegador: solo se pide una vez.
          </p>
        )
      }
      acciones={
        <>
          <button
            type="button"
            className={avisoPermisoEstilos.boton}
            disabled={busy}
            aria-label={busy || negado ? undefined : "Permitir micrófono"}
            onClick={correr(negado ? onReconsultar : onPermitir)}
          >
            {busy ? (negado ? "Revisando…" : "Abriendo permiso…") : negado ? "Ya lo permití" : (<><span className={avisoPermisoEstilos.largo}>Permitir micrófono</span><span className={avisoPermisoEstilos.corto}>Permitir</span></>)}
          </button>
          <button type="button" className={avisoPermisoEstilos.botonSecundario} onClick={onCerrar}>
            Ahora no
          </button>
        </>
      }
    />
  );
}
