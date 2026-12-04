import Foundation

// MARK: - Historial de un registro («expediente»)
//
// Lo que devuelven `GET expediente/:tipo/:id` y `POST expediente/:tipo/:id/notas`.
// El API ya manda todo listo para mostrar (frases, nombres de personas en vez de ids,
// fechas en español, dinero con formato): la app no recalcula nada, solo lo pinta.
//
// La lectura es tolerante a propósito: un campo que no conocemos se ignora y uno que falta
// no tumba el decodificado. Una entrada rara se descarta sola, las demás se siguen viendo.

/// Qué tipo de movimiento es. Una clase que esta versión no conoce cuenta como cambio.
enum ExpedienteClase: Equatable {
    case cambio
    case alta
    case comentario
    case sistema

    init(crudo: String?) {
        switch (crudo ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "alta": self = .alta
        case "comentario": self = .comentario
        case "sistema": self = .sistema
        default: self = .cambio
        }
    }
}

/// Desde dónde se hizo. `regla`, `ia` y `sistema` son lo que Nexara hace sola.
enum ExpedienteOrigen: Equatable {
    case web
    case app
    case regla
    case ia
    case sistema
    case desconocido

    init(crudo: String?) {
        switch (crudo ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "web": self = .web
        case "app": self = .app
        case "regla": self = .regla
        case "ia": self = .ia
        case "sistema": self = .sistema
        default: self = .desconocido
        }
    }

    /// Lo hizo Nexara sola, sin una persona detrás.
    var esAutomatico: Bool { self == .regla || self == .ia || self == .sistema }
}

/// Quién lo hizo. Sin autor, lo hizo el sistema («Nexara»).
struct ExpedienteAutor: Equatable {
    let id: Int?
    let nombre: String
}

/// Un dato que cambió: su etiqueta, cómo estaba y cómo quedó. Los textos ya vienen listos.
struct ExpedienteCampo: Equatable {
    let campo: String
    let etiqueta: String
    let antes: String?
    let despues: String?
}

/// Una línea del historial.
struct ExpedienteEntrada: Equatable {
    let id: Int
    /// El instante tal como llegó (ISO 8601 en UTC).
    let at: String
    /// `at` ya leído; `nil` si el texto no se entendió.
    let fecha: Date?
    let clase: ExpedienteClase
    let origen: ExpedienteOrigen
    let autor: ExpedienteAutor?
    /// La frase sin el nombre: «cambió la entrega», «la creó».
    let titulo: String
    let campos: [ExpedienteCampo]
    /// Texto del comentario o explicación del sistema.
    let nota: String?
    /// Regla o función automática que lo hizo («R7»).
    let motor: String?
    /// En la entrada que deshace otra: el id de la que deshizo.
    var deshaceId: Int? = nil
    /// En la entrada deshecha: el id de la que la deshizo. `nil` = sigue en pie.
    var deshechaPorId: Int? = nil
}

/// El historial completo de un registro.
struct ExpedienteHistorial: Equatable {
    let tipo: String
    let registroId: Int
    /// Si quien consulta puede agregar una nota.
    let puedeComentar: Bool
    /// De la más reciente a la más vieja.
    var entradas: [ExpedienteEntrada]

    /// Lee la respuesta del API. Falla solo si el cuerpo no es un objeto JSON.
    static func leer(_ data: Data) throws -> ExpedienteHistorial {
        do {
            return try JSONDecoder().decode(ExpedienteHistorial.self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }

    /// Lo que contesta `POST …/notas`: la entrada creada, o el aviso de que quedó en la cola
    /// sin conexión (`{"queued":true,"offline":true}`).
    static func leerRespuestaDeNota(_ data: Data) -> ResultadoNotaExpediente {
        if let objeto = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
           (objeto["queued"] as? Bool) == true {
            return .enCola
        }
        if let entrada = try? JSONDecoder().decode(ExpedienteEntrada.self, from: data), entrada.clase == .comentario,
           entrada.id != ExpedienteEntrada.sinId {
            return .creada(entrada)
        }
        // El servidor dijo que sí pero la respuesta no se entendió: la nota quedó guardada.
        return .sinEco
    }
}

/// Cómo terminó el envío de una nota.
enum ResultadoNotaExpediente: Equatable {
    /// El servidor la guardó y devolvió la entrada.
    case creada(ExpedienteEntrada)
    /// Sin señal: quedó en el teléfono y sale sola al volver la conexión.
    case enCola
    /// Se guardó, pero la respuesta no se pudo leer: hay que volver a pedir el historial.
    case sinEco
}

// MARK: - Lectura tolerante

private extension KeyedDecodingContainer {
    /// Texto, aunque venga como número. `nil` si falta, es `null` o no se entiende.
    func textoTolerante(_ clave: Key) -> String? {
        if let texto = try? decodeIfPresent(String.self, forKey: clave) { return texto }
        if let entero = try? decodeIfPresent(Int.self, forKey: clave) { return String(entero) }
        return nil
    }

    /// Entero, aunque venga como texto o con decimales.
    func enteroTolerante(_ clave: Key) -> Int? {
        if let entero = try? decodeIfPresent(Int.self, forKey: clave) { return entero }
        if let texto = try? decodeIfPresent(String.self, forKey: clave) {
            return Int(texto.trimmingCharacters(in: .whitespaces))
        }
        if let decimal = try? decodeIfPresent(Double.self, forKey: clave) { return Int(exactly: decimal) }
        return nil
    }

    func booleanoTolerante(_ clave: Key) -> Bool? {
        if let valor = try? decodeIfPresent(Bool.self, forKey: clave) { return valor }
        if let entero = try? decodeIfPresent(Int.self, forKey: clave) { return entero != 0 }
        return nil
    }
}

/// Un elemento de lista que, si no se puede leer, queda en `nil` en vez de tumbar la lista entera.
private struct ElementoTolerante<T: Decodable>: Decodable {
    let valor: T?

    init(from decoder: Decoder) throws {
        valor = try? T(from: decoder)
    }
}

/// Texto sin espacios de los lados; `nil` si queda vacío.
private func limpio(_ texto: String?) -> String? {
    guard let recortado = texto?.trimmingCharacters(in: .whitespacesAndNewlines), !recortado.isEmpty else { return nil }
    return recortado
}

extension ExpedienteAutor: Decodable {
    private enum Claves: String, CodingKey { case id, nombre }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Claves.self)
        id = c.enteroTolerante(.id)
        nombre = limpio(c.textoTolerante(.nombre)) ?? ""
    }
}

extension ExpedienteCampo: Decodable {
    private enum Claves: String, CodingKey { case campo, etiqueta, antes, despues }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Claves.self)
        let campo = limpio(c.textoTolerante(.campo)) ?? ""
        self.campo = campo
        etiqueta = limpio(c.textoTolerante(.etiqueta)) ?? campo
        antes = limpio(c.textoTolerante(.antes))
        despues = limpio(c.textoTolerante(.despues))
    }
}

extension ExpedienteEntrada: Decodable {
    /// Marca de «esta entrada no trae id». No choca con ninguno real (los ids del API son positivos).
    static let sinId = Int.min

    private enum Claves: String, CodingKey { case id, at, clase, origen, autor, titulo, campos, nota, motor, deshaceId, deshechaPorId }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Claves.self)
        id = c.enteroTolerante(.id) ?? Self.sinId
        let instante = c.textoTolerante(.at) ?? ""
        at = instante
        fecha = NxFormat.parseISO(instante)
        clase = ExpedienteClase(crudo: c.textoTolerante(.clase))
        origen = ExpedienteOrigen(crudo: c.textoTolerante(.origen))
        autor = try? c.decodeIfPresent(ExpedienteAutor.self, forKey: .autor)
        titulo = limpio(c.textoTolerante(.titulo)) ?? ""
        let lista = (try? c.decodeIfPresent([ElementoTolerante<ExpedienteCampo>].self, forKey: .campos)) ?? []
        campos = lista.compactMap { $0.valor }
        nota = limpio(c.textoTolerante(.nota))
        motor = limpio(c.textoTolerante(.motor))
        deshaceId = c.enteroTolerante(.deshaceId).flatMap { $0 > 0 ? $0 : nil }
        deshechaPorId = c.enteroTolerante(.deshechaPorId).flatMap { $0 > 0 ? $0 : nil }
    }
}

extension ExpedienteHistorial: Decodable {
    private enum Claves: String, CodingKey { case tipo, registroId, puedeComentar, entradas }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Claves.self)
        tipo = limpio(c.textoTolerante(.tipo)) ?? ""
        registroId = c.enteroTolerante(.registroId) ?? 0
        puedeComentar = c.booleanoTolerante(.puedeComentar) ?? false
        let lista = (try? c.decodeIfPresent([ElementoTolerante<ExpedienteEntrada>].self, forKey: .entradas)) ?? []
        // Una entrada sin id ni contenido no dice nada: se descarta. Los ids repetidos se quedan con la primera.
        var vistos = Set<Int>()
        entradas = lista.compactMap { $0.valor }.filter { entrada in
            if entrada.id == ExpedienteEntrada.sinId {
                return !entrada.titulo.isEmpty || !entrada.campos.isEmpty || entrada.nota != nil
            }
            return vistos.insert(entrada.id).inserted
        }
    }
}
