"use client";

/**
 * Vacaciones y permisos (Adam, 24-12-2026). Dirección y Recursos Humanos dan días distintos a varias personas de una
 * vez y autorizan solicitudes; quien tiene equipo ve el calendario del suyo; todos piden y siguen lo propio. Quién
 * puede qué lo decide el API (`ausencias`).
 */

import { useCallback, useState } from "react";
import { Button, PageHead, Segmented } from "@/components/base";
import EquipoAusencias from "@/components/ausencias/EquipoAusencias";
import MisDias from "@/components/ausencias/MisDias";
import PedirDias from "@/components/ausencias/PedirDias";
import s from "@/components/ausencias/ausencias.module.css";
import { useUser } from "@/components/UserContext";
import { isNonEmployeeEmail } from "@/lib/platform-accounts";

export default function AusenciasPage() {
  const { user } = useUser();
  const token = user?.token ?? "";
  const [vista, setVista] = useState<"equipo" | "mio">("equipo");
  const [conEquipo, setConEquipo] = useState(true);
  const [pendientes, setPendientes] = useState(0);
  const [pidiendo, setPidiendo] = useState(false);
  const [version, setVersion] = useState(0);
  const sinEquipo = useCallback(() => {
    setConEquipo(false);
    setVista("mio");
  }, []);
  /** Las cuentas de dirección que no son personal no piden días. */
  const pide = !isNonEmployeeEmail(user?.email);

  return (
    <div className={`${s.pagina} ${s.pila}`}>
      <PageHead
        title="Vacaciones y permisos"
        description={vista === "equipo" && conEquipo ? "Quién descansa y qué días. Los días autorizados cuentan como justificados." : "Pide tus días y mira si ya los autorizaron."}
        primaryAction={
          pide ? (
            <Button variant={vista === "mio" ? "primary" : "secondary"} onClick={() => setPidiendo(true)}>
              Pedir días para mí
            </Button>
          ) : undefined
        }
      />
      {conEquipo && pide ? (
        <Segmented
          ariaLabel="Qué ver"
          value={vista}
          onChange={setVista}
          items={[
            { id: "equipo", label: "Equipo", count: pendientes || undefined },
            { id: "mio", label: "Lo mío" },
          ]}
        />
      ) : null}
      {vista === "equipo" ? (
        <EquipoAusencias token={token} onPendientes={setPendientes} onSinEquipo={sinEquipo} />
      ) : (
        <MisDias token={token} version={version} onPedir={() => setPidiendo(true)} />
      )}
      {pidiendo ? (
        <PedirDias
          token={token}
          onCerrar={() => setPidiendo(false)}
          onGuardado={() => {
            setPidiendo(false);
            setVista("mio");
            setVersion((v) => v + 1);
          }}
        />
      ) : null}
    </div>
  );
}
