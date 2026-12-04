import Foundation

/// Huérfanos (ronda 2, T10): ningún renglón debe quedar con una palabra suelta. Se pegan las últimas
/// palabras del texto con espacios duros, así el salto de línea se lleva dos o tres juntas.
extension String {
    /// Une las últimas `palabras` palabras con espacio duro («Hernández Vega», «y 1 más»).
    /// Con una sola palabra, o `palabras` menor que 2, devuelve el texto tal cual.
    func nxSinHuerfano(palabras: Int = 2) -> String {
        var caracteres = Array(self)
        var restantes = max(palabras - 1, 0)
        var i = caracteres.count - 1
        while i > 0, restantes > 0 {
            if caracteres[i] == " " {
                caracteres[i] = "\u{00A0}"
                restantes -= 1
            }
            i -= 1
        }
        return String(caracteres)
    }
}
