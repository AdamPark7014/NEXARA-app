import Foundation

/// Reglas puras de «Llamar» a una persona del equipo (tanda 2 de «funciones que faltan», 20-12-2026). El API manda
/// `telefono` en Asistencia del equipo, el tablero, Desempeño y Usuarios solo a quien ya podía ver a esa persona; con una
/// versión anterior del API el campo no llega y el botón simplemente no sale. El número se marca con las mismas reglas que
/// el resto de la app (`ContactoRules.urlLlamar`: `tel:` con 7 dígitos como mínimo).
enum LlamarPersonaRules {

    /// ¿Hay un número que se pueda marcar?
    static func puedeLlamar(_ telefono: String?) -> Bool {
        ContactoRules.urlLlamar(telefono) != nil
    }

    /// El primer teléfono marcable de los que se tengan, en orden de prioridad (p. ej. el del detalle y, si falta, el de la
    /// fila de la lista). `nil` si ninguno sirve.
    static func telefonoMarcable(_ candidatos: [String?]) -> String? {
        for candidato in candidatos {
            if puedeLlamar(candidato), let limpio = ActividadesTexto.limpio(candidato) { return limpio }
        }
        return nil
    }

    /// Cómo se lee el número en la fila: sin espacios de sobra. `nil` si no hay.
    static func textoVisible(_ telefono: String?) -> String? {
        ActividadesTexto.limpio(telefono)
    }
}
