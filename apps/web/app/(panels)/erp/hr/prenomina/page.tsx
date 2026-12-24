"use client";

import HrModuleRail from "@/components/hr/HrModuleRail";
import PrenominaPanel from "@/components/prenomina/PrenominaPanel";

export default function HrPrenominaPage() {
  return (
    <PrenominaPanel
      rail={<HrModuleRail />}
      eyebrow="RR. HH. · Prenómina"
      subtitle="Asistencia, horas extra aprobadas y sueldo semanal de cada persona → borradores de pago. No genera CFDI. Las incidencias de la bitácora (faltas, descuentos, préstamos) se resumen al aplicar la semana."
      paymentsHref="/erp/finance/employee-payments"
    />
  );
}
