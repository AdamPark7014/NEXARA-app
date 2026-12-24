import SwiftUI
import UIKit

// MARK: - Tintas de la dirección v2 (Adam, 04-12-2026)
//
// Un tono por FAMILIA de módulos con variaciones pequeñas de tono, todas con la MISMA luminosidad
// (OKLCH L≈0.56, C≈0.19 desde la Ola 1 del 19-12): el mosaico no es un arcoíris y el glifo blanco se lee igual en todas.
// Nada de olivo ni ocre: el naranja de «Recursos» queda en terracota (tono ≤ 56°). Es el mismo cálculo
// que `NxTintas.kt` de Android; la conversión es pura y se prueba sin pantalla (`NxTintasTests`).

enum NxOklch {
    /// Luminosidad común de todas las tintas de módulo (0.56 = 4.6:1 con el glifo blanco; no se sube).
    static let lModulo: Double = 0.56
    /// Croma común (en oscuro baja 15 %: `cromaOscuro`). Ola 1 del rediseño (19-12-2026): 0.14 → 0.19 («los módulos se
    /// ven excesivamente equis»: con 0.14 el mosaico y los chips salían casi grises). Android sigue en 0.14 hasta que
    /// su hilo lo iguale (`NxTintasTest.kt`); el color que no cabe en sRGB baja su croma solo (`rgb`), la luminosidad no.
    static let cModulo: Double = 0.19
    static let cromaOscuro: Double = 0.85

    struct Rgb: Equatable {
        let r: Double
        let g: Double
        let b: Double
    }

    /// OKLCH → sRGB (0…1). Si el color queda fuera del gamut se baja el croma; la luminosidad no se mueve.
    static func rgb(l: Double, c: Double, tono: Double) -> Rgb {
        var croma = c
        for _ in 0..<24 {
            let lineal = rgbLineal(l: l, c: croma, tono: tono)
            if lineal.allSatisfy({ $0 >= -0.0005 && $0 <= 1.0005 }) {
                return Rgb(r: codificar(lineal[0]), g: codificar(lineal[1]), b: codificar(lineal[2]))
            }
            croma *= 0.93
        }
        let gris = rgbLineal(l: l, c: 0, tono: tono)
        return Rgb(r: codificar(gris[0]), g: codificar(gris[1]), b: codificar(gris[2]))
    }

    static func rgbLineal(l: Double, c: Double, tono: Double) -> [Double] {
        let h = tono * Double.pi / 180
        let a = c * cos(h)
        let b = c * sin(h)
        let l1 = l + 0.3963377774 * a + 0.2158037573 * b
        let m1 = l - 0.1055613458 * a - 0.0638541728 * b
        let s1 = l - 0.0894841775 * a - 1.2914855480 * b
        let l3 = l1 * l1 * l1
        let m3 = m1 * m1 * m1
        let s3 = s1 * s1 * s1
        let rojo = 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3
        let verde = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3
        let azul = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.7076147010 * s3
        return [rojo, verde, azul]
    }

    private static func codificar(_ lineal: Double) -> Double {
        let x = min(max(lineal, 0), 1)
        let v = x <= 0.0031308 ? 12.92 * x : 1.055 * pow(x, 1.0 / 2.4) - 0.055
        return min(max(v, 0), 1)
    }

    static func uiColor(l: Double, c: Double, tono: Double) -> UIColor {
        let v = rgb(l: l, c: c, tono: tono)
        return UIColor(red: CGFloat(v.r), green: CGFloat(v.g), blue: CGFloat(v.b), alpha: 1)
    }

    /// Luminancia relativa WCAG de un sRGB.
    static func luminanciaRelativa(_ c: Rgb) -> Double {
        func lin(_ v: Double) -> Double { v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4) }
        return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b)
    }

    /// Contraste WCAG del blanco sobre el fondo dado.
    static func contrasteConBlanco(_ fondo: Rgb) -> Double {
        1.05 / (luminanciaRelativa(fondo) + 0.05)
    }

    /// L de OKLab de un sRGB (para que las pruebas midan que las tintas comparten luminosidad).
    static func luminosidad(_ c: Rgb) -> Double {
        func lin(_ v: Double) -> Double { v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4) }
        let r = lin(c.r)
        let g = lin(c.g)
        let b = lin(c.b)
        let l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
        let m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
        let s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
        return 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s
    }

    /// Distancia entre dos tonos en grados (0…180).
    static func distanciaDeTono(_ a: Double, _ b: Double) -> Double {
        let d = abs(a - b).truncatingRemainder(dividingBy: 360)
        return d > 180 ? 360 - d : d
    }
}

/// Las cinco familias de la lanzadera «Módulos» y su tono base (grados OKLCH).
enum NxFamiliaModulo: String, CaseIterable, Identifiable {
    case clientesObra, equipo, recursos, dinero, plataforma

    var id: String { rawValue }

    var titulo: String {
        switch self {
        case .clientesObra: return "Clientes y obra"
        case .equipo: return "Equipo"
        case .recursos: return "Recursos"
        case .dinero: return "Dinero"
        case .plataforma: return "Plataforma"
        }
    }

    var tonoBase: Double {
        switch self {
        case .clientesObra: return 252
        case .equipo: return 168
        case .recursos: return 32
        case .dinero: return 318
        case .plataforma: return 256
        }
    }

    /// Plataforma va en marino oscuro (como el «Centro de control»): no compite con las demás. Mismos valores que
    /// Android `NxFamiliaModulo` (07-12): croma 0.14 y tonos más vivos; antes iOS iba apagado (0.12).
    var croma: Double {
        self == .plataforma ? 0.06 : NxOklch.cModulo
    }
    var luminosidad: Double { self == .plataforma ? 0.40 : NxOklch.lModulo }
    var luminosidadOscuro: Double { self == .plataforma ? 0.50 : NxOklch.lModulo }
}

/// Una tinta lista para pintar: relleno del mosaico (glifo blanco encima) y su versión suave para fondos.
struct NxTinta {
    let relleno: Color
    let suave: Color
}

enum NxTintas {
    /// La tinta de un módulo: el tono de su familia más `variacion` grados (−14…+14) con L y C fijas. En
    /// oscuro el croma baja 15 % y la luminosidad se mantiene. El color se resuelve con el tema vigente.
    static func deModulo(_ familia: NxFamiliaModulo, variacion: Double) -> NxTinta {
        let tono = familia.tonoBase + variacion
        let claroRelleno = NxOklch.uiColor(l: familia.luminosidad, c: familia.croma, tono: tono)
        let oscuroRelleno = NxOklch.uiColor(l: familia.luminosidadOscuro, c: familia.croma * NxOklch.cromaOscuro, tono: tono)
        let claroSuave = NxOklch.uiColor(l: 0.95, c: familia.croma * 0.25, tono: tono)
        let oscuroSuave = NxOklch.uiColor(l: 0.30, c: familia.croma * NxOklch.cromaOscuro * 0.6, tono: tono)
        return NxTinta(
            relleno: dinamico(claro: claroRelleno, oscuro: oscuroRelleno),
            suave: dinamico(claro: claroSuave, oscuro: oscuroSuave)
        )
    }

    /// Una tinta de un color fijo de la web (`--m-*` de `ui-v2.scss`): en oscuro, como la web, 12 % más negro;
    /// la suave es el mismo color transparente.
    static func deWeb(_ rgb: UInt32) -> NxTinta {
        let r = CGFloat((rgb >> 16) & 0xFF) / 255, g = CGFloat((rgb >> 8) & 0xFF) / 255, b = CGFloat(rgb & 0xFF) / 255
        let claro = UIColor(red: r, green: g, blue: b, alpha: 1)
        let oscuro = UIColor(red: r * 0.88, green: g * 0.88, blue: b * 0.88, alpha: 1)
        return NxTinta(
            relleno: dinamico(claro: claro, oscuro: oscuro),
            suave: dinamico(claro: claro.withAlphaComponent(0.12), oscuro: oscuro.withAlphaComponent(0.28))
        )
    }

    /// El color de la web para letra: en oscuro, 40 % hacia el blanco.
    static func textoDeWeb(_ rgb: UInt32) -> Color {
        let r = CGFloat((rgb >> 16) & 0xFF) / 255, g = CGFloat((rgb >> 8) & 0xFF) / 255, b = CGFloat(rgb & 0xFF) / 255
        return dinamico(
            claro: UIColor(red: r, green: g, blue: b, alpha: 1),
            oscuro: UIColor(red: r + (1 - r) * 0.4, green: g + (1 - g) * 0.4, blue: b + (1 - b) * 0.4, alpha: 1)
        )
    }

    /// Ocho tintas apagadas para las iniciales de una persona (croma bajo, tonos repartidos).
    static let numPersonas = 8

    static func dePersona(_ semilla: String) -> Color {
        let i = indiceEstable(semilla, modulo: numPersonas)
        let tono = (Double(i) * 45 + 18).truncatingRemainder(dividingBy: 360)
        let claro = NxOklch.uiColor(l: 0.52, c: 0.075, tono: tono)
        let oscuro = NxOklch.uiColor(l: 0.50, c: 0.075 * NxOklch.cromaOscuro, tono: tono)
        return dinamico(claro: claro, oscuro: oscuro)
    }

    /// El nombre de quien escribe en el chat, en el tono de su avatar (Android `textoDePersona`): AA sobre la burbuja.
    static func textoDePersona(_ semilla: String) -> Color {
        let i = indiceEstable(semilla, modulo: numPersonas)
        let tono = (Double(i) * 45 + 18).truncatingRemainder(dividingBy: 360)
        return dinamico(
            claro: NxOklch.uiColor(l: 0.46, c: 0.11, tono: tono),
            oscuro: NxOklch.uiColor(l: 0.80, c: 0.11, tono: tono)
        )
    }

    /// Mismo nombre → mismo color, siempre (no usa `hashValue`, que cambia en cada arranque).
    static func indiceEstable(_ semilla: String, modulo: Int) -> Int {
        guard modulo > 0 else { return 0 }
        // Aritmética de 32 bits, igual que Android: la misma persona tiene el mismo color en las dos apps.
        var h: Int32 = 17
        for escalar in semilla.trimmingCharacters(in: .whitespacesAndNewlines).lowercased().unicodeScalars {
            h = (h &* 31 &+ Int32(truncatingIfNeeded: escalar.value)) & 0x7fffffff
        }
        return Int(h) % modulo
    }

    private static func dinamico(claro: UIColor, oscuro: UIColor) -> Color {
        Color(uiColor: UIColor { rasgos in
            rasgos.userInterfaceStyle == .dark ? oscuro : claro
        })
    }
}

// MARK: - Acento del módulo en curso (Ola 1, 19-12-2026)

private struct NxAcentoModuloKey: EnvironmentKey {
    static let defaultValue: Color? = nil
}

private struct NxDibujoModuloKey: EnvironmentKey {
    static let defaultValue: String? = nil
}

extension EnvironmentValues {
    /// La clave del dibujo de color del módulo en pantalla (`NxIconoColor`): la leen los estados vacíos. `nil` = sin módulo.
    var nxDibujoModulo: String? {
        get { self[NxDibujoModuloKey.self] }
        set { self[NxDibujoModuloKey.self] = newValue }
    }

    /// La tinta (relleno) del módulo en que vive la pantalla. La pone `nxBrandNavBar(…, modulo:)` y la leen el chip de
    /// filtro elegido, la pestaña subrayada, las barras de avance y los estados vacíos: así un módulo se reconoce por su
    /// color en toda la pantalla y no solo por el cuadrito del mosaico. `nil` (fuera de un módulo) = el verde de marca.
    var nxAcentoModulo: Color? {
        get { self[NxAcentoModuloKey.self] }
        set { self[NxAcentoModuloKey.self] = newValue }
    }
}
