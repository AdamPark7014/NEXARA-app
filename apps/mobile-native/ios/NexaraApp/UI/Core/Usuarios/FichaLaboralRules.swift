import Foundation

/// Expediente laboral: qué datos se editan, qué documentos se guardan y qué se manda a la API. Gemela de la web
/// (`lib/expediente-rh.ts`) y de Android `FichaLaboralRules.kt`.
enum FichaLaboralRules {
    enum Teclado { case texto, numero, telefono, correo, fecha }

    struct Campo: Identifiable {
        let clave: String
        let etiqueta: String
        let largo: Int
        var teclado: Teclado = .texto
        var mayusculas = false
        var id: String { clave }
    }

    /// En el orden en que se leen en el expediente.
    static let datos: [Campo] = [
        Campo(clave: "telefono", etiqueta: "Teléfono", largo: 30, teclado: .telefono),
        Campo(clave: "correoContacto", etiqueta: "Correo personal", largo: 150, teclado: .correo),
        Campo(clave: "fechaNacimiento", etiqueta: "Fecha de nacimiento", largo: 10, teclado: .fecha),
        Campo(clave: "rfc", etiqueta: "RFC", largo: 20, mayusculas: true),
        Campo(clave: "curp", etiqueta: "CURP", largo: 30, mayusculas: true),
        Campo(clave: "nss", etiqueta: "NSS", largo: 30, teclado: .numero),
        Campo(clave: "clabe", etiqueta: "CLABE para la nómina", largo: 22, teclado: .numero),
        Campo(clave: "direccion", etiqueta: "Calle y número", largo: 200),
        Campo(clave: "colonia", etiqueta: "Colonia", largo: 120),
        Campo(clave: "ciudad", etiqueta: "Ciudad", largo: 120),
        Campo(clave: "estado", etiqueta: "Estado", largo: 60),
        Campo(clave: "codigoPostal", etiqueta: "Código postal", largo: 10, teclado: .numero),
        Campo(clave: "contactoEmergenciaNombre", etiqueta: "Contacto de emergencia", largo: 120),
        Campo(clave: "contactoEmergenciaTelefono", etiqueta: "Teléfono de emergencia", largo: 30, teclado: .telefono),
    ]
    static let documentos: [PersonalRules.Opcion] = [
        ("INE", "INE"),
        ("COMPROBANTE_DOMICILIO", "Comprobante de domicilio"),
        ("CONTRATO", "Contrato"),
        ("CSF", "Constancia de situación fiscal"),
        ("ACTA", "Acta de nacimiento"),
        ("CURP", "CURP"),
        ("NSS", "Número de seguridad social"),
        ("REGLAMENTO", "Reglamento interior de trabajo"),
    ]
    static let contratos = ["Planta", "Honorarios", "Contratista"]
    static let situaciones = ["Activo", "Vacaciones", "Incidencia", "Baja"]

    static let sueldo = "AJUSTE_SUELDO"
    static let puesto = "CAMBIO_PUESTO"
    static let jefe = "CAMBIO_JEFE"
    static let cambiosPosibles: [PersonalRules.Opcion] = [(sueldo, "Sueldo semanal"), (puesto, "Puesto"), (jefe, "Jefe directo")]

    private static func limpio(_ s: String?) -> String { (s ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }

    static func documento(_ tipo: String?) -> String {
        let t = limpio(tipo)
        return documentos.first { $0.clave == t.uppercased() }?.nombre ?? (t.isEmpty ? "Documento" : t)
    }

    static func iniciales(_ sensibles: [String: JSONValue]?) -> [String: String] {
        var salida: [String: String] = [:]
        for c in datos {
            let v = sensibles?[c.clave]?.displayText ?? ""
            salida[c.clave] = c.teclado == .fecha ? String(v.prefix(10)) : v
        }
        return salida
    }

    /// Solo lo que cambió: vacío borra el dato.
    static func cambios(antes: [String: String], ahora: [String: String]) -> [String: String] {
        var salida: [String: String] = [:]
        for c in datos where limpio(ahora[c.clave]) != limpio(antes[c.clave]) { salida[c.clave] = limpio(ahora[c.clave]) }
        return salida
    }

    /// Lo que se lee en la ficha: el domicilio y la emergencia van juntos, y la CLABE con su banco.
    static func renglones(_ s: [String: JSONValue]?) -> [(etiqueta: String, valor: String)] {
        func v(_ k: String) -> String? { s?[k]?.displayText }
        func junto(_ claves: [String], _ separador: String) -> String? {
            let partes = claves.compactMap { v($0) }
            return partes.isEmpty ? nil : partes.joined(separator: separador)
        }
        let filas: [(String, String?)] = [
            ("Sueldo semanal", v("sueldoSemanal").flatMap { Double($0) }.map { pesos($0) }),
            ("Teléfono", v("telefono")),
            ("Correo personal", v("correoContacto")),
            ("RFC", v("rfc")),
            ("CURP", v("curp")),
            ("NSS", v("nss")),
            ("CLABE para la nómina", v("clabe") == nil ? nil : junto(["clabe", "banco"], " · ")),
            ("Domicilio", junto(["direccion", "colonia", "ciudad", "estado", "codigoPostal"], ", ")),
            ("Emergencia", junto(["contactoEmergenciaNombre", "contactoEmergenciaTelefono"], " · ")),
        ]
        return filas.map { (etiqueta: $0.0, valor: $0.1 ?? "Sin registrar") }
    }

    private static func soloNumero(_ valor: String) -> String {
        valor.filter { $0 != "$" && $0 != "," && !$0.isWhitespace }
    }

    /// Por qué todavía no se puede mandar, o `nil`.
    static func faltaCambio(_ tipo: String, _ valor: String) -> String? {
        switch tipo {
        case jefe: return limpio(valor).isEmpty ? "Elige a su jefe" : nil
        case puesto: return limpio(valor).count < 2 ? "Escribe el puesto nuevo" : nil
        default: return (Double(soloNumero(valor)) ?? 0) > 0 ? nil : "Escribe el sueldo semanal"
        }
    }

    /// El sueldo se escribe «$2,500»: a la API va solo el número.
    static func valorDeCambio(_ tipo: String, _ valor: String) -> String { tipo == sueldo ? soloNumero(valor) : limpio(valor) }

    private static func pesos(_ v: Double) -> String { Dinero.pesos(Int((v * 100).rounded())) }

    /// «Sueldo semanal: de $1,000.00 a $2,500.00».
    static func resumen(_ tipo: String?, _ datos: JSONValue?) -> String {
        let d = datos?.objectValue ?? [:]
        func texto(_ k: String) -> String? { d[k]?.displayText }
        func monto(_ k: String) -> String? { texto(k).flatMap { Double($0) }.map { pesos($0) } }
        switch tipo {
        case sueldo:
            let antes = monto("sueldoAnterior").map { "de \($0) a " } ?? ""
            return "Sueldo semanal: " + antes + (monto("sueldoNuevo") ?? pesos(0))
        case puesto:
            let antes = texto("puestoAnterior").map { "de \($0) a " } ?? ""
            return "Puesto: " + antes + (texto("puestoNuevo") ?? "sin registrar")
        case jefe: return "Jefe directo: " + (texto("jefeNombre") ?? "sin registrar")
        default: return "Solicitud de personal"
        }
    }

    /// Un movimiento de la historia laboral. Sin detalle (a un jefe no le llega) se dice solo qué pasó.
    static func evento(_ tipo: String?, _ detalle: JSONValue?) -> String {
        let d = detalle?.objectValue ?? [:]
        let pedido = d["tipo"]?.displayText
        switch tipo {
        case "ALTA": return "Alta"
        case "BAJA": return "Baja"
        case "DOCUMENTO":
            guard let pedido else { return "Documento agregado" }
            return (d["quitado"] == .bool(true) ? "Se quitó: " : "Se agregó: ") + documento(pedido)
        case sueldo, puesto, jefe:
            return d.isEmpty ? PersonalRules.etiqueta(cambiosPosibles, tipo) + ": cambió" : resumen(tipo, detalle)
        default:
            guard let cambio = cambiosPosibles.first(where: { $0.clave == pedido })?.nombre.lowercased() else { return "Otro movimiento" }
            return (d["estado"]?.displayText == "CANCELADA" ? "Se canceló el cambio de " : "Se pidió cambiar ") + cambio
        }
    }
}
