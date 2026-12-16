/**
 * Topes del asistente público, en memoria (se reinician con el proceso, igual que el tope diario de la IA):
 * por visitante y día, de toda la página por día, y una ráfaga corta por visitante. El «visitante» es la IP
 * que ve el servidor: la sesión del navegador no cuenta para topar, porque se puede inventar. Puro salvo el reloj.
 */
export type MotivoTope = 'rafaga' | 'visitante' | 'dia';

export class TopesPublicos {
  private readonly porDia = new Map<string, number>();
  private readonly rafagas = new Map<string, number[]>();

  constructor(private readonly ahora: () => number = () => Date.now()) {}

  /** `dia`: la fecha de trabajo (México). Cuenta la pregunta si pasa; si no, dice cuál tope la paró. */
  pedir(o: {
    empresa: number;
    visitante: string;
    dia: string;
    topeVisitante: number;
    topeDia: number;
    /** Solo las preguntas que van a la IA cuentan contra el tope del día de toda la página. */
    ia: boolean;
    rafagaMax?: number;
    rafagaMs?: number;
  }): { ok: true } | { ok: false; motivo: MotivoTope } {
    const rafagaMax = o.rafagaMax ?? 6;
    const rafagaMs = o.rafagaMs ?? 60_000;
    const t = this.ahora();
    const kRafaga = `${o.empresa}:${o.visitante}`;
    const recientes = (this.rafagas.get(kRafaga) ?? []).filter((x) => t - x < rafagaMs);
    if (recientes.length >= rafagaMax) {
      this.rafagas.set(kRafaga, recientes);
      return { ok: false, motivo: 'rafaga' };
    }
    const kVisitante = `${o.empresa}:${o.visitante}:${o.dia}`;
    const kDia = `${o.empresa}:*:${o.dia}`;
    if ((this.porDia.get(kVisitante) ?? 0) >= o.topeVisitante) return { ok: false, motivo: 'visitante' };
    if (o.ia && (this.porDia.get(kDia) ?? 0) >= o.topeDia) return { ok: false, motivo: 'dia' };
    this.limpiar(o.dia, t, rafagaMs);
    recientes.push(t);
    this.rafagas.set(kRafaga, recientes);
    this.porDia.set(kVisitante, (this.porDia.get(kVisitante) ?? 0) + 1);
    if (o.ia) this.porDia.set(kDia, (this.porDia.get(kDia) ?? 0) + 1);
    return { ok: true };
  }

  /** Devuelve una pregunta que la IA no llegó a cobrar. */
  devolver(empresa: number, visitante: string, dia: string): void {
    for (const k of [`${empresa}:${visitante}:${dia}`, `${empresa}:*:${dia}`]) {
      const n = this.porDia.get(k);
      if (n !== undefined) this.porDia.set(k, Math.max(0, n - 1));
    }
  }

  usadasHoy(empresa: number, dia: string): number {
    return this.porDia.get(`${empresa}:*:${dia}`) ?? 0;
  }

  private limpiar(dia: string, t: number, rafagaMs: number) {
    for (const k of this.porDia.keys()) if (!k.endsWith(`:${dia}`)) this.porDia.delete(k);
    if (this.rafagas.size > 5_000) {
      for (const [k, v] of this.rafagas) if (!v.some((x) => t - x < rafagaMs)) this.rafagas.delete(k);
    }
  }
}
