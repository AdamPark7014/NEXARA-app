import Foundation

// MARK: - Dónde se aplica el margen general de la cotización
//
// Decisión de Adam (05-12-2026): el margen general se aplica ANTES del IVA en las cotizaciones nuevas y quien maneja la
// cotización puede cambiarlo; las que ya existían siguen DESPUÉS del IVA, sin cambiar un centavo. El total es el mismo
// número en los dos modos: lo que cambia es cómo se desglosa. La app no calcula nada con esto: lee `marginMode` de la
// cotización guardada (`GET cotizaciones/core/:id`) y pinta las cifras tal como las manda la API.
//
// Sin Mac: `CotizacionMargenModoTests`.

/// `marginMode` de la API.
///
/// - `antesIva`: subtotal, descuento, IVA, IEPS y retenciones ya traen el margen; subtotal − descuento + IVA + IEPS −
///   retenciones = total, y no hay un renglón de margen que sumar.
/// - `despuesIva`: la forma de siempre. Subtotal e IVA van sin margen y el margen se suma al final.
enum CotizacionMargenModo: String, Equatable, CaseIterable {
    case antesIva = "ANTES_IVA"
    case despuesIva = "DESPUES_IVA"

    /// Igual que `margenModoGuardado` de la API: lo que no sea exactamente `ANTES_IVA` (sin el campo, por una API vieja,
    /// o con un valor que la app no conoce) es la forma de siempre, `despuesIva`.
    static func desdeApi(_ crudo: String?) -> CotizacionMargenModo {
        crudo == CotizacionMargenModo.antesIva.rawValue ? .antesIva : .despuesIva
    }

    /// El texto exacto de cada modo («Margen antes del IVA» / «Margen después del IVA»), el mismo de Android. En iPhone
    /// las cotizaciones no se arman (se hacen en la computadora): queda listo para el día que haya selector.
    var etiqueta: String {
        switch self {
        case .antesIva: return "Margen antes del IVA"
        case .despuesIva: return "Margen después del IVA"
        }
    }

    /// La nota que acompaña a «Margen — 12 %» en «Para decidir».
    var notaDelDato: String {
        switch self {
        case .antesIva: return "Antes del IVA"
        case .despuesIva: return "Sobre el total con IVA"
        }
    }
}
