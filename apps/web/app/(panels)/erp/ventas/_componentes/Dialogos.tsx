"use client";

import { useState } from "react";
import { Alert, Button, DateInput, Field, Input, Textarea } from "@/components/base";
import Cajon from "@/components/ui/Cajon";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import { tituloSugerido } from "@/lib/operativo-api";
import { DESTINOS_DE_ETAPA, cambiarOportunidad, convertirProspecto } from "@/lib/ventas-api";
import s from "../ventas.module.css";

/** Lo que hace falta de un prospecto para convertirlo, venga de la lista o de una tarjeta del embudo. */
export type PorConvertir = { id: number; quien: string; mensaje: string | null; etapa?: string };

/** El prospecto ya va en serio: nace su oportunidad en «Primer contacto» o en la columna donde se soltó. */
export function Convertir({ prospecto, onCerrar, onConvertido }: { prospecto: PorConvertir; onCerrar: () => void; onConvertido: () => void }) {
  const { token } = useUser();
  const [titulo, setTitulo] = useState(() => tituloSugerido(prospecto.mensaje));
  const [valor, setValor] = useState("");
  const [cierre, setCierre] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const monto = Number(valor || 0);
  const falta = !titulo.trim() ? "escribe de qué es" : !Number.isFinite(monto) || monto < 0 ? "el monto no puede ser negativo" : null;

  const guardar = async () => {
    if (!token || falta || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      const { id } = await convertirProspecto(token, prospecto.id, { titulo: titulo.trim(), valor: monto, cierre });
      let etapa = "DISCOVERY";
      if (prospecto.etapa && prospecto.etapa !== etapa) {
        // La oportunidad ya nació: si moverla falla, se queda en «Primer contacto» y se dice, sin crear otra.
        await cambiarOportunidad(token, id, { etapa: prospecto.etapa }).then(
          () => (etapa = prospecto.etapa!),
          () => undefined,
        );
      }
      toast.success(`Oportunidad creada en «${DESTINOS_DE_ETAPA.find((d) => d.id === etapa)?.etiqueta}».`);
      onConvertido();
    } catch (e) {
      setError(formatApiError(e, "No se pudo crear la oportunidad"));
      setGuardando(false);
    }
  };

  return (
    <Cajon
      titulo="Convertir en oportunidad"
      subtitulo={`${prospecto.quien} pasa al embudo`}
      onCerrar={onCerrar}
      pie={
        <>
          {falta ? <span className={s.pista}>Falta: {falta}</span> : <span className={s.pista} />}
          <Button onClick={onCerrar}>Cancelar</Button>
          <Button variant="primary" loading={guardando} disabled={Boolean(falta) || guardando} onClick={() => void guardar()}>
            Crear oportunidad
          </Button>
        </>
      }
    >
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
      <Field label="De qué es" required>
        <Input autoFocus value={titulo} maxLength={220} onChange={(e) => setTitulo(e.target.value)} />
      </Field>
      <div className={s.dosCampos}>
        <Field label="Monto estimado" optional hint="En pesos, sin IVA.">
          <Input type="number" inputMode="decimal" min={0} step="any" value={valor} onChange={(e) => setValor(e.target.value)} />
        </Field>
        <Field label="Cierre esperado" optional>
          <DateInput value={cierre} onChange={(e) => setCierre(e.target.value)} />
        </Field>
      </div>
      {prospecto.mensaje ? (
        <dl className={s.datos}>
          <div>
            <dt>Lo que busca</dt>
            <dd>{prospecto.mensaje}</dd>
          </div>
        </dl>
      ) : null}
    </Cajon>
  );
}

/** Perder un prospecto o una oportunidad siempre pide el motivo: sirve para vender mejor. */
export function Motivo({
  que,
  nombre,
  onCerrar,
  onConfirmar,
}: {
  que: "prospecto" | "oportunidad";
  nombre: string;
  onCerrar: () => void;
  onConfirmar: (motivo: string) => Promise<void>;
}) {
  const [motivo, setMotivo] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const falta = motivo.trim() ? null : "di por qué se perdió";

  const confirmar = async () => {
    if (falta || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      await onConfirmar(motivo.trim());
    } catch (e) {
      setError(formatApiError(e, "No se pudo guardar"));
      setGuardando(false);
    }
  };

  return (
    <Cajon
      titulo={que === "prospecto" ? "Prospecto perdido" : "Oportunidad perdida"}
      subtitulo={nombre}
      onCerrar={onCerrar}
      pie={
        <>
          {falta ? <span className={s.pista}>Falta: {falta}</span> : <span className={s.pista} />}
          <Button onClick={onCerrar}>Cancelar</Button>
          <Button variant="danger" loading={guardando} disabled={Boolean(falta) || guardando} onClick={() => void confirmar()}>
            {que === "prospecto" ? "Marcar como perdido" : "Marcar como perdida"}
          </Button>
        </>
      }
    >
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
      <Field label="Por qué se perdió" required hint="Precio, tiempo, ya compró con otro… Lo ve dirección para vender mejor.">
        <Textarea autoFocus rows={3} value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} />
      </Field>
    </Cajon>
  );
}
