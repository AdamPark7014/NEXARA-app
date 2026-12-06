"use client";

import { useEffect, useState } from "react";
import { useUser } from "./UserContext";
import AvisoPermiso, { avisoPermisoEstilos } from "./AvisoPermiso";

const STORAGE_GRANTED = "nexara_web_push_consent_v1";
const STORAGE_SNOOZE = "nexara_web_push_snooze_v1";

/**
 * Con NEXT_PUBLIC_WEB_PUSH_CONSENT_MODE=banner: un solo contexto antes del diálogo del navegador.
 * El botón principal llama a Notification.requestPermission() aquí; luego se dispara la suscripción push.
 */
export default function WebPushConsentBanner() {
  const { user } = useUser();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const mode = process.env.NEXT_PUBLIC_WEB_PUSH_CONSENT_MODE?.trim().toLowerCase();
  const vapid = process.env.NEXT_PUBLIC_WEB_PUSH_PUBLIC_KEY?.trim();

  useEffect(() => {
    if (mode !== "banner" || !user?.token || !vapid) return;
    if (typeof window === "undefined" || !("Notification" in window)) return;

    if (sessionStorage.getItem(STORAGE_GRANTED) === "1" && Notification.permission === "granted") {
      window.dispatchEvent(new Event("nexara-web-push-consent"));
      return;
    }

    if (Notification.permission !== "default") return;
    if (sessionStorage.getItem(STORAGE_SNOOZE) === "1") return;

    setVisible(true);
  }, [mode, user?.token, vapid]);

  if (!visible || mode !== "banner") return null;

  return (
    <AvisoPermiso
      idTitulo="nexara-web-push-banner-title"
      idDescripcion="nexara-web-push-banner-desc"
      titulo="NEXARA quiere enviarte notificaciones"
      tituloCorto="¿Activar avisos?"
      descripcion="Recibe avisos de operación aunque no tengas la pestaña abierta (como Gmail o Slack en el navegador): el siguiente paso es el permiso oficial de tu navegador, que solo se pide una vez."
      descripcionSoloAncho
      acciones={
        <>
        <button
          type="button"
          className={avisoPermisoEstilos.boton}
          disabled={busy}
          aria-label={busy ? undefined : "Permitir notificaciones"}
          onClick={async () => {
            if (!("Notification" in window)) return;
            setBusy(true);
            try {
              const perm = await window.Notification.requestPermission();
              sessionStorage.removeItem(STORAGE_SNOOZE);
              if (perm === "granted") {
                sessionStorage.setItem(STORAGE_GRANTED, "1");
                setVisible(false);
                window.dispatchEvent(new Event("nexara-web-push-consent"));
              } else {
                setVisible(false);
              }
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Abriendo permiso…" : (<><span className={avisoPermisoEstilos.largo}>Permitir notificaciones</span><span className={avisoPermisoEstilos.corto}>Permitir</span></>)}
        </button>
        <button
          type="button"
          className={avisoPermisoEstilos.botonSecundario}
          onClick={() => {
            sessionStorage.setItem(STORAGE_SNOOZE, "1");
            window.dispatchEvent(new Event("nexara-web-push-snooze"));
            setVisible(false);
          }}
        >
          Ahora no
        </button>
        </>
      }
    />
  );
}
