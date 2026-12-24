"use client";

import { useState } from "react";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import PhotoCameraOutlinedIcon from "@mui/icons-material/PhotoCameraOutlined";
import { Segmented } from "@/components/base";
import Modal from "@/components/ui/Modal";
import { urlFoto, type AsignacionHistorial } from "@/lib/vehiculos-api";
import { casillasDeFotos, momentoDe, type CasillaDeFoto } from "@/lib/vehiculos-prestamos";
import s from "./vehiculos.module.css";

/** Las fotos de un viaje: cómo salió y cómo regresó. Tocar una las pone lado a lado. */
export default function Fotos({ viaje, afuera, porSalir = false }: { viaje: AsignacionHistorial | null; afuera: boolean; porSalir?: boolean }) {
  const [abierta, setAbierta] = useState<string | null>(null);
  const salida = viaje?.fotosSalida ?? [];
  const regreso = viaje?.fotosDevolucion ?? [];
  if (!viaje && !porSalir) return null;
  const alSalir = casillasDeFotos(salida, regreso);
  const alRegresar = casillasDeFotos(regreso, salida);
  if (!afuera && !porSalir && !salida.length && !regreso.length) return <p className={s.pista}>Ese viaje se registró sin fotos.</p>;
  return (
    <>
      <Tira titulo="Fotos al salir" casillas={alSalir} vacio={porSalir ? "se toman al salir" : "no se tomaron"} onAbrir={setAbierta} />
      {porSalir ? null : <Tira titulo="Fotos al regresar" casillas={alRegresar} vacio={afuera ? "se toman al entregar" : "no se tomaron"} onAbrir={setAbierta} />}
      <p className={s.aviso}>
        <PhotoCameraOutlinedIcon aria-hidden />
        Sin las fotos completas no se entrega ni se recibe. Al regresar se comparan lado a lado con las de salida para ver golpes nuevos.
      </p>
      {abierta ? <LadoALado inicial={abierta} salida={alSalir} regreso={alRegresar} onCerrar={() => setAbierta(null)} /> : null}
    </>
  );
}

function Tira({ titulo, casillas, vacio, onAbrir }: { titulo: string; casillas: CasillaDeFoto[]; vacio: string; onAbrir: (slot: string) => void }) {
  const hay = casillas.filter((c) => c.foto);
  const ultima = hay.map((c) => c.foto!.capturedAt).filter(Boolean).sort().at(-1);
  return (
    <section className={s.tira} aria-label={titulo}>
      <div className={s.renglon}>
        <h3 className={s.subtitulo}>{titulo}</h3>
        <span className={s.cuenta} data-completa={hay.length === casillas.length ? "" : undefined}>
          {hay.length ? `${hay.length} de ${casillas.length}${ultima ? ` · ${momentoDe(ultima)}` : ""}` : vacio}
        </span>
      </div>
      <ul className={s.casillas}>
        {casillas.map((c) => (
          <li key={c.slot}>
            {c.foto ? (
              <button type="button" className={s.foto} onClick={() => onAbrir(c.slot)} aria-label={`${titulo}: ${c.etiqueta}. Ver en grande`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={urlFoto(c.foto.url)} alt="" loading="lazy" />
                <span className={s.palomita} aria-hidden="true">
                  <CheckRoundedIcon />
                </span>
                <span className={s.lugar}>{c.etiqueta}</span>
              </button>
            ) : (
              <span className={s.hueco}>
                <PhotoCameraOutlinedIcon aria-hidden />
                <span className={s.lugar}>
                  {c.etiqueta}
                  <span className="ui-sr-only">, sin foto</span>
                </span>
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function LadoALado({ inicial, salida, regreso, onCerrar }: { inicial: string; salida: CasillaDeFoto[]; regreso: CasillaDeFoto[]; onCerrar: () => void }) {
  const [slot, setSlot] = useState(inicial);
  const lados = [
    { texto: "Al salir", casilla: salida.find((c) => c.slot === slot) },
    { texto: "Al regresar", casilla: regreso.find((c) => c.slot === slot) },
  ];
  const etiqueta = lados[0]!.casilla?.etiqueta ?? lados[1]!.casilla?.etiqueta ?? "Foto";
  return (
    <Modal open onClose={onCerrar} title={etiqueta} size="xl">
      <div className={s.visor}>
        <Segmented ariaLabel="Parte del vehículo" value={slot} onChange={setSlot} items={salida.map((c) => ({ id: c.slot, label: c.etiqueta }))} />
        <div className={s.lados}>
          {lados.map(({ texto, casilla }) => (
            <figure key={texto} className={s.lado}>
              {casilla?.foto ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={urlFoto(casilla.foto.url)} alt={`${etiqueta}, ${texto.toLowerCase()}`} />
              ) : (
                <span className={s.sinFoto}>Sin foto</span>
              )}
              <figcaption>
                <b>{texto}</b>
                {casilla?.foto?.capturedAt ? ` · ${momentoDe(casilla.foto.capturedAt)}` : ""}
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </Modal>
  );
}
