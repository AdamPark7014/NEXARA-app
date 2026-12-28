"use client";

import { useState } from "react";
import { Alert, Button, Field, FieldGrid, Historial, Input, Textarea } from "@/components/base";
import { toast } from "@/components/Toast";
import { Money } from "@/components/ui/DataTable";
import Modal from "@/components/ui/Modal";
import PersonaEnLinea from "@/components/ui/PersonaEnLinea";
import { formatApiError } from "@/lib/erp-api";
import { useHistorialPermitido } from "@/lib/historial-permitido";
import { approveViatico } from "@/lib/viatics-api";
import { centavosViatico as centavos, pesosViatico as dinero } from "@/lib/viatics-display";
import { cargoDe } from "@/lib/viaticos-pasos";
import { ApprovalTrail, LiquidacionResumen, categoriaLabel, type ApprovalTrailEntry } from "./_parts";
import { folioViatico, type Viatico } from "./tipos";
import s from "./viatics.module.css";

const fecha = (valor?: string) => {
  const d = valor ? new Date(valor) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("es-MX", { day: "2-digit", month: "short", year: "numeric", timeZone: "America/Mexico_City" }) : null;
};

/** Firmar o rechazar un viático: con su cadena, el recorte si se autoriza menos y el motivo que la persona lee. */
export default function RevisarViatico({
  token,
  viatico,
  empiezaEn,
  onCerrar,
  onListo,
}: {
  token: string;
  viatico: Viatico;
  empiezaEn: "approve" | "reject";
  onCerrar: () => void;
  onListo: () => void;
}) {
  const [accion, setAccion] = useState(empiezaEn);
  const [comentario, setComentario] = useState("");
  const [monto, setMonto] = useState("");
  const [falla, setFalla] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const conHistorial = useHistorialPermitido(token, "Viatico", viatico.id);
  const puedeFirmar = viatico.puedeDecidir?.aprobar ?? true;
  const trail = Array.isArray(viatico.approvalTrail) ? (viatico.approvalTrail as ApprovalTrailEntry[]).filter((e) => Boolean(e) && typeof e === "object") : [];

  const guardar = async () => {
    if (guardando) return;
    if (accion === "reject" && comentario.trim().length < 3) {
      setFalla("Escribe el motivo: la persona lo va a leer.");
      return;
    }
    setGuardando(true);
    setFalla(null);
    try {
      await approveViatico(token, viatico.id, accion, comentario.trim() || undefined, accion === "approve" && monto.trim() ? Number(monto) : undefined);
      toast.success(accion === "reject" ? "Viático rechazado" : "Viático aprobado");
      onListo();
      onCerrar();
    } catch (e) {
      setFalla(formatApiError(e, "No se pudo registrar la resolución"));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      open
      onClose={onCerrar}
      title="Revisar viático"
      maxWidth={500}
      footer={
        <>
          <Button variant="ghost" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button variant={accion === "reject" ? "danger" : "primary"} onClick={() => void guardar()} disabled={guardando} loading={guardando}>
            {guardando ? "Guardando…" : accion === "reject" ? "Confirmar rechazo" : "Aprobar"}
          </Button>
        </>
      }
    >
      <div className={s.revisionCabeza}>
        <div className={s.revisionTexto}>
          <div className={s.concepto}>{viatico.concepto}</div>
          <div className={s.meta}>
            {viatico.usuario?.nombre ? <PersonaEnLinea personaId={viatico.usuario.id} nombre={viatico.usuario.nombre} avatarUrl={viatico.usuario.avatarUrl} size={20} fuerte style={{ marginRight: 8 }} /> : null}
            <span>
              {[folioViatico(viatico.id), categoriaLabel(viatico.categoria), cargoDe(viatico).nombre, fecha(viatico.fechaSolicitud)].filter(Boolean).join(" · ")}
            </span>
          </div>
        </div>
        <span className={s.revisionImporte}>
          <Money value={Number(viatico.montoSolicitado) || 0} />
        </span>
      </div>
      <FieldGrid>
        {viatico.repartos?.length ? (
          <div className={s.completo}>
            <span className={s.etiqueta}>Repartido entre actividades</span>
            <ul className={s.repartos}>
              {viatico.repartos.map((parte) => (
                <li key={parte.id} className={s.reparto}>
                  <span className={s.repartoActividad}>
                    {parte.actividad?.anNumber ?? `Act-${parte.actividadId}`}
                    {parte.actividad?.titulo ? ` · ${parte.actividad.titulo}` : ""}
                  </span>
                  <span className={s.repartoMonto}>
                    <Money value={Number(parte.monto)} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className={s.completo}>
          <LiquidacionResumen liquidacion={viatico.liquidacion} />
        </div>
        <div className={s.completo}>
          <ApprovalTrail trail={trail} step={viatico.approvalStep} />
        </div>
        {puedeFirmar ? (
          <div className={s.completo}>
            <span className={s.etiqueta} id="resolucion-viatico">
              Resolución
            </span>
            <div className={s.opciones} role="group" aria-labelledby="resolucion-viatico">
              {(
                [
                  ["approve", "Aprobar"],
                  ["reject", "Rechazar"],
                ] as const
              ).map(([valor, texto]) => (
                <Button
                  key={valor}
                  size="sm"
                  variant={accion === valor ? "secondary" : "ghost"}
                  aria-pressed={accion === valor}
                  disabled={guardando}
                  className={accion === valor ? s.opcionActiva : undefined}
                  onClick={() => setAccion(valor)}
                >
                  {accion === valor ? `✓ ${texto}` : texto}
                </Button>
              ))}
            </div>
          </div>
        ) : null}
        {accion === "approve" ? (
          <Field label="Monto aprobado" optional hint={`Vacío aprueba los ${dinero(centavos(Number(viatico.montoSolicitado) || 0))} solicitados. Puedes recortar, no subir.`}>
            <Input type="number" inputMode="decimal" min={0} step="0.01" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder={(Number(viatico.montoSolicitado) || 0).toFixed(2)} className={s.monto} />
          </Field>
        ) : null}
        <Field label={accion === "reject" ? "Motivo del rechazo" : "Comentarios"} fullWidth optional={accion !== "reject"} hint="Queda en la cadena de aprobación.">
          <Textarea value={comentario} onChange={(e) => setComentario(e.target.value)} rows={3} />
        </Field>
        {falla ? (
          <div className={s.completo}>
            <Alert tone="danger" role="alert">
              {falla}
            </Alert>
          </div>
        ) : null}
        {/* Al final, debajo de resolver: solo si la API deja ver este historial. */}
        {conHistorial ? (
          <div className={s.completo}>
            <Historial tipo="Viatico" registroId={viatico.id} variante="incrustado" />
          </div>
        ) : null}
      </FieldGrid>
    </Modal>
  );
}
