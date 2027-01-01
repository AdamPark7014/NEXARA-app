"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AccountBalanceWalletOutlinedIcon from "@mui/icons-material/AccountBalanceWalletOutlined";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import CloudOffOutlinedIcon from "@mui/icons-material/CloudOffOutlined";
import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import FilterAltOffOutlinedIcon from "@mui/icons-material/FilterAltOffOutlined";
import PaymentsOutlinedIcon from "@mui/icons-material/PaymentsOutlined";
import PendingActionsOutlinedIcon from "@mui/icons-material/PendingActionsOutlined";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import { useUrlQuery } from "@/components/finance/useUrlQuery";
import { todayStamp } from "@/components/finance/download";
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  DataTable,
  DateInput,
  Field,
  FieldGrid,
  Input,
  LinkButton,
  ListCard,
  ModuleToolbar,
  SearchInput,
  Select,
  Stat,
  StatRow,
  type Column,
  type ModuleEmpty,
} from "@/components/base";
import { Money } from "@/components/ui/DataTable";
import { FinanceModuleShell } from "@/components/finance/FinanceModuleShell";
import { exportToExcel } from "@/lib/export-excel";
import { useUser } from "@/components/UserContext";
import { deshacerPago } from "@/lib/contabilidad-hoy";
import { getErpFinanceSectionConfig } from "@/lib/section-views";
import { buildApiUrl } from "@/lib/api-base";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import AvisoDeApoyo from "@/components/ui/AvisoDeApoyo";
import Modal from "@/components/ui/Modal";
import { toast } from "@/components/Toast";
import FinanceModuleRail from "@/components/erp/FinanceModuleRail";
import { formatApiError } from "@/lib/erp-api";
import { useListaDeApoyo } from "@/lib/lista-de-apoyo";
import { vaciaSinPermiso } from "@/lib/sin-permiso";
import {
  COMMERCIAL_LABEL,
  CopyableRef,
  Dot,
  estadoComercial,
  pasaFiltro,
  fiscalState,
  FootNote,
  NoticeStack,
  type Notice,
} from "./_parts";
import { textoDeTimbrado, useConexionTimbrado } from "./_entrega";
import { ConceptosEditor, conceptoNuevo, conceptosDe, problemaDeConceptos, type Concepto } from "./_conceptos";
import s from "./invoicing.module.css";
import { aFechaLocal, formatoFechaLocal } from "@/lib/fecha-calendario";
import { importeEn } from "@/lib/contabilidad-hoy";


interface InvoiceRow {
  id: number;
  invoiceNumber: string;
  type: "INCOME" | "EXPENSE" | string;
  status: "DRAFT" | "SENT" | "PARTIALLY_PAID" | "PAID" | "OVERDUE" | "CANCELLED" | string;
  issueDate: string;
  totalAmount: number | string;
  currency?: string | null;
  paidAmount?: number | string;
  cfdiUuid?: string | null;
  satPaymentMethod?: string | null;
  isCancelled?: boolean;
  cancelRequestedAt?: string | null;
  faltaParaTimbrar?: string[] | null;
  esNotaCredito?: boolean;
  vencida?: boolean;
  receptorName?: string | null;
  emisorName?: string | null;
}

const RESUMEN_VACIO = { otrasMonedas: [] as Array<{ moneda: string; porCobrar: number }>, facturas: 0, facturado: 0, cobrado: 0, porCobrar: 0, porTimbrar: 0, canceladas: 0, vencidas: 0 };

/** Cliente con los datos de su constancia, que rellenan el receptor. */
type ClienteFiscal = {
  id: number;
  name: string;
  legalName?: string | null;
  taxId?: string | null;
  fiscalZipCode?: string | null;
  fiscalRegime?: string | null;
};

async function apiFetch(path: string, token: string, init: RequestInit = {}) {
  const res = await fetch(buildApiUrl(path), {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers as Record<string, string> ?? {}) },
  });
  if (!res.ok) throw new Error(await res.text().catch(() => `HTTP ${res.status}`));
  if (res.status === 204) return null;
  const t = await res.text();
  return t ? JSON.parse(t) : null;
}

function displayInvoiceType(type: string): "INCOME" | "EXPENSE" {
  return type === "ACCOUNTS_RECEIVABLE" || type === "INCOME" ? "INCOME" : "EXPENSE";
}

function apiTypeParam(filter: "" | "INCOME" | "EXPENSE"): string {
  if (filter === "INCOME") return "ACCOUNTS_RECEIVABLE";
  if (filter === "EXPENSE") return "ACCOUNTS_PAYABLE";
  return "";
}

/**
 * Tope del DTO de la API (`PaginationQueryDto`, `@Max(100)`).
 *
 * El selector de cliente pedía `limit=200`, así que la ruta contestaba 400 y
 * la lista llegaba vacía —no recortada—: el campo «Cliente» del alta se
 * escondía entero y nadie podía ligar la factura a su expediente.
 */
const POR_PAGINA = 100;

/** Techo de seguridad del recorrido. Si se alcanza, se dice en pantalla. */
const MAX_PAGINAS = 20;

/** Lo que quedó fuera del recorrido, para decirlo en vez de callarlo. */
type Parcial = { cargados: number; total: number };

/**
 * Trae un catálogo completo en páginas de 100.
 *
 * Un desplegable no admite «Cargar más»: o está el cliente o no está. Si se
 * recortara en silencio, el que quedara fuera sería inseleccionable y quien
 * factura no tendría forma de enterarse, así que se piden páginas sucesivas
 * hasta completar el `meta.total` que informa la propia API.
 */
async function fetchCatalogo<T>(
  ruta: string,
  token: string,
): Promise<{ filas: T[]; parcial: Parcial | null }> {
  const filas: T[] = [];
  let total = 0;
  for (let pagina = 1; pagina <= MAX_PAGINAS; pagina += 1) {
    const sep = ruta.includes("?") ? "&" : "?";
    const data = await apiFetch(`${ruta}${sep}limit=${POR_PAGINA}&page=${pagina}`, token);
    const lote: T[] = Array.isArray(data) ? data : (data?.data ?? []);
    filas.push(...lote);
    total = Array.isArray(data) ? filas.length : (data?.meta?.total ?? filas.length);
    if (lote.length < POR_PAGINA || filas.length >= total) {
      return { filas, parcial: null };
    }
  }
  return { filas, parcial: { cargados: filas.length, total } };
}

export default function InvoicingPage() {
  const router = useRouter();
  const { user } = useUser();
  const cfg = useMemo(() => getErpFinanceSectionConfig(user, "invoicing"), [user]);
  const token = user?.token ?? "";
  const searchParams = useUrlQuery();
  const highlightId = searchParams.get("highlight");
  const invoiceRef = searchParams.get("invoiceRef");

  const [items, setItems] = useState<InvoiceRow[]>([]);
  const [facturasParciales, setFacturasParciales] = useState<Parcial | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"" | "INCOME" | "EXPENSE">("");
  const [showForm, setShowForm] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<InvoiceRow | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [paymentTarget, setPaymentTarget] = useState<InvoiceRow | null>(null);
  const [paymentForm, setPaymentForm] = useState({ amount: "", paymentDate: todayStamp(), method: "SPEI", reference: "", notes: "", bankAccountId: "", stampComplement: true });
  const [paymentErr, setPaymentErr] = useState<string | null>(null);
  /**
   * Sin la cuenta de destino el pago queda colgando: el movimiento del banco
   * nunca encuentra con qué cruzarse y la conciliación lo deja pendiente para
   * siempre. Quien solo tiene permiso de facturar no ve bancos: en ese caso la
   * lista llega vacía y el campo no se pinta, en vez de reventar la pantalla.
   */
  const deCuentas = useListaDeApoyo<{ id: number; name: string; bankName: string; currency: string }>(
    token || null,
    () => vaciaSinPermiso(apiFetch("accounting/invoices/cuentas-de-cobro", token!)),
    "las cuentas de destino",
  );
  const bankAccounts = deCuentas.lista;
  /**
   * La contraparte de la factura. Cuentas por pagar y el expediente del
   * proveedor se agrupan por `Invoice.supplierId`, y cuentas por cobrar por
   * `clientId`: una factura capturada sin ligar no aparece en ninguno de los
   * dos, aunque el receptor esté bien escrito. Las listas se cargan aparte
   * porque viven en otros módulos; si el rol no los ve, llegan vacías y el
   * campo no estorba.
   */
  const deProveedores = useListaDeApoyo<{ id: number; name: string; rfc?: string | null }>(
    showForm ? token || null : null,
    () => vaciaSinPermiso(apiFetch("procurement/purchase-orders/suppliers", token!).then((d) => (Array.isArray(d) ? d : (d?.data ?? [])))),
    "los proveedores",
  );
  const suppliers = deProveedores.lista;
  /** Clientes que no cupieron en el recorrido: se avisa, no se recorta callando. */
  const [clientesParciales, setClientesParciales] = useState<Parcial | null>(null);
  const deClientes = useListaDeApoyo<ClienteFiscal>(
    showForm ? token || null : null,
    () =>
      vaciaSinPermiso(
        fetchCatalogo<ClienteFiscal>("ventas/clientes", token!).then(({ filas, parcial }) => {
          setClientesParciales(parcial);
          return filas;
        }),
      ),
    "los clientes",
  );
  const salesClients = deClientes.lista;
  /** Errores de timbrar/cancelar que mueren con el ConfirmDialog si solo hay toast. */
  const [actionError, setActionError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const payingRef = useRef(false);
  // Sin servicio de timbrado conectado, «Timbrar» se muestra deshabilitado (07-11).
  const puedeCrearSeries = user?.isSuperAdmin || ["ceo", "super_admin", "dir_admin", "contabilidad"].includes(user?.roleKey ?? "");
  const { conexion, aviso: avisoTimbrado, bloqueado: pacBloqueado } = useConexionTimbrado(token, Boolean(puedeCrearSeries));
  const [issuerProfile, setIssuerProfile] = useState<{ emisorRfc?: string | null; emisorName?: string | null; emisorZipCode?: string | null; source?: string } | null>(null);
  const [rfcValidation, setRfcValidation] = useState<{ valid?: boolean; message?: string } | null>(null);
  const [form, setForm] = useState({
    type: "INCOME" as "INCOME" | "EXPENSE",
    counterpartyId: "",
    receptorName: "",
    receptorRfc: "",
    receptorZipCode: "",
    receptorRegime: "601",
    cfdiUsage: "G03",
    satPaymentMethod: "PUE" as "PUE" | "PPD",
    satPaymentForm: "03",
    issueDate: todayStamp(),
    dueDate: todayStamp(new Date(Date.now() + 30 * 86400000)),
    conceptos: [conceptoNuevo()] as Concepto[],
  });
  /** Filtro de tipo de la última carga buena: si un reintento falla con otro filtro, la lista vieja ya no aplica. */
  const loadedFilterRef = useRef<string | null>(null);

  const [resumen, setResumen] = useState(RESUMEN_VACIO);

  const load = useCallback(async () => {
    if (!token) {
      setLoading(false);
      setError("Esperando sesión. Vuelve a entrar si esto no se resuelve.");
      return;
    }
    setLoading(true); setError(null);
    try {
      const apiType = apiTypeParam(filter);
      // Página por página: con solo las 100 últimas, el buscador y «Vencida» no encontraban las anteriores.
      const [{ filas, parcial }, cifras] = await Promise.all([
        fetchCatalogo<InvoiceRow>(`accounting/invoices${apiType ? `?type=${apiType}` : ""}`, token),
        apiFetch("accounting/invoices/resumen", token),
      ]);
      setResumen(cifras);
      setItems(filas);
      setFacturasParciales(parcial);
      loadedFilterRef.current = filter;
    } catch (e) {
      // El cuerpo crudo de Nest («{"message":["…"],"statusCode":400}») no es
      // una frase: `formatApiError` saca el motivo legible que va al vacío.
      setError(formatApiError(e, "Error al cargar facturación"));
      if (loadedFilterRef.current !== filter) setItems([]);
    } finally { setLoading(false); }
  }, [token, filter]);

  useEffect(() => { void load(); }, [load]);

  const [searchQ, setSearchQ] = useState("");
  const [filterStatus, setFilterStatus] = useState("");

  const deferredSearchQ = useDeferredValue(searchQ);
  const visibleItems = useMemo(() => {
    let rows = items;
    if (deferredSearchQ.trim()) {
      const q = deferredSearchQ.trim().toLowerCase();
      rows = rows.filter((f) =>
        (f.invoiceNumber ?? "").toLowerCase().includes(q) ||
        (f.receptorName ?? "").toLowerCase().includes(q) ||
        (f.emisorName ?? "").toLowerCase().includes(q)
      );
    }
    if (filterStatus) rows = rows.filter((f) => pasaFiltro(f, filterStatus));
    if (highlightId) {
      const id = Number(highlightId);
      if (!Number.isNaN(id)) rows = [...rows].sort((a, b) => (a.id === id ? -1 : b.id === id ? 1 : 0));
    }
    if (invoiceRef) {
      const ref = invoiceRef.toLowerCase();
      rows = rows.filter((f) => f.invoiceNumber.toLowerCase().includes(ref));
    }
    return rows;
  }, [items, highlightId, invoiceRef, deferredSearchQ, filterStatus]);

  useEffect(() => {
    if (!showForm || !token) return;
    void apiFetch("accounting/invoices/issuer-profile", token)
      .then((data) => setIssuerProfile(data))
      .catch(() => setIssuerProfile(null));
  }, [showForm, token]);

  const validateRfc = async (rfc: string) => {
    if (!token || !rfc.trim()) { setRfcValidation(null); return; }
    try {
      const data = await apiFetch(`accounting/invoices/sat/validate-rfc/${encodeURIComponent(rfc.trim())}`, token);
      setRfcValidation({ valid: data.valid, message: data.valid ? "RFC válido" : data.reason || "RFC inválido" });
    } catch {
      setRfcValidation(null);
    }
  };

  /** Las cifras las suma la API sobre todas las facturas: la lista llega de cien en cien. */
  const { facturado, facturas: incomeCount, cobrado, porCobrar: pendiente, porTimbrar, canceladas, vencidas } = resumen;
  /** «y US$1,200»: lo que falta cobrar en otra moneda, que no se suma a los pesos. */
  const enOtraMoneda = (resumen.otrasMonedas ?? []).map((o) => `y ${importeEn(o.porCobrar, o.moneda)} · `).join("");

  const stamp = (inv: InvoiceRow) => {
    if (!token) return;
    setConfirmState({
      title: "Timbrar CFDI",
      message: `¿Timbrar la factura ${inv.invoiceNumber} ante el PAC? Esta acción genera el UUID fiscal.`,
      confirmLabel: "Timbrar",
      danger: false,
      fn: async () => {
        setActionError(null);
        try {
          await apiFetch(`accounting/invoices/${inv.id}/stamp`, token, { method: "POST" });
          toast.success("Factura timbrada ante el PAC");
          void load();
        } catch (e) {
          const msg = formatApiError(e, "No se pudo timbrar");
          setActionError(`Error al timbrar ${inv.invoiceNumber}: ${msg}`);
          toast.error(msg);
        }
      },
    });
  };

  const eliminar = (inv: InvoiceRow) => {
    if (!token) return;
    setConfirmState({
      title: "Eliminar borrador",
      message: `¿Eliminar el borrador ${inv.invoiceNumber}? No se ha timbrado, así que ante el SAT no pasa nada.`,
      confirmLabel: "Eliminar",
      danger: true,
      fn: async () => {
        setActionError(null);
        try {
          await apiFetch(`accounting/invoices/${inv.id}`, token, { method: "DELETE" });
          toast.success("Borrador eliminado");
          void load();
        } catch (e) {
          setActionError(`Error al eliminar ${inv.invoiceNumber}: ${formatApiError(e, "No se pudo eliminar")}`);
        }
      },
    });
  };

  const cancel = async (inv: InvoiceRow) => {
    if (!token) return;
    setConfirmState({
      title: "Cancelar CFDI",
      message: `¿Cancelar el CFDI ${inv.invoiceNumber} ante el SAT?\n\nSe cancela con el motivo 02 (comprobante emitido con errores sin relación). La cancelación no se puede deshacer.`,
      confirmLabel: "Cancelar CFDI",
      danger: true,
      fn: async () => {
    setActionError(null);
    try {
      const r = await apiFetch(`accounting/invoices/${inv.id}/cancel`, token, { method: "PATCH", body: JSON.stringify({ cancelReason: "02" }) });
      if (r?.cancelacionPendiente) toast.info("Solicitud enviada: falta que el cliente la acepte. La factura sigue vigente.");
      else toast.success("Factura cancelada ante el SAT");
      void load();
    } catch (e) {
      const msg = formatApiError(e, "No se pudo cancelar");
      setActionError(`Error al cancelar ${inv.invoiceNumber}: ${msg}`);
      toast.error(msg);
    }
  } });
  };

  const openPayment = (inv: InvoiceRow) => {
    const total = Number(inv.totalAmount);
    const paid = Number(inv.paidAmount ?? 0);
    const pending = Math.max(0, total - paid);
    setPaymentTarget(inv);
    setPaymentForm({
      amount: pending > 0 ? String(pending) : "",
      paymentDate: todayStamp(),
      method: "SPEI",
      reference: "",
      notes: "",
      bankAccountId: bankAccounts.length === 1 ? String(bankAccounts[0].id) : "",
      stampComplement: inv.satPaymentMethod === "PPD",
    });
    setPaymentErr(null);
  };

  const submitPayment = async () => {
    if (!token || !paymentTarget) return;
    if (payingRef.current) return;
    const amount = Number(paymentForm.amount);
    if (!amount || amount <= 0) { setPaymentErr("Indica un monto válido."); return; }
    payingRef.current = true;
    setPaying(true);
    setPaymentErr(null);
    try {
      const result = await apiFetch(`accounting/invoices/${paymentTarget.id}/payments`, token, {
        method: "POST",
        body: JSON.stringify({
          amount,
          paymentDate: paymentForm.paymentDate,
          method: paymentForm.method,
          reference: paymentForm.reference.trim() || undefined,
          notes: paymentForm.notes.trim() || undefined,
          bankAccountId: paymentForm.bankAccountId ? Number(paymentForm.bankAccountId) : undefined,
          stampComplement: paymentTarget.satPaymentMethod === "PPD" ? paymentForm.stampComplement : undefined,
        }),
      });
      if (result?.complement?.cfdiPaymentUuid) {
        toast.success(`Complemento de pago timbrado: ${result.complement.cfdiPaymentUuid.slice(0, 8)}…`);
      } else if (result?.complementStampWarning) {
        toast.warning(`Pago registrado, pero el complemento no se timbró: ${result.complementStampWarning}`);
      } else {
        const pagoId = result?.id as number | undefined;
        toast.success({
          message: `Pago registrado en ${paymentTarget.invoiceNumber}`,
          onUndo: pagoId
            ? () =>
                void deshacerPago(token, pagoId)
                  .then(() => {
                    toast.success("Se quitó el pago. La factura vuelve a deberlo.");
                    void load();
                  })
                  .catch((e) => toast.error(formatApiError(e, "No se pudo deshacer.")))
            : undefined,
        });
      }
      setPaymentTarget(null);
      void load();
    } catch (e) {
      const msg = formatApiError(e, "Error al registrar pago");
      setPaymentErr(msg);
      toast.error(msg);
    } finally {
      payingRef.current = false;
      setPaying(false);
    }
  };

  const openNew = () => {
    setEditingInvoice(null);
    setFormErr(null);
    setForm({
      type: "INCOME",
      counterpartyId: "",
      receptorName: "",
      receptorRfc: "",
      receptorZipCode: "",
      receptorRegime: "601",
      cfdiUsage: "G03",
      satPaymentMethod: "PUE",
      satPaymentForm: "03",
      issueDate: todayStamp(),
      dueDate: todayStamp(new Date(Date.now() + 30 * 86400000)),
      conceptos: [conceptoNuevo()],
    });
    setShowForm(true);
  };

  const openEditDraft = async (inv: InvoiceRow) => {
    if (inv.status !== "DRAFT") {
      toast.warning("Solo se pueden editar facturas en borrador.");
      return;
    }
    setEditingInvoice(inv);
    setFormErr(null);
    setShowForm(true);
    try {
      const full = await apiFetch(`accounting/invoices/${inv.id}`, token) as {
        type?: string;
        issueDate?: string;
        dueDate?: string;
        receptorName?: string;
        receptorRfc?: string;
        receptorZipCode?: string;
        receptorRegime?: string;
        cfdiUsage?: string;
        satPaymentMethod?: string;
        satPaymentForm?: string;
        items?: Parameters<typeof conceptosDe>[0];
      };
      const satForm = full.satPaymentMethod === "PPD" ? "03" : full.satPaymentForm?.replace(/^FP/, "") ?? "03";
      setForm({
        type: full.type === "ACCOUNTS_PAYABLE" ? "EXPENSE" : "INCOME",
        counterpartyId: "",
        receptorName: full.receptorName ?? "",
        receptorRfc: full.receptorRfc ?? "",
        receptorZipCode: full.receptorZipCode ?? "",
        receptorRegime: full.receptorRegime ?? "601",
        cfdiUsage: full.cfdiUsage ?? "G03",
        satPaymentMethod: full.satPaymentMethod === "PPD" ? "PPD" : "PUE",
        satPaymentForm: satForm,
        issueDate: full.issueDate?.slice(0, 10) ?? todayStamp(),
        dueDate: full.dueDate?.slice(0, 10) ?? todayStamp(),
        conceptos: conceptosDe(full.items),
      });
    } catch (e) {
      setFormErr(e instanceof Error ? e.message : "No se pudo cargar la factura");
    }
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingInvoice(null);
    setFormErr(null);
  };

  const saveInvoice = async () => {
    if (!token) {
      setFormErr("Tu sesión no tiene un token válido. Vuelve a iniciar sesión.");
      toast.error("Sesión no válida");
      return;
    }
    if (!form.receptorName.trim()) {
      setFormErr("Indica el nombre del receptor.");
      return;
    }
    // Vacío se guarda, porque es un borrador: el servidor lo pide al timbrar.
    if (form.receptorZipCode.trim() && !/^\d{5}$/.test(form.receptorZipCode.trim())) {
      setFormErr("El código postal del receptor lleva 5 dígitos.");
      return;
    }
    const problema = problemaDeConceptos(form.conceptos);
    if (problema) {
      setFormErr(problema);
      return;
    }
    setSaving(true);
    setFormErr(null);
    const body = {
      issueDate: form.issueDate,
      dueDate: form.dueDate,
      receptorName: form.receptorName.trim(),
      receptorRfc: form.receptorRfc.trim() || undefined,
      receptorZipCode: form.receptorZipCode.trim() || undefined,
      receptorRegime: form.receptorRegime.trim() || undefined,
      cfdiUsage: form.cfdiUsage,
      // PPD siempre va con «99 · Por definir»: el SAT rechaza otra cosa.
      satPaymentMethod: form.satPaymentMethod,
      satPaymentForm: form.satPaymentMethod === "PPD" ? "99" : form.satPaymentForm,
      items: form.conceptos.map(({ clave: _clave, ...c }) => ({
        ...c,
        description: c.description.trim(),
        satProductKey: c.satProductKey.trim(),
        satUnitKey: c.satUnitKey.trim(),
      })),
    };
    try {
      if (editingInvoice) {
        await apiFetch(`accounting/invoices/${editingInvoice.id}`, token, { method: "PATCH", body: JSON.stringify(body) });
      } else {
        await apiFetch("accounting/invoices", token, {
          method: "POST",
          body: JSON.stringify({
            type: form.type === "INCOME" ? "ACCOUNTS_RECEIVABLE" : "ACCOUNTS_PAYABLE",
            // Ligar la factura es lo que la hace aparecer en cuentas por cobrar
            // o por pagar del expediente correcto. Sin esto quedaba suelta.
            ...(form.counterpartyId
              ? form.type === "INCOME"
                ? { clientId: Number(form.counterpartyId) }
                : { supplierId: Number(form.counterpartyId) }
              : {}),
            ...body,
          }),
        });
      }
      toast.success(editingInvoice ? "Cambios guardados" : "Borrador creado");
      setShowForm(false);
      setEditingInvoice(null);
      void load();
    } catch (e) {
      const msg = formatApiError(e, "No se pudo guardar");
      setFormErr(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<InvoiceRow>[] = [
    {
      key: "invoiceNumber",
      label: "Folio",
      width: 150,
      render: (f) => (
        <div className={s.celda}>
          <Link href={`/erp/invoicing/${f.id}`} className={s.folio}>
            {f.invoiceNumber}
          </Link>
          {f.cfdiUuid ? (
            <CopyableRef value={f.cfdiUuid} display={`${f.cfdiUuid.slice(0, 8)}…`} label="el UUID" />
          ) : (
            <span className={s.sub}>sin UUID</span>
          )}
        </div>
      ),
    },
    {
      key: "receptorName",
      label: "Cliente / Proveedor",
      render: (f) => {
        const t = displayInvoiceType(f.type);
        return (
          <div className={s.celda}>
            <span className={s.nombre}>{f.receptorName ?? f.emisorName ?? "—"}</span>
            <span className={s.sub}>
              {t !== "INCOME" ? "Egreso" : f.esNotaCredito ? "Nota de crédito" : "Ingreso"}
              {f.satPaymentMethod ? ` · ${f.satPaymentMethod}` : ""}
            </span>
          </div>
        );
      },
    },
    {
      key: "totalAmount",
      label: "Monto",
      numeric: true,
      width: 140,
      render: (f) => {
        const total = Number(f.totalAmount);
        const paid = Number(f.paidAmount ?? 0);
        const pending = Math.max(0, total - paid);
        return (
          <div className={`${s.celda} ${s.celdaDer}`}>
            <Money value={total} currency={f.currency === "USD" ? "USD" : "MXN"} />
            {paid > 0 && pending > 0 && (
              <span className={s.sub}>
                pendiente {importeEn(Math.round(pending), f.currency || "MXN")}
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: "issueDate", label: "Emisión",
      render: (f) => {
        const days = Math.floor((Date.now() - (aFechaLocal(f.issueDate)?.getTime() ?? Date.now())) / 86400000);
        const isPending = !f.esNotaCredito && f.status !== "PAID" && f.status !== "CANCELLED";
        const antiguedad = days >= 60 ? `${s.sub} ${s.subAlerta}` : days >= 30 ? `${s.sub} ${s.subAviso}` : s.sub;
        return (
          <div className={s.celda}>
            <span className={s.fecha}>
              {formatoFechaLocal(f.issueDate, { day: "numeric", month: "short" })}
            </span>
            {isPending && days > 0 && (
              <span className={antiguedad} title="Días desde la emisión">
                hace {days === 1 ? "1 día" : `${days} días`}
              </span>
            )}
          </div>
        );
      },
      width: 120,
    },
    {
      key: "status", label: "Estado", width: 150,
      render: (f) => {
        const fiscal = fiscalState(f);
        const comercial = COMMERCIAL_LABEL[estadoComercial(f)] ?? f.status.replace(/_/g, " ");
        return (
          <div className={s.celda}>
            <Badge dot size="sm" tone={fiscal.tone} title={fiscal.title}>{fiscal.label}</Badge>
            {f.status !== "CANCELLED" && <span className={s.sub}>{comercial}</span>}
          </div>
        );
      },
    },
    // Una sola acción con borde por fila —la que toca ahora— y el resto en
    // texto. Con cuatro botones sólidos por renglón la tabla era una botonera
    // y no se veía dónde estaba el siguiente paso.
    ...(cfg.canApprove ? [{
      key: "acciones",
      label: "",
      render: (f: InvoiceRow) => (
        <div className={s.acciones}>
          {f.status === "DRAFT" && cfg.canCreate && (
            <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); void openEditDraft(f); }}>Editar</Button>
          )}
          {f.status === "DRAFT" && !f.cfdiUuid && cfg.canCreate && (
            <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); eliminar(f); }}>Eliminar</Button>
          )}
          {cfg.canCreate && f.cfdiUuid && !f.cancelRequestedAt && f.status !== "CANCELLED" && displayInvoiceType(f.type) === "INCOME" && (
            <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); void cancel(f); }}>Cancelar</Button>
          )}
          {f.status === "DRAFT" && displayInvoiceType(f.type) === "INCOME" && <Button size="sm" variant="secondary" disabled={pacBloqueado} title={pacBloqueado ? conexion?.mensaje ?? undefined : undefined} onClick={(e) => { e.stopPropagation(); void stamp(f); }}>Timbrar</Button>}
          {cfg.canCreate && !f.esNotaCredito && !["DRAFT", "STAMPING", "CANCELLED", "CREDITED", "PAID"].includes(f.status) && (
            <Button size="sm" variant="secondary" onClick={(e) => { e.stopPropagation(); openPayment(f); }}>Pago</Button>
          )}
        </div>
      ),
      width: 210,
    }] : []),
  ];

  /* ---------------------------------------------------------------- *
   * Avisos: un bloque, un renglón cada uno, ordenados por gravedad.
   * ---------------------------------------------------------------- */
  const notices: Notice[] = [];
  if (actionError) {
    notices.push({ id: "action", level: "critical", text: actionError, onDismiss: () => setActionError(null) });
  }
  if (avisoTimbrado) notices.push(avisoTimbrado);

  const hasFilters = Boolean(searchQ.trim() || filter || filterStatus || invoiceRef);
  const clearFilters = () => { setSearchQ(""); setFilter(""); setFilterStatus(""); };

  const exportRows = () => exportToExcel(visibleItems, [
    { key: "invoiceNumber", label: "Folio" },
    { key: "receptorName", label: "Cliente/Receptor", format: (v) => v ? String(v) : "—" },
    { key: "totalAmount", label: "Total" },
    { key: "cfdiUuid", label: "UUID", format: (v) => (v ? String(v) : "") },
    { key: "status", label: "Estado", format: (_v, f) => COMMERCIAL_LABEL[estadoComercial(f)] ?? f.status },
    { key: "issueDate", label: "Fecha", format: (v) => v ? String(v).slice(0, 10) : "" },
  ], "facturas");

  /* ---------------------------------------------------------------- *
   * Estado de la lista: qué se pinta en la tarjeta y en la cabeza.
   * ---------------------------------------------------------------- */
  const primeraCarga = loading && items.length === 0;
  const sinFacturas = !loading && !error && visibleItems.length === 0 && !hasFilters;
  /** «Por cobrar» abre primero lo vencido, que es lo que urge; sin vencidas, todo lo que tiene saldo. */
  const porCobrarAbre = vencidas > 0 ? "OVERDUE" : "POR_COBRAR";
  const cobranzaPct = facturado > 0 ? Math.round((cobrado / facturado) * 100) : 0;
  const conteoTexto =
    hasFilters && visibleItems.length !== items.length
      ? `${visibleItems.length} de ${items.length} facturas`
      : visibleItems.length === 1
        ? "1 factura"
        : `${visibleItems.length} facturas`;

  const vacio: ModuleEmpty =
    error && items.length === 0
      ? {
          icon: <CloudOffOutlinedIcon />,
          title: "No se pudo cargar la facturación",
          description: error,
          action: <Button onClick={() => void load()}>Reintentar</Button>,
          tone: "danger",
        }
      : hasFilters
        ? {
            icon: <FilterAltOffOutlinedIcon />,
            title: "Ningún CFDI con estos filtros",
            description: "Hay facturas en el libro, pero ninguna coincide con la búsqueda actual.",
            action: <Button onClick={clearFilters}>Limpiar filtros</Button>,
            tone: "neutral",
          }
        : {
            icon: <ReceiptLongOutlinedIcon />,
            title: "Todavía no hay facturas",
            description: cfg.canCreate
              ? "Crea el borrador y tímbralo ante el PAC cuando el cliente esté confirmado."
              : "Las facturas se generan desde un proyecto de ventas cerrado.",
            action: cfg.canCreate ? (
              <Button variant="primary" iconStart={<AddRoundedIcon />} onClick={openNew}>
                Nueva factura
              </Button>
            ) : undefined,
          };

  return (
    <>
      {/* Cabeza → rail → avisos → cifras → tarjeta de lista. Un solo botón primario: en la cabeza,
          o en el vacío cuando no hay ninguna factura. */}
      <FinanceModuleShell
        variant="flat"
        eyebrow="Finanzas"
        title={cfg.title}
        rail={<FinanceModuleRail />}
        actions={
          cfg.canCreate && !sinFacturas ? (
            <Button variant="primary" iconStart={<AddRoundedIcon />} onClick={openNew}>
              Nueva factura
            </Button>
          ) : undefined
        }
        kpis={
          <div className={s.cifras}>
            <div className={s.avisos}>
              <NoticeStack notices={notices} />
              {error && items.length > 0 ? (
                <Alert
                  tone="warning"
                  role="alert"
                  onDismiss={() => setError(null)}
                  action={
                    <Button size="sm" onClick={() => void load()} disabled={loading}>
                      {loading ? "Reintentando…" : "Reintentar"}
                    </Button>
                  }
                >
                  {`No se pudo actualizar la lista; se muestran los datos anteriores. ${error}`}
                </Alert>
              ) : null}
            </div>

            <StatRow variant="strip" ariaLabel="Resumen de facturación">
              <Stat
                label="Facturado"
                value={<Money value={facturado} compact />}
                hint={incomeCount === 1 ? "1 factura" : `${incomeCount} facturas`}
                icon={<ReceiptLongOutlinedIcon />}
                iconTone="neutral"
                loading={primeraCarga}
              />
              <Stat
                label="Cobrado"
                value={<Money value={cobrado} compact />}
                hint={`${cobranzaPct}% del facturado`}
                icon={<PaymentsOutlinedIcon />}
                iconTone="neutral"
                tone={cobranzaPct === 100 && facturado > 0 ? "success" : "default"}
                onClick={cobrado > 0 ? () => setFilterStatus(filterStatus === "COBRADO" ? "" : "COBRADO") : undefined}
                pressed={cobrado > 0 ? filterStatus === "COBRADO" : undefined}
                loading={primeraCarga}
              />
              <Stat
                label="Por cobrar"
                value={<Money value={pendiente} compact />}
                hint={enOtraMoneda + (vencidas > 0 ? `${vencidas} vencida${vencidas === 1 ? "" : "s"}` : "sin vencidas")}
                icon={<AccountBalanceWalletOutlinedIcon />}
                iconTone="neutral"
                tone={vencidas > 0 ? "danger" : pendiente > 0 ? "warning" : "default"}
                onClick={pendiente > 0 || vencidas > 0 ? () => setFilterStatus(filterStatus === porCobrarAbre ? "" : porCobrarAbre) : undefined}
                pressed={pendiente > 0 || vencidas > 0 ? filterStatus === porCobrarAbre : undefined}
                loading={primeraCarga}
              />
              <Stat
                label="Por timbrar"
                value={porTimbrar}
                hint="borradores sin UUID"
                icon={<PendingActionsOutlinedIcon />}
                iconTone="neutral"
                tone={porTimbrar > 0 ? "warning" : "default"}
                onClick={() => setFilterStatus(filterStatus === "DRAFT" ? "" : porTimbrar > 0 ? "DRAFT" : "")}
                pressed={filterStatus === "DRAFT"}
                loading={primeraCarga}
              />
            </StatRow>
          </div>
        }
      >
        <ListCard
          listLabel="Facturas"
          toolbar={
            <ModuleToolbar
              search={
                <SearchInput
                  aria-label="Buscar por folio o cliente"
                  placeholder="Buscar folio o cliente…"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                />
              }
              end={
                <>
                  {hasFilters ? <LinkButton onClick={clearFilters}>Limpiar filtros</LinkButton> : null}
                  <span className={s.conteo}>{loading ? "cargando…" : conteoTexto}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon
                    onClick={() => void load()}
                    title="Actualizar"
                    aria-label="Actualizar la lista"
                  >
                    <RefreshRoundedIcon fontSize="small" />
                  </Button>
                  {items.length > 0 && (
                    <Button variant="ghost" size="sm" iconStart={<FileDownloadOutlinedIcon />} onClick={exportRows}>
                      Excel
                    </Button>
                  )}
                </>
              }
            >
              <Select
                aria-label="Filtrar por tipo"
                controlSize="sm"
                wrapperClassName={s.filtroTipo}
                value={filter}
                onChange={(e) => setFilter(e.target.value as typeof filter)}
              >
                <option value="">Todos los tipos</option>
                <option value="INCOME">Ingresos</option>
                <option value="EXPENSE">Egresos</option>
              </Select>
              <Select
                aria-label="Filtrar por estado"
                controlSize="sm"
                wrapperClassName={s.filtroEstado}
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
              >
                <option value="">Todos los estados</option>
                <option value="DRAFT">Borrador</option>
                <option value="SENT">Enviada</option>
                <option value="PARTIALLY_PAID">Pago parcial</option>
                <option value="PAID">Pagada</option>
                <option value="POR_COBRAR">Por cobrar</option>
                <option value="COBRADO">Con algo cobrado</option>
                <option value="OVERDUE">Vencida</option>
                <option value="CREDITED">Con nota de crédito</option>
                <option value="NOTA">Notas de crédito</option>
                <option value="CANCELLED">Cancelada</option>
              </Select>
              {invoiceRef || highlightId ? (
                <span className={s.nota}>
                  {invoiceRef && <span>folio <strong>{invoiceRef}</strong> desde enlace directo</span>}
                  {invoiceRef && highlightId && <Dot />}
                  {highlightId && <span>factura <strong>#{highlightId}</strong> al inicio</span>}
                </span>
              ) : null}
            </ModuleToolbar>
          }
          loading={primeraCarga}
          empty={!primeraCarga && visibleItems.length === 0}
          emptyState={vacio}
        >
          <DataTable
            flush
            columns={columns}
            rows={visibleItems}
            rowKey={(f) => f.id}
            onRowClick={(f) => router.push(`/erp/invoicing/${f.id}`)} ariaLabel="Facturas CFDI"
          />
        </ListCard>

        {facturasParciales && (
          <FootNote>
            <span>
              Se muestran las {facturasParciales.cargados} facturas más recientes de {facturasParciales.total}.
            </span>
          </FootNote>
        )}

        {/* Configuración y metadatos, al final y en gris. */}
        {(conexion || canceladas > 0) && (
          <FootNote>
            {conexion && <span>{textoDeTimbrado(conexion)}</span>}
            {conexion && canceladas > 0 && <Dot />}
            {canceladas > 0 && (
              <span>
                <LinkButton onClick={() => setFilterStatus(filterStatus === "CANCELLED" ? "" : "CANCELLED")}>
                  {canceladas} cancelada{canceladas === 1 ? "" : "s"}
                </LinkButton>
                {canceladas === 1 ? " no cuenta al facturado" : " no cuentan al facturado"}
              </span>
            )}
          </FootNote>
        )}
      </FinanceModuleShell>

      {/* El alta ya no empuja la lista hacia abajo: vive en su propia capa. */}
      <Modal
        open={showForm}
        onClose={closeForm}
        maxWidth={780}
        title={editingInvoice ? `Editar borrador ${editingInvoice.invoiceNumber}` : "Nueva factura"}
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={closeForm}>Cancelar</Button>
            <Button size="sm" variant="primary" onClick={() => void saveInvoice()} disabled={saving}>{saving ? "Guardando…" : editingInvoice ? "Guardar cambios" : "Crear borrador"}</Button>
          </>
        }
      >
        {issuerProfile && (
          <p className={s.emisor}>
            Emite {issuerProfile.emisorName ?? "—"} · RFC {issuerProfile.emisorRfc ?? "—"} · CP{" "}
            {issuerProfile.emisorZipCode ?? "sin capturar"}
          </p>
        )}
        {issuerProfile && !issuerProfile.emisorZipCode && (
          <NoticeStack
            className={s.avisoModal}
            notices={[{
              id: "emisor-cp",
              level: "warning",
              text: "Falta el CP fiscal del emisor: sin él no se puede timbrar.",
              action: { label: "Empresas", href: "/erp/companies" },
            }]}
          />
        )}
        <FieldGrid>
          <Field label="Tipo" hint="Ingreso emite CFDI a un cliente; egreso registra el de un proveedor.">
            <Select
              value={form.type}
              onChange={(e) => setForm((f) => ({ ...f, type: e.target.value as "INCOME" | "EXPENSE", counterpartyId: "" }))}
            >
              <option value="INCOME">Ingreso (cliente)</option>
              <option value="EXPENSE">Egreso (proveedor)</option>
            </Select>
          </Field>
          {!editingInvoice ? <AvisoDeApoyo de={[form.type === "INCOME" ? deClientes : deProveedores]} style={{ gridColumn: "1 / -1", marginBottom: 0 }} /> : null}
          {!editingInvoice && (form.type === "INCOME" ? salesClients.length > 0 : suppliers.length > 0) && (
            <Field
              label={form.type === "INCOME" ? "Cliente" : "Proveedor"}
              optional
              hint={
                form.type === "INCOME" && clientesParciales
                  ? `Se cargaron ${clientesParciales.cargados} clientes de ${clientesParciales.total}: si el que buscas no aparece, captura el receptor a mano y ligarás la factura después desde su expediente.`
                  : "Ligarla es lo que la hace aparecer en su expediente y en cuentas por cobrar o por pagar."
              }
            >
              <Select
                value={form.counterpartyId}
                onChange={(e) => {
                  const id = e.target.value;
                  const cliente = form.type === "INCOME"
                    ? salesClients.find((c) => String(c.id) === id)
                    : undefined;
                  const proveedor = form.type === "EXPENSE"
                    ? suppliers.find((p) => String(p.id) === id)
                    : undefined;
                  const nombre = cliente?.name ?? proveedor?.name ?? null;
                  const rfc = cliente?.taxId ?? proveedor?.rfc ?? null;
                  setForm((f) => ({
                    ...f,
                    counterpartyId: id,
                    // Se rellena el receptor con lo que ya está capturado en su
                    // ficha, en vez de pedir que lo vuelvan a teclear igual.
                    receptorName: cliente?.legalName || nombre || f.receptorName,
                    receptorRfc: rfc ?? f.receptorRfc,
                    receptorZipCode: cliente?.fiscalZipCode || f.receptorZipCode,
                    receptorRegime: cliente?.fiscalRegime?.replace(/^R/, "") || f.receptorRegime,
                  }));
                }}
              >
                <option value="">Sin ligar</option>
                {(form.type === "INCOME" ? salesClients : suppliers).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
            </Field>
          )}
          <Field
            label="RFC receptor"
            optional
            hint={rfcValidation?.valid ? rfcValidation.message : "Se valida contra el SAT al salir del campo."}
            error={rfcValidation && !rfcValidation.valid ? rfcValidation.message ?? "RFC inválido" : null}
          >
            <Input
              value={form.receptorRfc}
              onChange={(e) => { setForm((f) => ({ ...f, receptorRfc: e.target.value })); setRfcValidation(null); }}
              onBlur={() => void validateRfc(form.receptorRfc)}
              placeholder="XAXX010101000"
            />
          </Field>
          <Field
            label="Nombre cliente / proveedor"
            fullWidth
            hint="Razón social tal como aparece en la Constancia de Situación Fiscal."
          >
            <Input value={form.receptorName} onChange={(e) => setForm((f) => ({ ...f, receptorName: e.target.value }))} />
          </Field>
          <Field label="CP fiscal receptor" hint="Código postal del domicilio fiscal del receptor.">
            <Input value={form.receptorZipCode} onChange={(e) => setForm((f) => ({ ...f, receptorZipCode: e.target.value }))} placeholder="64000" />
          </Field>
          <Field label="Régimen receptor" hint="Clave del catálogo c_RegimenFiscal. 601 = General de ley personas morales.">
            <Input value={form.receptorRegime} onChange={(e) => setForm((f) => ({ ...f, receptorRegime: e.target.value }))} placeholder="601" />
          </Field>
          <Field label="Uso CFDI" hint="Lo elige quien recibe la factura. G03 es lo más común.">
            <Select value={form.cfdiUsage} onChange={(e) => setForm((f) => ({ ...f, cfdiUsage: e.target.value }))}>
              <option value="G03">G03 — Gastos en general</option>
              <option value="I04">I04 — Equipo de cómputo</option>
              <option value="G01">G01 — Adquisición de mercancías</option>
              <option value="I01">I01 — Construcciones</option>
              <option value="I02">I02 — Mobiliario y equipo de oficina</option>
              <option value="I08">I08 — Otra maquinaria y equipo</option>
              <option value="S01">S01 — Sin efectos fiscales</option>
            </Select>
          </Field>
          <Field label="Método de pago SAT" hint={form.satPaymentMethod === "PUE" && form.dueDate.slice(0, 7) > form.issueDate.slice(0, 7) ? "Vence después del mes de la factura. Si te van a pagar hasta entonces, elige PPD." : "PPD obliga a timbrar un complemento por cada pago recibido."}>
            <Select value={form.satPaymentMethod} onChange={(e) => setForm((f) => ({ ...f, satPaymentMethod: e.target.value as "PUE" | "PPD" }))}>
              <option value="PUE">PUE — Pago en una sola exhibición</option>
              <option value="PPD">PPD — Pago en parcialidades o diferido (requiere complemento)</option>
            </Select>
          </Field>
          <Field label="Forma de pago" hint={form.satPaymentMethod === "PPD" ? "En PPD va por definir: se indica en cada pago." : "Cómo pagó el cliente."}>
            <Select
              value={form.satPaymentMethod === "PPD" ? "99" : form.satPaymentForm}
              disabled={form.satPaymentMethod === "PPD"}
              onChange={(e) => setForm((f) => ({ ...f, satPaymentForm: e.target.value }))}
            >
              <option value="03">03 — Transferencia</option>
              <option value="01">01 — Efectivo</option>
              <option value="02">02 — Cheque</option>
              <option value="04">04 — Tarjeta de crédito</option>
              <option value="28">28 — Tarjeta de débito</option>
              {form.satPaymentMethod === "PPD" ? <option value="99">99 — Por definir</option> : null}
            </Select>
          </Field>
          <Field label="Emisión">
            <DateInput value={form.issueDate} onChange={(e) => setForm((f) => ({ ...f, issueDate: e.target.value }))} />
          </Field>
          <Field label="Vencimiento" hint="Fecha límite de pago; con ella se calcula el vencido.">
            <DateInput value={form.dueDate} onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))} />
          </Field>
        </FieldGrid>
        <ConceptosEditor conceptos={form.conceptos} onChange={(conceptos) => setForm((f) => ({ ...f, conceptos }))} />
        {formErr && (
          <div className={s.errorModal}>
            <Alert tone="danger" role="alert">{formErr}</Alert>
          </div>
        )}
      </Modal>

      <Modal
        open={!!paymentTarget}
        onClose={() => setPaymentTarget(null)}
        title="Registrar pago"
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setPaymentTarget(null)}>Cancelar</Button>
            <Button size="sm" variant="primary" onClick={() => void submitPayment()} disabled={paying}>
              {paying ? "Registrando…" : "Registrar pago"}
            </Button>
          </>
        }
      >
        {paymentTarget && (
          <>
            <p className={s.resumenPago}>
              {paymentTarget.invoiceNumber} · saldo pendiente{" "}
              <Money value={Math.max(0, Number(paymentTarget.totalAmount) - Number(paymentTarget.paidAmount ?? 0))} currency={paymentTarget.currency === "USD" ? "USD" : "MXN"} />
            </p>
            <FieldGrid>
              <Field label="Monto" hint="Pesos. Puede ser menor al saldo: queda como pago parcial.">
                <Input type="number" min={0} step="0.01" value={paymentForm.amount} onChange={(e) => setPaymentForm((f) => ({ ...f, amount: e.target.value }))} />
              </Field>
              <Field label="Fecha de pago" hint="La que aparece en el estado de cuenta, no la de captura.">
                <DateInput value={paymentForm.paymentDate} onChange={(e) => setPaymentForm((f) => ({ ...f, paymentDate: e.target.value }))} />
              </Field>
              <Field label="Método">
                <Select value={paymentForm.method} onChange={(e) => setPaymentForm((f) => ({ ...f, method: e.target.value }))}>
                  <option value="SPEI">SPEI</option>
                  <option value="TRANSFER">Transferencia</option>
                  <option value="CASH">Efectivo</option>
                  <option value="CHECK">Cheque</option>
                  <option value="CARD">Tarjeta</option>
                </Select>
              </Field>
              <Field label="Referencia" optional hint="Clave de rastreo del SPEI o folio del cheque.">
                <Input value={paymentForm.reference} onChange={(e) => setPaymentForm((f) => ({ ...f, reference: e.target.value }))} placeholder="Clave de rastreo, folio…" />
              </Field>
              <AvisoDeApoyo de={[deCuentas]} style={{ gridColumn: "1 / -1", marginBottom: 0 }} />
              {bankAccounts.length > 0 && (
                <Field
                  label="Cuenta de destino"
                  optional
                  hint="En qué cuenta entró o salió el dinero. Es lo que permite cruzarlo después con el estado de cuenta."
                >
                  <Select value={paymentForm.bankAccountId} onChange={(e) => setPaymentForm((f) => ({ ...f, bankAccountId: e.target.value }))}>
                    <option value="">Sin especificar</option>
                    {bankAccounts.map((b) => (
                      <option key={b.id} value={b.id}>{b.name} · {b.bankName} ({b.currency})</option>
                    ))}
                  </Select>
                </Field>
              )}
              <Field label="Notas" optional fullWidth>
                <Input value={paymentForm.notes} onChange={(e) => setPaymentForm((f) => ({ ...f, notes: e.target.value }))} />
              </Field>
              {paymentTarget.satPaymentMethod === "PPD" && (
                <Field
                  label="Complemento de pago"
                  fullWidth
                  hint="La factura es PPD: el SAT exige un complemento por cada pago."
                >
                  <span className={s.casilla}>
                    <Checkbox
                      checked={paymentForm.stampComplement}
                      onChange={(e) => setPaymentForm((f) => ({ ...f, stampComplement: e.target.checked }))}
                    />
                    Timbrar complemento (Pagos 2.0) al registrar
                  </span>
                </Field>
              )}
            </FieldGrid>
            {paymentErr && (
              <div className={s.errorModal}>
                <Alert tone="danger" role="alert">{paymentErr}</Alert>
              </div>
            )}
          </>
        )}
      </Modal>

      <ConfirmDialog state={confirmState} onClose={() => setConfirmState(null)} />
    </>
  );
}
