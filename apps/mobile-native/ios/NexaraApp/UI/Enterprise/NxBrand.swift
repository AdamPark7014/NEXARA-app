import SwiftUI
import UIKit

// MARK: - Tabla de color de Android (paridad exacta)

/// Única tabla de color de iOS, con los valores de `NxTokens` (generados de la web por
/// `scripts/tokens/exportar-tokens.mjs`; nunca a mano). Cada color es DINÁMICO: toma
/// `NxTokens.Light` o `NxTokens.Dark` según el tema, así que una pantalla que solo usa estos
/// nombres ya trae el tema oscuro. (Hoy `Info.plist` fija `UIUserInterfaceStyle = Light`, igual
/// que Android; el día que se abra el oscuro no hay que tocar pantallas.)
///
/// Los nombres viejos (`NxBrand`, `NxSurface`, `NxTone`, `CorePalette`, `CoreExtrasSemaforo`)
/// apuntan aquí en vez de llevar sus propios números.
///
/// Regla de texto (SISTEMA-APPS): el texto semántico SIEMPRE usa `successText`, `warningText`,
/// `dangerText`, `infoText`, `neutralText` o `brandText` (AA). `success`, `warning`, `danger` e
/// `info` a secas son RELLENOS (fondos, puntos, barras), nunca letra chica.
enum NxColors {
    /// Color con variante clara y oscura tomada de los tokens.
    private static func dyn(_ light: Color, _ dark: Color) -> Color {
        Color(uiColor: UIColor { traits in
            UIColor(traits.userInterfaceStyle == .dark ? dark : light)
        })
    }

    // ── Marca ───────────────────────────────────────────────────────────────
    /// Verde de Core (`--ui-brand` web): relleno de botones, pestaña activa, bordes de chip.
    static let brand = dyn(NxTokens.Light.brand, NxTokens.Dark.brand)
    /// Texto verde sobre fondo claro (AA): enlaces, chip de filtro elegido, acciones de texto.
    /// 16-12-2026 (maquetas aprobadas, `tokens-estilo.json` `acc`): #0b7a63 en claro, #4cc7ab en oscuro.
    static let brandText = dyn(rgb(0x0B7A63), rgb(0x4CC7AB))
    /// Superficies fuertes con letra blanca (`--ui-brand-press`).
    static let brandDeep = dyn(NxTokens.Light.brandPress, NxTokens.Dark.brandPress)
    /// Letra y glifo de marca SOBRE un relleno suave (chip de filtro elegido): el verde profundo de siempre en claro y el
    /// verde de texto en oscuro. `brandDeep` es una superficie, no una tinta: en oscuro mide 1.69:1 sobre `brandSoft2`.
    static let brandSobreSuave = dyn(NxTokens.Light.brandPress, NxTokens.Dark.brandText)
    /// Fondo de chips, iconos y baldosas.
    static let brandSoft = dyn(NxTokens.Light.brandSoft, NxTokens.Dark.brandSoft)
    /// Pastilla activa, bordes de marca.
    static let brandSoft2 = dyn(NxTokens.Light.brandSoft2, NxTokens.Dark.brandSoft2)
    /// Tinte de superficie (círculo del estado vacío, tarjetas destacadas).
    static let brandTint = dyn(NxTokens.Light.brandSoft, NxTokens.Dark.brandSoft)
    /// Verde de hover de marca para gráficas e insignias.
    static let accent = dyn(NxTokens.Light.brandHover, NxTokens.Dark.brandHover)

    // ── Botón principal (maquetas aprobadas 16-12-2026) ─────────────────────
    /// Tinta: el botón principal es oscuro sobre claro y claro sobre oscuro (`pri`), como Apple. Uno por zona.
    static let primario = dyn(rgb(0x0B1220), rgb(0xEEF2F7))
    /// Letra sobre `primario` (`pritx`).
    static let primarioTexto = dyn(Color.white, rgb(0x07090C))
    /// Fondo de lo elegido (pestaña activa, fila marcada): `sel`.
    static let seleccion = dyn(rgb(0x0F172A, alpha: 0.06), Color.white.opacity(0.07))
    /// Retícula fina del fondo (`grid`).
    static let reticula = dyn(rgb(0x0F172A, alpha: 0.035), Color.white.opacity(0.022))

    // ── Texto ───────────────────────────────────────────────────────────────
    // Maquetas aprobadas (16-12-2026, `tokens-estilo.json`): tx, mu y mu2.
    /// Texto principal.
    static let fg = dyn(rgb(0x0B1220), rgb(0xEEF2F7))
    /// Texto secundario que SÍ hay que leer.
    static let fg2 = dyn(rgb(0x4B5568), rgb(0xA3ACBA))
    /// Texto de apoyo: el gris MÁS CLARO permitido para letra (≥ 5:1 sobre la tarjeta).
    static let muted = dyn(rgb(0x5A6578), rgb(0x8D97A8))
    /// Antes un gris más claro «solo para deshabilitado» (1.9:1). Ya no hay nada más claro que `fg-3`.
    static let fg4 = muted

    // ── Superficies y bordes ────────────────────────────────────────────────
    // Capa PROPIA de iOS sobre los tokens generados (`NxTokens`, que sale de `ui-tokens.scss` y también lo consume
    // Android): el oscuro es el grafito de la maqueta (fondo < tarjeta < elevada, #0b0f14 / #131a22 / #1a222c, en vez
    // del azul marino de la web) y el contorno de campos y chips es el `--ui-field-border` de la web (3:1), que el
    // exportador de tokens todavía no trae. Cuando el exportador los incluya, esta capa se reduce a `dyn(Light, Dark)`.
    // 16-12-2026: los de las maquetas aprobadas (`ink` #07090c, `card` #10141a, `card2` #161b23); la tarjeta se despega
    // del fondo con su filo de 1 px (`line`), no con un gris más claro.
    private static let oscuroFondo = rgb(0x07090C)
    private static let oscuroTarjeta = rgb(0x10141A)
    private static let oscuroHoja = rgb(0x0C1015)
    private static let claroFondo = rgb(0xF3F4F6)
    /// Fondo de TODAS las pantallas (`--ui-bg` de Core).
    static let surface = dyn(claroFondo, oscuroFondo)
    /// El mismo fondo, como `UIColor` dinámico (para lo que SwiftUI no pinta: el fondo de la ventana).
    static let uiSurface = UIColor { traits in
        UIColor(traits.userInterfaceStyle == .dark ? oscuroFondo : claroFondo)
    }
    /// El verde de texto de marca, como `UIColor` dinámico: el tinte de las ventanas (alertas y hojas del sistema), que con
    /// el verde de relleno (#168570) daban 4.06:1 sobre el fondo gris de la alerta.
    static let uiBrandText = UIColor { traits in
        UIColor(traits.userInterfaceStyle == .dark ? rgb(0x4CC7AB) : rgb(0x0B7A63))
    }
    /// Tarjetas (`--ui-surface`).
    static let card = dyn(NxTokens.Light.surface, oscuroTarjeta)
    /// Lo que flota sobre la pantalla (hojas): en claro es el fondo; en oscuro, un punto sobre el fondo y por debajo de la
    /// tarjeta. Más clara que la tarjeta, los campos y grupos de la hoja se veían hundidos; de la pantalla la separan el
    /// velo y `filoDeHoja`.
    static let elevada = dyn(claroFondo, oscuroHoja)
    /// Superficie hundida (pista de progreso, campo de solo lectura).
    static let sunken = dyn(rgb(0xF5F6F8), rgb(0x0B0E13))
    /// Borde por omisión de tarjeta, campo y botón secundario.
    static let border = dyn(rgb(0x0F172A, alpha: 0.09), Color.white.opacity(0.08))
    /// Filo de una TARJETA (Ola 1, 19-12-2026): nada en claro (blanco sobre el gris del fondo, como una lista agrupada de
    /// iOS) y el mismo hilo de 8 % en oscuro, donde la tarjeta y el fondo son casi el mismo gris.
    static let bordeDeTarjeta = dyn(Color.clear, Color.white.opacity(0.08))
    /// Separadores internos (entre filas, entre celdas).
    static let borderSubtle = dyn(rgb(0x0F172A, alpha: 0.06), Color.white.opacity(0.06))
    /// Divisor de sección, contorno de campos, chips y botones de contorno: 3:1 contra la superficie (WCAG 1.4.11).
    static let borderStrong = dyn(rgb(0x7D8799), rgb(0x5F6E85))
    /// Contorno de los campos en reposo: suave, uno solo en toda la app (Android `BorderField`).
    static let campo = dyn(rgb(0xBCC5D2), rgb(0x3A4658))
    /// Filo de lo que debe despegarse del fondo en OSCURO (héroe de Inicio, hoja, tarjeta oscura): superficies de 1.1:1
    /// entre sí no se separan; el filo `#5F6E85` da 3.1 a 3.7:1 contra ellas (WCAG 1.4.11). En claro no se dibuja.
    static let filoDeElevacion = dyn(Color.clear, rgb(0x5F6E85))
    /// El filo de una hoja en oscuro: un hilo claro y neutro. El gris azulado de arriba se leía como un marco en los costados.
    static let filoDeHoja = dyn(Color.clear, Color.white.opacity(0.14))
    /// Rojo de la insignia con número (blanco encima): el mismo #dc2626 en claro y en oscuro (4.8:1; el rojo
    /// claro del oscuro, #ef4444, daba 3.8:1).
    static let insignia = rgb(0xDC2626)

    // ── Semánticos ──────────────────────────────────────────────────────────
    /// RELLENOS (fondos, puntos, barras). Para letra: `successText` y compañía.
    static let success = dyn(NxTokens.Light.success, NxTokens.Dark.success)
    static let successSoft = dyn(NxTokens.Light.successSoft, NxTokens.Dark.successSoft)
    static let warning = dyn(NxTokens.Light.warning, NxTokens.Dark.warning)
    static let warningSoft = dyn(NxTokens.Light.warningSoft, NxTokens.Dark.warningSoft)
    static let danger = dyn(NxTokens.Light.danger, NxTokens.Dark.danger)
    static let dangerSoft = dyn(NxTokens.Light.dangerSoft, NxTokens.Dark.dangerSoft)
    static let info = dyn(NxTokens.Light.info, NxTokens.Dark.info)
    static let infoSoft = dyn(NxTokens.Light.infoSoft, NxTokens.Dark.infoSoft)
    /// TEXTO semántico (AA sobre blanco y sobre su `*Soft`).
    // Maquetas aprobadas (16-12-2026): ok, warn, bad, info y neu, AA sobre su tarjeta en los dos temas.
    static let successText = dyn(rgb(0x0B7A63), rgb(0x5FD3B6))
    static let warningText = dyn(rgb(0x855600), rgb(0xF2C14E))
    static let dangerText = dyn(rgb(0xB3401C), rgb(0xF29478))
    static let infoText = dyn(rgb(0x0F6A85), rgb(0x7CC4DC))
    static let neutralText = dyn(rgb(0x4B5568), rgb(0xB8C1CF))

    // ── Categorías (del logotipo). Color de TIPO, nunca de estado. ──────────
    /// Cielo: Redes.
    static let categorySky = dyn(NxTokens.Light.accentSky, NxTokens.Dark.accentSky)
    /// Magenta: Acceso.
    static let categoryMagenta = dyn(NxTokens.Light.accentMagenta, NxTokens.Dark.accentMagenta)
    /// Naranja: Obra.
    static let categoryOrange = dyn(NxTokens.Light.accentOrange, NxTokens.Dark.accentOrange)
    /// CCTV va en el teal de marca.
    static let categoryCctv = brand

    // ── Dominio (`CoreActivityRules` de Android) ────────────────────────────
    // Antes eran hex sueltos (#16A34A, #D97706…) con 3:1 de contraste. Ahora son los tokens de
    // TEXTO semántico: sirven igual de letra que de punto o barra, y pasan AA.
    static let verde = successText
    static let naranja = warningText
    static let rojo = dangerText
    static let azul = infoText
    static let morado = categoryMagenta
    static let gris = neutralText
    static let cian = infoText

    /// Color fijo desde `0xRRGGBB`. Solo para adornos de marca (espectro, hero oscuro); el color
    /// de interfaz sale de los tokens de arriba.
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
    static let horizontal = LinearGradient(colors: [teal, teal], startPoint: .leading, endPoint: .trailing)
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
    /// Plano (SISTEMA-APPS, ronda 2: ningún degradado): los tres tonos son el verde profundo.
    static let heroGradient = LinearGradient(
        colors: [
            NxColors.brandDeep,
            NxColors.brandDeep,
            NxColors.brandDeep,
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
