"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import ChatBubbleOutlineRoundedIcon from "@mui/icons-material/ChatBubbleOutlineRounded";
import { Button } from "@/components/base";
import { toast } from "@/components/Toast";
import { formatApiError } from "@/lib/erp-api";
import { abrirMensajeDirecto } from "@/lib/inicio-api";
import { primerNombre, type Persona } from "@/lib/desempeno-ranking";

/** Abre la conversación con la persona. */
export default function HablarCon({ token, persona }: { token: string; persona: Persona }) {
  const router = useRouter();
  const [abriendo, setAbriendo] = useState(false);
  const abrir = async () => {
    setAbriendo(true);
    try {
      router.push(`/erp/chat?channel=${await abrirMensajeDirecto(token, persona.id)}`);
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo abrir la conversación."));
      setAbriendo(false);
    }
  };
  return (
    <Button variant="primary" onClick={() => void abrir()} disabled={abriendo} iconStart={<ChatBubbleOutlineRoundedIcon />}>
      {abriendo ? "Abriendo…" : `Hablar con ${primerNombre(persona.nombre)}`}
    </Button>
  );
}
