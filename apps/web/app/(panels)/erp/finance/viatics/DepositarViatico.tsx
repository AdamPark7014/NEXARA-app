"use client";

import { useState } from "react";
import { Alert, Button } from "@/components/base";
import ReceiptCapture from "@/components/finance/ReceiptCapture";
import { toast } from "@/components/Toast";
import { formatApiError } from "@/lib/erp-api";
import { dinero, pagarViatico } from "@/lib/gastos-panel-api";
import { montoEnPaso } from "@/lib/viaticos-pasos";
import type { Viatico } from "./tipos";
import s from "./viatics.module.css";

/**
 * Registrar el depósito aquí mismo, con la evidencia de la transferencia. Si la nómina ya devolvió una parte, se deposita
 * solo lo que falta; si ya lo devolvió todo, se cierra sin comprobante (24-12-2026: antes se podía pagar dos veces).
 */
export default function DepositarViatico({ viatico, onListo }: { viatico: Viatico; onListo: () => void }) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [falla, setFalla] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const monto = montoEnPaso(viatico, "depositar");
  const nombre = viatico.usuario?.nombre?.split(" ")[0] ?? "la persona";

  const guardar = async () => {
    if (guardando || (monto > 0 && !archivo)) return;
    setGuardando(true);
    setFalla(null);
    try {
      await pagarViatico(viatico.id, monto > 0 ? archivo : null, monto);
      toast.success(monto > 0 ? `Depositado: ${dinero(monto)} a ${nombre}` : `Cerrado: ya se le había pagado por nómina a ${nombre}`);
      onListo();
    } catch (e) {
      setFalla(formatApiError(e, "No se pudo registrar el depósito"));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className={s.depositar}>
      {viatico.pagadoPorNomina ? (
        <Alert dense icon={null} tone="neutral">
          {`La nómina ya le devolvió ${dinero(viatico.pagadoPorNomina)}${monto > 0 ? `; faltan ${dinero(monto)}.` : "."}`}
        </Alert>
      ) : null}
      {monto > 0 ? <ReceiptCapture file={archivo} onFile={setArchivo} label="Comprobante de la transferencia" required disabled={guardando} /> : null}
      {falla ? (
        <Alert tone="danger" role="alert">
          {falla}
        </Alert>
      ) : null}
      <Button variant="primary" disabled={guardando || (monto > 0 && !archivo)} loading={guardando} onClick={() => void guardar()}>
        {monto > 0 ? `Marcar depositado ${dinero(monto)}` : "Cerrar, ya se pagó por nómina"}
      </Button>
    </div>
  );
}
