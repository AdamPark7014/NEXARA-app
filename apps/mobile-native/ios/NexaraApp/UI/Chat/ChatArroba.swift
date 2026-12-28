import SwiftUI

/// Alguien a quien se puede arrobar en esta conversación (`GET chat/channels/:id/mencionables`). Android `ChatMencionableDto`.
struct ChatMencionable: Identifiable, Equatable {
    let id: Int64
    let nombre: String
    let puesto: String
    let avatarUrl: String
    /// `false`: canal abierto donde esa persona todavía no ha entrado.
    let enGrupo: Bool

    init(id: Int64, nombre: String, puesto: String = "", avatarUrl: String = "", enGrupo: Bool = true) {
        self.id = id
        self.nombre = nombre
        self.puesto = puesto
        self.avatarUrl = avatarUrl
        self.enGrupo = enGrupo
    }

    init(raw: [String: Any]) {
        self.init(
            id: StockParse.int64(raw["id"]) ?? 0,
            nombre: StockParse.str(raw["nombre"]),
            puesto: StockParse.str(raw["puesto"]),
            avatarUrl: StockParse.str(raw["avatarUrl"]),
            enGrupo: raw["enGrupo"] == nil ? true : ChatJSON.bool(raw["enGrupo"])
        )
    }
}

/// La @ como en WhatsApp (Adam, 27-12-2026): en cuanto se escribe, salen las personas de la conversación, y en un grupo Nexi
/// hasta arriba. Actividades, cotizaciones y lo demás no van aquí: van en «Adjuntar o ligar». Paridad Android `ChatArroba`.
/// Las posiciones son en caracteres (`Character`), no en bytes.
enum ChatArroba {
    /// Lo que se está escribiendo tras la @: dónde empieza (la @) y dónde acaba.
    struct Consulta: Equatable {
        let inicio: Int
        let fin: Int
        let texto: String
    }

    /// Un renglón de la lista. `id` 0 es Nexi, igual que en la API.
    struct Sugerencia: Identifiable, Equatable {
        let id: Int64
        let nombre: String
        let detalle: String
        var avatarUrl: String = ""

        var esNexi: Bool { id == 0 }
        var mencion: ChatMarkup.MencionBorrador {
            let limpio = nombre.filter { !"[]()\n".contains($0) }.trimmingCharacters(in: .whitespaces)
            return ChatMarkup.MencionBorrador(visible: "@\(limpio)", token: "[@\(limpio)](user:\(id))")
        }
    }

    static let nexi = Sugerencia(id: 0, nombre: ChatAsistente.nombre, detalle: "Asistente con IA")
    private static let maximo = 40

    /// Dónde quedó el cursor después de escribir: iOS 17 no lo dice, pero es donde acaba lo que cambió.
    static func cursor(antes: String, ahora: String) -> Int {
        let a = Array(antes), b = Array(ahora)
        var prefijo = 0
        while prefijo < a.count, prefijo < b.count, a[prefijo] == b[prefijo] { prefijo += 1 }
        var sufijo = 0
        while sufijo < a.count - prefijo, sufijo < b.count - prefijo, a[a.count - 1 - sufijo] == b[b.count - 1 - sufijo] { sufijo += 1 }
        return b.count - sufijo
    }

    /// `nil` si no se está escribiendo una @. La @ de un correo («ana@…») y la de alguien ya elegido no cuentan.
    static func consulta(_ texto: String, cursor: Int, menciones: [ChatMarkup.MencionBorrador] = []) -> Consulta? {
        let letras = Array(texto)
        let fin = min(max(cursor, 0), letras.count)
        guard let inicio = letras[..<fin].lastIndex(of: "@") else { return nil }
        if inicio > 0, !letras[inicio - 1].isWhitespace, !"([¿¡\"".contains(letras[inicio - 1]) { return nil }
        let q = String(letras[(inicio + 1)..<fin])
        if q.count > maximo || q.contains(where: \.isNewline) || q.hasPrefix(" ") { return nil }
        let desdeLaArroba = String(letras[inicio...])
        let yaElegida = menciones.contains {
            $0.visible.hasPrefix("@") && desdeLaArroba.hasPrefix($0.visible) && fin >= inicio + $0.visible.count
        }
        return yaElegida ? nil : Consulta(inicio: inicio, fin: fin, texto: q)
    }

    private static func llano(_ s: String) -> String {
        s.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX"))
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Quién coincide: el principio de cualquiera de sus nombres. Con la @ sola, todos. Primero los que ya están en el grupo.
    static func sugerencias(_ consulta: String, personas: [ChatMencionable], conNexi: Bool) -> [Sugerencia] {
        let q = llano(consulta)
        func coincide(_ nombre: String) -> Bool {
            let n = llano(nombre)
            return q.isEmpty || n.hasPrefix(q) || n.contains(" \(q)")
        }
        var lista: [Sugerencia] = []
        if conNexi, coincide(nexi.nombre) || "ia".hasPrefix(q) || "asistente".hasPrefix(q) { lista.append(nexi) }
        let gente = personas.filter { coincide($0.nombre) }
        for p in gente.filter(\.enGrupo) + gente.filter({ !$0.enGrupo }) {
            lista.append(Sugerencia(id: p.id, nombre: p.nombre, detalle: p.enGrupo ? p.puesto : "No está en el grupo", avatarUrl: p.avatarUrl))
        }
        return lista
    }

    /// El botón @: la agrega al final, separada de lo que hubiera antes.
    static func empezar(_ texto: String) -> String {
        guard let ultima = texto.last, !ultima.isWhitespace else { return texto + "@" }
        return texto + " @"
    }

    /// Cambia lo que se iba escribiendo por «@Nombre ».
    static func poner(_ texto: String, _ c: Consulta, _ s: Sugerencia) -> String {
        let letras = Array(texto)
        let resto = String(letras[min(c.fin, letras.count)...])
        return String(letras[..<min(c.inicio, letras.count)]) + s.mencion.visible + (resto.hasPrefix(" ") ? "" : " ") + resto
    }

    /// El id de «user:7»; `nil` para Nexi (`user:0`) y para cualquier otra liga.
    static func idDePersona(_ href: String) -> Int64? {
        let limpio = href.trimmingCharacters(in: .whitespaces)
        guard limpio.hasPrefix("user:"), let id = Int64(limpio.dropFirst(5)), id > 0 else { return nil }
        return id
    }
}

/// Lo que el redactor necesita para la @.
struct ChatArrobaEnBarra {
    let personas: [ChatMencionable]
    let conNexi: Bool
    /// Las del borrador: al elegir a alguien se agrega aquí y viaja con su código al enviar.
    let menciones: Binding<[ChatMarkup.MencionBorrador]>
    /// Botón @ dentro del campo; en un directo sobra (escribir @ sigue sirviendo).
    var conBoton = true
}

/// La lista que sale arriba del redactor al escribir @: Nexi destacada primero y luego la gente.
struct ChatListaArroba: View {
    let sugerencias: [ChatArroba.Sugerencia]
    let onElegir: (ChatArroba.Sugerencia) -> Void

    /// Cinco renglones a la vista; los demás, desplazando.
    private var alto: CGFloat { min(CGFloat(sugerencias.count) * 56, 280) }

    var body: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                ForEach(sugerencias) { renglon($0) }
            }
        }
        .frame(height: alto)
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous).strokeBorder(NxColors.border, lineWidth: 1))
        .accessibilityIdentifier("chat-lista-arroba")
    }

    private func renglon(_ s: ChatArroba.Sugerencia) -> some View {
        Button { onElegir(s) } label: {
            HStack(spacing: 12) {
                if s.esNexi {
                    PresenciaAsistente(talla: 32, quieta: true).frame(width: 36, height: 36)
                } else {
                    NxAvatar(nombre: s.nombre, url: s.avatarUrl.nilIfEmpty, size: 36, estilo: .persona)
                }
                VStack(alignment: .leading, spacing: 1) {
                    Text(s.nombre)
                        .font(NxV2Type.cuerpoFuerte)
                        .foregroundStyle(s.esNexi ? NxColors.brandText : NxColors.fg)
                    if !s.detalle.isEmpty {
                        Text(s.detalle)
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.muted)
                    }
                }
                .lineLimit(1)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 14)
            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
            .background(s.esNexi ? NxColors.brandSoft : Color.clear)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Mencionar a \(s.nombre)")
    }
}
