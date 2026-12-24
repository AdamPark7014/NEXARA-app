import Foundation

/// Dar de alta un proyecto desde el teléfono (Adam, 24-12-2026: en la app lo mismo que en la web). Mismas reglas que
/// `lib/proyecto-nombre.ts` y `lib/proyecto-alta.ts`: lo indispensable en una hoja; etapas, equipo y alcance se suman después en
/// «Editar el plan». La API decide. Espejo de `NuevoProyectoRules.kt`. Se prueba en `NuevoProyectoTests`.
enum NuevoProyectoReglas {
    static let tipos: [(valor: String, texto: String)] = [
        ("PROYECTO_INTEGRAL", "Proyecto integral"),
        ("INSTALACION_CCTV", "Instalación CCTV"),
        ("CABLEADO_ESTRUCTURADO", "Cableado estructurado"),
        ("CONTROL_ACCESO", "Control de acceso"),
        ("REDES_WIFI", "Redes y WiFi"),
        ("COMPUTO", "Cómputo y endpoints"),
        ("AUDITORIA_NODOS", "Auditoría de nodos o sucursales"),
        ("MANTENIMIENTO", "Mantenimiento"),
        ("SUSTITUCION_EQUIPOS", "Sustitución de equipos"),
        ("OTRO", "Otro"),
    ]

    /// `servicioId`: su cliente de operación, el que usa el proyecto; nil = se activa al crear.
    struct Cliente: Equatable, Identifiable {
        let id: Int
        let nombre: String
        var servicioId: Int? = nil
        var razonSocial: String? = nil
    }

    struct Borrador: Equatable {
        var cliente: Cliente? = nil
        var titulo = ""
        var tipo = ""
        var inicio = ""
        var fin = ""
        var responsable: Int? = nil
        var descripcion = ""
        var sitios = ""
        var cotizacion: Int? = nil
    }

    struct Cuerpo: Encodable, Equatable {
        let title: String
        let clientId: Int
        let responsableId: Int?
        let projectType: String
        let startDate: String
        let endDate: String
        var description: String?
        var siteCount: Int?
        var cotizacionId: Int?
        var importarAlcanceDeCotizacion: Bool?
    }

    private static let vacias: Set<String> = ["de", "del", "la", "el", "los", "las", "y", "en", "a", "para", "con"]

    private static func limpio(_ t: String) -> String { t.trimmingCharacters(in: .whitespacesAndNewlines) }

    private static func sinAcentos(_ t: String) -> String {
        limpio(t.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX")).lowercased())
    }

    private static func palabras(_ t: String) -> [String] {
        sinAcentos(t)
            .replacingOccurrences(of: #"\bs\.?\s*a\.?\s*de\s*c\.?\s*v\.?"#, with: " ", options: .regularExpression)
            .split { !(("a"..."z").contains($0) || ("0"..."9").contains($0)) }
            .map(String.init)
            .filter { !vacias.contains($0) }
    }

    /// Dice qué se hace: al menos 3 palabras y dos que no sean del nombre del cliente.
    static func nombreValido(_ titulo: String, cliente: String) -> Bool {
        let partes = titulo.split(whereSeparator: \.isWhitespace)
        let suyas = Set(palabras(cliente))
        return partes.joined(separator: " ").count >= 12 && partes.count >= 3 && palabras(titulo).filter { !suyas.contains($0) }.count >= 2
    }

    /// Se enseña antes de usarse; nunca sustituye lo escrito.
    static func nombreSugerido(tipo: String, cliente: String) -> String? {
        let cliente = limpio(cliente)
        guard !cliente.isEmpty, !tipo.isEmpty else { return nil }
        let que: String
        switch tipo {
        case "INSTALACION_CCTV": que = "Instalación de cámaras"
        case "MANTENIMIENTO": que = "Mantenimiento de equipos"
        case "CONTROL_ACCESO": que = "Instalación de control de acceso"
        case "CABLEADO_ESTRUCTURADO", "REDES_WIFI": que = "Instalación de infraestructura de red"
        default: que = "Implementación de soluciones"
        }
        return "\(que) \(cliente)"
    }

    /// Lo primero que falta, en el orden de la hoja; nil = se puede crear.
    static func falta(_ b: Borrador) -> String? {
        guard let cliente = b.cliente else { return "Elige el cliente." }
        if b.tipo.isEmpty { return "Elige el tipo de proyecto." }
        if !nombreValido(b.titulo, cliente: cliente.nombre) {
            return "En el nombre di qué se hace y dónde: al menos 3 palabras, no solo el cliente."
        }
        if b.inicio.isEmpty { return "Pon cuándo empieza." }
        if b.fin.isEmpty { return "Pon cuándo termina." }
        if b.fin < b.inicio { return "El fin no puede ser antes del inicio." }
        if b.responsable == nil { return "Elige quién lo lleva." }
        if b.tipo == "OTRO", limpio(b.descripcion).isEmpty { return "Describe el trabajo o elige otro tipo." }
        return nil
    }

    /// Alta rápida desde «Nueva actividad»: solo nombre y cliente; lo demás se completa en Proyectos.
    static func faltaRapido(titulo: String, cliente: Cliente?) -> String? {
        if limpio(titulo).count < 3 { return "Ponle nombre al proyecto." }
        return cliente == nil ? "Elige el cliente." : nil
    }

    static func cuerpo(_ b: Borrador, clienteServicioId: Int) -> Cuerpo {
        let descripcion = limpio(b.descripcion)
        let sitios = Int(limpio(b.sitios)).flatMap { $0 >= 0 ? $0 : nil }
        return Cuerpo(
            title: limpio(b.titulo), clientId: clienteServicioId, responsableId: b.responsable, projectType: b.tipo,
            startDate: b.inicio, endDate: b.fin, description: descripcion.isEmpty ? nil : descripcion, siteCount: sitios,
            cotizacionId: b.cotizacion, importarAlcanceDeCotizacion: b.cotizacion == nil ? nil : true
        )
    }

    static func filtrar(_ clientes: [Cliente], _ consulta: String) -> [Cliente] {
        let q = sinAcentos(consulta)
        guard !q.isEmpty else { return clientes }
        return clientes.filter { sinAcentos($0.nombre).contains(q) || sinAcentos($0.razonSocial ?? "").contains(q) }
    }

    /// «Dar de alta «X»»: solo con un nombre que todavía no está en la lista.
    static func nombreDeAlta(_ clientes: [Cliente], _ consulta: String) -> String? {
        let t = limpio(consulta)
        guard t.count >= 2, !clientes.contains(where: { sinAcentos($0.nombre) == sinAcentos(t) }) else { return nil }
        return t
    }

    /// ¿Esta cotización es de ese cliente? Se compara por nombre, como la web.
    static func esDelCliente(_ cliente: Cliente, _ nombres: String?...) -> Bool {
        let c = sinAcentos(cliente.nombre)
        return !c.isEmpty && nombres.contains { sinAcentos($0 ?? "").contains(c) }
    }
}
