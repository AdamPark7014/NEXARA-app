"use client";

import { useRef, useState } from "react";
import UploadFileOutlinedIcon from "@mui/icons-material/UploadFileOutlined";
import { Button } from "@/components/base";
import Modal from "@/components/ui/Modal";
import InlineAlert from "@/components/ui/InlineAlert";
import DataTable, { Money, Tag, type Column } from "@/components/ui/DataTable";
import { toast } from "@/components/Toast";
import { apiRequest, parseResponseJson } from "@/lib/api-base";

type Movimiento = {
  date: string;
  amount: number;
  isDebit: boolean;
  description: string;
  reference?: string | null;
  yaEstaba: boolean;
  _i?: number;
};

type VistaPrevia = {
  total: number;
  nuevos: number;
  duplicados: number;
  abonos: number;
  cargos: number;
  saldoArchivo: number | null;
  saldoPlataforma: number;
  diferencia: number | null;
  movimientos: Movimiento[];
};

async function enviar<T>(token: string, cuentaId: number, archivo: File, soloVer: boolean): Promise<T> {
  const form = new FormData();
  form.append("archivo", archivo, archivo.name);
  const res = await apiRequest(`accounting/banking/accounts/${cuentaId}/estado-cuenta${soloVer ? "?soloVer=1" : ""}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const cuerpo = await parseResponseJson<T & { message?: string | string[] }>(res).catch(() => null);
  if (!res.ok) {
    const m = Array.isArray(cuerpo?.message) ? cuerpo?.message[0] : cuerpo?.message;
    throw new Error(m || `HTTP ${res.status}`);
  }
  return cuerpo as T;
}

const columnas: Column<Movimiento>[] = [
  { key: "date", label: "Fecha", render: (m) => m.date.slice(0, 10) },
  { key: "description", label: "Concepto", render: (m) => m.description },
  { key: "reference", label: "Referencia", render: (m) => m.reference || "—" },
  { key: "amount", label: "Importe", numeric: true, render: (m) => <Money value={m.isDebit ? -Math.abs(m.amount) : Math.abs(m.amount)} /> },
  { key: "estado", label: "", render: (m) => (m.yaEstaba ? <Tag variant="neutral">Ya estaba</Tag> : <Tag variant="positive">Nuevo</Tag>) },
];

/**
 * «Subir estado de cuenta» (FIN-04): CSV, OFX o Excel como se baja de la banca en línea. Primero una
 * vista previa con lo nuevo, lo que ya estaba y el saldo del archivo contra el de la plataforma;
 * luego se guarda solo lo nuevo. La API decide qué es repetido.
 */
export default function SubirEstadoCuenta({
  token,
  cuentaId,
  cuentaNombre,
  onImportado,
}: {
  token: string;
  cuentaId: number;
  cuentaNombre: string;
  onImportado: () => void;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [vista, setVista] = useState<VistaPrevia | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  function cerrar() {
    if (ocupado) return;
    setArchivo(null);
    setVista(null);
    setError(null);
    if (entrada.current) entrada.current.value = "";
  }

  async function elegir(lista: FileList | null) {
    const f = lista?.[0];
    if (!f) return;
    setArchivo(f);
    setVista(null);
    setError(null);
    setOcupado(true);
    try {
      const v = await enviar<VistaPrevia>(token, cuentaId, f, true);
      setVista({ ...v, movimientos: v.movimientos.map((m, i) => ({ ...m, _i: i })) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo leer el archivo.");
    } finally {
      setOcupado(false);
    }
  }

  async function guardar() {
    if (!archivo || ocupado) return;
    setOcupado(true);
    try {
      const r = await enviar<{ count: number; duplicados: number }>(token, cuentaId, archivo, false);
      toast.success(
        `${r.count} movimiento${r.count === 1 ? "" : "s"} nuevo${r.count === 1 ? "" : "s"}` +
          (r.duplicados ? ` · ${r.duplicados} ya estaba${r.duplicados === 1 ? "" : "n"}` : ""),
      );
      setOcupado(false);
      cerrar();
      onImportado();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
      setOcupado(false);
    }
  }

  return (
    <>
      <input
        ref={entrada}
        type="file"
        accept=".csv,.ofx,.qfx,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        hidden
        onChange={(e) => void elegir(e.target.files)}
      />
      <Button size="sm" variant="secondary" iconStart={<UploadFileOutlinedIcon />} onClick={() => entrada.current?.click()} disabled={ocupado}>
        Subir estado de cuenta
      </Button>
      <Modal
        open={Boolean(archivo)}
        onClose={cerrar}
        size="xl"
        title={`Estado de cuenta · ${cuentaNombre}`}
        description={archivo?.name}
        footer={
          <>
            <Button variant="ghost" onClick={cerrar} disabled={ocupado}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={() => void guardar()} disabled={ocupado || !vista || vista.nuevos === 0}>
              {ocupado && vista ? "Guardando…" : vista ? `Guardar ${vista.nuevos} nuevo${vista.nuevos === 1 ? "" : "s"}` : "Leyendo…"}
            </Button>
          </>
        }
      >
        {error && <InlineAlert variant="danger" message={error} />}
        {!vista && !error && <p>Leyendo el archivo…</p>}
        {vista && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <p style={{ margin: 0 }}>
              {vista.total} movimientos leídos: <strong>{vista.nuevos} nuevos</strong>
              {vista.duplicados ? ` y ${vista.duplicados} que ya estaban (no se repiten)` : ""}. Entran{" "}
              <Money value={vista.abonos} /> en abonos y salen <Money value={vista.cargos} /> en cargos.
            </p>
            {vista.saldoArchivo != null && (
              <InlineAlert
                variant={vista.diferencia === 0 ? "success" : "warning"}
                message={
                  vista.diferencia === 0
                    ? "El saldo final del archivo cuadra con el de la plataforma."
                    : `Saldo final del banco: ${vista.saldoArchivo.toLocaleString("es-MX", { style: "currency", currency: "MXN" })}. En la plataforma: ${vista.saldoPlataforma.toLocaleString("es-MX", { style: "currency", currency: "MXN" })}. Diferencia: ${(vista.diferencia ?? 0).toLocaleString("es-MX", { style: "currency", currency: "MXN" })}.`
                }
              />
            )}
            <DataTable
              columns={columnas}
              rows={vista.movimientos}
              rowKey={(m) => m._i ?? 0}
              ariaLabel="Movimientos del estado de cuenta"
              density="compact"
              maxHeight={420}
              pageSize={false}
            />
          </div>
        )}
      </Modal>
    </>
  );
}
