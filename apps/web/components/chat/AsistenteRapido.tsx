"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./chat-v2.module.css";
import AsistenteChat from "./AsistenteChat";
import { abrirDirecto, estadoAsistente, type EstadoAsistenteChat } from "@/lib/asistente-chat-api";

type Props = {
  token: string;
  /** Lo que la burbuja ya sabía del asistente: con eso arranca, sin otra consulta. */
  estadoInicial: EstadoAsistenteChat | null;
  /** Pasar al chat del equipo cuando un directo no se pudo abrir. El «volver» es el de la barra de la ventana. */
  onChat: () => void;
  onCerrar: () => void;
};

/**
 * Apertura rápida del Asistente NEXARA (Adam, 16-12-2026: «en específico el de AI debe ser la apertura rápida»).
 * Es la misma conversación privada del chat, sola: sin la lista de canales, sin sockets y sin bajar el chat completo,
 * para que el orbe la abra al instante desde cualquier pantalla. Usa el arreglo compacto del chat tal cual, así se ve
 * igual que al abrirla desde la lista.
 */
export default function AsistenteRapido({ token, estadoInicial, onChat, onCerrar }: Props) {
  const router = useRouter();
  const [estado, setEstado] = useState<EstadoAsistenteChat | null>(estadoInicial);

  const refrescar = useCallback(async () => {
    try {
      setEstado(await estadoAsistente(token));
    } catch {
      /* se queda con lo último que supo */
    }
  }, [token]);

  /** «Preguntarle a…»: el directo vive en el chat; se abre allá y esta ventana se quita de en medio. */
  const abrirDm = async (userId: number) => {
    try {
      const canal = await abrirDirecto(token, userId);
      if (!canal?.id) return onChat();
      onCerrar();
      router.push(`/erp/chat?channel=${canal.id}`);
    } catch {
      onChat();
    }
  };

  return (
    <div className={`${styles.shell} ${styles.compacta} ${styles.paneChat}`}>
      <section className={styles.main} aria-label="Conversación con el Asistente NEXARA">
        <AsistenteChat token={token} estado={estado} onAbrirDm={(id) => void abrirDm(id)} onRespondio={() => void refrescar()} />
      </section>
    </div>
  );
}
