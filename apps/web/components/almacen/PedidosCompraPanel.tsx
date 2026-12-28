"use client";

import { useRef, useState, type FormEvent } from "react";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import ShoppingCartOutlinedIcon from "@mui/icons-material/ShoppingCartOutlined";
import { Alert, Button, Card, CardHead, Checkbox, DataTable, EmptyState, Field, FieldGrid, Input, StatusBadge, Textarea, type Column } from "@/components/base";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import DetalleCajon from "@/components/ui/DetalleCajon";
import Modal from "@/components/ui/Modal";
import { toast } from "@/components/Toast";
import { formatApiError } from "@/lib/erp-api";
import { cantidadLegible } from "@/lib/empaque";
import { cancelarPedido, faltaEnPedido, formPedidoVacio, pedirCompra, type FormPedidoCompra, type PedidoCompra } from "@/lib/pedidos-compra-api";
import s from "./PedidosCompraPanel.module.css";

const TONO: Record<string, "warning" | "success" | "danger" | "neutral" | "info"> = {
  DRAFT: "warning",
  SUBMITTED: "warning",
  APPROVED: "success",
  ORDERED: "success",
  REJECTED: "danger",
  CANCELLED: "neutral",
};

function dia(iso: string | null): string {
  if (!iso) return "Sin fecha";
  // Una fecha sin hora se lee al mediodía: a medianoche UTC en México sería el día anterior.
  return new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
}

/** «Pedidos» de Almacén: lo que cada quien ha pedido comprar y en qué va. */
export default function PedidosCompraPanel({ token, pedidos, onCambio }: { token: string; pedidos: PedidoCompra[]; onCambio: () => Promise<void> | void }) {
  const [abierto, setAbierto] = useState(false);
  const [confirmar, setConfirmar] = useState<ConfirmState | null>(null);
  const [visto, setVisto] = useState<PedidoCompra | null>(null);

  const retirar = (p: PedidoCompra) =>
    setConfirmar({
      message: `¿Cancelar «${p.titulo}»? Ya nadie lo va a aprobar ni a comprar.`,
      confirmLabel: "Cancelar pedido",
      fn: async () => {
        try {
          await cancelarPedido(token, p.id);
          toast.success("Pedido cancelado");
        } catch (e) {
          toast.error(formatApiError(e, "No se pudo cancelar el pedido"));
        }
        await onCambio();
      },
    });

  const columnas: Column<PedidoCompra>[] = [
    {
      key: "titulo",
      label: "Para qué",
      width: 260,
      render: (p) => (
        <div className={s.doble}>
          <strong className={s.fuerte}>{p.titulo}</strong>
          <span className={s.tenue}>
            {p.folio} · {dia(p.pedidoAt)}
          </span>
        </div>
      ),
    },
    {
      key: "materiales",
      label: "Material",
      render: (p) => (
        <ul className={s.materiales}>
          {p.materiales.map((m) => (
            <li key={m.id}>
              {cantidadLegible(m.cantidad)} × {m.descripcion}
            </li>
          ))}
        </ul>
      ),
    },
    { key: "paraCuando", label: "Para cuándo", width: 120, render: (p) => (p.urgente ? <strong className={s.urgente}>{p.paraCuando ? `Urgente, ${dia(p.paraCuando)}` : "Urgente"}</strong> : dia(p.paraCuando)) },
    {
      key: "estado",
      label: "En qué va",
      width: 220,
      render: (p) => (
        <div className={s.doble}>
          <StatusBadge size="sm" tone={TONO[p.estado] ?? "neutral"} label={p.estadoTexto} />
          {p.motivoRechazo ? <span className={s.tenue}>{p.motivoRechazo}</span> : p.decidio ? <span className={s.tenue}>{p.decidio}</span> : null}
        </div>
      ),
    },
    {
      key: "acciones",
      label: "",
      width: 110,
      render: (p) =>
        p.puedeCancelar ? (
          <Button size="sm" variant="ghost" onClick={() => retirar(p)}>
            Cancelar
          </Button>
        ) : null,
    },
  ];

  const boton = (
    <Button variant="primary" iconStart={<AddRoundedIcon />} onClick={() => setAbierto(true)}>
      Pedir compra
    </Button>
  );

  return (
    <>
      <Card>
        <CardHead title="Mis pedidos de compra" subtitle="Dirección los aprueba. Te avisamos cuando los decidan." actions={pedidos.length ? boton : undefined} />
        {pedidos.length ? (
          <DataTable columns={columnas} rows={pedidos} rowKey={(p) => p.id} ariaLabel="Mis pedidos de compra" onRowClick={setVisto} />
        ) : (
          <EmptyState icon={<ShoppingCartOutlinedIcon />} title="Aún no pides nada" description="Pide el material que falta y sigue aquí si ya lo aprobaron." action={boton} />
        )}
      </Card>
      {abierto ? (
        <PedirCompraDialog
          token={token}
          onClose={() => setAbierto(false)}
          onListo={async () => {
            setAbierto(false);
            await onCambio();
          }}
        />
      ) : null}
      {visto ? (
        <DetalleCajon
          titulo={visto.titulo}
          subtitulo={visto.folio}
          onCerrar={() => setVisto(null)}
          datos={[
            ["En qué va", <StatusBadge key="e" size="sm" tone={TONO[visto.estado] ?? "neutral"} label={visto.estadoTexto} />],
            ["Lo pediste", dia(visto.pedidoAt)],
            ["Para cuándo", dia(visto.paraCuando)],
            ["Urgente", visto.urgente ? "Sí" : null],
            ["Lo decidió", visto.decidio],
            ["El día", visto.decididoAt ? dia(visto.decididoAt) : null],
            ["Motivo", visto.motivoRechazo],
            ["Detalle", visto.detalle],
            [
              "Material",
              <ul key="m" className={s.materiales}>
                {visto.materiales.map((m) => (
                  <li key={m.id}>
                    {cantidadLegible(m.cantidad)} × {m.descripcion}
                    {m.notas ? <span className={s.tenue}> {m.notas}</span> : null}
                  </li>
                ))}
              </ul>,
            ],
          ]}
          acciones={
            visto.puedeCancelar ? (
              <Button variant="ghost" onClick={() => retirar(visto)}>
                Cancelar pedido
              </Button>
            ) : undefined
          }
        />
      ) : null}
      <ConfirmDialog state={confirmar} onClose={() => setConfirmar(null)} />
    </>
  );
}

export function PedirCompraDialog({
  token,
  inicial,
  onClose,
  onListo,
}: {
  token: string;
  /** Ya lleno con lo que falta (el Resumen de Almacén); solo queda revisar cantidades. */
  inicial?: FormPedidoCompra;
  onClose: () => void;
  onListo: () => Promise<void>;
}) {
  const [deArranque] = useState<FormPedidoCompra>(() => inicial ?? formPedidoVacio());
  const [form, setForm] = useState<FormPedidoCompra>(deArranque);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const enCurso = useRef(false);
  const siguiente = useRef(Math.max(...deArranque.renglones.map((r) => r.clave)) + 1);
  const poner = (cambio: Partial<FormPedidoCompra>) => {
    setError(null);
    setForm((f) => ({ ...f, ...cambio }));
  };
  const ponerRenglon = (clave: number, cambio: { material?: string; cantidad?: string }) =>
    poner({ renglones: form.renglones.map((r) => (r.clave === clave ? { ...r, ...cambio } : r)) });
  const sucio = form !== deArranque && Boolean(form.para.trim() || form.detalle.trim() || form.renglones.some((r) => r.material.trim()));

  const mandar = async (e?: FormEvent) => {
    e?.preventDefault();
    const falta = faltaEnPedido(form);
    if (falta) return setError(falta);
    if (enCurso.current) return;
    enCurso.current = true;
    setEnviando(true);
    try {
      const p = await pedirCompra(token, form);
      toast.success(`${p.folio} pedido. Te avisamos cuando lo decidan.`);
      await onListo();
    } catch (err) {
      setError(formatApiError(err, "No se pudo mandar el pedido"));
    } finally {
      enCurso.current = false;
      setEnviando(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      dirty={sucio && !enviando}
      title="Pedir compra"
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" loading={enviando} onClick={() => void mandar()}>
            Mandar pedido
          </Button>
        </>
      }
    >
      <form className={s.form} onSubmit={(e) => void mandar(e)} noValidate>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <Field label="¿Para qué es?" required>
          <Input value={form.para} maxLength={200} placeholder="Instalación de cámaras IPADE, reponer almacén…" onChange={(e) => poner({ para: e.target.value })} autoFocus />
        </Field>
        <fieldset className={s.renglones}>
          <legend className={s.leyenda}>Material</legend>
          {form.renglones.map((r, i) => (
            <div key={r.clave} className={s.renglon}>
              <Input aria-label={`Cantidad del material ${i + 1}`} inputMode="decimal" value={r.cantidad} onChange={(e) => ponerRenglon(r.clave, { cantidad: e.target.value })} />
              <Input aria-label={`Material ${i + 1}`} maxLength={300} value={r.material} placeholder="Bobina UTP cat 6" onChange={(e) => ponerRenglon(r.clave, { material: e.target.value })} />
              {form.renglones.length > 1 ? (
                <Button variant="ghost" aria-label={`Quitar material ${i + 1}`} iconStart={<CloseRoundedIcon />} onClick={() => poner({ renglones: form.renglones.filter((x) => x.clave !== r.clave) })} />
              ) : null}
            </div>
          ))}
          {form.renglones.length < 50 ? (
            <Button
              variant="ghost"
              size="sm"
              iconStart={<AddRoundedIcon />}
              onClick={() => poner({ renglones: [...form.renglones, { clave: siguiente.current++, material: "", cantidad: "1" }] })}
            >
              Otro material
            </Button>
          ) : null}
        </fieldset>
        <FieldGrid columns={2}>
          <Field label="¿Para cuándo?" optional>
            <Input type="date" value={form.paraCuando} onChange={(e) => poner({ paraCuando: e.target.value })} />
          </Field>
          <div className={s.casilla}>
            <Checkbox label="Es urgente" checked={form.urgente} onChange={(e) => poner({ urgente: e.target.checked })} />
          </div>
        </FieldGrid>
        <Field label="Algo más que deban saber" optional>
          <Textarea rows={2} maxLength={1000} value={form.detalle} onChange={(e) => poner({ detalle: e.target.value })} />
        </Field>
      </form>
    </Modal>
  );
}
