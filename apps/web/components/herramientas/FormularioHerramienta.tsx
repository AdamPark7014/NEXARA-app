"use client";

import { useCallback, useMemo, useState } from "react";
import ElegirPiezas, { type Pieza } from "@/components/asignar/ElegirPiezas";
import type { ActividadFija } from "@/components/asignar/ParaQuien";
import { CampoAQuien, CamposTrabajo, useTrabajo, type ModoRecurso } from "@/components/asignar/Trabajo";
import { Alert, Button, DateInput, Field, Textarea } from "@/components/base";
import { toast } from "@/components/Toast";
import Modal from "@/components/ui/Modal";
import { diaEnMexico, diaPactado, diaParaApi } from "@/lib/dia-pactado";
import { formatApiError } from "@/lib/erp-api";
import { asignarHerramientas, pedirHerramienta, searchInventoryTools } from "@/lib/tool-requests-api";
import s from "@/components/asignar/formulario.module.css";

/** Las que caben al asignar; pedir es una a la vez, porque cada una se aprueba por separado. */
const MAX_AL_ASIGNAR = 20;
const MOTIVO_MINIMO = 10;

/**
 * Un solo formulario para los dos caminos (Adam, 25-12-2026): pedir prestada una herramienta y esperar respuesta, o
 * asignarla ya aprobada y apartada. Asignar agrega «A quién» y deja llevar varias con un solo código.
 */
export default function FormularioHerramienta({
  modo,
  token,
  miId,
  actividad,
  onCerrar,
  onListo,
}: {
  modo: ModoRecurso;
  token: string;
  miId: number;
  actividad?: ActividadFija | null;
  onCerrar: () => void;
  onListo: () => void;
}) {
  const asigna = modo === "asignar";
  const t = useTrabajo({ modo, token, actividad });
  const hoy = useMemo(() => diaEnMexico(), []);
  const diaUtil = (dia: string | null | undefined) => {
    const d = diaPactado(dia);
    return d && d >= hoy ? d : hoy;
  };
  const [piezas, setPiezas] = useState<Pieza[]>([]);
  const [fechas, setFechas] = useState(() => ({ sale: diaUtil(actividad?.fecha), vuelve: diaUtil(actividad?.fecha) }));
  const [tocoFechas, setTocoFechas] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const buscar = useCallback(
    async (q: string): Promise<Pieza[]> =>
      (await searchInventoryTools(token, q)).map((x) => ({
        id: x.id,
        nombre: x.toolName,
        detalle: [x.model, x.serialNumber && `Serie ${x.serialNumber}`].filter(Boolean).join(" · "),
        foto: x.panoramicPhotoUrl,
        bloqueo: x.yaPedida ? `Ya la pidieron${x.pedidaPara ? `: ${x.pedidaPara}` : ""}` : x.panoramicPhotoUrl?.trim() && x.serialPhotoUrl?.trim() ? null : "Sin fotos en inventario",
      })),
    [token],
  );

  const cambiarFechas = (d: Partial<typeof fechas>) => {
    setTocoFechas(true);
    setFechas((x) => {
      const n = { ...x, ...d };
      return n.vuelve && n.sale && n.vuelve < n.sale ? { ...n, vuelve: n.sale } : n;
    });
  };

  // Con actividad el motivo es ese trabajo. Sin ella, quien pide cuenta para qué: es lo que lee quien aprueba.
  const pideMotivo = !asigna && !t.actividadId;
  const falta =
    t.faltaQuien ??
    (!piezas.length ? "Elige la herramienta." : null) ??
    t.falta ?? (!fechas.sale || !fechas.vuelve ? "Elige las fechas." : pideMotivo && motivo.trim().length < MOTIVO_MINIMO ? "Cuenta qué vas a hacer con ella." : null);

  const enviar = async () => {
    if (falta || guardando) return;
    setGuardando(true);
    setError(null);
    const comun = { ...t.destino, reason: motivo.trim() || undefined, startDate: diaParaApi(fechas.sale), expectedReturnDate: diaParaApi(fechas.vuelve) };
    const actividadId = t.actividadId ? Number(t.actividadId) : undefined;
    try {
      if (asigna) {
        const r = await asignarHerramientas(token, { ...comun, usuarioId: Number(t.q.usuarioId), inventoryItemIds: piezas.map((p) => p.id), actividadId });
        toast.success(`${piezas.length === 1 ? `${piezas[0].nombre} queda apartada` : `${piezas.length} herramientas quedan apartadas`} para ${r.persona}. Ya tiene su código para recoger.`);
      } else {
        await pedirHerramienta(token, { ...comun, usuarioId: miId, inventoryItemId: piezas[0].id, activityId: actividadId });
        toast.success("Solicitud enviada. Te avisamos cuando contesten.");
      }
      onListo();
    } catch (e) {
      setError(formatApiError(e, asigna ? "No se pudo asignar la herramienta" : "No se pudo enviar la solicitud"));
      setGuardando(false);
    }
  };

  return (
    <Modal
      open
      onClose={onCerrar}
      title={asigna ? "Asignar herramienta" : "Pedir herramienta"}
      dirty={Boolean(piezas.length || motivo || t.tocado) && !guardando}
      footer={
        <>
          {falta ? <span className={s.falta}>{falta}</span> : null}
          <Button variant="ghost" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button variant="primary" loading={guardando} disabled={Boolean(falta)} onClick={() => void enviar()}>
            {asigna ? "Asignar" : "Enviar solicitud"}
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
        <CampoAQuien t={t} disabled={guardando} />
        <ElegirPiezas
          etiqueta="Herramienta"
          placeholder="Nombre, modelo o serie"
          tipo="herramienta"
          elegidas={piezas}
          maximo={asigna ? MAX_AL_ASIGNAR : 1}
          buscar={buscar}
          onCambio={setPiezas}
          disabled={guardando}
        />
        <CamposTrabajo
          t={t}
          disabled={guardando}
          onActividad={(dia) => {
            if (!tocoFechas) setFechas({ sale: diaUtil(dia), vuelve: diaUtil(dia) });
          }}
        />
        <div className={s.par}>
          <Field label={asigna ? "La recoge" : "La recojo"} required>
            <DateInput value={fechas.sale} min={hoy} disabled={guardando} onChange={(e) => cambiarFechas({ sale: e.target.value })} />
          </Field>
          <Field label={asigna ? "La devuelve" : "La devuelvo"} required>
            <DateInput value={fechas.vuelve} min={fechas.sale || hoy} disabled={guardando} onChange={(e) => cambiarFechas({ vuelve: e.target.value })} />
          </Field>
        </div>
        <Field label={pideMotivo ? "Qué vas a hacer con ella" : "Nota"} required={pideMotivo} optional={!pideMotivo}>
          <Textarea rows={2} value={motivo} maxLength={500} disabled={guardando} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. fijar las cámaras del acceso" />
        </Field>
      </div>
    </Modal>
  );
}
