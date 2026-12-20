import Foundation

/// Reglas puras del paso «Activa Face ID» y del desbloqueo al volver (20-12-2026). Sin `LocalAuthentication` ni UI: se
/// prueban en el CI (`BiometriaOfertaReglasTests`). Espejo de `ActivaBiometriaReglas.kt` de Android.
///
/// El paso aparece UNA sola vez, justo después del primer inicio de sesión con éxito, y solo si el teléfono tiene Face ID o
/// Touch ID dados de alta. «Activar» y «Ahora no» escriben en el MISMO interruptor que ya existe en Mi perfil › «Bloqueo de app»
/// (`AppLock.isEnabled`): lo que se elige aquí es lo que se ve y se cambia allá.

/// El método biométrico del equipo, sin depender de `LAContext` (así se puede probar sin un teléfono).
enum MetodoBiometrico: Equatable {
    case faceID, touchID, opticID, ninguno

    /// «Face ID», «Touch ID», «Optic ID»; sin biometría, «tu código».
    var nombre: String {
        switch self {
        case .faceID: return "Face ID"
        case .touchID: return "Touch ID"
        case .opticID: return "Optic ID"
        case .ninguno: return "tu código"
        }
    }

    /// El símbolo de SF Symbols del método (nativo: el sistema lo dibuja a su manera).
    var simbolo: String {
        switch self {
        case .faceID: return "faceid"
        case .touchID: return "touchid"
        case .opticID: return "opticid"
        case .ninguno: return "lock.fill"
        }
    }

    var disponible: Bool { self != .ninguno }

    /// «Activa Face ID».
    var titulo: String { "Activa \(nombre)" }

    /// «Activar Face ID».
    var botonActivar: String { "Activar \(nombre)" }

    /// «Desbloquear con Face ID» (sin biometría, «Desbloquear con tu código»).
    var botonDesbloquear: String { "Desbloquear con \(nombre)" }

    /// Una línea que dice qué se gana: sin escribir la contraseña.
    var explicacion: String {
        switch self {
        case .faceID: return "Entra a NEXARA con tu rostro, sin escribir tu contraseña."
        case .touchID: return "Entra a NEXARA con tu huella, sin escribir tu contraseña."
        case .opticID: return "Entra a NEXARA con tu iris, sin escribir tu contraseña."
        case .ninguno: return "Entra a NEXARA con el código de tu teléfono, sin escribir tu contraseña."
        }
    }

    /// «Tu rostro nunca sale de tu iPhone.» ([dispositivo]: «iPhone» o «iPad»).
    func privacidad(dispositivo: String = "iPhone") -> String {
        switch self {
        case .faceID: return "Tu rostro nunca sale de tu \(dispositivo)."
        case .touchID: return "Tu huella nunca sale de tu \(dispositivo)."
        case .opticID: return "Tu iris nunca sale de tu \(dispositivo)."
        case .ninguno: return "Tu código nunca sale de tu \(dispositivo)."
        }
    }
}

enum BiometriaOfertaReglas {

    /// ¿Se enseña «Activa Face ID» después de entrar?
    /// - biometriaDisponible: el equipo tiene Face ID o Touch ID dados de alta (un código solo no cuenta: el paso habla de biometría).
    /// - yaSeOfrecio: el paso ya se vio en este equipo (se anota al elegir «Activar» o «Ahora no»).
    /// - yaEligio: la persona ya tocó el interruptor de «Bloqueo de app» en Mi perfil antes de que existiera este paso; esa
    ///   elección se respeta y no se le vuelve a preguntar.
    /// - esMuestra: modo demostración («Explorar con datos de muestra»): no hay nada que proteger y el revisor no debe toparse
    ///   con un paso de biometría.
    static func debeOfrecer(
        biometriaDisponible: Bool,
        yaSeOfrecio: Bool,
        yaEligio: Bool,
        esMuestra: Bool = false
    ) -> Bool {
        biometriaDisponible && !yaSeOfrecio && !yaEligio && !esMuestra
    }

    /// Lo que queda en el interruptor «Bloqueo de app» tras la elección: «Activar» lo enciende, «Ahora no» lo apaga.
    static func bloqueoTrasElegir(activar: Bool) -> Bool { activar }

    /// Primer nombre para el saludo: «Diego Ramírez Soto» → «Diego». Sin nombre, la parte del correo antes de la arroba y, si
    /// tampoco hay, vacío (el saludo entonces no lleva nombre).
    static func primerNombre(_ nombre: String?, correo: String? = nil) -> String {
        let palabras = (nombre ?? "")
            .split(whereSeparator: { $0.isWhitespace })
            .map(String.init)
        if let primera = palabras.first { return primera }
        let local = (correo ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if let arroba = local.firstIndex(of: "@") {
            return String(local[local.startIndex..<arroba]).trimmingCharacters(in: .whitespacesAndNewlines)
        }
        return local
    }

    /// «Hola de nuevo, Diego» (sin nombre: «Hola de nuevo»).
    static func saludoDeDesbloqueo(nombre: String?, correo: String? = nil) -> String {
        let pila = primerNombre(nombre, correo: correo)
        return pila.isEmpty ? "Hola de nuevo" : "Hola de nuevo, \(pila)"
    }

    /// Cuando la persona cancela o falla Face ID al activar: se queda en la pantalla, sin perder nada.
    static let avisoNoConfirmado = "No se pudo confirmar. Inténtalo de nuevo o toca «Ahora no»."

    /// Motivo que lee el aviso del sistema al activar y al desbloquear.
    static let motivoActivar = "Confirma que eres tú para activarlo"
    static let motivoDesbloquear = "Desbloquea NEXARA para continuar"
    static let motivoCodigo = "Usa el código de tu teléfono para continuar"
}
