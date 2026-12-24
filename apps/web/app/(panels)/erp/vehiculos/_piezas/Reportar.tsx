"use client";

import { useEffect, useMemo, useState } from "react";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import PhotoCameraOutlinedIcon from "@mui/icons-material/PhotoCameraOutlined";
import { Alert, Button, Field, Segmented, Textarea } from "@/components/base";
import { toast } from "@/components/Toast";
import Modal from "@/components/ui/Modal";
import { formatApiError } from "@/lib/erp-api";
import { reportarVehiculo, type TipoReporte } from "@/lib/gastos-panel-api";
import s from "./vehiculos.module.css";

/** Los que recibe la API por reporte. */
const MAX_FOTOS = 6;
const TIPOS: ReadonlyArray<{ id: TipoReporte; label: string }> = [
  { id: "DANO", label: "Golpe" },
  { id: "FALLA", label: "Falla" },
  { id: "MULTA", label: "Multa" },
  { id: "OTRO", label: "Otra cosa" },
];
const EJEMPLO: Record<TipoReporte, string> = {
  DANO: "Ej. raspón en la puerta derecha, lo vi al regresar",
  FALLA: "Ej. se prende el testigo de frenos",
  MULTA: "Ej. multa por velocidad en la autopista a Puebla",
  OTRO: "Cuenta qué pasó",
};

/** Reportar un golpe, una falla o una multa, con fotos. Queda en Revisión. */
export default function Reportar({ vehicleId, nombre, onCerrar, onListo }: { vehicleId: number; nombre: string; onCerrar: () => void; onListo: () => void }) {
  const [tipo, setTipo] = useState<TipoReporte>("DANO");
  const [descripcion, setDescripcion] = useState("");
  const [fotos, setFotos] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const previas = useMemo(() => fotos.map((f) => URL.createObjectURL(f)), [fotos]);
  useEffect(() => () => previas.forEach((u) => URL.revokeObjectURL(u)), [previas]);

  const enviar = async () => {
    if (guardando || descripcion.trim().length < 5) return;
    setGuardando(true);
    setError(null);
    try {
      await reportarVehiculo(vehicleId, { tipo, descripcion: descripcion.trim(), fotos });
      toast.success("Reporte enviado. Quedó en Revisión.");
      onListo();
    } catch (e) {
      setError(formatApiError(e, "No se pudo mandar el reporte. Lo que escribiste sigue aquí."));
      setGuardando(false);
    }
  };

  return (
    <Modal
      open
      onClose={onCerrar}
      title={`Reportar ${nombre}`}
      dirty={Boolean(descripcion.trim() || fotos.length) && !guardando}
      footer={
        <>
          <Button variant="ghost" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button variant="primary" loading={guardando} disabled={descripcion.trim().length < 5} onClick={() => void enviar()}>
            Enviar reporte
          </Button>
        </>
      }
    >
      <div className={s.campos}>
        {error ? (
          <Alert tone="danger" role="alert">
            {error}
          </Alert>
        ) : null}
        <Field label="Qué pasó">
          <div>
            <Segmented ariaLabel="Qué pasó" value={tipo} onChange={setTipo} items={TIPOS} />
          </div>
        </Field>
        <Field label="Cuéntalo" required>
          <Textarea rows={3} maxLength={1000} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder={EJEMPLO[tipo]} />
        </Field>
        <Field label="Fotos" optional hint={`Hasta ${MAX_FOTOS}. Una de cerca y una donde se vea todo el lado.`}>
          <div className={s.adjuntas}>
            {fotos.map((f, i) => (
              <span key={previas[i]} className={s.adjunta}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={previas[i]} alt={`Foto ${i + 1}`} />
                <button type="button" onClick={() => setFotos((x) => x.filter((y) => y !== f))} aria-label={`Quitar la foto ${i + 1}`}>
                  <CloseRoundedIcon aria-hidden />
                </button>
              </span>
            ))}
            {fotos.length < MAX_FOTOS ? (
              <label className={s.agregar}>
                <PhotoCameraOutlinedIcon aria-hidden />
                Agregar
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  aria-label="Agregar fotos"
                  onChange={(e) => {
                    const nuevas = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith("image/"));
                    e.target.value = "";
                    setFotos((x) => [...x, ...nuevas].slice(0, MAX_FOTOS));
                  }}
                />
              </label>
            ) : null}
          </div>
        </Field>
      </div>
    </Modal>
  );
}
