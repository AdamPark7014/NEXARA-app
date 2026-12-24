"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { esSinPermiso } from "@/lib/inicio-api";
import { listarMisDelegaciones } from "@/lib/workflow-api";

/**
 * «Cuando no esté»: ceder tus aprobaciones. Lo contesta el servidor, igual que en las apps: si este rol no firma
 * aprobaciones (403), el enlace no sale. Antes le salía a todos y a David o a un técnico les abría un error.
 */
export default function EnlaceCuandoNoEste({ token, className }: { token: string; className?: string }) {
  const [aplica, setAplica] = useState(false);

  useEffect(() => {
    if (!token) return;
    let vigente = true;
    listarMisDelegaciones(token)
      .then(() => vigente && setAplica(true))
      // Una falla de red no prueba que no le toque: el enlace se queda y la pantalla explica lo que pasó.
      .catch((e) => vigente && setAplica(!esSinPermiso(e)));
    return () => {
      vigente = false;
    };
  }, [token]);

  if (!aplica) return null;
  return (
    <Link href="/erp/approvals/cuando-no-este" className={className}>
      Cuando no esté
    </Link>
  );
}
