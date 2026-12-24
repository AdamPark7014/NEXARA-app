"use client";

import FinanceModuleRail from "@/components/erp/FinanceModuleRail";
import PrenominaPanel from "@/components/prenomina/PrenominaPanel";

export default function FinancePrenominaPage() {
  return (
    <PrenominaPanel
      rail={<FinanceModuleRail />}
      eyebrow="Finanzas · RH"
      subtitle="Periodo → minutos y extras APROBADOS → monto sugerido. Sin CFDI."
      paymentsHref="/erp/finance/employee-payments"
    />
  );
}
