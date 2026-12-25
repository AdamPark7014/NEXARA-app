import Foundation

/// Personal en el teléfono (24-12-2026): altas, bajas, incidencias, medidas y cargos, con los mismos nombres y pasos que la
/// web. Gemela de Android `PersonalRules.kt`. Quién puede cada cosa lo vuelve a comprobar la API.
enum PersonalRules {
    typealias Opcion = (clave: String, nombre: String)

    enum Pestana: String, CaseIterable, Identifiable {
        case cuentas = "Cuentas", organigrama = "Organigrama", incidencias = "Incidencias", medidas = "Medidas", cargos = "Cargos"
        case evaluaciones = "Evaluaciones"
        var id: String { rawValue }
    }

    static let incidencias: [Opcion] = [
        ("RETARDO", "Retardo"),
        ("FALTA_JUSTIFICADA", "Falta justificada"),
        ("FALTA_INJUSTIFICADA", "Falta injustificada"),
        ("PERMISO_CON_GOCE", "Permiso con goce"),
        ("PERMISO_SIN_GOCE", "Permiso sin goce"),
        ("INCAPACIDAD", "Incapacidad"),
        ("VACACIONES", "Vacaciones"),
        ("HORAS_EXTRA", "Horas extra"),
        ("BONO", "Bono"),
        ("DESCUENTO", "Descuento"),
        ("PRESTAMO", "Préstamo"),
        ("OTRO", "Otro"),
    ]
    static let medidas: [Opcion] = [
        ("AMONESTACION_VERBAL", "Amonestación verbal"),
        ("AMONESTACION_ESCRITA", "Amonestación escrita"),
        ("ACTA_ADMINISTRATIVA", "Acta administrativa"),
        ("SUSPENSION", "Suspensión"),
    ]
    static let bajas: [Opcion] = [
        ("RENUNCIA", "Renuncia"),
        ("ABANDONO", "Abandono"),
        ("DESPIDO", "Despido"),
        ("FIN_CONTRATO", "Fin de contrato"),
        ("OTRO", "Otro"),
    ]
    private static let estados: [String: String] = [
        "REGISTRADA": "Registrada", "APLICADA": "En prenómina", "CANCELADA": "Cancelada",
        "BORRADOR": "Borrador", "NOTIFICADA": "Notificada", "FIRMADA": "Firmada", "CERRADA": "Cerrada", "ANULADA": "Anulada",
        "PENDIENTE_DIRECCION": "Pendiente de dirección", "APROBADO": "Aprobado", "RECHAZADO": "Rechazado",
        "EN_COBRO": "En prenómina", "CERRADO": "Cerrado",
    ]

    private static func limpio(_ s: String) -> String { s.trimmingCharacters(in: .whitespacesAndNewlines) }

    private static func legible(_ clave: String?) -> String {
        let t = (clave ?? "").lowercased().replacingOccurrences(of: "_", with: " ")
        return t.prefix(1).uppercased() + t.dropFirst()
    }

    static func etiqueta(_ lista: [Opcion], _ clave: String?) -> String {
        lista.first { $0.clave == clave }?.nombre ?? legible(clave)
    }

    static func estado(_ clave: String?) -> String { estados[clave ?? ""] ?? legible(clave) }

    // MARK: Incidencias, por semana de lunes a domingo, como la prenómina

    /// El día que se propone al registrar: hoy si es la semana que se está viendo; si no, su lunes.
    static func diaInicial(semana: String, hoy: String) -> String { HorariosReglas.lunes(hoy) == semana ? hoy : semana }

    /// `nil` = se puede guardar.
    static func faltaIncidencia(persona: Int?, concepto: String, monto: String, cantidad: String) -> String? {
        if persona == nil { return "Elige a la persona" }
        if limpio(concepto).count < 2 { return "Escribe el concepto" }
        if !limpio(monto).isEmpty && numero(monto) == nil { return "Revisa el monto" }
        if !limpio(cantidad).isEmpty && numero(cantidad) == nil { return "Revisa la cantidad" }
        return nil
    }

    /// «1,250.5» → «1250.5»; `nil` si no es un número positivo.
    static func numero(_ texto: String) -> String? {
        var t = limpio(texto)
        if t.hasPrefix("$") { t.removeFirst() }
        t = limpio(t.replacingOccurrences(of: ",", with: ""))
        return t.range(of: #"^[0-9]{1,9}(\.[0-9]{1,2})?$"#, options: .regularExpression) == nil ? nil : t
    }

    /// «Ana Ruiz: Retardo × 2 · Bono × 1», sin lo cancelado.
    static func totales(_ lista: [IncidenciaPersonal]) -> [(nombre: String, cuenta: String)] {
        var orden: [String: [String]] = [:]
        var cuentas: [String: [String: Int]] = [:]
        for r in lista where r.estado != "CANCELADA" {
            let nombre = limpio(r.user?.nombre ?? "")
            let quien = nombre.isEmpty ? "Persona \(r.userId)" : nombre
            let tipo = r.tipo ?? ""
            if cuentas[quien]?[tipo] == nil { orden[quien, default: []].append(tipo) }
            cuentas[quien, default: [:]][tipo, default: 0] += 1
        }
        return orden.keys.sorted().map { quien in
            (quien, (orden[quien] ?? []).map { "\(etiqueta(incidencias, $0)) × \(cuentas[quien]?[$0] ?? 0)" }.joined(separator: " · "))
        }
    }

    // MARK: Medidas: Borrador → Notificada → Firmada → Cerrada, o Anulada antes de cerrar

    struct Paso: Equatable {
        let estado: String
        let etiqueta: String
        var pideHoja = false
    }

    private static let pasos: [String: Paso] = [
        "BORRADOR": Paso(estado: "NOTIFICADA", etiqueta: "Ya se le notificó"),
        "NOTIFICADA": Paso(estado: "FIRMADA", etiqueta: "Subir la hoja firmada", pideHoja: true),
        "FIRMADA": Paso(estado: "CERRADA", etiqueta: "Cerrar"),
    ]

    /// Una suspensión sin reglamento interior no avanza: solo se puede anular.
    static func siguiente(estado: String?, tipo: String?, avisoReglamento: String?) -> Paso? {
        if tipo == "SUSPENSION", !limpio(avisoReglamento ?? "").isEmpty { return nil }
        return pasos[estado ?? ""]
    }

    static func puedeAnularse(_ estado: String?) -> Bool { pasos[estado ?? ""] != nil }

    static func faltaMedida(persona: Int?, hechos: String) -> String? {
        if persona == nil { return "Elige a la persona" }
        return limpio(hechos).count < 10 ? "Cuenta qué pasó, en al menos 10 letras" : nil
    }

    // MARK: Cargos por pérdida

    static func faltaCargo(persona: Int?, centavos: Int?, hechos: String, actividad: Int?, descargo: String, hayEvidencia: Bool) -> String? {
        if persona == nil { return "Elige a la persona" }
        if (centavos ?? 0) <= 0 { return "Escribe el monto" }
        if limpio(hechos).count < 10 { return "Cuenta qué se perdió, en al menos 10 letras" }
        if actividad == nil { return "Elige la actividad" }
        if limpio(descargo).isEmpty { return "Escribe lo que dice la persona" }
        return hayEvidencia ? nil : "Agrega la foto o el PDF"
    }

    // MARK: Altas y bajas

    static func correoValido(_ texto: String) -> Bool {
        limpio(texto).range(of: #"^[^\s@]+@[^\s@]+\.[^\s@]+$"#, options: .regularExpression) != nil
    }

    static func telefonoValido(_ texto: String) -> Bool {
        (10...15).contains(texto.filter { $0.isNumber }.count) && limpio(texto).count <= 30
    }

    static func contrasenaValida(_ texto: String) -> Bool {
        (8...72).contains(texto.count)
            && texto.range(of: "[A-Za-z]", options: .regularExpression) != nil
            && texto.range(of: "[0-9]", options: .regularExpression) != nil
    }

    /// Con `correo` y `contrasena` nulos es una edición: esos dos no se piden.
    static func faltaPersona(nombre: String, correo: String?, telefono: String, telefonoObligatorio: Bool, rol: String?, contrasena: String?) -> String? {
        if limpio(nombre).count < 3 { return "Escribe el nombre completo" }
        if let correo, !correoValido(correo) { return "Escribe un correo válido" }
        if limpio(telefono).isEmpty {
            if telefonoObligatorio { return "Escribe el teléfono" }
        } else if !telefonoValido(telefono) {
            return "El teléfono lleva 10 dígitos"
        }
        if correo != nil, (rol ?? "").isEmpty { return "Elige el tipo de usuario" }
        if let contrasena, !contrasenaValida(contrasena) { return "La contraseña lleva 8 caracteres, con letras y números" }
        return nil
    }

    // Qué puede ver: lo que trae el puesto, menos lo que se le quita a la persona.

    static let maxPedido = 1500

    static func partesDe(_ tipos: [TipoPersona], _ rol: String?) -> [String] { tipos.first { $0.roleKey == rol }?.partes ?? [] }

    /// Lo quitado que ese puesto no trae se olvida.
    static func soloDelTipo(_ tipos: [TipoPersona], _ rol: String?, _ ocultas: [String]) -> [String] {
        let suyas = partesDe(tipos, rol)
        return ocultas.filter { suyas.contains($0) }
    }

    static func conParte(_ ocultas: [String], _ id: String, ve: Bool) -> [String] {
        let sin = ocultas.filter { $0 != id }
        return ve ? sin : sin + [id]
    }

    /// «Todo lo de su puesto» · «13 de 14».
    static func cuantoVe(suyas: Int, quitadas: Int) -> String { quitadas == 0 ? "Todo lo de su puesto" : "\(suyas - quitadas) de \(suyas)" }

    /// Como viaja al guardar: los campos vacíos no se mandan, por eso «ninguna» regresa todo.
    static func ocultasParaApi(_ ocultas: [String]) -> String { ocultas.isEmpty ? "ninguna" : ocultas.joined(separator: ",") }

    /// El pedido, listo para mandarse; `nil` si todavía no dice nada.
    static func pedidoDePerfil(_ texto: String) -> String? {
        let pedido = String(limpio(texto).prefix(maxPedido))
        return pedido.count >= 3 ? pedido : nil
    }

    // Sin 0/O ni 1/l/I: se lee y se dicta sin confusiones.
    private static let mayusculas = Array("ABCDEFGHJKLMNPQRSTUVWXYZ")
    private static let minusculas = Array("abcdefghijkmnpqrstuvwxyz")
    private static let numeros = Array("23456789")

    static func generarContrasena() -> String {
        var azar = SystemRandomNumberGenerator()
        func de(_ letras: [Character]) -> Character { letras[Int.random(in: 0..<letras.count, using: &azar)] }
        var letras = [de(mayusculas), de(minusculas), de(numeros)]
        while letras.count < 14 { letras.append(de(mayusculas + minusculas + numeros)) }
        letras.shuffle(using: &azar)
        return String(letras)
    }

    static func faltaBaja(yaAutorizada: Bool, justificacion: String) -> String? {
        yaAutorizada && limpio(justificacion).count < 10 ? "Explica la autorización, en al menos 10 letras" : nil
    }
}
