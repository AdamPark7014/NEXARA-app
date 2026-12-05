"use client";

import { useRouter } from "next/navigation";
import WorkspaceChat from "@/components/WorkspaceChat";
import { useUser } from "@/components/UserContext";
import styles from "@/components/chat/chat-v2.module.css";

/**
 * Chat del equipo (dirección visual v2): el armazón pliega el menú a íconos y le deja a esta pantalla
 * todo el ancho. Aquí solo se monta el chat: lista de conversaciones, conversación y panel de
 * detalles ocupan el área de contenido, sin márgenes ni ancho máximo.
 */
export default function ChatPage() {
  const router = useRouter();
  const { user } = useUser();
  const token = user?.token ?? "";
  const userId = Number(user?.id ?? 0);

  if (!token || userId <= 0) {
    return (
      <div className={styles.emptyMain} style={{ height: "100%", background: "var(--ui-bg)" }}>
        <div>
          <div className={styles.emptyMark} aria-hidden="true">
            N
          </div>
          <h1 style={{ margin: "12px 0 4px", fontSize: 14, fontWeight: 700, color: "var(--ui-fg)" }}>Chat del equipo</h1>
          <p>Inicia sesión para conversar con tu equipo.</p>
          <div className={styles.emptyAccion}>
            <button type="button" className={`${styles.btn} ${styles.btnPri} ${styles.btnLg}`} onClick={() => router.replace("/login")}>
              Iniciar sesión
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        width: "100%",
        maxWidth: "none",
        height: "100%",
        minHeight: 0,
        flex: 1,
        display: "flex",
        flexDirection: "column",
        alignSelf: "stretch",
      }}
    >
      {/* Título de la pantalla para lectores de pantalla y para la jerarquía (h1); a la vista ya lo dice la lista («Chat»). */}
      <h1
        style={{
          position: "absolute",
          width: 1,
          height: 1,
          padding: 0,
          margin: -1,
          overflow: "hidden",
          clip: "rect(0 0 0 0)",
          whiteSpace: "nowrap",
          border: 0,
        }}
      >
        Chat del equipo
      </h1>
      <WorkspaceChat token={token} currentUserId={userId} currentUserName={user?.nombre ?? "Tú"} />
    </div>
  );
}
