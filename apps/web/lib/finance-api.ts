import { buildApiUrl } from "@/lib/api-base";
import { withTenantHeaders } from "@/lib/tenant";

export const EXPENSE_CATEGORIES = [
  "Renta",
  "Servicios",
  "Suscripciones",
  "Material",
  "Papelería",
  "Publicidad",
  "Equipo",
  "Nómina",
  "Impuestos",
  "Otro",
] as const;

export type ExpenseAdminFields = {
  concepto: string;
  monto: number;
  categoria?: string;
  esRecurrente?: boolean;
  fecha?: string;
  ticketEvidenciaUrl?: string;
  usuarioId?: number;
};

export type EmployeePaymentFields = {
  userId: number;
  concepto?: string;
  periodFrom: string;
  periodTo: string;
  amount: number;
  note?: string;
  status?: string;
  totalMinutes?: number;
};

export type FinanceAnalyticsBucket = { name: string; total: number; count: number };

export type ExpensesAnalytics = {
  periodLabel: string;
  totalSolicitado: number;
  totalAprobado: number;
  totalPagado: number;
  count: number;
  pendientes: number;
  byCategory: FinanceAnalyticsBucket[];
  byPerson: FinanceAnalyticsBucket[];
};

export type EmployeePaymentsAnalytics = {
  periodLabel: string;
  totalPagado: number;
  totalBorrador: number;
  count: number;
  employees: number;
  byEmployee: FinanceAnalyticsBucket[];
};

async function parseError(res: Response) {
  const text = await res.text().catch(() => "");
  if (!text) return `HTTP ${res.status}`;
  try {
    const json = JSON.parse(text);
    return Array.isArray(json?.message) ? json.message.join(", ") : json?.message || text;
  } catch {
    return text;
  }
}

export async function financeFetch(path: string, token: string, opts?: RequestInit) {
  const headers = withTenantHeaders({
    Authorization: `Bearer ${token}`,
    ...(opts?.headers as Record<string, string> | undefined),
  }) as Record<string, string>;
  const isForm = typeof FormData !== "undefined" && opts?.body instanceof FormData;
  if (!isForm && !headers["Content-Type"] && opts?.body) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(buildApiUrl(path), { ...opts, headers });
  if (!res.ok) throw new Error(await parseError(res));
  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

function appendExpenseFields(form: FormData, fields: Partial<ExpenseAdminFields>) {
  if (fields.concepto !== undefined) form.append("concepto", fields.concepto);
  if (fields.monto !== undefined) form.append("monto", String(fields.monto));
  if (fields.categoria !== undefined) form.append("categoria", fields.categoria);
  if (fields.esRecurrente !== undefined) form.append("esRecurrente", String(fields.esRecurrente));
  if (fields.fecha !== undefined) form.append("fecha", fields.fecha);
  if (fields.ticketEvidenciaUrl) form.append("ticketEvidenciaUrl", fields.ticketEvidenciaUrl);
  if (fields.usuarioId !== undefined) form.append("usuarioId", String(fields.usuarioId));
}

export async function postExpenseAdmin(
  token: string,
  fields: ExpenseAdminFields,
  file?: File | null,
) {
  const form = new FormData();
  appendExpenseFields(form, fields);
  if (file) form.append("ticketEvidencia", file);
  return financeFetch("expenses", token, { method: "POST", body: form });
}

export async function patchExpenseAdmin(
  token: string,
  id: number,
  fields: Partial<ExpenseAdminFields>,
  file?: File | null,
) {
  const form = new FormData();
  appendExpenseFields(form, fields);
  if (file) form.append("ticketEvidencia", file);
  return financeFetch(`expenses/${id}`, token, { method: "PATCH", body: form });
}

export async function approveExpense(
  token: string,
  id: number,
  action: "approve" | "reject",
  note?: string,
) {
  return financeFetch(`expenses/${id}/approve`, token, {
    method: "PATCH",
    body: JSON.stringify({ action, note }),
  });
}

/** Marca un gasto como pagado. Con `comprobante` (PDF o imagen de la transferencia, hasta 10 MB) va como multipart. */
/** Con qué salió el dinero de un gasto: la clave que guarda el servidor y cómo se dice. */
export const FORMAS_PAGO_GASTO = [
  { value: "TRANSFERENCIA", label: "Transferencia" },
  { value: "EFECTIVO", label: "Efectivo" },
  { value: "TARJETA", label: "Tarjeta" },
  { value: "CHEQUE", label: "Cheque" },
] as const;

export type PagoDeGasto = { fechaPago: string; formaPago: string; referenciaPago?: string };

export async function markExpensePagado(token: string, id: number, pago: PagoDeGasto, comprobante?: File | null) {
  if (comprobante) {
    const form = new FormData();
    form.append("comprobante", comprobante);
    form.append("fechaPago", pago.fechaPago);
    form.append("formaPago", pago.formaPago);
    if (pago.referenciaPago) form.append("referenciaPago", pago.referenciaPago);
    return financeFetch(`expenses/${id}/pagado`, token, { method: "PATCH", body: form });
  }
  return financeFetch(`expenses/${id}/pagado`, token, { method: "PATCH", body: JSON.stringify(pago) });
}

export async function deleteExpense(token: string, id: number) {
  return financeFetch(`expenses/${id}`, token, { method: "DELETE" });
}

export async function fetchExpensesAnalytics(
  token: string,
  filters: { from?: string; to?: string } = {},
): Promise<ExpensesAnalytics> {
  const qs = new URLSearchParams();
  if (filters.from) qs.set("from", filters.from);
  if (filters.to) qs.set("to", filters.to);
  return financeFetch(`expenses/analytics?${qs}`, token);
}

export async function downloadExpensesReportPdf(
  token: string,
  filters: { from?: string; to?: string } = {},
) {
  const qs = new URLSearchParams();
  if (filters.from) qs.set("from", filters.from);
  if (filters.to) qs.set("to", filters.to);
  const res = await fetch(buildApiUrl(`expenses/report.pdf?${qs}`), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(await parseError(res));
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `gastos-${filters.from || "inicio"}-${filters.to || "hoy"}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}

function appendPaymentFields(form: FormData, fields: Partial<EmployeePaymentFields>) {
  if (fields.userId !== undefined) form.append("userId", String(fields.userId));
  if (fields.concepto !== undefined) form.append("concepto", fields.concepto);
  if (fields.periodFrom !== undefined) form.append("periodFrom", fields.periodFrom);
  if (fields.periodTo !== undefined) form.append("periodTo", fields.periodTo);
  if (fields.amount !== undefined) form.append("amount", String(fields.amount));
  if (fields.note !== undefined) form.append("note", fields.note);
  if (fields.status !== undefined) form.append("status", fields.status);
  if (fields.totalMinutes !== undefined) form.append("totalMinutes", String(fields.totalMinutes));
}

export async function postEmployeePayment(
  token: string,
  fields: EmployeePaymentFields,
  files?: File[],
) {
  const form = new FormData();
  appendPaymentFields(form, fields);
  (files ?? []).forEach((file) => form.append("files", file));
  return financeFetch("employee-payments", token, { method: "POST", body: form });
}

export async function patchEmployeePayment(
  token: string,
  id: number,
  fields: Partial<EmployeePaymentFields>,
  files?: File[],
) {
  const hasFiles = Boolean(files?.length);
  if (hasFiles) {
    const form = new FormData();
    appendPaymentFields(form, fields);
    files!.forEach((file) => form.append("files", file));
    return financeFetch(`employee-payments/${id}`, token, { method: "PATCH", body: form });
  }
  return financeFetch(`employee-payments/${id}`, token, {
    method: "PATCH",
    body: JSON.stringify(fields),
  });
}

export async function markEmployeePaymentPagado(token: string, id: number) {
  return financeFetch(`employee-payments/${id}/pagado`, token, { method: "PATCH", body: "{}" });
}

export async function deleteEmployeePayment(token: string, id: number) {
  return financeFetch(`employee-payments/${id}`, token, { method: "DELETE" });
}

export async function fetchEmployeePaymentsAnalytics(
  token: string,
  filters: { from?: string; to?: string; userId?: number } = {},
): Promise<EmployeePaymentsAnalytics> {
  const qs = new URLSearchParams();
  if (filters.from) qs.set("from", filters.from);
  if (filters.to) qs.set("to", filters.to);
  if (filters.userId) qs.set("userId", String(filters.userId));
  return financeFetch(`employee-payments/analytics?${qs}`, token);
}

export async function downloadEmployeePaymentsReportPdf(
  token: string,
  filters: { from?: string; to?: string; userId?: number } = {},
) {
  const qs = new URLSearchParams();
  if (filters.from) qs.set("from", filters.from);
  if (filters.to) qs.set("to", filters.to);
  if (filters.userId) qs.set("userId", String(filters.userId));
  const res = await fetch(buildApiUrl(`employee-payments/report.pdf?${qs}`), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(await parseError(res));
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `pagos-${filters.from || "inicio"}-${filters.to || "hoy"}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}

export type PrenominaPreviewRow = {
  userId: number;
  nombre?: string;
  email?: string;
  puesto?: string | null;
  totalMinutes: number;
  totalHours: number;
  approvedOvertimeMinutes: number;
  suggestedAmount: number | null;
  sueldoSemanal: number | null;
  daysWithAttendance: number;
  /**
   * Días del periodo con la jornada sin cerrar (checó entrada y no salida). Ya venían en la
   * respuesta de `preview-period` (`calculateFromAttendance`), solo faltaba declararlos aquí:
   * son la incidencia que hay que revisar antes de pagar.
   */
  openDays?: string[];
  /** Desglose que calcula la API (`prenomina-amount.ts`). El front no recalcula nada. */
  suggestedBreakdown?: {
    sueldoSemanal: number | null;
    minutoOrdinario: number | null;
    minutosOrdinarios: number;
    minutosExtraAprobados: number;
    suggestedAmount: number | null;
    formula: string;
  };
};

export type PrenominaPreview = {
  from: string;
  to: string;
  count: number;
  rows: PrenominaPreviewRow[];
};

export async function fetchPrenominaPreview(
  token: string,
  from: string,
  to: string,
): Promise<PrenominaPreview> {
  const qs = new URLSearchParams({ from, to });
  return financeFetch(`employee-payments/preview-period?${qs}`, token);
}

export async function upsertOvertimeCandidates(token: string, from: string, to: string) {
  return financeFetch("overtime-approvals/upsert-candidates", token, {
    method: "POST",
    body: JSON.stringify({ from, to }),
  });
}

export async function fetchOvertimeApprovals(
  token: string,
  filters: { from?: string; to?: string; estado?: string } = {},
) {
  const qs = new URLSearchParams();
  if (filters.from) qs.set("from", filters.from);
  if (filters.to) qs.set("to", filters.to);
  if (filters.estado) qs.set("estado", filters.estado);
  return financeFetch(`overtime-approvals?${qs}`, token);
}

export async function decideOvertimeApproval(
  token: string,
  id: number,
  decision: "approve" | "reject",
  nota?: string,
) {
  return financeFetch(`overtime-approvals/${id}/${decision}`, token, {
    method: "PATCH",
    body: JSON.stringify({ nota: nota || undefined }),
  });
}

export async function createPrenominaBatch(
  token: string,
  from: string,
  to: string,
  userIds?: number[],
) {
  return financeFetch("employee-payments/prenomina/batch", token, {
    method: "POST",
    body: JSON.stringify({ from, to, userIds }),
  });
}

/** Dueño de la empresa (Christian): el único que reabre lo ya pagado (Adam, 20-12-2026). La API lo vuelve a exigir. */
export const CORREO_DUENO = "gerencia@nexara.com.mx";
export const esDueno = (email?: string | null) => String(email ?? "").trim().toLowerCase() === CORREO_DUENO;

/**
 * Regresar una decisión: autorizado o rechazado → pendiente; pagado → autorizado (solo el dueño, con contrapóliza).
 * `ruta` es `expenses` o `viatics`.
 */
export async function revertirDecision(ruta: "expenses" | "viatics", token: string, id: number, motivo: string) {
  return financeFetch(`${ruta}/${id}/revertir`, token, { method: "POST", body: JSON.stringify({ motivo }) });
}
