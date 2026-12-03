import SwiftUI
import UIKit

// MARK: - Tabla de color de Android (paridad exacta)

/// Los colores de la app Android, con los MISMOS valores: `NxColors` +
/// `NxLightPalette` + `NxUi` (`ui/enterprise/*.kt`) y los colores de dominio de
/// `CoreActivityRules` (VERDE, NARANJA, ROJO…).
///
/// Es la única tabla de color de iOS. Los nombres viejos (`NxBrand`, `NxSurface`,
/// `NxTone`, `CorePalette`, `CoreExtrasSemaforo`) apuntan aquí en vez de llevar
/// sus propios números. Todos son FIJOS, sin variante oscura: la app se pinta
/// siempre en claro (`UIUserInterfaceStyle = Light`), igual que Android.
enum NxColors {
    // ── Marca (valores de NxTokens.Light, exportados desde la web) ───────────
    /// Verde de Core (`--ui-brand` web): botones, pestaña activa, chips, enlaces.
    static let brand = NxTokens.Light.brand
    /// Texto de marca sobre fondo claro y suave.
    static let brandText = NxTokens.Light.brandText
    /// Superficies fuertes con letra blanca (`--ui-brand-press`).
    static let brandDeep = NxTokens.Light.brandPress
    /// Fondo de chips, iconos y baldosas.
    static let brandSoft = NxTokens.Light.brandSoft
    /// Pastilla activa, bordes de marca.
    static let brandSoft2 = NxTokens.Light.brandSoft2
    /// Tinte de superficie (círculo del estado vacío, tarjetas destacadas).
    static let brandTint = NxTokens.Light.brandSoft
    /// Verde de hover de marca para gráficas e insignias.
    static let accent = NxTokens.Light.brandHover

    // ── Texto ───────────────────────────────────────────────────────────────
    /// Texto principal.
    static let fg = NxTokens.Light.fg
    /// Texto secundario que SÍ hay que leer.
    static let fg2 = NxTokens.Light.fg2
    /// Texto terciario (metadatos, iconos inactivos).
    static let muted = NxTokens.Light.fg3
    /// Solo deshabilitado.
    static let fg4 = rgb(0xA3ADBA)

    // ── Superficies y bordes ────────────────────────────────────────────────
    /// Fondo de TODAS las pantallas (`--ui-bg` de Core).
    static let surface = NxTokens.Light.bg
    /// Tarjetas (`--ui-surface`).
    static let card = NxTokens.Light.surface
    /// Superficie hundida (pista de progreso, campo de solo lectura).
    static let sunken = NxTokens.Light.surface2
    /// Borde por omisión de tarjeta, campo y botón secundario.
    static let border = NxTokens.Light.border
    /// Separadores internos (entre filas, entre celdas).
    static let borderSubtle = NxTokens.Light.borderSubtle
    /// Divisor de sección, contorno de campos y botones de contorno.
    static let borderStrong = NxTokens.Light.borderStrong

    // ── Semánticos ──────────────────────────────────────────────────────────
    static let success = NxTokens.Light.success
    static let successSoft = NxTokens.Light.successSoft
    static let warning = NxTokens.Light.warning
    static let warningSoft = NxTokens.Light.warningSoft
    /// Texto sobre `warningSoft` (`--ui-warning-text`).
    static let warningText = rgb(0x9A5B06)
    static let danger = NxTokens.Light.danger
    static let dangerSoft = NxTokens.Light.dangerSoft
    /// Texto sobre `dangerSoft` (`--ui-danger-text`).
    static let dangerText = rgb(0xB42020)
    static let info = NxTokens.Light.info
    static let infoSoft = NxTokens.Light.infoSoft

    // ── Categorías (del logotipo). Color de TIPO, nunca de estado. ──────────
    /// Cielo: Redes.
    static let categorySky = NxTokens.Light.accentSky
    /// Magenta: Acceso.
    static let categoryMagenta = NxTokens.Light.accentMagenta
    /// Naranja: Obra.
    static let categoryOrange = NxTokens.Light.accentOrange
    /// CCTV va en el teal de marca.
    static let categoryCctv = brand

    // ── Dominio (`CoreActivityRules` de Android) ────────────────────────────
    static let verde = rgb(0x16A34A)
    static let naranja = rgb(0xD97706)
    static let rojo = rgb(0xDC2626)
    static let azul = rgb(0x2563EB)
    static let morado = rgb(0x7C3AED)
    static let gris = rgb(0x94A3B8)
    static let cian = rgb(0x0284C7)

    /// Color fijo desde `0xRRGGBB`.
    static func rgb(_ hex: UInt32, alpha: Double = 1) -> Color {
        Color(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255,
            opacity: alpha
        )
    }
}

// MARK: - Firma NEXARA v3 (espectro del logotipo)

/// Espectro del logotipo (teal → cielo → magenta → naranja), el mismo `--ui-spectrum` de la
/// web y `NxSpectrum` de Android. Adorno de marca: nunca lleva significado de estado.
enum NxSpectrum {
    static let teal = NxColors.rgb(0x1FB89A)
    static let sky = NxColors.rgb(0x3AA9CC)
    static let magenta = NxColors.rgb(0xA64CA6)
    static let orange = NxColors.rgb(0xEE8A2A)
    static let colors: [Color] = [teal, sky, magenta, orange]
    static let horizontal = LinearGradient(colors: colors, startPoint: .leading, endPoint: .trailing)
    /// Marino de la NAS para bandas de noche (antes #0D0F12).
    static let night = NxColors.rgb(0x070B12)
}

/// Hilo del espectro a todo lo ancho (2 pt por omisión).
struct NxSpectrumLine: View {
    var height: CGFloat = 2

    var body: some View {
        NxSpectrum.horizontal
            .frame(maxWidth: .infinity)
            .frame(height: height)
            .accessibilityHidden(true)
    }
}

// MARK: - Marca NEXARA (nombres de siempre, valores de Android)

/// Paleta de marca. Única fuente de los tonos de marca de la app: nada de
/// `Color(red:…)` sueltos ni `.teal` en las pantallas. El color de acento global
/// (`Color.accentColor`) sale de `Assets.xcassets/AccentColor` con el mismo verde;
/// su variante oscura es BLANCA a propósito: el único sitio de la app que se pinta
/// con rasgo oscuro es la barra superior verde del portal (`nxBrandNavBar(estilo:
/// .portal)`), y ahí los botones y la flecha de volver tienen que salir en blanco, como
/// en Android. La barra de Core es clara (28-10): su flecha va en #14171F
/// (`NxBarraSuperior`).
///
/// Los valores salen de `NxColors` (paridad exacta con Android). Los colores
/// semánticos NO son marca y siguen en `NxTone` / `CorePalette`.
enum NxBrand {
    /// #168570 — botones, iconos, acentos.
    static let primary = NxColors.brand
    /// #0F5F4F — superficies con texto blanco encima (baldosa del logo, tarjeta de jornada).
    static let dark = NxColors.brandDeep
    /// #E7F5F1 — fondo suave de baldosas e iconos.
    static let soft = NxColors.brandSoft
    /// #F2FAF8 — tinte de superficie (fondos de pantalla de acceso).
    static let surface = NxColors.brandTint
    /// #4FC4A8 — el teal aclarado del modo oscuro de Android. La app ya no tiene
    /// modo oscuro; se conserva para quien lo use en gráficas.
    static let light = NxColors.rgb(0x4FC4A8)

    /// Antes cambiaba con el modo oscuro; hoy es el verde de marca fijo (#168570).
    static let adaptive = NxColors.brand

    /// Fondo suave de baldosa: #E7F5F1.
    static let softFill = NxColors.brandSoft

    /// Texto de marca legible sobre fondo claro y suave: #12715E.
    static let text = NxColors.brandText
    /// Suave 2 (#CFECE4): pastilla activa, bordes de marca.
    static let soft2 = NxColors.brandSoft2
    /// Teal profundo de la tarjeta de jornada (letras blancas).
    static let deep = NxColors.brandDeep
    /// Degradado de la tarjeta de jornada de Inicio (`movil-inicio.png`).
    static let heroGradient = LinearGradient(
        colors: [
            NxColors.accent,           // #2BBD9D
            NxColors.rgb(0x1A8A73),    // #1A8A73
            NxColors.brandDeep,        // #0F5F4F
        ],
        startPoint: .topTrailing,
        endPoint: .bottomLeading
    )

    // MARK: Acentos de categoría (del logotipo). Color de TIPO, nunca de estado.

    /// Cielo #3AA9CC: Redes.
    static let categorySky = NxColors.categorySky
    /// Magenta #A64CA6: Acceso.
    static let categoryMagenta = NxColors.categoryMagenta
    /// Naranja #EE8A2A: Obra.
    static let categoryOrange = NxColors.categoryOrange
    /// CCTV va en el teal de marca.
    static let categoryCctv = NxColors.categoryCctv

    /// Color de categoría por tipo de actividad (mismo mapa que Android `categoryColor`).
    static func category(_ coreKind: String?) -> Color {
        switch (coreKind ?? "").trimmingCharacters(in: .whitespaces).lowercased() {
        case "obra": return categoryOrange
        case "proyecto": return categorySky
        case "comercial": return categoryMagenta
        case "servicio": return categoryCctv
        default: return adaptive
        }
    }

    /// Antes daba un color con variante clara y oscura. La app es solo clara
    /// (como Android), así que devuelve siempre el valor claro; `dark` se ignora.
    static func dynamic(light: UInt32, dark: UInt32) -> Color {
        NxColors.rgb(light)
    }
}

// MARK: - Superficies y texto (valores de Android, fijos)

/// Tonos neutros de pantalla. Mismos valores que `NxLightPalette` de Android.
enum NxSurface {
    /// Fondo de pantalla: #F8FAFC (no el `systemGroupedBackground` de iOS).
    static let screen = NxColors.surface
    /// Tarjeta: blanco.
    static let card = NxColors.card
    /// Superficie hundida (pista de progreso, paso pendiente): #F1F5F9.
    static let sunken = NxColors.sunken
    /// Filo de tarjeta: #E2E8F0.
    static let border = NxColors.border
    /// Separador interno: #EEF2F6.
    static let borderSubtle = NxColors.borderSubtle
    /// Filo fuerte (botón secundario, contorno de campo): #CBD5E1.
    static let borderStrong = NxColors.borderStrong
    /// Texto principal: #0F172A.
    static let fg = NxColors.fg
    /// Texto secundario que hay que leer: #475569.
    static let fg2 = NxColors.fg2
    /// Texto terciario: #6B7889 (≈4.6:1).
    static let muted = NxColors.muted
    /// Solo deshabilitado: #94A3B8.
    static let fg4 = NxColors.fg4
}

// MARK: - Iconos (SF Symbols en lugar de emojis)

/// Icono SF Symbol dentro de una baldosa redondeada con fondo suave.
/// Sustituye a los emojis decorativos de encabezados y estados vacíos.
struct NxIconBadge: View {
    let systemName: String
    var tint: Color = NxBrand.primary
    var size: CGFloat = 36
    var circle: Bool = false

    var body: some View {
        Image(systemName: systemName)
            .symbolRenderingMode(.hierarchical)
            .font(.system(size: size * 0.46, weight: .semibold))
            .foregroundStyle(tint)
            .frame(width: size, height: size)
            .background(
                tint.opacity(0.14),
                in: RoundedRectangle(cornerRadius: circle ? size / 2 : size * 0.28, style: .continuous)
            )
            .accessibilityHidden(true)
    }
}

/// Texto con un SF Symbol al frente, alineado a la primera línea.
/// Sustituye a los textos que empezaban con emoji.
struct NxIconText: View {
    let systemName: String
    let text: String
    var tint: Color? = nil

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 5) {
            Image(systemName: systemName)
                .symbolRenderingMode(.hierarchical)
                // Sin tinte hereda el estilo del texto que lo rodea.
                .foregroundStyle(tint.map { AnyShapeStyle($0) } ?? AnyShapeStyle(HierarchicalShapeStyle.primary))
                .accessibilityHidden(true)
            Text(text)
        }
    }
}
