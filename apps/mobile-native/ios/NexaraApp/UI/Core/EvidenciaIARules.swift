import Foundation

/// Evidencia a la medida con IA (Adam, 21-12-2026), igual que la web (`apps/web/lib/evidencia-ia.ts`) y Android
/// (`EvidenciaIARules.kt`): la descripción es obligatoria al crear; la IA dice si alcanza y nombra cada foto.
enum EvidenciaIARules {
    static let minDescripcion = 20
    /// Espera tras la última tecla antes de preguntar a la IA.
    static let esperaNanos: UInt64 = 1_200_000_000

    /// Menos de 20 letras o de 4 palabras no describe nada (misma regla que la API).
    static func descripcionCorta(_ descripcion: String?) -> Bool {
        let d = (descripcion ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let palabras = d.split(whereSeparator: { $0.isWhitespace }).count
        return d.count < minDescripcion || palabras < 4
    }

    /// Lo que frena el guardado, o nil. Sin respuesta todavía solo cuenta el largo.
    static func motivoDeBloqueo(_ descripcion: String?, _ sugerida: CoreEvidenciaSugerida?) -> String? {
        if descripcionCorta(descripcion) {
            return "Describe la actividad: qué vas a hacer, dónde y cuánto (piezas, horas o entregable)."
        }
        if let s = sugerida, !s.suficiente, !s.faltan.isEmpty {
            return "Falta detalle en la descripción: " + s.faltan.joined(separator: " ")
        }
        return nil
    }

    static func etiquetaMomento(_ m: String) -> String {
        switch m {
        case "ANTES": return "Antes"
        case "EN_PROGRESO": return "En progreso"
        case "DESPUES": return "Después"
        default: return m
        }
    }
}
