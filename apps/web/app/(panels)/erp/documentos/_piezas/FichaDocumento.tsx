"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, ButtonLink, LinkButton, SkeletonRows } from "@/components/base";
import Corregir from "@/components/correcciones/Corregir";
import { Desplegable, OpcionDeMenu } from "@/components/cotizaciones/desplegable";
import { Ico } from "@/components/cotizaciones/iconos";
import { useUser } from "@/components/UserContext";
import { enlaceSiPuede } from "@/lib/user-access";
import { NOMBRE_TIPO, ligaDe, obtenerDocumento, type DocumentoFicha } from "@/lib/documentos-api";
import { formatApiError } from "@/lib/erp-api";
import Hoja, { fechaDeHoja } from "./Hoja";
import { useAccionesDeDocumento } from "./useAcciones";
import s from "./documentos.module.css";

/** El elegido, al lado de la lista (maqueta del 24-12-2026). `version` cambia cuando cambia su renglón. */
export function PanelDocumento({ token, id, version, onCambio }: { token: string; id: number; version: string; /** `sigue`: cambió; si no, se borró. */ onCambio: (sigue: boolean) => void | Promise<void> }) {
  const [d, setD] = useState<DocumentoFicha | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(
    async (sigue: () => boolean = () => true) => {
      setError(null);
      try {
        const f = await obtenerDocumento(token, id);
        if (sigue()) setD(f);
      } catch (e) {
        if (sigue()) setError(formatApiError(e, "No se pudo abrir el documento."));
      }
    },
    [token, id],
  );
  useEffect(() => {
    let vivo = true;
    void cargar(() => vivo);
    return () => {
      vivo = false;
    };
  }, [cargar, version]);

  if (!d) {
    return (
      <div className={s.panel} aria-busy={!error}>
        {error ? (
          <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
            {error}
          </Alert>
        ) : (
          <SkeletonRows rows={8} label="Abriendo el documento" />
        )}
      </div>
    );
  }
  return (
    <div className={s.panel}>
      <FichaDocumento
        token={token}
        d={d}
        onCambio={async (que) => {
          if (que !== "eliminado") await cargar();
          await onCambio(que !== "eliminado");
        }}
      />
    </div>
  );
}

/** La hoja, de qué es y lo que cada quien puede hacer con él. Los botones salen de `acceso`, no del puesto. */
export default function FichaDocumento({
  token,
  d,
  completa = false,
  onCambio,
}: {
  token: string;
  d: DocumentoFicha;
  /** En su propia pantalla la hoja se ve entera. */
  completa?: boolean;
  onCambio: (que: "emitido" | "eliminado" | "regresado") => void | Promise<void>;
}) {
  const { ocupado, pdf, emitir, eliminar, dialogo } = useAccionesDeDocumento(token, onCambio);
  const emitido = d.estado === "EMITIDO";
  const acceso = d.acceso;
  const otro = `/erp/documentos/nuevo?desde=${d.id}`;
  const { user } = useUser();
  const liga = d.proyecto
    ? enlaceSiPuede(user, `/erp/proyectos/${d.proyecto.id}`)
    : d.clienteFinal
      ? `/erp/operativo?area=comercial&vista=clientes&cliente=${d.clienteFinal.id}`
      : null;

  return (
    <>
      <div className={s.cabeza}>
        <h2 className={s.subtitulo}>{completa ? d.titulo : "Vista previa"}</h2>
        <Badge tone={emitido ? "success" : "warning"} dot>
          {emitido ? "Emitido" : "Borrador"}
        </Badge>
        {acceso?.editar ? (
          <Desplegable etiqueta="Más de este documento" claseBoton={s.mas} boton={<Ico nombre="more" size={18} />}>
            {(cerrar) => (
              <>
                <OpcionDeMenu icono={<Ico nombre="copy" />} href={otro}>
                  Hacer otro igual
                </OpcionDeMenu>
                {acceso.eliminar ? (
                  <OpcionDeMenu icono={<Ico nombre="x" />} peligro onClick={() => (cerrar(), eliminar(d))}>
                    Borrar el borrador
                  </OpcionDeMenu>
                ) : null}
              </>
            )}
          </Desplegable>
        ) : null}
      </div>

      <Hoja
        folio={d.folio}
        borrador={!emitido}
        fecha={d.emitidoAt ?? d.updatedAt}
        destinatario={d.destinatario}
        atencion={d.atencion}
        titulo={d.titulo}
        cuerpo={d.cuerpo}
        firma={d.autor}
        completa={completa}
      />

      <div className={s.botones}>
        {acceso?.editar ? (
          <ButtonLink href={`/erp/documentos/${d.id}`} iconStart={<Ico nombre="pencil" />}>
            Editar
          </ButtonLink>
        ) : (
          <ButtonLink href={otro} iconStart={<Ico nombre="copy" />}>
            Hacer otro igual
          </ButtonLink>
        )}
        <Button variant={acceso?.emitir ? "secondary" : "primary"} iconStart={<Ico nombre="pdf" />} loading={ocupado === "pdf"} onClick={() => pdf(d)}>
          PDF
        </Button>
        {acceso?.emitir ? (
          <Button variant="primary" iconStart={<Ico nombre="check" />} loading={ocupado === "emitir"} onClick={() => emitir(d)}>
            Emitir
          </Button>
        ) : null}
      </div>
      <p className={s.pista}>
        {emitido
          ? `Lo emitió ${d.autor?.nombre ?? "su autor"} el ${fechaDeHoja(d.emitidoAt ?? d.updatedAt)}. Ya no se edita.`
          : acceso?.editar
            ? "Mientras es borrador se puede editar. Emitir le pone la fecha y lo cierra."
            : `Es un borrador de ${d.autor?.nombre ?? "otra persona"}: solo quien lo hizo o Dirección lo cambia.`}
      </p>
      <dl className={s.datos}>
        <div>
          <dt>Tipo</dt>
          <dd>{NOMBRE_TIPO[d.tipo] ?? d.tipo}</dd>
        </div>
        <div>
          <dt>De qué es</dt>
          <dd title={ligaDe(d)}>{liga ? <Link href={liga}>{ligaDe(d)}</Link> : ligaDe(d)}</dd>
        </div>
      </dl>
      {acceso?.corregir ? (
        <span>
          <Corregir modulo="documento" registro={d.id} version={d.estado} onHecho={() => onCambio("regresado")} />
        </span>
      ) : null}
      {dialogo}
    </>
  );
}
