"use client";

/**
 * Tickets aprobados que todavía no tienen factura: la contadora sube el XML o el PDF, o los marca como no facturables.
 * Las gasolineras a veces solo facturan el mismo día, por eso cada uno dice su fecha límite.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button, SkeletonRows } from "@/components/base";
import EmptyState from "@/components/ui/EmptyState";
import VerComprobante from "@/components/ui/VerComprobante";
import { toast } from "@/components/Toast";
import { dinero, fechaCorta } from "@/lib/gastos-panel-api";
import { facturarTicket, fetchPorFacturar, type TicketViatico } from "@/lib/gestion-viaticos-api";
import styles from "./TicketsPorFacturar.module.css";

export default function TicketsPorFacturar({ token }: { token: string | null }) {
  const [facturar, setFacturar] = useState<{ items: TicketViatico[]; puede: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<number | null>(null);
  const archivoFactura = useRef<HTMLInputElement>(null);
  const [porFacturar, setPorFacturar] = useState<number | null>(null);

  const cargar = useCallback(async () => {
    if (!token) return;
    try {
      const r = await fetchPorFacturar(token);
      setFacturar({ items: r.items ?? [], puede: r.puedeFacturarTickets === true });
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const actuar = async (id: number, fn: () => Promise<unknown>, ok: string) => {
    if (ocupado) return;
    setOcupado(id);
    setError(null);
    try {
      await fn();
      toast.success(ok);
      await cargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOcupado(null);
    }
  };

  const aviso = error ? <Alert tone="danger" role="alert">{error}</Alert> : null;
  if (error && !facturar) return aviso;
  if (!facturar) return <SkeletonRows rows={3} label="Cargando tickets" />;
  if (!facturar.items.length) return <EmptyState title="Sin tickets por facturar" />;
  return (
    <>
    {aviso}
      <input
        ref={archivoFactura}
        type="file"
        accept=".xml,.pdf,application/pdf,text/xml,application/xml"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          const id = porFacturar;
          setPorFacturar(null);
          if (!token || id == null || !files.length) return;
          const xml = files.find((f) => f.name.toLowerCase().endsWith(".xml"));
          const pdf = files.find((f) => f.name.toLowerCase().endsWith(".pdf"));
          if (!xml && !pdf) {
            setError("Elige el XML o el PDF de la factura.");
            return;
          }
          void actuar(id, () => facturarTicket(token, id, { accion: "facturado" }, { xml, pdf }), "Ticket facturado");
        }}
      />
    <ul className={styles.lista}>
      {facturar.items.map((t) => (
        <li key={t.id} className={styles.renglonCorto}>
          <div className={styles.quien}>
            <span className={styles.persona}>
              {t.estacionComercio || t.tipo} · {dinero(t.monto)}
            </span>
            <span className={styles.motivo}>
              {t.viatico?.User?.nombre ?? ""}
              {t.fechaLimiteFacturacion ? ` · facturar antes del ${fechaCorta(t.fechaLimiteFacturacion)}` : ""}
            </span>
          </div>
          <div className={styles.acciones}>
            <VerComprobante
              archivos={t.archivos ?? [t.fotoUrl]}
              titulo={`${t.estacionComercio || t.tipo} · ${dinero(t.monto)}`}
            >
              {(t.archivos?.length ?? 0) > 1 ? `Ver los ${t.archivos?.length} papeles` : "Ver ticket"}
            </VerComprobante>
            {facturar.puede && token ? (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={ocupado === t.id}
                  onClick={() => actuar(t.id, () => facturarTicket(token, t.id, { accion: "no_facturable" }), "Marcado como no facturable")}
                >
                  No facturable
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={ocupado === t.id}
                  onClick={() => {
                    setPorFacturar(t.id);
                    archivoFactura.current?.click();
                  }}
                >
                  Subir factura
                </Button>
              </>
            ) : null}
          </div>
        </li>
      ))}
      </ul>
    </>
  );
}
