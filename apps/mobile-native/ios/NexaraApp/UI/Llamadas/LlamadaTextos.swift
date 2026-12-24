import Foundation

/// Textos de la pantalla de llamada: los mismos que la web (`components/llamadas`) y Android (`LlamadaTextos.kt`).
/// Puro, para probarlo sin pantalla.
enum LlamadaTextos {
    static func carril(_ c: String?) -> String? {
        switch c?.uppercased() {
        case "SOPORTE": return "Soporte"
        case "COMERCIAL": return "Clientes y cotizaciones"
        case "DIRECCION": return "Dirección"
        default: return nil
        }
    }

    /// «Cliente · Soporte», «Videollamada»… arriba del nombre.
    static func tipo(origen: String?, carril c: String?, video: Bool) -> String {
        switch origen?.uppercased() {
        case "CLIENTE": return carril(c).map { "Cliente · \($0)" } ?? "Cliente"
        case "REUNION": return "Videollamada de reunión"
        default: return video ? "Videollamada" : "Llamada"
        }
    }

    /// El nombre grande: el cliente, la reunión o la gente con quien hablas (nombre de pila).
    static func titulo(_ l: LlamadaDto, yoId: Int64) -> String {
        if l.origen?.uppercased() == "CLIENTE" { return l.cliente ?? "Cliente" }
        if l.origen?.uppercased() == "REUNION" { return l.motivo ?? "Reunión" }
        let otros = (l.participantes ?? [])
            .filter { $0.userId != yoId && ($0.estado == "DENTRO" || $0.estado == "SONANDO") }
            .compactMap { p -> String? in
                let pila = (p.nombre ?? "").split(separator: " ").first.map(String.init) ?? ""
                return pila.isEmpty ? nil : pila
            }
        return otros.isEmpty ? "Llamada" : otros.joined(separator: ", ")
    }

    /// Debajo del nombre en una llamada de cliente: el ticket y de qué se trata, como en la cabecera de la web.
    static func asunto(_ l: LlamadaDto) -> String? {
        let partes = [l.ticketFolio, l.origen?.uppercased() == "CLIENTE" ? l.motivo : nil].compactMap { $0?.nilSiVacio }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }

    /// Quién es en la llamada: su puesto, su empresa o «Cliente».
    static func detalleParticipante(_ p: LlamadaParticipanteDto) -> String? {
        p.puesto?.nilSiVacio ?? p.empresa?.nilSiVacio ?? (p.rol == "CLIENTE" ? "Cliente" : nil)
    }

    static func privacidad(minuta: Bool) -> String {
        minuta ? "Esta llamada se graba para su minuta. La ven quienes estuvieron, sus jefes y dirección." : "Esta llamada no se graba."
    }

    /// Cuántos cuadros van en cada fila del mosaico (como la web). De pie: dos personas una sobre otra, luego de dos en
    /// dos y desde siete de tres en tres. Acostado: hasta cuatro en una sola fila, luego de tres en tres. Una fila con
    /// menos cuadros va centrada y con el mismo ancho que las demás.
    static func filasMosaico(_ total: Int, acostado: Bool) -> [Int] {
        let n = max(0, min(total, 9))
        if n == 0 { return [] }
        let porFila: Int
        if acostado {
            porFila = n <= 4 ? n : 3
        } else {
            porFila = n <= 2 ? 1 : (n <= 6 ? 2 : 3)
        }
        var filas: [Int] = []
        var resto = n
        while resto > 0 {
            filas.append(min(porFila, resto))
            resto -= porFila
        }
        return filas
    }

    /// Las personas para «Agregar» o «Pasar», como la web: primero Soporte, Clientes y cotizaciones y Dirección; luego
    /// «Todo el equipo». Sin quien ya está en la llamada; la búsqueda ignora acentos y mira nombre, puesto y área.
    static func gruposColegas(_ colegas: [LlamadaColegaDto], buscar: String, excluir: Set<Int64>) -> [GrupoColegas] {
        let orden = ["SOPORTE": 0, "COMERCIAL": 1, "DIRECCION": 2]
        let limpio: (String) -> String = { $0.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX")) }
        let filtro = limpio(buscar.trimmingCharacters(in: .whitespacesAndNewlines))
        let lista = colegas.enumerated()
            .filter { _, c in
                guard let id = c.id, !excluir.contains(id) else { return false }
                return filtro.isEmpty || limpio("\(c.nombre ?? "") \(c.puesto ?? "") \(c.areaNombre ?? "")").contains(filtro)
            }
            .sorted { a, b in
                let oa = orden[a.element.area ?? ""] ?? 9, ob = orden[b.element.area ?? ""] ?? 9
                return oa != ob ? oa < ob : a.offset < b.offset
            }
            .map { $0.element }
        var grupos: [GrupoColegas] = []
        for c in lista {
            let titulo = c.areaNombre ?? "Todo el equipo"
            if let i = grupos.firstIndex(where: { $0.titulo == titulo }) {
                grupos[i].gente.append(c)
            } else {
                grupos.append(GrupoColegas(titulo: titulo, gente: [c]))
            }
        }
        return grupos
    }

    /// «Ingeniero de Campo · libre» o «· en otra llamada». Con un API anterior no se sabe quién está libre: solo el puesto.
    static func detalleColega(_ c: LlamadaColegaDto) -> String {
        let estado: String? = c.enLlamada.map { $0 ? "en otra llamada" : "libre" }
        let puesto = c.puesto?.trimmingCharacters(in: .whitespacesAndNewlines)
        return [puesto, estado].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
    }

    /// «3 en la llamada» junto al reloj.
    static func cuantosEnLlamada(_ n: Int) -> String {
        n <= 1 ? "Solo tú por ahora" : "\(n) en la llamada"
    }

    /// «02:14» o «1:00:05».
    static func cronometro(_ segundos: Int) -> String {
        let s = max(0, segundos)
        let h = s / 3600, m = (s % 3600) / 60, ss = s % 60
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, ss) : String(format: "%02d:%02d", m, ss)
    }

    static func iniciales(_ nombre: String?) -> String {
        let partes = (nombre ?? "").split(whereSeparator: { $0.isWhitespace }).filter { $0.first?.isLetter == true }
        let r = partes.prefix(2).compactMap { $0.first.map { String($0) } }.joined().uppercased()
        return r.isEmpty ? "·" : r
    }

    /// «2026-12-16T08:20:11.123Z» → fecha.
    static func fecha(_ iso: String?) -> Date? {
        guard let iso, !iso.isEmpty else { return nil }
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: iso) { return d }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: iso)
    }

    /// A quién le suena desde esta conversación (igual que la web): en un directo, la otra persona; en un grupo de
    /// hasta 12, todos menos tú. Una conversación supervisada no llama.
    /// `conCliente`: en la conversación hay un cliente (sala, prospectos o una cuenta de cliente). Ahí no se llama
    /// (Adam, 18-12-2026: llamada grupal solo entre trabajadores; al cliente se le invita aparte, con su cuenta principal).
    static func destinatarios(kind: String?, peerId: Int64?, miembros: [Int64]?, yoId: Int64, supervisada: Bool, conCliente: Bool = false) -> [Int64] {
        if supervisada || conCliente { return [] }
        if kind?.uppercased() == "DIRECT" {
            guard let p = peerId, p > 0, p != yoId else { return [] }
            return [p]
        }
        var vistos = Set<Int64>()
        let otros = (miembros ?? []).filter { $0 > 0 && $0 != yoId && vistos.insert($0).inserted }
        return (1...11).contains(otros.count) ? otros : []
    }

    /// Hay un cliente en la conversación. Lo dice el servidor (`conCliente`); con un API anterior que no lo manda, se
    /// reconoce por el canal: la sala de un cliente (`servicio-12`) o la mesa de prospectos.
    static func conversacionConCliente(marcado: Bool?, slug: String) -> Bool {
        if let marcado { return marcado }
        return slug == "mesa-clientes" || slug.range(of: #"^servicio-\d+$"#, options: .regularExpression) != nil
    }

    /// Por dónde le llega la invitación al cliente (igual que la web).
    static func comoLlegaInvitacion(_ c: ClienteInvitableDto) -> String {
        if c.conPortal == true { return "Le llega a su portal y a su correo" }
        if c.conCorreo == true { return "Le llega a su correo" }
        return "Sin portal ni correo: comparte el enlace"
    }

    /// Lo que se le dice a quien invitó (igual que la web).
    static func avisoDeInvitacion(_ r: ClienteInvitadoDto) -> String {
        let quien = r.cliente ?? "El cliente"
        switch (r.enSala == true, r.porCorreo == true) {
        case (true, true): return "Listo. \(quien) ya tiene el enlace en su portal y en su correo."
        case (true, false): return "Listo. \(quien) ya tiene el enlace en su portal."
        case (false, true): return "Listo. \(quien) ya tiene el enlace en su correo."
        default: return "No se pudo avisar a \(quien). Compártele este enlace: \(r.link ?? "")"
        }
    }

    /// Clientes que coinciden con lo que se busca (sin acentos, como la gente).
    static func filtrarClientes(_ clientes: [ClienteInvitableDto], buscar: String) -> [ClienteInvitableDto] {
        let limpio: (String) -> String = { $0.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX")) }
        let filtro = limpio(buscar.trimmingCharacters(in: .whitespacesAndNewlines))
        guard !filtro.isEmpty else { return clientes }
        return clientes.filter { limpio("\($0.nombre ?? "") \($0.contacto ?? "") cliente").contains(filtro) }
    }

    /// El error dicho para la persona.
    static func error(_ e: Error) -> String {
        if case .http(let codigo, _)? = e as? ApiError { return errorHttp(codigo) }
        if case .transport? = e as? ApiError { return "Sin señal. Intenta de nuevo." }
        if e is URLError { return "Sin señal. Intenta de nuevo." }
        return "No se pudo. Intenta de nuevo."
    }

    static func errorHttp(_ codigo: Int) -> String {
        switch codigo {
        case 403: return "Las llamadas no están encendidas o no tienes permiso."
        case 503: return "El servidor de video aún no está listo."
        case 404: return "Esa llamada ya terminó."
        default: return "No se pudo. Intenta de nuevo."
        }
    }
}

/// Un área con su gente, para la lista de «Agregar» y «Pasar».
struct GrupoColegas: Identifiable {
    let titulo: String
    var gente: [LlamadaColegaDto]
    var id: String { titulo }
}
