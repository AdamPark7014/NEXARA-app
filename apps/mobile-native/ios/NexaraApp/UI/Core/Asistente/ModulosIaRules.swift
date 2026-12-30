import Foundation

/// Los módulos de «Asignar con IA» (Adam, 24-12-2026: «como la encuesta que hace Claude… modulitos que tienen que
/// llenarse»): una pregunta a la vez, se toca una opción o se escribe otra, y al final se manda todo junto. Las mismas
/// reglas que `apps/web/lib/asistente-ia-modulos.ts` y Android `ModulosIaRules`.
enum ModulosIaRules {
    /// Lo contestado, por `AsistentePregunta.id`. Sin entrada: todavía no llega a ella.
    typealias Respuestas = [String: Respuesta]

    enum Respuesta: Equatable {
        case dicha(String)
        case saltada
    }

    enum Entrada {
        case opciones, numero, texto
    }

    static let cantidades = [1, 2, 4, 8, 16]

    private static let titulos = [
        "que": "Qué se hace", "quien": "Quién lo hace", "cliente": "Cliente", "proyecto": "Proyecto", "lugar": "Lugar", "dias": "Días",
    ]

    /// Cómo se contesta. Una API anterior no lo dice: con opciones se toca, sin ellas se escribe.
    static func entrada(de q: AsistentePregunta) -> Entrada {
        if q.entrada == "numero" { return .numero }
        return q.entrada == "texto" || q.opciones.isEmpty ? .texto : .opciones
    }

    /// Con una sola opción lo normal es escribir otra cosa: el campo ya sale abierto, sin tocar «Otra respuesta».
    static func campoAbierto(_ q: AsistentePregunta) -> Bool { entrada(de: q) == .opciones && q.opciones.count == 1 }

    static func titulo(de q: AsistentePregunta) -> String { q.titulo ?? titulos[q.clave] ?? "Dato" }

    /// Lo contestado sin espacios de más; vacío si la saltó o no ha llegado.
    static func dicho(_ q: AsistentePregunta, _ r: Respuestas) -> String {
        guard case .dicha(let texto)? = r[q.id] else { return "" }
        return texto.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
    }

    static func estaContestada(_ q: AsistentePregunta, _ r: Respuestas) -> Bool { !dicho(q, r).isEmpty }

    /// Se puede mandar cuando lo obligatorio está contestado y hay algo que decir.
    static func sePuedeMandar(_ preguntas: [AsistentePregunta], _ r: Respuestas) -> Bool {
        preguntas.allSatisfy { !$0.obligatoria || estaContestada($0, r) } && preguntas.contains { estaContestada($0, r) }
    }

    /// «Enviar» solo al final: antes, «Siguiente» lleva a lo que falta.
    static func esFinal(_ preguntas: [AsistentePregunta], actual: Int, _ r: Respuestas) -> Bool {
        sePuedeMandar(preguntas, r) && !preguntas.enumerated().contains { $0.offset != actual && r[$0.element.id] == nil }
    }

    /// Queda alguna sin ver, o una obligatoria sin contestar.
    static func quedaPendiente(_ preguntas: [AsistentePregunta], _ r: Respuestas) -> Bool {
        preguntas.contains { r[$0.id] == nil || ($0.obligatoria && !estaContestada($0, r)) }
    }

    /// A cuál ir: la siguiente sin contestar ni saltar; si ya no hay, la misma.
    static func siguiente(_ preguntas: [AsistentePregunta], desde actual: Int, _ r: Respuestas) -> Int {
        let orden = preguntas.indices.filter { $0 > actual } + preguntas.indices.filter { $0 < actual }
        return orden.first { r[preguntas[$0].id] == nil } ?? actual
    }

    /// Lo que se manda: un renglón por respuesta, que se entienda sin ver la pregunta.
    static func componer(_ preguntas: [AsistentePregunta], _ r: Respuestas) -> String {
        var renglones: [String] = []
        for (n, q) in preguntas.enumerated() {
            let texto = dicho(q, r)
            if texto.isEmpty { continue }
            if let frase = q.frase {
                renglones.append(frase.replacingOccurrences(of: "{r}", with: texto))
            } else if q.opciones.contains(texto) {
                // Si dos preguntas ofrecen lo mismo («Sin traslado»), dice de cuál es.
                let repetida = preguntas.filter { $0.opciones.contains(texto) }.count > 1
                renglones.append(repetida ? "En la \(n + 1): \(texto)" : texto)
            } else {
                renglones.append(preguntas.count > 1 ? "\(titulo(de: q)): \(texto)" : texto)
            }
        }
        return String(renglones.joined(separator: "\n").prefix(AsistenteIaRules.maxTexto))
    }

    /// Las opcionales que dejó sin contestar.
    static func omitidas(_ preguntas: [AsistentePregunta], _ r: Respuestas) -> [String] {
        preguntas.filter { !$0.obligatoria && !estaContestada($0, r) }.map(\.id)
    }

    /// Encabezado de las preguntas: lo opcional se dice opcional, porque con eso pendiente ya se puede asignar.
    static func tituloDeFaltantes(_ preguntas: [AsistentePregunta]) -> String {
        let faltan = preguntas.filter { $0.obligatoria }.count
        let opcionales = preguntas.count - faltan
        if faltan == 0 { return opcionales == 1 ? "1 dato opcional" : "\(opcionales) datos opcionales" }
        let base = faltan == 1 ? "Me falta un dato" : "Me faltan \(faltan) datos"
        if opcionales == 0 { return base }
        return "\(base) y \(opcionales) \(opcionales == 1 ? "opcional" : "opcionales")"
    }

    /// Solo dígitos, sin ceros a la izquierda y hasta 9999.
    static func cantidadEscrita(_ texto: String) -> String {
        String(texto.filter { ("0"..."9").contains($0) }.drop(while: { $0 == "0" }).prefix(4))
    }

    static func conLoEscrito(_ caja: String, respuestas: String) -> String {
        let escrito = caja.trimmingCharacters(in: .whitespacesAndNewlines)
        if escrito.isEmpty { return respuestas }
        if escrito.contains(respuestas) { return caja }
        return String("\(respuestas)\n\(escrito)".prefix(AsistenteIaRules.maxTexto))
    }

    /// «Cambiar cámara · Diego Ramírez»: de qué actividades es la pregunta, si no es de todas.
    static func deQuien(_ q: AsistentePregunta, en propuestas: [AsistentePropuesta]) -> String? {
        let suyas = propuestas.filter { tarjeta in tarjeta.preguntas.contains { $0.id == q.id } }
        guard !suyas.isEmpty, suyas.count < propuestas.count else { return nil }
        var nombres: [String] = []
        for p in suyas {
            let nombre = [p.titulo, p.responsableNombre ?? ""].filter { !$0.isEmpty }.joined(separator: " · ")
            if !nombre.isEmpty, !nombres.contains(nombre) { nombres.append(nombre) }
        }
        return nombres.isEmpty ? nil : nombres.joined(separator: ", ")
    }
}
