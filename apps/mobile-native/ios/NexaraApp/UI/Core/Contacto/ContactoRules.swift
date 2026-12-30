import Foundation

/// Las cuatro cosas que se pueden hacer con los datos de contacto de un cliente (tanda 1 de «funciones que faltan»,
/// 20-12-2026): llamar, WhatsApp, correo y mapa. Solo se ofrece lo que el dato permite: sin teléfono no hay «Llamar»,
/// y un correo mal escrito no abre el correo.
enum ContactoAccion: String, CaseIterable, Identifiable {
    case llamar, whatsapp, correo, mapa

    var id: String { rawValue }

    var titulo: String {
        switch self {
        case .llamar: return "Llamar"
        case .whatsapp: return "WhatsApp"
        case .correo: return "Correo"
        case .mapa: return "Cómo llegar"
        }
    }

    var systemImage: String {
        switch self {
        case .llamar: return "phone"
        case .whatsapp: return "message"
        case .correo: return "envelope"
        case .mapa: return "map"
        }
    }
}

/// Lo que se sabe de cómo encontrar a un cliente. Todo opcional: lo que no llegue, no se ofrece.
struct ContactoDatos: Equatable {
    var telefono: String? = nil
    var correo: String? = nil
    var direccion: String? = nil
}

extension ContactoDatos {
    /// Lo que una cotización sabe de su cliente: teléfono, correo (el del cliente o, sin él, al que se envió) y dirección.
    init(cotizacion: CotizacionDetalle) {
        self.init(
            telefono: cotizacion.clientPhone,
            correo: ContactoRules.correoValido(cotizacion.clientEmail) ?? cotizacion.sentToEmail,
            direccion: cotizacion.clientAddress
        )
    }
}

/// Reglas puras de contacto (sin pantalla; se prueban en `ContactoRulesTests`). Reutilizan las de Operativo para el
/// teléfono (`tel:` con 7 dígitos como mínimo, WhatsApp con 10) y las de Inicio para el mapa, así que Llamar,
/// WhatsApp y «Cómo llegar» se comportan igual en toda la app.
enum ContactoRules {

    /// A quién buscar al llegar: «Laura Ríos», «Laura Ríos · sin teléfono registrado» o «Sin teléfono registrado». Nil si el
    /// teléfono va sin nombre.
    static func enSitio(nombre: String?, conTelefono: Bool, cliente: String? = nil) -> String? {
        var quien = (nombre ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let deQuien = (cliente ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        // El nombre del cliente ya está arriba: repetirlo no dice a quién buscar.
        if quien.lowercased() == deQuien.lowercased() { quien = "" }
        if conTelefono { return quien.isEmpty ? nil : quien }
        return quien.isEmpty ? "Sin teléfono registrado" : "\(quien) · sin teléfono registrado"
    }

    /// Las acciones que el dato permite, siempre en el mismo orden: Llamar, WhatsApp, Correo, Cómo llegar.
    static func acciones(_ datos: ContactoDatos) -> [ContactoAccion] {
        ContactoAccion.allCases.filter { url($0, datos) != nil }
    }

    /// ¿Hay algo que ofrecer? Para no dejar un hueco con el título solo.
    static func hayAcciones(_ datos: ContactoDatos) -> Bool {
        !acciones(datos).isEmpty
    }

    /// A dónde lleva cada acción; nil si el dato no alcanza.
    static func url(_ accion: ContactoAccion, _ datos: ContactoDatos) -> URL? {
        switch accion {
        case .llamar: return urlLlamar(datos.telefono)
        case .whatsapp: return urlWhatsApp(datos.telefono)
        case .correo: return urlCorreo(datos.correo)
        case .mapa: return urlMapa(datos.direccion)
        }
    }

    /// El borrador que queda escrito al preguntarle a quien no ha checado entrada: se puede cambiar antes de enviar, no sale solo.
    static func borradorSinEntrada(_ nombre: String?) -> String {
        let primero = nombre?.split(separator: " ").first.map { " \($0)" } ?? ""
        return "Hola\(primero), hoy no veo tu entrada registrada. ¿Todo bien?"
    }

    static func urlLlamar(_ telefono: String?) -> URL? {
        guard let texto = OperativoRules.marcar(telefono) else { return nil }
        return URL(string: texto)
    }

    static func urlWhatsApp(_ telefono: String?) -> URL? {
        guard let texto = OperativoRules.whatsapp(telefono) else { return nil }
        return URL(string: texto)
    }

    static func urlCorreo(_ correo: String?) -> URL? {
        guard let limpio = correoValido(correo) else { return nil }
        return URL(string: "mailto:" + limpio)
    }

    /// Apple Maps con la dirección (o el lugar) como búsqueda: la API no manda coordenadas de un cliente.
    static func urlMapa(_ direccion: String?) -> URL? {
        InicioTecnicoV2Rules.urlComoLlegar(direccion)
    }

    /// El correo sin espacios de sobra, o nil si no parece un correo (una sola «@», algo antes y un dominio con punto).
    static func correoValido(_ correo: String?) -> String? {
        guard let texto = ActividadesTexto.limpio(correo) else { return nil }
        if texto.contains(where: { $0.isWhitespace }) { return nil }
        let partes = texto.split(separator: "@", omittingEmptySubsequences: false)
        guard partes.count == 2, !partes[0].isEmpty else { return nil }
        let dominio = String(partes[1])
        guard dominio.contains("."), !dominio.hasPrefix("."), !dominio.hasSuffix(".") else { return nil }
        return texto
    }

    /// Qué buscar en el mapa para llegar al trabajo de una actividad: la dirección de la sucursal con su ciudad y
    /// estado; sin dirección, el cliente y la sucursal; sin sucursal, el nombre del cliente. nil si no hay nada.
    static func lugarParaMapa(
        direccion: String?,
        sucursal: String?,
        ciudad: String?,
        estado: String?,
        cliente: String?
    ) -> String? {
        let zona = [ciudad, estado].compactMap { ActividadesTexto.limpio($0) }
        if let calle = ActividadesTexto.limpio(direccion) {
            return ([calle] + zona).joined(separator: ", ")
        }
        let nombres = [cliente, sucursal].compactMap { ActividadesTexto.limpio($0) }
        if nombres.isEmpty { return nil }
        return (nombres + zona).joined(separator: ", ")
    }
}
