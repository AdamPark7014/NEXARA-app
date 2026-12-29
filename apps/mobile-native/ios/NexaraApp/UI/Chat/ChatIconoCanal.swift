import SwiftUI
import UIKit

/// Foto e ícono del canal (Adam, 18-12-2026; API a977eb296; Android `ChatIconoCanal`). El cuadro del canal enseña la
/// foto; si no hay, el emoji que eligió la IA sobre su color; si tampoco, las iniciales. Los directos llevan la foto
/// de la persona y no aceptan foto de canal.
enum ChatIconoCanal {
    /// `iconoColor` de la API → color. Los mismos tonos que la web y Android.
    static func color(_ nombre: String) -> Color? {
        switch nombre.trimmingCharacters(in: .whitespaces).lowercased() {
        case "azul": return Color(red: 0x25 / 255, green: 0x63 / 255, blue: 0xEB / 255)
        case "verde": return Color(red: 0x16 / 255, green: 0xA3 / 255, blue: 0x4A / 255)
        case "ambar": return Color(red: 0xD9 / 255, green: 0x77 / 255, blue: 0x06 / 255)
        case "rojo": return Color(red: 0xDC / 255, green: 0x26 / 255, blue: 0x26 / 255)
        case "morado": return Color(red: 0x7C / 255, green: 0x3A / 255, blue: 0xED / 255)
        case "teal": return Color(red: 0x0D / 255, green: 0x94 / 255, blue: 0x88 / 255)
        case "rosa": return Color(red: 0xDB / 255, green: 0x27 / 255, blue: 0x77 / 255)
        case "gris": return Color(red: 0x64 / 255, green: 0x74 / 255, blue: 0x8B / 255)
        default: return nil
        }
    }

    /// Los directos y los documentos no llevan foto de canal.
    static func llevaFoto(kind: String) -> Bool {
        let k = kind.uppercased()
        return k != "DIRECT" && k != "DOCUMENT"
    }

    /// `chat:channel-updated` trae solo lo que cambió: se mezcla sin borrar lo demás.
    static func mezclar(_ canal: ChatChannelRow, _ payload: [String: Any]) -> ChatChannelRow {
        var copia = canal
        if payload.keys.contains("topic") { copia.topic = StockParse.str(payload["topic"]) }
        if payload.keys.contains("fotoUrl") { copia.fotoUrl = StockParse.str(payload["fotoUrl"]) }
        if payload.keys.contains("icono") || payload.keys.contains("iconoColor") {
            copia.icono = StockParse.str(payload["icono"])
            copia.iconoColor = StockParse.str(payload["iconoColor"])
        }
        return copia
    }
}

/// El cuadro de un canal (no directo): foto, emoji sobre su color, glifo de su tipo o iniciales.
struct ChatCuadroCanal: View {
    let canal: ChatChannelRow
    var lado: CGFloat = 52

    @State private var foto: UIImage?

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: lado * 0.27, style: .continuous)
                .fill(fondo)
            if let foto {
                Image(uiImage: foto)
                    .resizable()
                    .aspectRatio(contentMode: .fill)
            } else if !canal.icono.isEmpty {
                Text(canal.icono)
                    .font(NxFont.fijo(size: lado * 0.5))
            } else if case .glifo(let tipo) = ChatGlifoRules.contenido(canal: canal, hayFoto: false) {
                // Sin foto ni ícono del API: el glifo de su tipo (herramienta, candado, megáfono o #), 20-12-2026.
                ChatGlifoCanal(tipo: tipo, lado: lado)
            } else {
                Text(ChatV2Rules.monograma(canal.name))
                    .font(NxFont.fijo(size: lado * 0.35, weight: .bold))
                    .foregroundStyle(Color.white)
            }
        }
        .frame(width: lado, height: lado)
        .clipShape(Circle())
        .accessibilityHidden(true)
        .task(id: canal.fotoUrl) { await cargar() }
    }

    private var fondo: Color {
        if !canal.icono.isEmpty, let c = ChatIconoCanal.color(canal.iconoColor) { return c }
        // El glifo trae su propio tinte suave (estilo de listas v4): debajo va la tarjeta, no un color lleno.
        if foto == nil, case .glifo = ChatGlifoRules.contenido(canal: canal, hayFoto: false) { return NxColors.card }
        return NxTintas.dePersona(canal.name)
    }

    @MainActor
    private func cargar() async {
        foto = nil
        guard !canal.fotoUrl.isEmpty else { return }
        if let datos = try? await AuthenticatedAssetLoader.shared.data(for: canal.fotoUrl), let img = UIImage(data: datos) {
            foto = img
        }
    }
}
