import SwiftUI

/// Sala del cliente (16-12-2026, paridad con la web `lib/sala-cliente.ts` y `components/chat/SalaCarriles.tsx`).
///
/// Un canal privado por cliente de servicio (`servicio-<id>`) con carriles: «Cliente directo» y uno por sucursal (los
/// ve el cliente), «Campo» y «Administración» (solo el equipo). La API decide quién ve qué (`GET chat/channels/:id/
/// audiencias` solo trae los carriles de la persona); aquí solo se elige dónde se lee y dónde se escribe. Lo que se
/// manda a un carril del cliente pasa antes por el guardia (`POST chat/guardia-cliente`): si encuentra un monto, un
/// margen, una contraseña o una nota interna, se pregunta antes de enviar.
struct ChatCarril: Identifiable, Equatable, Hashable {
    let id: Int64
    let clave: String
    let nombre: String
    /// Lo ve el cliente.
    let externa: Bool

    init(id: Int64, clave: String, nombre: String, externa: Bool) {
        self.id = id
        self.clave = clave
        self.nombre = nombre
        self.externa = externa
    }

    init(raw: [String: Any]) {
        id = StockParse.int64(raw["id"]) ?? 0
        clave = StockParse.str(raw["clave"])
        nombre = StockParse.str(raw["nombre"])
        externa = ChatJSON.bool(raw["externa"])
    }

    var esSucursal: Bool { clave.hasPrefix("sucursal:") }
}

/// Lo que encontró el guardia en el texto.
struct ChatMotivoGuardia: Equatable {
    let texto: String
    let fragmento: String

    init(raw: [String: Any]) {
        texto = StockParse.str(raw["texto"])
        fragmento = StockParse.str(raw["fragmento"])
    }
}

/// Un envío detenido por el guardia, esperando «Enviar así» o «Corregir».
struct ChatGuardiaPendiente: Equatable {
    let texto: String
    let parentId: Int64?
    let carril: ChatCarril
    let motivos: [ChatMotivoGuardia]

    var mensaje: String {
        let razones = motivos.map { "\($0.texto) («\($0.fragmento)»)" }.joined(separator: " ")
        return "\(razones) ¿Lo mandas así a «\(carril.nombre)»?"
    }
}

enum ChatSalaRules {
    static func esSala(_ slug: String?) -> Bool {
        // Sala del cliente de servicio (`servicio-N`) o de un proyecto (`proyecto-N`).
        guard let s = slug, let prefijo = ["servicio-", "proyecto-"].first(where: { s.hasPrefix($0) }) else { return false }
        let resto = s.dropFirst(prefijo.count)
        return !resto.isEmpty && resto.allSatisfy(\.isNumber)
    }

    /// Mismos colores que la maqueta que aprobó Adam: cliente cian, sucursales ámbar, campo teal, administración magenta.
    static func color(_ clave: String) -> Color {
        if clave == "cliente" { return Color(red: 0x6e / 255, green: 0xc6 / 255, blue: 0xd9 / 255) }
        if clave.hasPrefix("sucursal:") { return Color(red: 0xfb / 255, green: 0xc2 / 255, blue: 0x23 / 255) }
        if clave == "campo" { return Color(red: 0x2f / 255, green: 0xbf / 255, blue: 0x9f / 255) }
        if clave == "administracion" { return Color(red: 0xc5 / 255, green: 0x6a / 255, blue: 0xb6 / 255) }
        return Color(red: 0x8a / 255, green: 0x94 / 255, blue: 0xa6 / 255)
    }

    /// La sala abre en «Todo» (nil). Con un solo carril no hay nada que elegir y abre en él.
    static func carrilInicial(_ carriles: [ChatCarril]) -> Int64? {
        carriles.count == 1 ? carriles[0].id : nil
    }

    /// A quién le llega un mensaje nuevo: la pestaña abierta o, en «Todo», lo que la persona eligió. `nil` = falta elegir
    /// y no sale nada (30-12-2026: antes caía en el del cliente y se le podía mandar algo interno sin querer).
    static func carrilDeEnvio(_ carriles: [ChatCarril], activo: Int64?, elegido: Int64?) -> ChatCarril? {
        let id = activo ?? elegido ?? carrilInicial(carriles)
        return carriles.first(where: { $0.id == id })
    }

    /// Lo elegido en «Todo» después de enviar: al equipo se queda; al cliente se elige en cada mensaje.
    static func elegidoTrasEnviar(_ destino: ChatCarril?) -> Int64? {
        guard let destino, !destino.externa else { return nil }
        return destino.id
    }

    /// Lo que dice el botón de enviar.
    static func destinoDelBoton(_ carril: ChatCarril) -> String { carril.externa ? "Al cliente" : "Al equipo" }

    static let faltaDestino = "Elige a quién le llega antes de enviar."

    /// Con un carril elegido, solo sus mensajes; con «Todo» (nil), todos los que la persona ve.
    static func filtrar(_ mensajes: [ChatMessageRow], carril: Int64?) -> [ChatMessageRow] {
        guard let carril else { return mensajes }
        return mensajes.filter { $0.audienciaId == carril }
    }
}

/// La barra de carriles bajo el título. Las sucursales van en un menú para que una cuenta con 80 tiendas no la llene.
struct ChatSalaBarra: View {
    let carriles: [ChatCarril]
    let activo: Int64?
    let onCambiar: (Int64?) -> Void

    var body: some View {
        ChatSalaPastillas(carriles: carriles, activo: activo, conTodo: true, onCambiar: onCambiar)
            .background(NxColors.surface)
            .overlay(alignment: .bottom) { Rectangle().fill(NxColors.border).frame(height: 1) }
            .accessibilityIdentifier("chat-sala-carriles")
    }
}

/// Las pastillas de los carriles: arriba, qué se lee (con «Todo»); sobre el redactor, a quién le llega.
struct ChatSalaPastillas: View {
    let carriles: [ChatCarril]
    let activo: Int64?
    let conTodo: Bool
    let onCambiar: (Int64?) -> Void

    private var sucursales: [ChatCarril] { carriles.filter(\.esSucursal) }
    private var fijos: [ChatCarril] { carriles.filter { !$0.esSucursal } }

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                if conTodo {
                    pastilla(nombre: "Todo", color: NxColors.muted, seleccionada: activo == nil, externa: false) { onCambiar(nil) }
                }
                // Al elegir destino va primero el equipo: en el teléfono tienen que verse las dos salidas sin deslizar.
                if !conTodo {
                    ForEach(fijos.filter { $0.clave != "cliente" }) { c in
                        pastilla(nombre: c.nombre, color: ChatSalaRules.color(c.clave), seleccionada: activo == c.id, externa: c.externa) { onCambiar(c.id) }
                    }
                }
                ForEach(fijos.filter { $0.clave == "cliente" }) { c in
                    pastilla(nombre: c.nombre, color: ChatSalaRules.color(c.clave), seleccionada: activo == c.id, externa: c.externa) { onCambiar(c.id) }
                }
                if !sucursales.isEmpty {
                    let actual = sucursales.first(where: { $0.id == activo })
                    Menu {
                        ForEach(sucursales) { s in
                            Button(s.nombre) { onCambiar(s.id) }
                        }
                    } label: {
                        etiqueta(
                            nombre: actual?.nombre ?? "Sucursales · \(sucursales.count)",
                            color: ChatSalaRules.color("sucursal:0"),
                            seleccionada: actual != nil,
                            externa: true,
                            flecha: true
                        )
                    }
                    .accessibilityLabel("Sucursal")
                }
                if conTodo {
                    ForEach(fijos.filter { $0.clave != "cliente" }) { c in
                        pastilla(nombre: c.nombre, color: ChatSalaRules.color(c.clave), seleccionada: activo == c.id, externa: c.externa) { onCambiar(c.id) }
                    }
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
        }
    }

    private func pastilla(nombre: String, color: Color, seleccionada: Bool, externa: Bool, accion: @escaping () -> Void) -> some View {
        Button(action: accion) {
            etiqueta(nombre: nombre, color: color, seleccionada: seleccionada, externa: externa, flecha: false)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(seleccionada ? .isSelected : [])
    }

    private func etiqueta(nombre: String, color: Color, seleccionada: Bool, externa: Bool, flecha: Bool) -> some View {
        HStack(spacing: 6) {
            Circle().fill(color).frame(width: 7, height: 7)
            Text(nombre)
                .font(NxFont.fijo(size: 13, weight: .semibold))
                .lineLimit(1)
            if externa {
                Image(systemName: "eye").font(.system(size: 10, weight: .semibold)).foregroundStyle(color)
                    .accessibilityLabel("Lo ve el cliente")
            }
            if flecha {
                Image(systemName: "chevron.down").font(.system(size: 9, weight: .bold)).foregroundStyle(NxColors.muted)
            }
        }
        .foregroundStyle(NxColors.fg)
        .padding(.horizontal, 12)
        .frame(minHeight: NxMetrics.minTap - 8)
        .background(
            Capsule().fill(seleccionada ? color.opacity(0.16) : Color.clear)
        )
        .overlay(
            Capsule().strokeBorder(seleccionada ? color.opacity(0.7) : NxColors.border, lineWidth: 1)
        )
        .contentShape(Capsule())
    }
}

/// En «Todo» no hay destino por omisión: se elige aquí, sobre el redactor, antes de enviar.
struct ChatSalaElegirDestino: View {
    let carriles: [ChatCarril]
    let elegido: Int64?
    let falta: Bool
    let onElegir: (Int64?) -> Void

    private var actual: ChatCarril? { carriles.first(where: { $0.id == elegido }) }
    private var texto: String {
        if let actual { return actual.externa ? "Lo ve el cliente" : "Solo el equipo" }
        return falta ? ChatSalaRules.faltaDestino : "¿A quién le llega?"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(texto)
                .font(NxFont.fijo(size: 12, weight: .semibold))
                .foregroundStyle(falta && actual == nil ? NxColors.dangerText : NxColors.fg2)
                .padding(.horizontal, 20)
                .padding(.top, 8)
                .accessibilityIdentifier("chat-sala-destino")
            ChatSalaPastillas(carriles: carriles, activo: elegido, conTodo: false, onCambiar: onElegir)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Sobre el redactor: en qué carril cae lo que se escribe y quién lo verá.
struct ChatSalaDondeEscribes: View {
    let carril: ChatCarril

    var body: some View {
        HStack(spacing: 8) {
            Circle().fill(ChatSalaRules.color(carril.clave)).frame(width: 7, height: 7)
            Text("En «\(carril.nombre)»")
                .font(NxFont.fijo(size: 12, weight: .semibold))
                .foregroundStyle(NxColors.fg)
            Text(carril.externa ? "LO VE EL CLIENTE" : "SOLO EL EQUIPO")
                .font(.system(size: 10, weight: .medium, design: .monospaced))
                .foregroundStyle(carril.externa ? NxColors.fg : NxColors.muted)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 20)
        .padding(.top, 6)
        .accessibilityElement(children: .combine)
    }
}
