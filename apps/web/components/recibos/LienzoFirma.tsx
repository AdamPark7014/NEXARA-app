"use client";

import { forwardRef, useCallback, useImperativeHandle, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Button } from "@/components/base";
import {
  FIRMA_ALTO,
  FIRMA_ANCHO,
  FIRMA_COLOR,
  FIRMA_GROSOR,
  firmaSuficiente,
  puntoEnLienzo,
  type Punto,
} from "@/lib/firma-trazo";
import s from "./recibos.module.css";

export type LienzoFirmaHandle = {
  /** El trazo como PNG de 1200 × 480 con fondo transparente; `null` si no hay nada dibujado. */
  exportar: () => Promise<Blob | null>;
  borrar: () => void;
  /** Lo dibujado, para decidir si ya alcanza como firma. */
  trazos: () => ReadonlyArray<ReadonlyArray<Punto>>;
};

/**
 * Lienzo para firmar con el mouse, el dedo o un lápiz (pointer events, un solo código para los tres). El bitmap mide
 * siempre 1200 × 480, así que el PNG cumple el mínimo de 600 × 200 en cualquier pantalla; en pantalla se escala con
 * CSS. `touch-action: none` evita que el dedo desplace la página mientras se firma.
 */
const LienzoFirma = forwardRef<LienzoFirmaHandle, { onCambio?: (suficiente: boolean) => void; disabled?: boolean; ariaLabel?: string }>(
  function LienzoFirma({ onCambio, disabled = false, ariaLabel = "Recuadro para firmar con el dedo o el mouse" }, ref) {
    const lienzo = useRef<HTMLCanvasElement | null>(null);
    const trazos = useRef<Punto[][]>([]);
    const actual = useRef<Punto[] | null>(null);
    const idPuntero = useRef<number | null>(null);
    const [hayTrazo, setHayTrazo] = useState(false);

    const contexto = useCallback(() => {
      const ctx = lienzo.current?.getContext("2d") ?? null;
      if (ctx) {
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.lineWidth = FIRMA_GROSOR;
        ctx.strokeStyle = FIRMA_COLOR;
        ctx.fillStyle = FIRMA_COLOR;
      }
      return ctx;
    }, []);

    /** Repinta todo desde los puntos: curvas suaves entre puntos medios, y un punto suelto es un círculo. */
    const repintar = useCallback(() => {
      const ctx = contexto();
      if (!ctx) return;
      ctx.clearRect(0, 0, FIRMA_ANCHO, FIRMA_ALTO);
      for (const t of trazos.current) {
        if (t.length === 1) {
          ctx.beginPath();
          ctx.arc(t[0]!.x, t[0]!.y, FIRMA_GROSOR / 2, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }
        ctx.beginPath();
        ctx.moveTo(t[0]!.x, t[0]!.y);
        for (let i = 1; i < t.length - 1; i += 1) {
          const m = { x: (t[i]!.x + t[i + 1]!.x) / 2, y: (t[i]!.y + t[i + 1]!.y) / 2 };
          ctx.quadraticCurveTo(t[i]!.x, t[i]!.y, m.x, m.y);
        }
        const ultimo = t[t.length - 1]!;
        ctx.lineTo(ultimo.x, ultimo.y);
        ctx.stroke();
      }
    }, [contexto]);

    const avisar = useCallback(() => {
      const hay = trazos.current.length > 0;
      setHayTrazo(hay);
      onCambio?.(firmaSuficiente(trazos.current));
    }, [onCambio]);

    const borrar = useCallback(() => {
      trazos.current = [];
      actual.current = null;
      idPuntero.current = null;
      repintar();
      avisar();
    }, [repintar, avisar]);

    useImperativeHandle(
      ref,
      () => ({
        borrar,
        trazos: () => trazos.current,
        exportar: () =>
          new Promise<Blob | null>((resolver) => {
            const el = lienzo.current;
            if (!el || !trazos.current.length) return resolver(null);
            el.toBlob((b) => resolver(b), "image/png");
          }),
      }),
      [borrar],
    );

    const enLienzo = (e: ReactPointerEvent<HTMLCanvasElement>): Punto => {
      const r = e.currentTarget.getBoundingClientRect();
      return puntoEnLienzo(e.clientX, e.clientY, { left: r.left, top: r.top, width: r.width, height: r.height });
    };

    const empezar = (e: ReactPointerEvent<HTMLCanvasElement>) => {
      if (disabled || idPuntero.current !== null) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      idPuntero.current = e.pointerId;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* algunos navegadores no capturan el puntero: el trazo sigue mientras no salga del recuadro */
      }
      const t = [enLienzo(e)];
      actual.current = t;
      trazos.current.push(t);
      repintar();
      avisar();
    };

    const mover = (e: ReactPointerEvent<HTMLCanvasElement>) => {
      if (e.pointerId !== idPuntero.current || !actual.current) return;
      e.preventDefault();
      // Los puntos intermedios que el navegador junta en un solo evento también cuentan: trazo más fiel.
      const eventos = typeof e.nativeEvent.getCoalescedEvents === "function" ? e.nativeEvent.getCoalescedEvents() : [];
      const r = e.currentTarget.getBoundingClientRect();
      const caja = { left: r.left, top: r.top, width: r.width, height: r.height };
      if (eventos.length) for (const c of eventos) actual.current.push(puntoEnLienzo(c.clientX, c.clientY, caja));
      else actual.current.push(enLienzo(e));
      repintar();
    };

    const terminar = (e: ReactPointerEvent<HTMLCanvasElement>) => {
      if (e.pointerId !== idPuntero.current) return;
      idPuntero.current = null;
      actual.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* ya estaba suelto */
      }
      avisar();
    };

    return (
      <div className={s.firmaCaja} data-disabled={disabled ? "true" : undefined}>
        <div className={s.firmaMarco}>
          <canvas
            ref={lienzo}
            className={s.firmaLienzo}
            width={FIRMA_ANCHO}
            height={FIRMA_ALTO}
            role="img"
            aria-label={ariaLabel}
            onPointerDown={empezar}
            onPointerMove={mover}
            onPointerUp={terminar}
            onPointerCancel={terminar}
          />
          {!hayTrazo ? (
            <span className={s.firmaPista} aria-hidden="true">
              Firma aquí
            </span>
          ) : null}
          <span className={s.firmaLinea} aria-hidden="true" />
        </div>
        <div className={s.firmaPie}>
          <span className={s.firmaAyuda}>Con el dedo, el lápiz o el mouse.</span>
          <Button size="sm" variant="ghost" onClick={borrar} disabled={disabled || !hayTrazo}>
            Borrar
          </Button>
        </div>
      </div>
    );
  },
);

export default LienzoFirma;
