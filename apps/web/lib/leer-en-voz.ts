/**
 * Leer un texto en voz alta con la voz del propio aparato: nada sale a un servicio de voz. Se lee frase por frase porque
 * algunos navegadores se callan a los 15 segundos de un texto corrido.
 */
export const puedeLeerEnVoz = (): boolean => typeof window !== "undefined" && "speechSynthesis" in window;

export function enFrases(texto: string, max = 180): string[] {
  const frases: string[] = [];
  for (const f of texto.replace(/\s+/g, " ").split(/(?<=[.;:!?])\s+/)) {
    let resto = f.trim();
    while (resto.length > max) {
      const corte = resto.lastIndexOf(" ", max);
      const hasta = corte > 40 ? corte : max;
      frases.push(resto.slice(0, hasta).trim());
      resto = resto.slice(hasta).trim();
    }
    if (resto) frases.push(resto);
  }
  return frases;
}

export function callar() {
  if (puedeLeerEnVoz()) window.speechSynthesis.cancel();
}

export function leerEnVoz(texto: string, alTerminar?: () => void) {
  if (!puedeLeerEnVoz()) return alTerminar?.();
  const synth = window.speechSynthesis;
  synth.cancel();
  const voces = synth.getVoices().filter((v) => v.lang.toLowerCase().startsWith("es"));
  // La del aparato antes que una de internet; de México si hay.
  const voz = [...voces].sort((a, b) => peso(b) - peso(a))[0];
  const frases = enFrases(texto);
  if (!frases.length) return alTerminar?.();
  frases.forEach((f, i) => {
    const u = new SpeechSynthesisUtterance(f);
    u.lang = voz?.lang ?? "es-MX";
    if (voz) u.voice = voz;
    if (i === frases.length - 1) u.onend = () => alTerminar?.();
    u.onerror = () => alTerminar?.();
    synth.speak(u);
  });
}

const peso = (v: SpeechSynthesisVoice) => (v.localService ? 2 : 0) + (v.lang.toLowerCase().startsWith("es-mx") ? 1 : 0);
