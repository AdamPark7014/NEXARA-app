"use client";

import { useRef, useState, type FormEvent } from "react";
import LocalShippingOutlinedIcon from "@mui/icons-material/LocalShippingOutlined";
import { Alert, Button, Card, CardHead, DataTable, EmptyState, Field, Input, Select, StatusBadge, Textarea, type Column } from "@/components/base";
import Corregir from "@/components/correcciones/Corregir";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import Modal from "@/components/ui/Modal";
import { toast } from "@/components/Toast";
import { formatApiError } from "@/lib/erp-api";
import { cantidadLegible } from "@/lib/empaque";
import {
  capturaInicial,
  cuerpoDeRecepcion,
  loQueFaltara,
  problemaAlRecibir,
  recibirOrden,
  type OrdenPorRecibir,
  type PorRecibir,
  type RecepcionReciente,
} from "@/lib/por-recibir-api";
import DetalleCajon from "@/components/ui/DetalleCajon";
import s from "./PorRecibirPanel.module.css";

// Una fecha sin hora se lee al mediodía: a medianoche UTC en México sería el día anterior.
const dia = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("es-MX", { day: "numeric", month: "short" });

/** «Por recibir» de Almacén: lo que ya se compró y viene en camino. */
export default function PorRecibirPanel({ token, datos, onCambio }: { token: string; datos: PorRecibir; onCambio: () => Promise<void> | void }) {
  const [orden, setOrden] = useState<OrdenPorRecibir | null>(null);
  const [vista, setVista] = useState<OrdenPorRecibir | null>(null);
  const [recibida, setRecibida] = useState<RecepcionReciente | null>(null);

  const columnas: Column<OrdenPorRecibir>[] = [
    {
      key: "folio",
      label: "Orden",
      width: 220,
      render: (o) => (
        <div className={s.doble}>
          <strong>{o.folio}</strong>
          <span className={s.tenue}>{o.proveedor ?? "Sin proveedor"}</span>
        </div>
      ),
    },
    {
      key: "partidas",
      label: "Falta por llegar",
      render: (o) => (
        <div className={s.doble}>
          {o.partidas.map((p) => (
            <span key={p.id}>
              {cantidadLegible(p.falta)} × {p.descripcion}
            </span>
          ))}
        </div>
      ),
    },
    {
      key: "esperada",
      label: "Se espera",
      width: 170,
      render: (o) => (
        <div className={s.doble}>
          {o.esperada ? o.atrasada ? <StatusBadge size="sm" tone="warning" label={`Atrasada, ${dia(o.esperada)}`} /> : <span>{dia(o.esperada)}</span> : <span className={s.tenue}>Sin fecha</span>}
          {o.enParte ? <span className={s.tenue}>Ya llegó una parte</span> : null}
        </div>
      ),
    },
    {
      key: "acciones",
      label: "",
      width: 120,
      render: (o) => (
        <Button size="sm" variant="secondary" onClick={() => setOrden(o)}>
          Recibir
        </Button>
      ),
    },
  ];

  const columnasRecibidas: Column<RecepcionReciente>[] = [
    {
      key: "folio",
      label: "Recepción",
      width: 220,
      render: (r) => (
        <div className={s.doble}>
          <strong>{r.folio}</strong>
          <span className={s.tenue}>{[r.orden, r.proveedor].filter(Boolean).join(" · ")}</span>
        </div>
      ),
    },
    {
      key: "articulos",
      label: "Qué llegó",
      render: (r) => (
        <div className={s.doble}>
          {r.articulos.map((a, i) => (
            <span key={i}>
              {cantidadLegible(a.cantidad)} × {a.descripcion}
            </span>
          ))}
        </div>
      ),
    },
    {
      key: "dia",
      label: "Se recibió",
      width: 170,
      render: (r) => (
        <div className={s.doble}>
          <span>{dia(r.dia)}</span>
          {r.quien ? <span className={s.tenue}>{r.quien}</span> : null}
        </div>
      ),
    },
    {
      key: "acciones",
      label: "",
      width: 120,
      render: (r) => <Corregir modulo="recepcion" registro={r.id} alAbrir ariaLabel={`Corregir ${r.folio}`} onHecho={() => onCambio()} />,
    },
  ];

  return (
    <div className={s.bloques}>
      <Card>
        <CardHead title="Por recibir" subtitle="Órdenes de compra aprobadas que esperan mercancía." />
        {datos.ordenes.length ? (
          <DataTable columns={columnas} rows={datos.ordenes} rowKey={(o) => o.id} ariaLabel="Por recibir" onRowClick={setVista} />
        ) : (
          <EmptyState icon={<LocalShippingOutlinedIcon />} title="Nada por recibir" description="Cuando dirección apruebe una orden de compra, aparece aquí hasta que llegue completa." />
        )}
      </Card>
      {datos.recibidas?.length ? (
        <Card>
          <CardHead title="Recibido hace poco" subtitle="¿Se registró mal? Se deshace desde aquí." />
          <DataTable columns={columnasRecibidas} rows={datos.recibidas} rowKey={(r) => r.id} ariaLabel="Recibido hace poco" onRowClick={setRecibida} />
        </Card>
      ) : null}
      {vista ? (
        <DetalleCajon
          titulo={vista.folio}
          subtitulo={vista.proveedor ?? "Sin proveedor"}
          onCerrar={() => setVista(null)}
          datos={[
            ["Se espera", vista.esperada ? dia(vista.esperada) : "Sin fecha"],
            ["Aviso", vista.atrasada ? <StatusBadge key="a" size="sm" tone="warning" label="Atrasada" /> : null],
            ...vista.partidas.map(
              (p) =>
                [
                  p.descripcion,
                  `Faltan ${cantidadLegible(p.falta)} de ${cantidadLegible(p.pedido)}${p.unidad ? ` ${p.unidad}` : ""}`,
                ] as const,
            ),
          ]}
          acciones={
            <Button variant="primary" onClick={() => setOrden(vista)}>
              Recibir
            </Button>
          }
        />
      ) : null}
      {recibida ? (
        <DetalleCajon
          titulo={recibida.folio}
          subtitulo={recibida.proveedor ?? "Sin proveedor"}
          onCerrar={() => setRecibida(null)}
          datos={[
            ["Orden", recibida.orden],
            ["Se recibió", dia(recibida.dia)],
            ["Lo recibió", recibida.quien],
            [
              "Qué llegó",
              recibida.articulos.map((a, i) => (
                <div key={i}>
                  {cantidadLegible(a.cantidad)} × {a.descripcion}
                </div>
              )),
            ],
          ]}
        />
      ) : null}
      {orden ? (
        <RecibirDialog
          token={token}
          orden={orden}
          almacenes={datos.almacenes}
          onClose={() => setOrden(null)}
          onListo={async () => {
            setOrden(null);
            await onCambio();
          }}
        />
      ) : null}
    </div>
  );
}

function RecibirDialog({
  token,
  orden,
  almacenes,
  onClose,
  onListo,
}: {
  token: string;
  orden: OrdenPorRecibir;
  almacenes: PorRecibir["almacenes"];
  onClose: () => void;
  onListo: () => Promise<void>;
}) {
  const [inicial] = useState(() => capturaInicial(orden));
  const [captura, setCaptura] = useState(inicial);
  const [almacenId, setAlmacenId] = useState<number | null>(almacenes[0]?.id ?? null);
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [confirmar, setConfirmar] = useState<ConfirmState | null>(null);
  const enCurso = useRef(false);

  const mandar = async () => {
    if (enCurso.current) return;
    enCurso.current = true;
    setEnviando(true);
    try {
      const r = await recibirOrden(token, orden.id, cuerpoDeRecepcion(orden, captura, almacenId, nota));
      toast.success(`${orden.folio} recibida ${r.completa ? "completa" : "en parte"}. Recepción ${r.folio}.`);
      await onListo();
    } catch (e) {
      setError(formatApiError(e, "No se pudo registrar lo que llegó"));
    } finally {
      enCurso.current = false;
      setEnviando(false);
    }
  };

  const revisar = (e?: FormEvent) => {
    e?.preventDefault();
    const problema = problemaAlRecibir(orden, captura);
    if (problema) return setError(problema);
    setConfirmar({
      message: `${loQueFaltara(orden, captura)} Si te equivocas, la deshaces en «Recibido hace poco».`,
      title: "¿Registrar lo que llegó?",
      confirmLabel: "Registrar",
      danger: false,
      fn: mandar,
    });
  };

  return (
    <>
      <Modal
        open
        onClose={onClose}
        dirty={!enviando && (captura !== inicial || Boolean(nota.trim()))}
        title={`Recibir ${orden.folio}`}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancelar
            </Button>
            <Button variant="primary" loading={enviando} onClick={() => revisar()}>
              Registrar lo que llegó
            </Button>
          </>
        }
      >
        <form className={s.form} onSubmit={revisar} noValidate>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          {orden.partidas.map((p) => (
            <div key={p.id} className={s.renglon}>
              <div className={s.doble}>
                <strong>{p.descripcion}</strong>
                <span className={s.tenue}>
                  Faltan {cantidadLegible(p.falta)} de {cantidadLegible(p.pedido)}
                  {p.unidad ? ` ${p.unidad}` : ""}
                </span>
                {p.enCatalogo ? null : <span className={s.tenue}>No está en el catálogo: no suma existencias</span>}
              </div>
              <Input
                aria-label={`Cuánto llegó de ${p.descripcion}`}
                inputMode="decimal"
                maxLength={12}
                value={captura[p.id] ?? ""}
                onChange={(e) => {
                  setError(null);
                  setCaptura((c) => ({ ...c, [p.id]: e.target.value }));
                }}
              />
            </div>
          ))}
          {almacenes.length > 1 ? (
            <Field label="¿A qué almacén entra?">
              <Select value={String(almacenId ?? "")} onChange={(e) => setAlmacenId(Number(e.target.value) || null)}>
                {almacenes.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nombre}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field label="Nota" optional>
            <Textarea rows={2} maxLength={1000} value={nota} placeholder="Número de remisión, algo dañado…" onChange={(e) => setNota(e.target.value)} />
          </Field>
        </form>
      </Modal>
      <ConfirmDialog state={confirmar} onClose={() => setConfirmar(null)} />
    </>
  );
}
