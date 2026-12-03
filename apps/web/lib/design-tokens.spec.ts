import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportarTokens } from '../../../scripts/tokens/exportar-tokens.mjs';

/**
 * Un solo juego de tokens (capataz §2d, 02-12-2026): la web manda (`app/ui-tokens.scss`) y las apps leen lo que
 * exporta `scripts/tokens/exportar-tokens.mjs`. Si alguien cambia un token de la web sin regenerar, esta prueba
 * falla: corre `node scripts/tokens/exportar-tokens.mjs` y commitea los tres archivos.
 */
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');

const normalizar = (texto: string) => texto.replace(/\r\n/g, '\n');

describe('design-tokens', () => {
  const resultado = exportarTokens(repoRoot, { escribir: false });
  const { jsonPath, ktPath, swiftPath, contenido } = resultado;
  // El exportador es JavaScript sin tipos: aquí se describe solo lo que la prueba lee.
  const tokens = resultado.tokens as unknown as {
    light: { colors: Record<string, string>; control: Record<string, number> };
    dark: { colors: Record<string, string> };
  };

  it('JSON, Kotlin y Swift del repo coinciden con lo que sale hoy de ui-tokens.scss', () => {
    expect(normalizar(readFileSync(jsonPath, 'utf8'))).toBe(contenido.json);
    expect(normalizar(readFileSync(ktPath, 'utf8'))).toBe(contenido.kotlin);
    expect(normalizar(readFileSync(swiftPath, 'utf8'))).toBe(contenido.swift);
  });

  it('trae los valores de marca y fondo de la web, en claro y oscuro', () => {
    expect(tokens.light.colors.bg).toBe('#f3f5f9');
    expect(tokens.light.colors.brand).toBe('#168570');
    expect(tokens.dark.colors.bg).toBe('#0a0f1a');
    expect(tokens.light.control.touchMin).toBe(44);
  });

  it('los nombres generados son identificadores válidos en Kotlin y Swift', () => {
    const nombres = (texto: string, patron: RegExp) => [...texto.matchAll(patron)].map((m) => m[1]);
    for (const n of nombres(contenido.kotlin, /val (\S+) =/g)) expect(n).toMatch(/^[A-Za-z_][A-Za-z0-9_]*$/);
    for (const n of nombres(contenido.swift, /static let (\S+?)(?::| =)/g)) expect(n).toMatch(/^[A-Za-z_][A-Za-z0-9_]*$/);
    expect(contenido.swift).not.toMatch(/enum Text \{/);
  });
});
