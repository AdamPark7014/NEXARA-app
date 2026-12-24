"use client";

import CallOutlinedIcon from "@mui/icons-material/CallOutlined";
import ChatBubbleOutlineRoundedIcon from "@mui/icons-material/ChatBubbleOutlineRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import MailOutlineRoundedIcon from "@mui/icons-material/MailOutlineRounded";
import { Badge, Button, buttonClass } from "@/components/base";
import { ligaDeLlamada, ligaDeWhatsapp } from "@/lib/contacto";
import { partesDeQuien, textoVence, type SeguimientoPendiente } from "@/lib/ventas-api";
import s from "../ventas.module.css";

/** «Hoy te toca dar seguimiento»: llamar, escribir y anotar el resultado sin salir de Ventas. */
export default function SeguimientosDeHoy({ filas, deEquipo, onHecho }: { filas: SeguimientoPendiente[]; deEquipo: boolean; onHecho: (f: SeguimientoPendiente) => void }) {
  return (
    <section className={s.hoy} aria-labelledby="ventas-hoy">
      <header className={s.hoyCabeza}>
        <h2 id="ventas-hoy" className={s.hoyTitulo}>
          {deEquipo ? "Hoy toca dar seguimiento" : "Hoy te toca dar seguimiento"}
        </h2>
        <p className={s.hoyPista}>{filas.length ? "Llamar, escribir y anotar el resultado sin salir de aquí." : "Nada pendiente para hoy. Agenda el siguiente contacto desde cada tarjeta."}</p>
      </header>
      {filas.length ? (
        <ul className={s.hoyLista}>
          {filas.map((f) => {
            const { empresa, persona } = partesDeQuien(f.quien);
            const vence = textoVence(f.cuando);
            const llamar = ligaDeLlamada(f.telefono);
            const whatsapp = ligaDeWhatsapp(f.telefono);
            return (
              <li key={f.id} className={s.hoyTarjeta}>
                <span className={s.hoyFila}>
                  <span className={s.hoyNombre}>{empresa}</span>
                  <Badge tone={vence.tono} size="sm" dot>
                    {vence.texto}
                  </Badge>
                </span>
                <span className={s.hoyDato}>{[persona, deEquipo && f.lleva ? `Lo lleva ${f.lleva.nombre}` : null].filter(Boolean).join(" · ") || f.telefono || f.correo || "Sin contacto"}</span>
                <span className={s.hoyDato}>{f.nota || f.de || "Sin nota"}</span>
                <span className={s.hoyAcciones}>
                  {llamar ? (
                    <a href={llamar} className={buttonClass("secondary", { size: "sm" })}>
                      <CallOutlinedIcon aria-hidden fontSize="inherit" /> Llamar
                    </a>
                  ) : null}
                  {whatsapp ? (
                    <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", { size: "sm" })}>
                      <ChatBubbleOutlineRoundedIcon aria-hidden fontSize="inherit" /> WhatsApp
                    </a>
                  ) : f.correo ? (
                    <a href={`mailto:${f.correo}`} className={buttonClass("secondary", { size: "sm" })}>
                      <MailOutlineRoundedIcon aria-hidden fontSize="inherit" /> Correo
                    </a>
                  ) : null}
                  <Button size="sm" iconStart={<CheckRoundedIcon />} aria-label={`Hecho: ${empresa}`} onClick={() => onHecho(f)}>
                    Hecho
                  </Button>
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
