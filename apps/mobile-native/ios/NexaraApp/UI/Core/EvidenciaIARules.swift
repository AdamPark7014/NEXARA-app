import Foundation

/// Evidencia a la medida con IA (Adam, 21-12-2026), igual que la web (`apps/web/lib/evidencia-ia.ts`) y Android
/// (`EvidenciaIARules.kt`): la descripción es obligatoria al crear; la IA dice si alcanza y nombra cada foto.
enum EvidenciaIARules {
    static let minDescripcion = 20
    /// Espera sin teclear antes de preguntar a la IA. Con 1.2 s, en producción cada pausa al escribir en el teléfono era
    /// una llamada (175 de 197 en dos días). Guardar no espera esto: pide la lectura en ese momento si falta.
    static let esperaNanos: UInt64 = 3_500_000_000
    /// Lo mismo para la complejidad y el tiempo sugeridos (antes 900 ms).
    static let esperaSugerenciaNanos: UInt64 = 3_000_000_000

    /// Con título y descripción así ya vale la pena leerla.
    static func seLee(_ titulo: String?, _ descripcion: String?) -> Bool {
        (titulo ?? "").trimmingCharacters(in: .whitespacesAndNewlines).count >= 3 && !descripcionCorta(descripcion)
    }

    /// El texto que se le manda a la IA, para saber si su respuesta es de lo que está escrito ahora.
    static func clave(_ tipoClave: String?, _ titulo: String?, _ descripcion: String?) -> String {
        [tipoClave, titulo, descripcion]
            .map { ($0 ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }
            .joined(separator: "|")
    }

    /// Al guardar: ¿lo escrito todavía no lo lee la IA? `leida` es la clave de su última respuesta.
    static func faltaLeer(_ tipoClave: String?, _ titulo: String?, _ descripcion: String?, leida: String) -> Bool {
        seLee(titulo, descripcion) && clave(tipoClave, titulo, descripcion) != leida
    }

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
