import SwiftUI

// MARK: - Cifras de dinero (Ola 2 del rediseño, 19-12-2026)
//
// «$297,134.00» a un solo tamaño hace que los centavos compitan con los pesos: en una lista el ojo lee «.00» tanto
// como «$297,134». Las apps de dinero (Apple Wallet, Cash App, Mercado Pago) bajan los centavos. Este es el ÚNICO
// helper: recibe el texto ya formateado por quien corresponda (`NxFormat.mxn`, `CotizacionesRules.pesos`, …) y
// devuelve un `Text` con los centavos más chicos. Si el texto no trae centavos reconocibles («$1,235», «—», «Sin
// dato»), lo pinta tal cual: es seguro llamarlo con cualquier cifra.

enum NxDinero {

    /// Parte «$297,134.00» en el entero («$297,134») y lo que va chico («.00»). Todo lo que sigue al punto decimal va
    /// en el trozo chico, así «$1,234.50 MXN» queda «$1,234» + «.50 MXN». Sin centavos de dos dígitos precedidos de un
    /// número: (valor, «»).
    static func partir(_ valor: String) -> (entero: String, centavos: String) {
        guard let punto = valor.lastIndex(of: ".") else { return (valor, "") }
        guard let antes = valor[..<punto].last, antes.isNumber else { return (valor, "") }
        let despues = valor[valor.index(after: punto)...]
        let digitos = despues.prefix(while: { $0.isNumber })
        guard digitos.count == 2 else { return (valor, "") }
        // Tras los dos dígitos solo puede venir el final o un espacio («.50 MXN»); si no, no es dinero.
        let resto = despues.dropFirst(2)
        if let siguiente = resto.first, siguiente != " " { return (valor, "") }
        return (String(valor[..<punto]), String(valor[punto...]))
    }

    /// El texto con los centavos en `centavos` (una fuente menor que `fuente`). Tabular, para que las cifras de una
    /// columna se alineen. El color lo pone quien llama (`.foregroundStyle` devuelve `Text` en iOS 17).
    static func texto(_ valor: String, fuente: Font, centavos: Font) -> Text {
        let partes = partir(valor)
        if partes.centavos.isEmpty {
            return Text(valor).font(fuente).monospacedDigit()
        }
        return Text(partes.entero).font(fuente).monospacedDigit()
            + Text(partes.centavos).font(centavos).monospacedDigit()
    }

    // MARK: Atajos con la escala de cinco tamaños

    /// La cifra protagonista de una tarjeta o tira (22 negrita); centavos a 13.
    static func cifra(_ valor: String) -> Text {
        texto(valor, fuente: NxType.cifra, centavos: NxFont.texto(13, weight: .semibold, relativeTo: .footnote))
    }

    /// Un total o un monto de encabezado (17 seminegrita); centavos a 12.
    static func total(_ valor: String) -> Text {
        texto(valor, fuente: NxType.titleMedium, centavos: NxFont.texto(12, weight: .semibold, relativeTo: .caption))
    }

    /// El monto de una fila de lista (15 seminegrita); centavos a 12.
    static func fila(_ valor: String) -> Text {
        texto(valor, fuente: NxType.titleSmall, centavos: NxFont.texto(12, weight: .medium, relativeTo: .caption))
    }

    /// Una cifra dentro de un párrafo o de una línea secundaria (13); centavos a 12.
    static func nota(_ valor: String) -> Text {
        texto(valor, fuente: NxType.bodySmall, centavos: NxFont.texto(12, weight: .regular, relativeTo: .caption))
    }
}
