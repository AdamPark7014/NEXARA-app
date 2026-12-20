"use client";

/**
 * Un recibo de nómina (Adam, 20-12-2026): folio, estado y total; el PDF dentro de la pantalla; la firma de
 * conformidad si le toca firmar a quien mira; y los correos del recibo, cada uno con su estado y abierto tal como
 * salió. Dirección (Christian) además reenvía y anula con motivo. Todo lo decide el API: aquí solo se muestra lo que
 * `puedeFirmar`, `puedeReenviar` y `puedeAnular` dicen.
 */

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import { Alert, AsideCard, Button, RecordPage, RecordSection, SkeletonRows } from "@/components/base";
import { toast } from "@/components/Toast";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import { useUser } from "@/components/UserContext";
import CorreosRecibo from "@/components/recibos/CorreosRecibo";
import FirmaDeConformidad from "@/components/recibos/FirmaDeConformidad";
import ReciboPdf from "@/components/recibos/ReciboPdf";
import s from "@/components/recibos/recibos.module.css";
import { formatApiError } from "@/lib/erp-api";
import { formatoMonedaMx } from "@/lib/nomina-pago-api";
import {
  ETIQUETA_RECIBO,
  RECIBOS_PATH,
  TONO_RECIBO,
  anularRecibo,
  fechaHora,
  nombreEmpresaActiva,
  periodoLargo,
  reenviarRecibo,
  verRecibo,
  type ReciboNomina,
} from "@/lib/recibos-nomina";
import { avisarCambioDeRecibos } from "@/lib/use-recibos-pendientes";

export default function ReciboNominaPage() {
  const { user } = useUser();
  const token = user?.token ?? "";
  const params = useParams<{ id: string }>();
  const id = Number(params?.id);

  const [recibo, setRecibo] = useState<ReciboNomina | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [empresa, setEmpresa] = useState("NEXARA");
  const [confirmar, setConfirmar] = useState<ConfirmState | null>(null);
  const [pedir, setPedir] = useState<PedirTextoEstado | null>(null);

  const cargar = useCallback(async () => {
    if (!token) return;
    if (!Number.isInteger(id) || id <= 0) {
      setError("Ese recibo no existe.");
      return;
    }
    setError(null);
    try {
      setRecibo(await verRecibo(token, id));
    } catch (e) {
      setError(formatApiError(e, "No se pudo abrir el recibo."));
    }
  }, [token, id]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // El API ya manda el texto de conformidad (y la empresa); solo un API anterior obliga a preguntar el nombre.
  const debeFirmar = Boolean(recibo?.puedeFirmar);
  const faltaEmpresa = debeFirmar && !recibo?.conformidad?.trim() && !recibo?.empresa?.trim();
  useEffect(() => {
    if (!faltaEmpresa || !token) return;
    let vivo = true;
    void nombreEmpresaActiva(token).then((n) => {
      if (vivo) setEmpresa(n);
    });
    return () => {
      vivo = false;
    };
  }, [faltaEmpresa, token]);

  const volverALista = [{ label: "Inicio", href: "/erp/inicio" }, { label: "Mis recibos de nómina", href: RECIBOS_PATH }];

  if (error && !recibo) {
    return (
      <div className={s.paginaAngosta}>
        <Alert
          tone="danger"
          role="alert"
          title="No se pudo abrir el recibo"
          action={
            <Button size="sm" onClick={() => void cargar()}>
              Reintentar
            </Button>
          }
        >
          {error}
        </Alert>
      </div>
    );
  }
  if (!recibo) {
    return (
      <div className={s.paginaAngosta}>
        <SkeletonRows rows={6} label="Abriendo el recibo" />
      </div>
    );
  }

  const r = recibo;
  const periodo = periodoLargo(r.semana, r.fin);
  const esMio = r.userId === user?.id;

  const reenviar = () =>
    setConfirmar({
      title: "Reenviar el recibo",
      message: `¿Reenviar el correo del recibo ${r.folio}${esMio ? "" : ` de ${r.nombre}`}? Se manda otra vez con el PDF adjunto.`,
      detalle: "Si los correos de recibos están en modo prueba, llega al buzón de pruebas y no a la persona.",
      confirmLabel: "Reenviar correo",
      danger: false,
      fn: async () => {
        try {
          setRecibo(await reenviarRecibo(token, r.id));
          toast.success("Correo reenviado");
        } catch (e) {
          toast.error(formatApiError(e, "No se pudo reenviar el correo."));
        }
      },
    });

  const anular = () =>
    setPedir({
      titulo: `Anular el recibo ${r.folio}`,
      descripcion: "El recibo queda como «Anulado», ya no se puede firmar y no se borra. Después puedes emitir uno nuevo.",
      etiqueta: "Motivo de la anulación",
      placeholder: "Por ejemplo: el importe estaba mal",
      confirmar: "Anular recibo",
      minimo: 5,
      peligro: true,
      fn: async (motivo) => {
        setRecibo(await anularRecibo(token, r.id, motivo));
        avisarCambioDeRecibos();
        toast.success("Recibo anulado");
      },
    });

  const irAFirmar = () => {
    const caja = document.getElementById("firmar");
    caja?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className={s.pagina}>
      <RecordPage
        breadcrumbs={[...volverALista, { label: r.folio }]}
        icon={<ReceiptLongOutlinedIcon fontSize="inherit" />}
        code={r.folio}
        statusLabel={ETIQUETA_RECIBO[r.estado]}
        statusTone={TONO_RECIBO[r.estado]}
        title={`Recibo de nómina · ${formatoMonedaMx(r.total)}`}
        person={{ name: r.nombre, role: r.puesto ?? undefined }}
        meta={[{ label: `Semana del ${periodo}` }]}
        primaryAction={
          r.puedeFirmar ? (
            <Button variant="primary" onClick={irAFirmar}>
              Firmar de conformidad
            </Button>
          ) : undefined
        }
        secondaryActions={
          r.puedeReenviar ? (
            <Button onClick={reenviar}>Reenviar correo</Button>
          ) : undefined
        }
        tertiaryActions={
          r.puedeAnular ? (
            <Button variant="danger-ghost" onClick={anular}>
              Anular
            </Button>
          ) : undefined
        }
        factsTitle="Datos del recibo"
        facts={[
          { label: "Total pagado", value: formatoMonedaMx(r.total), hint: r.totalLetra },
          { label: "Semana", value: periodo },
          { label: "Emitido", value: fechaHora(r.emitidoAt), hint: `Por ${r.emitidoPor}` },
          ...(r.firmadoAt ? [{ label: "Firmado", value: fechaHora(r.firmadoAt) }] : []),
          { label: "Huella", value: <span className={s.huella}>{r.huella}</span>, hint: "Identifica este recibo; no cambia si no cambia el documento." },
        ]}
        aside={
          r.estado === "ANULADO" ? (
            <AsideCard title="Recibo anulado">
              <div className={s.anulado}>
                <span>{r.motivoAnulacion || "Sin motivo registrado."}</span>
                {r.anuladoAt ? <span className={s.filaMeta}>{fechaHora(r.anuladoAt)}</span> : null}
              </div>
            </AsideCard>
          ) : r.estado === "FIRMADO" ? (
            <AsideCard title="Firmado de conformidad">
              <div className={s.constancia}>
                <span>El PDF lleva las dos firmas y la constancia: fecha y hora, equipo y huella.</span>
                {esMio ? <span>Te mandamos una copia por correo.</span> : null}
              </div>
            </AsideCard>
          ) : null
        }
      >
        <RecordSection title="Recibo" subtitle={`Semana del ${periodo}`}>
          <ReciboPdf reciboId={r.id} folio={r.folio} token={token} version={`${r.estado}:${r.firmadoAt ?? ""}:${r.anuladoAt ?? ""}`} />
        </RecordSection>

        {r.puedeFirmar ? (
          <RecordSection>
            <FirmaDeConformidad
              recibo={r}
              empresa={empresa}
              token={token}
              onFirmado={(firmado) => {
                setRecibo(firmado);
                avisarCambioDeRecibos();
                toast.success({ title: "Recibo firmado", message: "Te mandamos el recibo firmado por correo." });
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              onConflicto={() => {
                void cargar();
                avisarCambioDeRecibos();
              }}
            />
          </RecordSection>
        ) : null}

        <RecordSection title="Correos" subtitle="Cada correo del recibo, con su estado y tal como salió.">
          <CorreosRecibo reciboId={r.id} correos={r.correos} token={token} />
        </RecordSection>
      </RecordPage>

      <ConfirmDialog state={confirmar} onClose={() => setConfirmar(null)} />
      <PedirTexto estado={pedir} onCerrar={() => setPedir(null)} />
    </div>
  );
}
