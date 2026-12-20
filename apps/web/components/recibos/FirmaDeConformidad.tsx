"use client";

import { useId, useRef, useState } from "react";
import { Alert, Button, Checkbox } from "@/components/base";
import { formatApiError } from "@/lib/erp-api";
import { errorDeArchivoDeFirma, faltaParaFirmar } from "@/lib/firma-trazo";
import { ErrorDeRecibos, conformidadDe, correosApagados, firmarRecibo, type ReciboNomina } from "@/lib/recibos-nomina";
import LienzoFirma, { type LienzoFirmaHandle } from "./LienzoFirma";
import s from "./recibos.module.css";

/**
 * «Firmar de conformidad»: el texto que se firma (el mismo del PDF), la casilla «Recibí el pago y estoy de acuerdo»,
 * el lienzo y el botón. Nada se manda hasta que están la casilla y un trazo que alcance; un doble toque no firma dos
 * veces (cerrojo síncrono). Si el API contesta 409 (ya se firmó o se anuló en otra pestaña) se avisa y se vuelve a
 * leer el recibo; con 400 se muestra su mensaje y lo trazado se queda para corregir.
 */
export default function FirmaDeConformidad({
  recibo,
  empresa,
  token,
  onFirmado,
  onConflicto,
}: {
  recibo: ReciboNomina;
  empresa: string;
  token: string;
  onFirmado: (r: ReciboNomina) => void;
  /** El API dijo que el recibo ya cambió: la pantalla lo vuelve a leer. */
  onConflicto: () => void;
}) {
  const lienzo = useRef<LienzoFirmaHandle | null>(null);
  const cerrojo = useRef(false);
  const [acepto, setAcepto] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const idTexto = useId();

  const firmar = async () => {
    if (cerrojo.current) return;
    const falta = faltaParaFirmar({ acepto, trazos: lienzo.current?.trazos() ?? [] });
    if (falta) {
      setAviso(falta);
      setError(null);
      return;
    }
    cerrojo.current = true;
    setEnviando(true);
    setAviso(null);
    setError(null);
    try {
      const png = await lienzo.current?.exportar();
      if (!png) {
        setAviso("Traza tu firma en el recuadro, con el dedo o el mouse.");
        return;
      }
      const defecto = errorDeArchivoDeFirma(png.size);
      if (defecto) {
        setAviso(defecto);
        return;
      }
      onFirmado(await firmarRecibo(token, recibo.id, png));
    } catch (e) {
      setError(formatApiError(e, "No se pudo guardar tu firma. Lo trazado sigue aquí; vuelve a intentarlo."));
      if (e instanceof ErrorDeRecibos && e.status === 409) onConflicto();
    } finally {
      cerrojo.current = false;
      setEnviando(false);
    }
  };

  return (
    <section className={s.firmaCard} aria-labelledby={`${idTexto}-t`} id="firmar">
      <h2 className={s.firmaTitulo} id={`${idTexto}-t`}>
        Firma de conformidad
      </h2>
      <p className={s.conformidad}>{conformidadDe(recibo, empresa)}</p>
      <Checkbox
        id={`${idTexto}-acepto`}
        checked={acepto}
        disabled={enviando}
        onChange={(e) => {
          setAcepto(e.target.checked);
          setAviso(null);
        }}
        label="Recibí el pago y estoy de acuerdo"
      />
      <LienzoFirma
        ref={lienzo}
        disabled={enviando}
        onCambio={(suficiente) => {
          if (suficiente) setAviso(null);
        }}
      />
      {aviso ? (
        <p className={s.firmaAviso} role="alert">
          {aviso}
        </p>
      ) : null}
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
      <Button variant="primary" size="lg" fullWidth loading={enviando} disabled={enviando} onClick={() => void firmar()}>
        Firmar de conformidad
      </Button>
      <p className={s.firmaNota}>
        Quedan guardados tu firma, la fecha y hora, y el dispositivo desde el que firmas.
        {correosApagados(recibo.correos) ? "" : " Te llega el recibo firmado por correo."}
      </p>
    </section>
  );
}
