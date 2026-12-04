/**
 * Genera shared/design-tokens.json + NxTokens.kt + NxTokens.swift
 * desde apps/web/app/ui-tokens.scss (claro en :root, oscuro en body.dark).
 *
 * Uso: node scripts/tokens/exportar-tokens.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = resolve(__dirname, '../..');

const COLOR_KEYS = {
  bg: 'bg',
  surface: 'surface',
  'surface-2': 'surface-2',
  fg: 'fg',
  'fg-2': 'fg-2',
  'fg-3': 'fg-3',
  brand: 'brand',
  'brand-hover': 'brand-hover',
  'brand-press': 'brand-press',
  'brand-text': 'brand-text',
  'brand-soft': 'brand-soft',
  'brand-soft-2': 'brand-soft-2',
  'accent-sky': 'accent-sky',
  'accent-orange': 'accent-orange',
  'accent-magenta': 'accent-magenta',
  danger: 'danger',
  'danger-bg': 'danger-soft',
  warning: 'warning',
  'warning-bg': 'warning-soft',
  success: 'success',
  'success-bg': 'success-soft',
  info: 'info',
  'info-bg': 'info-soft',
  // Texto semántico con contraste AA sobre blanco y sobre su fondo tenue (capataz apps 03-12-2026).
  'success-text': 'success-text',
  'warning-text': 'warning-text',
  'danger-text': 'danger-text',
  'info-text': 'info-text',
  'neutral-text': 'neutral-text',
  border: 'border',
  'border-subtle': 'border-subtle',
  'border-strong': 'border-strong',
};

const TEXT_KEYS = {
  'text-xs': 'xs',
  'text-sm': 'sm',
  'text-base': 'base',
  'text-lg': 'lg',
  'text-title': 'title',
  'text-stat': 'stat',
};

const RADII_KEYS = {
  'radius-sm': 'sm',
  radius: 'md',
  'radius-lg': 'lg',
  'radius-xl': 'xl',
};

const CONTROL_KEYS = {
  'control-h': 'h',
  'control-h-lg': 'hLg',
  'control-h-sm': 'hSm',
  'touch-min': 'touchMin',
};

function expandHex(hex) {
  const h = hex.replace('#', '').toLowerCase();
  if (h.length === 3) {
    return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`;
  }
  return `#${h}`;
}

function parseColorMix(raw) {
  const m = raw.match(
    /color-mix\(\s*in\s+srgb\s*,\s*(#[0-9a-fA-F]{3,8})\s+([0-9.]+)%\s*,\s*transparent\s*\)/i,
  );
  if (!m) return null;
  const hex = expandHex(m[1]).slice(1);
  const a = Math.round((Number(m[2]) / 100) * 10000) / 10000;
  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function normalizeValue(raw) {
  let v = raw.trim().replace(/\/\*.*?\*\//g, '').trim();
  if (!v || v.startsWith('var(')) return null;
  const mix = parseColorMix(v);
  if (mix) return mix;
  if (/^#[0-9a-fA-F]{3,8}$/.test(v)) return expandHex(v);
  if (/^rgba?\(/.test(v)) return v.replace(/\s+/g, ' ');
  const px = v.match(/^(-?[0-9.]+)px$/i);
  if (px) return Number(px[1]);
  if (/^-?[0-9.]+$/.test(v)) return Number(v);
  return null;
}

function extractBlock(scss, selector) {
  const idx = scss.indexOf(selector);
  if (idx < 0) return '';
  const brace = scss.indexOf('{', idx);
  if (brace < 0) return '';
  let depth = 0;
  for (let i = brace; i < scss.length; i++) {
    if (scss[i] === '{') depth++;
    else if (scss[i] === '}') {
      depth--;
      if (depth === 0) return scss.slice(brace + 1, i);
    }
  }
  return '';
}

function parseDecls(block) {
  const out = {};
  const re = /--ui-([a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let m;
  while ((m = re.exec(block)) !== null) {
    const name = m[1].toLowerCase();
    const value = normalizeValue(m[2]);
    if (value != null) out[name] = value;
  }
  return out;
}

function pickColors(decls) {
  const colors = {};
  for (const [cssKey, jsonKey] of Object.entries(COLOR_KEYS)) {
    if (decls[cssKey] != null) colors[jsonKey] = decls[cssKey];
  }
  return colors;
}

function pickMapped(decls, map) {
  const out = {};
  for (const [cssKey, jsonKey] of Object.entries(map)) {
    if (decls[cssKey] != null) out[jsonKey] = decls[cssKey];
  }
  return out;
}

function themeFromDecls(decls, shared) {
  return {
    colors: pickColors(decls),
    text: shared.text,
    radii: shared.radii,
    control: shared.control,
  };
}

function parseColorToParts(value) {
  if (typeof value === 'string' && value.startsWith('#')) {
    const h = expandHex(value).slice(1);
    return {
      kind: 'hex',
      r: Number.parseInt(h.slice(0, 2), 16),
      g: Number.parseInt(h.slice(2, 4), 16),
      b: Number.parseInt(h.slice(4, 6), 16),
      a: 1,
      argb: `0xFF${h.toUpperCase()}`,
    };
  }
  const m = String(value).match(
    /rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)/i,
  );
  if (!m) throw new Error(`Color no soportado: ${value}`);
  const r = Number(m[1]);
  const g = Number(m[2]);
  const b = Number(m[3]);
  const a = m[4] == null ? 1 : Number(m[4]);
  const A = Math.round(a * 255)
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();
  const R = Math.round(r).toString(16).padStart(2, '0').toUpperCase();
  const G = Math.round(g).toString(16).padStart(2, '0').toUpperCase();
  const B = Math.round(b).toString(16).padStart(2, '0').toUpperCase();
  return { kind: 'rgba', r, g, b, a, argb: `0x${A}${R}${G}${B}` };
}

function kotlinColorName(key) {
  return key
    .split('-')
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join('');
}

/** `surface-2` → `surface2`, `brand-soft-2` → `brandSoft2` (un guion seguido de número no es Swift válido). */
function swiftColorName(key) {
  return key.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
}

function renderKotlin(tokens) {
  const lines = [];
  lines.push('// GENERADO por scripts/tokens/exportar-tokens.mjs — no editar.');
  lines.push('package mx.nexara.mobile.nativeapp.ui.theme');
  lines.push('');
  lines.push('import androidx.compose.ui.graphics.Color');
  lines.push('');
  lines.push('object NxTokens {');
  for (const theme of ['Light', 'Dark']) {
    const colors = tokens[theme.toLowerCase()].colors;
    lines.push(`    object ${theme} {`);
    for (const [key, value] of Object.entries(colors)) {
      const parts = parseColorToParts(value);
      if (parts.kind === 'hex' || parts.a === 1) {
        lines.push(`        val ${kotlinColorName(key)} = Color(${parts.argb})`);
      } else {
        lines.push(
          `        val ${kotlinColorName(key)} = Color(${(parts.r / 255).toFixed(6)}f, ${(parts.g / 255).toFixed(6)}f, ${(parts.b / 255).toFixed(6)}f, ${parts.a}f)`,
        );
      }
    }
    lines.push('    }');
    lines.push('');
  }
  lines.push('    object Text {');
  for (const [key, value] of Object.entries(tokens.light.text)) {
    lines.push(`        const val ${kotlinColorName(key)} = ${value}`);
  }
  lines.push('    }');
  lines.push('');
  lines.push('    object Radii {');
  for (const [key, value] of Object.entries(tokens.light.radii)) {
    lines.push(`        const val ${kotlinColorName(key)} = ${value}`);
  }
  lines.push('    }');
  lines.push('');
  lines.push('    object Control {');
  for (const [key, value] of Object.entries(tokens.light.control)) {
    lines.push(`        const val ${kotlinColorName(key)} = ${value}`);
  }
  lines.push('    }');
  lines.push('}');
  lines.push('');
  return lines.join('\n');
}

function renderSwift(tokens) {
  const lines = [];
  lines.push('// GENERADO por scripts/tokens/exportar-tokens.mjs — no editar.');
  lines.push('import SwiftUI');
  lines.push('');
  lines.push('enum NxTokens {');
  for (const theme of ['Light', 'Dark']) {
    const colors = tokens[theme.toLowerCase()].colors;
    lines.push(`    enum ${theme} {`);
    for (const [key, value] of Object.entries(colors)) {
      const parts = parseColorToParts(value);
      const name = swiftColorName(key);
      lines.push(
        `        static let ${name} = Color(.sRGB, red: ${(parts.r / 255).toFixed(6)}, green: ${(parts.g / 255).toFixed(6)}, blue: ${(parts.b / 255).toFixed(6)}, opacity: ${parts.a})`,
      );
    }
    lines.push('    }');
    lines.push('');
  }
  // `TextSize` y no `Text`: dentro de NxTokens un `Text` taparía al `Text` de SwiftUI.
  lines.push('    enum TextSize {');
  for (const [key, value] of Object.entries(tokens.light.text)) {
    lines.push(`        static let ${swiftColorName(key)}: CGFloat = ${value}`);
  }
  lines.push('    }');
  lines.push('');
  lines.push('    enum Radii {');
  for (const [key, value] of Object.entries(tokens.light.radii)) {
    lines.push(`        static let ${swiftColorName(key)}: CGFloat = ${value}`);
  }
  lines.push('    }');
  lines.push('');
  lines.push('    enum Control {');
  for (const [key, value] of Object.entries(tokens.light.control)) {
    lines.push(`        static let ${swiftColorName(key)}: CGFloat = ${value}`);
  }
  lines.push('    }');
  lines.push('}');
  lines.push('');
  return lines.join('\n');
}

/**
 * Calcula los tokens y los tres archivos. Con `{ escribir: false }` no toca el disco: la prueba de la web lo usa
 * para comparar con lo que está en el repo (si alguien cambia ui-tokens.scss sin regenerar, falla).
 */
export function exportarTokens(repoRoot = DEFAULT_ROOT, { escribir = true } = {}) {
  const root = resolve(repoRoot);
  const scssPath = join(root, 'apps/web/app/ui-tokens.scss');
  const scss = readFileSync(scssPath, 'utf8');

  const lightDecls = parseDecls(extractBlock(scss, ':root'));
  // body.dark aparece dos veces (valores + alias); tomamos el primero con colores.
  const darkBlocks = [];
  let searchFrom = 0;
  while (true) {
    const idx = scss.indexOf('body.dark', searchFrom);
    if (idx < 0) break;
    darkBlocks.push(parseDecls(extractBlock(scss.slice(idx), 'body.dark')));
    searchFrom = idx + 9;
  }
  const darkDecls = Object.assign({}, ...darkBlocks);

  const shared = {
    text: pickMapped(lightDecls, TEXT_KEYS),
    radii: pickMapped(lightDecls, RADII_KEYS),
    control: pickMapped(lightDecls, CONTROL_KEYS),
  };

  const tokens = {
    // Sin fecha de generación: el archivo solo cambia cuando cambian los tokens.
    source: 'apps/web/app/ui-tokens.scss',
    light: themeFromDecls(lightDecls, shared),
    dark: themeFromDecls({ ...lightDecls, ...darkDecls }, shared),
  };
  // dark colors must override from dark decls only where present
  tokens.dark.colors = pickColors({ ...lightDecls, ...darkDecls });

  const jsonPath = join(root, 'shared/design-tokens.json');
  const ktPath = join(
    root,
    'apps/mobile-native/android/app/src/main/java/mx/nexara/mobile/nativeapp/ui/theme/NxTokens.kt',
  );
  const swiftPath = join(root, 'apps/mobile-native/ios/NexaraApp/UI/Enterprise/NxTokens.swift');

  const contenido = {
    json: `${JSON.stringify(tokens, null, 2)}\n`,
    kotlin: renderKotlin(tokens),
    swift: renderSwift(tokens),
  };

  if (escribir) {
    mkdirSync(dirname(jsonPath), { recursive: true });
    mkdirSync(dirname(ktPath), { recursive: true });
    mkdirSync(dirname(swiftPath), { recursive: true });
    writeFileSync(jsonPath, contenido.json, 'utf8');
    writeFileSync(ktPath, contenido.kotlin, 'utf8');
    writeFileSync(swiftPath, contenido.swift, 'utf8');
  }

  return { jsonPath, ktPath, swiftPath, tokens, contenido };
}

const isMain =
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  const result = exportarTokens(DEFAULT_ROOT);
  console.log('tokens →', result.jsonPath);
  console.log('android →', result.ktPath);
  console.log('ios →', result.swiftPath);
}
