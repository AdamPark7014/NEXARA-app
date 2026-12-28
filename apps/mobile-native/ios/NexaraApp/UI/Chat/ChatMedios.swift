import CoreGraphics
import Foundation

/// Un sticker de mi colección (`GET chat/stickers`).
struct ChatStickerPropio: Identifiable, Equatable {
    let id: Int64
    let url: String

    init(id: Int64, url: String) {
        self.id = id
        self.url = url
    }

    init(raw: [String: Any]) {
        id = ConsoleHelpers.mapInt64(raw, "id") ?? 0
        url = ConsoleHelpers.mapStr(raw, "url")
    }
}

/// Mensajes de video y stickers propios. Un mensaje es una cosa u otra por la carpeta donde lo guardó el servidor
/// (`apps/api/src/chat/medios-chat.ts`), igual que en Android y en la web.
enum ChatMedios {
    static let videoMaxSeg: Double = 60
    static let nombreSticker = "sticker.webp"
    static let ladoSticker: CGFloat = 512
    /// Hasta aquí el video se baja solo al verlo en la conversación; uno más largo espera al toque, para cuidar los datos.
    static let videoSoloMs = 20_000
    private static let carpetaVideos = "/uploads/chat/videos/"
    private static let carpetaStickers = "/uploads/chat/stickers/"

    /// El demo guarda lo que se graba como `data:`; ahí manda el nombre.
    static func esVideo(url: String, nombre: String = "") -> Bool {
        url.hasPrefix(carpetaVideos) || (url.hasPrefix("data:") && etiqueta(nombre) == "Mensaje de video")
    }

    static func esSticker(url: String, nombre: String = "") -> Bool {
        url.hasPrefix(carpetaStickers) || (url.hasPrefix("data:") && nombre == nombreSticker)
    }

    /// Cómo se lee en la lista y al citarlo; `nil` si es otro archivo. Los nombres los pone el servidor.
    static func etiqueta(_ nombre: String) -> String? {
        let limpio = nombre.trimmingCharacters(in: .whitespacesAndNewlines)
        if limpio == nombreSticker { return "Sticker" }
        return limpio.hasPrefix("mensaje-de-video.") ? "Mensaje de video" : nil
    }

    /// Cuánto se puede mover la foto sin dejar un hueco dentro del cuadro.
    static func limitar(_ desplazamiento: CGFloat, ladoFoto: CGFloat, zoom: CGFloat, cuadro: CGFloat) -> CGFloat {
        let sobra = max((ladoFoto * zoom - cuadro) / 2, 0)
        return min(max(desplazamiento, -sobra), sobra)
    }

    /// El cuadro que se ve, en pixeles de la foto. `x` y `y`: cuánto se movió la foto en pantalla.
    static func recorte(ancho: CGFloat, alto: CGFloat, zoom: CGFloat, x: CGFloat, y: CGFloat, cuadro: CGFloat) -> CGRect {
        let corto = min(ancho, alto)
        guard corto > 0, cuadro > 0, zoom > 0 else { return CGRect(x: 0, y: 0, width: max(corto, 0), height: max(corto, 0)) }
        let escala = cuadro / corto * zoom
        let lado = min(cuadro / escala, corto)
        let izquierda = min(max(ancho / 2 - x / escala - lado / 2, 0), ancho - lado)
        let arriba = min(max(alto / 2 - y / escala - lado / 2, 0), alto - lado)
        return CGRect(x: izquierda, y: arriba, width: lado, height: lado)
    }
}
