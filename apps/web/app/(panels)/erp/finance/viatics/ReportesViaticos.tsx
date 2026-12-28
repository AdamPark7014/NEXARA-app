"use client";

import { useCallback, useEffect, useState } from "react";
import CheckCircleOutlineRoundedIcon from "@mui/icons-material/CheckCircleOutlineRounded";
import HourglassEmptyRoundedIcon from "@mui/icons-material/HourglassEmptyRounded";
import InsightsOutlinedIcon from "@mui/icons-material/InsightsOutlined";
import PaymentsOutlinedIcon from "@mui/icons-material/PaymentsOutlined";
import PendingActionsOutlinedIcon from "@mui/icons-material/PendingActionsOutlined";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import RequestQuoteOutlinedIcon from "@mui/icons-material/RequestQuoteOutlined";
import { Alert, Button, DateInput, LinkButton, ListCard, ModuleToolbar, Stat, StatRow, type ModuleEmpty } from "@/components/base";
import ReporteViaticos from "@/components/finance/ReporteViaticos";
import { toast } from "@/components/Toast";
import { Money } from "@/components/ui/DataTable";
import ListExportActions from "@/components/ui/ListExportActions";
import { formatApiError } from "@/lib/erp-api";
import { downloadViaticsReportPdf } from "@/lib/viatics-api";
import { BreakdownTable, type AnalyticsBucket } from "./_parts";
import { pedir } from "./tipos";
import type { PasoId } from "@/lib/viaticos-pasos";
import s from "./viatics.module.css";

type Analisis = {
  totals: { count: number; pendientes: number; totalSolicitado: number; totalAprobado: number; totalPagado: number };
  byProject: AnalyticsBucket[];
  byPerson: AnalyticsBucket[];
  byCategory: AnalyticsBucket[];
};

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Reportes: lo pedido contra lo comprobado por mes y persona (quien administra) y en qué se va el dinero del periodo. */
export default function ReportesViaticos({ token, conComprobado, onVerPaso }: { token: string; conComprobado: boolean; onVerPaso?: (paso: PasoId) => void }) {
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [datos, setDatos] = useState<Analisis | null>(null);
  const [cargando, setCargando] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const [pdf, setPdf] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    setFalla(null);
    try {
      const qs = new URLSearchParams();
      if (desde) qs.set("from", desde);
      if (hasta) qs.set("to", hasta);
      setDatos((await pedir(`viatics/analytics?${qs}`, token)) as Analisis);
    } catch (e) {
      setFalla(formatApiError(e, "No se pudo calcular el resumen del periodo"));
    } finally {
      setCargando(false);
    }
  }, [token, desde, hasta]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const bajarPdf = async () => {
    if (pdf) return;
    setPdf(true);
    try {
      await downloadViaticsReportPdf(token, { from: desde || undefined, to: hasta || undefined });
      toast.success("PDF generado");
    } catch (e) {
      setFalla(formatApiError(e, "No se pudo generar el PDF"));
    } finally {
      setPdf(false);
    }
  };

  const t = datos?.totals;
  const vacio: ModuleEmpty | null =
    cargando && !datos
      ? { icon: <HourglassEmptyRoundedIcon />, title: "Calculando el resumen del periodo…", tone: "neutral" }
      : t && t.count === 0
        ? { icon: <InsightsOutlinedIcon />, title: "En el periodo elegido no hay ningún viático registrado.", tone: "neutral" }
        : null;

  return (
    <div className={s.reportes}>
      {conComprobado ? <ReporteViaticos token={token} /> : null}
      {falla ? (
        <Alert tone="danger" role="alert" onDismiss={() => setFalla(null)} action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
          {falla}
        </Alert>
      ) : null}
      {t && t.count > 0 ? (
        <StatRow variant="strip" ariaLabel="Resumen del periodo">
          <Stat label="Registros" value={t.count} hint="en el periodo" icon={<ReceiptLongOutlinedIcon />} iconTone="neutral" />
          <Stat label="Por aprobar" value={t.pendientes} onClick={t.pendientes > 0 && onVerPaso ? () => onVerPaso("autorizar") : undefined} hint={plural(t.pendientes, "solicitud esperando", "solicitudes esperando")} tone={t.pendientes > 0 ? "warning" : "default"} icon={<PendingActionsOutlinedIcon />} iconTone="neutral" />
          <Stat label="Solicitado" value={<Money value={t.totalSolicitado} />} hint="pedido en el periodo" icon={<RequestQuoteOutlinedIcon />} iconTone="neutral" />
          <Stat label="Aprobado" value={<Money value={t.totalAprobado} />} hint="sin depositar aún" icon={<CheckCircleOutlineRoundedIcon />} iconTone="neutral" />
          <Stat label="Depositado" value={<Money value={t.totalPagado} />} hint="en el periodo" icon={<PaymentsOutlinedIcon />} iconTone="neutral" />
        </StatRow>
      ) : null}
      <ListCard
        listLabel="En qué se va el dinero"
        toolbar={
          <ModuleToolbar end={<ListExportActions onPdf={() => void bajarPdf()} pdfBusy={pdf} />}>
            <label className={s.fecha}>
              <span>Desde</span>
              <DateInput controlSize="sm" className={s.fechaInput} value={desde} onChange={(e) => setDesde(e.target.value)} aria-label="Desde" />
            </label>
            <label className={s.fecha}>
              <span>Hasta</span>
              <DateInput controlSize="sm" className={s.fechaInput} value={hasta} onChange={(e) => setHasta(e.target.value)} aria-label="Hasta" />
            </label>
            {desde || hasta ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setDesde("");
                  setHasta("");
                }}
              >
                Todo el historial
              </Button>
            ) : null}
          </ModuleToolbar>
        }
        empty={Boolean(vacio)}
        emptyState={vacio ?? undefined}
      >
        {datos && t && t.count > 0 ? (
          <div className={s.desgloses}>
            <BreakdownTable title="Por proyecto" rows={datos.byProject} />
            <BreakdownTable title="Por persona" rows={datos.byPerson} />
            <BreakdownTable title="Por rubro" rows={datos.byCategory} />
          </div>
        ) : null}
      </ListCard>
    </div>
  );
}
