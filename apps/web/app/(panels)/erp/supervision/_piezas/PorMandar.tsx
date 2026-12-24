"use client";

import { useState } from "react";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import SendRoundedIcon from "@mui/icons-material/SendRounded";
import { Alert, Button, LinkButton } from "@/components/base";
import { Ico } from "@/components/cotizaciones/iconos";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import { formatApiError } from "@/lib/erp-api";
import { contar } from "@/lib/plural";
import { nuevoRenglonLocal, type EquipoSupervision } from "@/lib/supervision-api";
import { faltaEn, type Borrador } from "@/lib/supervision-plan";
import FilaRenglon, { Aviso, Rotulos } from "./FilaRenglon";
import FormRenglon from "./FormRenglon";
import s from "./supervision.module.css";

/** Los renglones que todavía no se mandan: se corrigen aquí y salen juntos. */
export default function PorMandar({
  titulo,
  pista,
  filas,
  onFilas,
  datos,
  boton,
  onMandar,
  vacio,
}: {
  titulo: string;
  pista?: string;
  filas: Borrador[];
  onFilas: (filas: Borrador[]) => void;
  datos: EquipoSupervision | null;
  boton: string;
  onMandar: (filas: Borrador[]) => Promise<void>;
  /** Lo que se dice cuando no hay ninguno. */
  vacio?: string;
}) {
  const [editar, setEditar] = useState<{ renglon: Borrador; nuevo: boolean } | null>(null);
  const [mandando, setMandando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState<ConfirmState | null>(null);
  const incompletos = filas.filter(faltaEn).length;
  const foto = (id: number | null) => [...(datos?.equipo ?? []), ...(datos?.otros ?? [])].find((p) => p.id === id)?.avatarUrl;

  const mandar = async () => {
    if (mandando) return;
    const primero = filas.find(faltaEn);
    if (primero) return setEditar({ renglon: primero, nuevo: false });
    setMandando(true);
    setError(null);
    try {
      await onMandar(filas);
    } catch (e) {
      setError(formatApiError(e, "No se pudo mandar. Tus renglones siguen aquí."));
    } finally {
      setMandando(false);
    }
  };

  return (
    <section className={s.tarjeta} aria-label={titulo} aria-busy={mandando || undefined}>
      <header className={s.cabeza}>
        <div className={s.texto}>
          <h2 className={s.titulo}>{titulo}</h2>
          {pista ? <p className={s.pista}>{pista}</p> : null}
        </div>
        {filas.length > 1 ? (
          <LinkButton
            disabled={mandando}
            onClick={() =>
              setConfirmar({
                title: "¿Empezar de nuevo?",
                message: `Se quitan los ${filas.length} renglones que no has mandado.`,
                confirmLabel: "Quitar todos",
                fn: () => onFilas([]),
              })
            }
          >
            Empezar de nuevo
          </LinkButton>
        ) : null}
      </header>
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
      {filas.length ? (
        <div className={s.renglones}>
          <Rotulos />
          <ul className={s.lista}>
            {filas.map((r) => {
              const falta = faltaEn(r);
              return (
                <FilaRenglon
                  key={r.id}
                  r={r}
                  avatarUrl={foto(r.personaId)}
                  avisos={falta ? <Aviso acciones={<Button size="sm" onClick={() => setEditar({ renglon: r, nuevo: false })}>Completar</Button>}>{falta}.</Aviso> : null}
                  acciones={
                    <button type="button" className={s.mas} aria-label={`Corregir «${r.actividad || "renglón"}»`} onClick={() => setEditar({ renglon: r, nuevo: false })}>
                      <Ico nombre="pencil" size={17} />
                    </button>
                  }
                />
              );
            })}
          </ul>
        </div>
      ) : vacio ? (
        <p className={s.vacio}>{vacio}</p>
      ) : null}
      <footer className={s.pie}>
        <Button iconStart={<AddRoundedIcon aria-hidden />} disabled={mandando} onClick={() => setEditar({ renglon: nuevoRenglonLocal(), nuevo: true })}>
          Agregar renglón
        </Button>
        {filas.length ? (
          <Button className={s.alFinal} variant="primary" iconStart={<SendRoundedIcon aria-hidden />} loading={mandando} onClick={() => void mandar()}>
            {incompletos ? `Completar ${contar(incompletos, "renglón", "renglones")}` : boton}
          </Button>
        ) : null}
      </footer>
      {editar ? (
        <FormRenglon
          key={editar.renglon.id}
          renglon={editar.renglon}
          nuevo={editar.nuevo}
          datos={datos}
          onCerrar={() => setEditar(null)}
          onGuardar={(r) => onFilas(editar.nuevo ? [...filas, r] : filas.map((x) => (x.id === r.id ? r : x)))}
          onQuitar={editar.nuevo ? undefined : () => onFilas(filas.filter((x) => x.id !== editar.renglon.id))}
        />
      ) : null}
      <ConfirmDialog state={confirmar} onClose={() => setConfirmar(null)} />
    </section>
  );
}
