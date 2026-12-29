import SwiftUI

// Las palomitas de un mensaje PROPIO y los dos colores propios del chat — paridad Android `ChatRecibo.kt`
// (07-12-2026). Una palomita = enviado (nadie lo tiene), dos = entregado (alguien ya lo tiene), dos en celeste =
// leído por todos. La cuenta la hace la API (`chat-receipt.ts`); aquí solo se lee su `state`.

enum ChatReciboRules {
    enum Estado: Equatable { case enviado, entregado, leido }

    /// Sin recibo (recién enviado, API anterior o estado desconocido) cuenta como enviado: nunca se inventa un «leído».
    static func estado(_ recibo: ChatReceiptRow?) -> Estado {
        switch recibo?.state.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "read": return .leido
        case "delivered": return .entregado
        default: return .enviado
        }
    }

    static func texto(_ estado: Estado) -> String {
        switch estado {
        case .enviado: return "Enviado"
        case .entregado: return "Entregado"
        case .leido: return "Leído"
        }
    }

    /// Lo que lee VoiceOver; en grupos con varios destinatarios, cuántos lo vieron («Entregado, visto por 2 de 5»).
    static func descripcion(_ recibo: ChatReceiptRow?) -> String {
        let e = estado(recibo)
        let destinatarios = recibo?.recipientCount ?? 0
        let vistos = recibo?.readCount ?? 0
        if e == .entregado && destinatarios > 1 && vistos > 0 {
            return "\(texto(e)), visto por \(vistos) de \(destinatarios)"
        }
        return texto(e)
    }
}

/// Los colores propios del chat, en un solo lugar para la burbuja y sus palomitas (mismos valores que Android).
enum ChatColores {
    /// Mi burbuja: un paso más hondo que el verde de marca; el blanco encima da 5.6:1.
    static let burbujaPropia = Color(.sRGB, red: 0x12 / 255.0, green: 0x75 / 255.0, blue: 0x62 / 255.0, opacity: 1)
    /// «Leído»: celeste claro sobre mi burbuja, la convención que la gente ya conoce de su mensajería.
    static let leido = Color(.sRGB, red: 0xBA / 255.0, green: 0xE6 / 255.0, blue: 0xFD / 255.0, opacity: 1)
    /// Texto secundario (hora, «editado») sobre mi burbuja.
    static let metaPropia = Color.white.opacity(0.8)
}

/// Una palomita (enviado), dos (entregado) o dos en celeste (leído), siempre del mismo tamaño y sin fondo.
/// Enviado y entregado se distinguen por la forma; leído, además, por el color.
struct ChatPalomitas: View {
    let recibo: ChatReceiptRow?

    private var estado: ChatReciboRules.Estado { ChatReciboRules.estado(recibo) }

    var body: some View {
        let tinta = estado == .leido ? ChatColores.leido : ChatColores.metaPropia
        ZStack(alignment: .leading) {
            Image(systemName: "checkmark")
            if estado != .enviado {
                Image(systemName: "checkmark")
                    .offset(x: 5)
            }
        }
        .font(NxFont.fijo(size: 11, weight: .bold))
        .foregroundStyle(tinta)
        .frame(width: 18, height: 14, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(ChatReciboRules.descripcion(recibo))
        .accessibilityIdentifier("chat-palomitas")
    }
}
