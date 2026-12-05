"use client";

import Link from "next/link";
import { ReactNode } from "react";
import CrossPanelLink from "@/components/CrossPanelLink";
import styles from "./DashKit.module.css";

/**
 * NEXARA · DashKit — primitivas limpias para los dashboards ejecutivos
 * de los 5 paneles (ERP, CRM, OPS, Studio, Lab).
 *
 * Filosofía: superficies planas, hairlines, números tabulares grandes,
 * el acento del panel (--panel-accent) usado con moderación.
 */

export type DashTone = "default" | "accent" | "positive" | "warning" | "danger";

const TONE_CLASS: Record<DashTone, string> = {
  default: "",
  accent: styles.toneAccent,
  positive: styles.tonePositive,
  warning: styles.toneWarning,
  danger: styles.toneDanger,
};

const PILL_CLASS: Record<DashTone | "neutral", string> = {
  default: styles.pillNeutral,
  neutral: styles.pillNeutral,
  accent: styles.pillAccent,
  positive: styles.pillPositive,
  warning: styles.pillWarning,
  danger: styles.pillDanger,
};

export function DashPage({ children }: { children: ReactNode }) {
  return <div className={styles.page}>{children}</div>;
}

export function DashHero({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow: string;
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className={styles.hero}>
      <div className={styles.heroCopy}>
        <span className={styles.heroEyebrow}>{eyebrow}</span>
        <h1 className={styles.heroTitle}>{title}</h1>
        {subtitle && <p className={styles.heroSub}>{subtitle}</p>}
      </div>
      {actions && <div className={styles.heroActions}>{actions}</div>}
    </header>
  );
}

export function DashGrid({ children }: { children: ReactNode }) {
  return <div className={styles.grid}>{children}</div>;
}

export function DashCol({
  span,
  children,
}: {
  span: 3 | 4 | 5 | 6 | 7 | 8 | 9 | 12;
  children: ReactNode;
}) {
  const cls =
    span === 3 ? styles.col3
    : span === 4 ? styles.col4
    : span === 5 ? styles.col5
    : span === 6 ? styles.col6
    : span === 7 ? styles.col7
    : span === 8 ? styles.col8
    : span === 9 ? styles.col9
    : styles.col12;
  return <div className={cls}>{children}</div>;
}

/** Franja de métricas separadas por hairlines — la pieza principal del dashboard. */
export function StatStrip({
  stats,
}: {
  stats: Array<{
    label: string;
    value: ReactNode;
    sub?: ReactNode;
    tone?: DashTone;
    delta?: { value: string; direction: "up" | "down" | "flat" };
    big?: boolean;
    /** A dónde lleva la cifra (su lista ya abierta): una cifra clave sin enlace no deja actuar sobre ella. */
    href?: string;
  }>;
}) {
  const cols = Math.min(6, Math.max(2, stats.length));
  return (
    <div className={styles.surface}>
      <div className={styles.strip} data-cols={cols}>
        {stats.map((s, i) => {
          const clases = `${styles.stripCell} ${TONE_CLASS[s.tone ?? "default"]} ${s.href ? styles.stripCellLink : ""}`;
          const contenido = (
            <>
              <span className={styles.statLabel}>{s.label}</span>
              <div className={styles.statValueRow}>
                <span className={`${styles.statValue} ${s.big ? styles.statValueBig : ""}`}>{s.value}</span>
                {s.delta && <DeltaChip {...s.delta} />}
              </div>
              {/* El renglón de apoyo siempre existe (con su alto): si llegaba después de los datos, la cifra crecía 28 px y todo lo de abajo saltaba. */}
              <span className={styles.statSub}>{s.sub}</span>
            </>
          );
          return s.href ? (
            <Link key={i} href={s.href} className={clases}>
              {contenido}
            </Link>
          ) : (
            <div key={i} className={clases}>
              {contenido}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DeltaChip({ value, direction }: { value: string; direction: "up" | "down" | "flat" }) {
  const cls = direction === "up" ? styles.deltaUp : direction === "down" ? styles.deltaDown : styles.deltaFlat;
  return (
    <span className={`${styles.delta} ${cls}`}>
      {direction === "up" ? "▲" : direction === "down" ? "▼" : "—"} {value}
    </span>
  );
}

/** Stat individual, opcionalmente clickeable (Link). */
export function StatCard({
  label,
  value,
  sub,
  tone = "default",
  delta,
  href,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: DashTone;
  delta?: { value: string; direction: "up" | "down" | "flat" };
  href?: string;
}) {
  const body = (
    <>
      <span className={styles.statLabel}>{label}</span>
      <div className={styles.statValueRow}>
        <span className={styles.statValue}>{value}</span>
        {delta && <DeltaChip {...delta} />}
      </div>
      {sub && <span className={styles.statSub}>{sub}</span>}
    </>
  );
  const cls = `${styles.statCard} ${TONE_CLASS[tone]}`;
  if (href) {
    return (
      <CrossPanelLink href={href} className={cls}>
        {body}
      </CrossPanelLink>
    );
  }
  return <div className={cls}>{body}</div>;
}

/** Panel con encabezado, subtítulo y acción tipo "Ver todo →". */
export function DashPanel({
  title,
  subtitle,
  action,
  actionHref,
  children,
  flush,
  headExtra,
}: {
  title: string;
  subtitle?: ReactNode;
  action?: string;
  actionHref?: string;
  children: ReactNode;
  flush?: boolean;
  headExtra?: ReactNode;
}) {
  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <div style={{ minWidth: 0 }}>
          <h2 className={styles.panelTitle}>{title}</h2>
          {subtitle && <p className={styles.panelSub}>{subtitle}</p>}
        </div>
        {headExtra}
        {action && actionHref && (
          <CrossPanelLink href={actionHref} className={styles.panelAction}>
            {action} →
          </CrossPanelLink>
        )}
      </div>
      <div className={`${styles.panelBody} ${flush ? styles.panelBodyFlush : ""}`}>{children}</div>
    </section>
  );
}

/** Fila de lista con título / subtítulo / contenido a la derecha. */
export function ListRow({
  title,
  sub,
  trail,
  href,
  leading,
  accent,
}: {
  title: ReactNode;
  sub?: ReactNode;
  trail?: ReactNode;
  href?: string;
  leading?: ReactNode;
  accent?: string;
}) {
  const inner = (
    <>
      {leading}
      <div className={styles.rowMain}>
        <div className={styles.rowTitle} title={typeof title === "string" ? title : undefined}>
          {title}
        </div>
        {sub && (
          <div className={styles.rowSub} title={typeof sub === "string" ? sub : undefined}>
            {sub}
          </div>
        )}
      </div>
      {trail && <div className={styles.rowTrail}>{trail}</div>}
    </>
  );
  const style = accent
    ? { boxShadow: `inset 3px 0 0 0 ${accent}` }
    : undefined;
  if (href) {
    return (
      <CrossPanelLink href={href} className={`${styles.row} ${styles.rowHover}`} style={style}>
        {inner}
      </CrossPanelLink>
    );
  }
  return (
    <div className={styles.row} style={style}>
      {inner}
    </div>
  );
}

/** Lista de barras horizontales: distribución / ranking. */
export function BarList({
  items,
  max,
  formatValue,
}: {
  items: Array<{ label: string; value: number; display?: ReactNode; color?: string }>;
  max?: number;
  formatValue?: (v: number) => ReactNode;
}) {
  const m = max ?? Math.max(1, ...items.map((i) => i.value));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
      {items.map((it, i) => (
        <div key={i} className={styles.barRow}>
          <span className={styles.barLabel} title={it.label}>{it.label}</span>
          <div className={styles.barTrack}>
            <div
              className={styles.barFill}
              style={{ width: `${Math.max(2, (it.value / m) * 100)}%`, ...(it.color ? { background: it.color } : null) }}
            />
          </div>
          <span className={styles.barValue}>
            {it.display ?? (formatValue ? formatValue(it.value) : it.value)}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Rejilla de mini-métricas para usar dentro de un DashPanel. */
export function MiniStatGrid({
  items,
}: {
  items: Array<{ label: string; value: ReactNode; tone?: DashTone }>;
}) {
  return (
    <div className={styles.miniGrid}>
      {items.map((it, i) => (
        <div key={i} className={`${styles.miniCell} ${TONE_CLASS[it.tone ?? "default"]}`}>
          <span className={styles.statLabel}>{it.label}</span>
          <span className={styles.miniValue}>{it.value}</span>
        </div>
      ))}
    </div>
  );
}

export function DashPill({ tone = "neutral", children }: { tone?: DashTone | "neutral"; children: ReactNode }) {
  return <span className={`${styles.pill} ${PILL_CLASS[tone]}`}>{children}</span>;
}

export function DashEmpty({
  title,
  description,
  action,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className={styles.empty}>
      <div className={styles.emptyTitle}>{title}</div>
      {description && <div>{description}</div>}
      {action && <div className={styles.emptyAction}>{action}</div>}
    </div>
  );
}

/** Bloque de carga con la forma aproximada del contenido final (evita saltos de layout). */
/**
 * Renglones de carga con la silueta exacta de `ListRow` (mismo alto de renglón): cuando llegan los datos, lo que queda
 * debajo no se mueve (salto de diseño de «Por área» en la tablet vertical, CLS 0.10).
 */
export function DashSkeletonFilas({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div className={styles.row} key={i}>
          <div className={styles.rowMain}>
            <div className={styles.skelLinea}>
              <span className={styles.skeleton} style={{ width: i % 2 ? "38%" : "52%", height: 10 }} />
            </div>
            <div className={`${styles.skelLinea} ${styles.skelSubLinea}`}>
              <span className={styles.skeleton} style={{ width: i % 2 ? "70%" : "84%", height: 10 }} />
            </div>
          </div>
          <span className={styles.skeleton} style={{ width: 64, height: 22, borderRadius: 11 }} />
        </div>
      ))}
    </div>
  );
}

export function DashSkeleton({
  width = "100%",
  height = 12,
  rows = 1,
  gap = 10,
}: {
  width?: number | string;
  height?: number;
  rows?: number;
  gap?: number;
}) {
  if (rows <= 1) {
    return <span className={styles.skeleton} style={{ width, height }} aria-hidden="true" />;
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap }} aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <span
          key={i}
          className={styles.skeleton}
          style={{ width: i === rows - 1 ? "62%" : width, height }}
        />
      ))}
    </div>
  );
}

export function AlertRow({
  level,
  title,
  message,
}: {
  level: "critical" | "warning" | "info";
  title: string;
  message?: string;
}) {
  const color = level === "critical" ? "var(--danger)" : level === "warning" ? "var(--warning)" : "var(--panel-accent, var(--primary))";
  return (
    <div className={styles.alertRow} style={{ borderLeftColor: color }}>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className={styles.alertTitle}>{title}</div>
        {message && <div className={styles.alertMsg}>{message}</div>}
      </div>
    </div>
  );
}

export function RankIndex({ n }: { n: number }) {
  return <span className={styles.rankIndex}>{n}</span>;
}
