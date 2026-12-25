"use client";

import Link from "next/link";
import { useUser } from "@/components/UserContext";
import { puedeEntrarAModulo } from "@/lib/user-access";
import s from "@/components/base/FranjaVertiente.module.css";

/**
 * Fusiones de Personas (Adam, 11-12-2026): «Usuarios + Plantilla RH + Perfiles» es un solo lugar y
 * «Incidencias y sanciones» es otro, con las multas de antes al lado. Cada página conserva lo suyo; estas
 * pestañas las unen y solo muestran lo que la persona puede abrir.
 */
export type GrupoPersonas = "usuarios" | "incidencias";

export const PESTANAS: Record<GrupoPersonas, { id: string; modulo: string; etiqueta: string; href: string }[]> = {
  usuarios: [
    { id: "cuentas", modulo: "users", etiqueta: "Cuentas y roles", href: "/erp/users" },
    { id: "plantilla", modulo: "hr", etiqueta: "Plantilla y expedientes", href: "/erp/hr" },
  ],
  incidencias: [
    { id: "incidencias", modulo: "fines", etiqueta: "Incidencias", href: "/erp/hr/incidencias" },
    { id: "sanciones", modulo: "fines", etiqueta: "Multas de antes", href: "/erp/hr/fines" },
  ],
};

export default function PestanasPersonas({ grupo, activa }: { grupo: GrupoPersonas; activa: string }) {
  const { user } = useUser();
  const visibles = PESTANAS[grupo].filter((p) => p.id === activa || puedeEntrarAModulo(user as never, p.modulo));
  if (visibles.length < 2) return null;
  return (
    <nav className={s.secciones} data-scroll-x aria-label={grupo === "usuarios" ? "Usuarios" : "Incidencias y sanciones"}>
      {visibles.map((p) => (
        <Link key={p.id} href={p.href} className={s.seccion} aria-current={p.id === activa ? "page" : undefined}>
          {p.etiqueta}
        </Link>
      ))}
    </nav>
  );
}
