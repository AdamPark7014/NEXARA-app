"use client";

import { useState } from "react";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import DictadoBoton from "@/components/DictadoBoton";
import { Alert, Button, Field, Select, Textarea } from "@/components/base";
import { formatApiError } from "@/lib/erp-api";
import { separarTexto } from "@/lib/supervision-api";
import { borradorDe, type Borrador } from "@/lib/supervision-plan";
import s from "./supervision.module.css";

/** Un plan que llegó por WhatsApp, o dictado: la IA lo parte en renglones y se revisan antes de mandarlos. */
export default function PegarPlan({
  token,
  autores,
  autorId,
  onAutor,
  onRenglones,
  onEscribir,
}: {
  token: string;
  /** Quien recibe planes dice de quién es; quien hace el suyo no lo necesita. */
  autores?: Array<{ id: number; nombre: string }>;
  autorId?: number | null;
  onAutor?: (id: number | null) => void;
  onRenglones: (filas: Borrador[]) => void;
  /** Escribir un renglón a mano, sin texto que separar. */
  onEscribir?: () => void;
}) {
  const [texto, setTexto] = useState("");
  const [separando, setSeparando] = useState(false);
  const [aviso, setAviso] = useState<{ tono: "danger" | "info"; texto: string } | null>(null);

  const separar = async () => {
    if (separando) return;
    if (autores && !autorId) return setAviso({ tono: "danger", texto: "Di de quién es el plan." });
    if (texto.trim().length < 3) return setAviso({ tono: "danger", texto: "Pega o dicta el plan primero." });
    setSeparando(true);
    setAviso(null);
    try {
      const r = await separarTexto(token, texto.trim(), autorId);
      onRenglones(r.renglones.map((x) => borradorDe(x)));
      setTexto("");
      if (!r.conIa) setAviso({ tono: "info", texto: "Lo partí por líneas. Revisa la persona y de qué es cada renglón." });
    } catch (e) {
      setAviso({ tono: "danger", texto: formatApiError(e, "No se pudo separar el texto. Sigue aquí para reintentar.") });
    } finally {
      setSeparando(false);
    }
  };

  return (
    <section className={s.tarjeta} aria-label="Pegar o dictar un plan">
      <div className={s.texto}>
        <h2 className={s.titulo}>Pegar o dictar</h2>
        <p className={s.pista}>
          {autores ? "Si un plan llega por WhatsApp, pégalo aquí." : "Dilo como lo dirías por WhatsApp."} La IA lo parte en renglones con persona, proyecto y horario; los revisas antes de
          {autores ? " programar." : " mandarlos."}
        </p>
      </div>
      {autores ? (
        <Field label="De quién es el plan">
          <Select value={autorId ?? ""} onChange={(e) => onAutor?.(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Elige de quién</option>
            {autores.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nombre}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      <Textarea
        rows={3}
        maxLength={6000}
        aria-label="Texto del plan"
        placeholder="Mañana dos personas a Bodega desde las 8:30, y alguien pasa al proveedor en la tarde…"
        value={texto}
        disabled={separando}
        onChange={(e) => setTexto(e.target.value)}
      />
      {aviso ? (
        <Alert tone={aviso.tono} role={aviso.tono === "danger" ? "alert" : "status"}>
          {aviso.texto}
        </Alert>
      ) : null}
      <div className={s.pie}>
        <DictadoBoton disabled={separando} onTexto={(t) => setTexto((prev) => [prev.trim(), t.trim()].filter(Boolean).join(" "))} />
        {onEscribir ? (
          <Button
            disabled={separando}
            onClick={() => (autores && !autorId ? setAviso({ tono: "danger", texto: "Di de quién es el plan." }) : (setAviso(null), onEscribir()))}
          >
            Escribir un renglón
          </Button>
        ) : null}
        <Button iconStart={<AutoAwesomeRoundedIcon aria-hidden />} loading={separando} onClick={() => void separar()}>
          Separar en renglones
        </Button>
      </div>
    </section>
  );
}
