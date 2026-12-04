import Foundation

// MARK: - Reglas del Historial
//
// Todo lo que se decide sin pintar nada: qué entra en cada filtro, cómo se agrupan los días, qué
// dice cada entrada para VoiceOver, qué error es cuál y cómo se leen las notas que esperan sin señal.
// Vive aparte de las vistas para poder probarlo sin abrir la pantalla.

/// Los tres filtros del teléfono. «Cambios» es todo lo que no es una nota (también lo que Nexara
/// hace sola), así que Cambios y Notas juntos suman lo mismo que Todo.
enum HistorialFiltro: CaseIterable {
    case todo
    case cambios
    case notas

    var titulo: String {
        switch self {
        case .todo: return "Todo"
        case .cambios: return "Cambios"
        case .notas: return "Notas"
        }
    }

    /// Lo que lee VoiceOver en el botón.
    var etiquetaHablada: String {
        switch self {
        case .todo: return "Mostrar todo el historial"
        case .cambios: return "Mostrar solo los cambios"
        case .notas: return "Mostrar solo las notas"
        }
    }
}

/// Por qué no hay historial que enseñar (o por qué no se pudo actualizar).
enum HistorialFallo: Equatable {
    case sinConexion
    case sesionVencida
    case sinPermiso
    case otro(String)
}

/// Una nota escrita sin señal que espera en la cola del teléfono. Se lee de la cola misma, así que
/// sigue a la vista aunque se cierre la pantalla, y desaparece sola cuando el servidor la recibe.
struct NotaEnCola: Equatable {
    let id: String
    let texto: String
}

/// Qué pasa con el campo y qué se avisa cuando el teléfono deja de intentar mandar una nota guardada.
struct HistorialDescarte: Equatable {
    let campo: String
    let aviso: String
}

/// La `Idempotency-Key` de la nota que se está mandando. El mismo texto reintentado lleva la misma clave
/// (si el primer intento sí llegó, el servidor no la crea otra vez); un texto distinto, clave nueva.
/// Se olvida cuando el envío se resuelve (llegó o quedó en la cola con su clave), para que dos notas
/// iguales escritas a propósito, una después de otra, sigan siendo dos.
struct ClaveDeEnvio {
    private var actual: (texto: String, clave: String)?

    init() {}

    mutating func clave(para texto: String, nueva: () -> String = { UUID().uuidString }) -> String {
        if let vigente = actual, vigente.texto == texto { return vigente.clave }
        let generada = nueva()
        actual = (texto: texto, clave: generada)
        return generada
    }

    mutating func olvidar() {
        actual = nil
    }
}

/// Un dato que cambió, listo para pintar.
struct HistorialFilaCampo: Equatable {
    let etiqueta: String
    let antes: String?
    let despues: String?
}

/// Una entrada ya preparada: la vista solo la dibuja.
struct HistorialFila: Identifiable, Equatable {
    let id: String
    let iniciales: String
    /// Lo hizo Nexara sola (sello azul con «N»).
    let delSistema: Bool
    let quien: String
    let titulo: String
    let hora: String?
    let campos: [HistorialFilaCampo]
    /// El texto de una nota (caja hundida).
    let comentario: String?
    /// Una explicación que acompaña a un cambio hecho por una persona.
    let detalle: String?
    /// «Regla R7 · …», solo en lo automático.
    let origen: String?
    /// Escrita sin señal: «Guardado en el teléfono, se enviará al volver la señal.»
    let enCola: Bool
    /// Todo lo anterior en una frase para VoiceOver.
    let hablado: String
}

/// Los movimientos de un día (o los que esperan envío).
struct HistorialSeccion: Identifiable, Equatable {
    let id: String
    let titulo: String
    let filas: [HistorialFila]
}

enum HistorialReglas {
    static let notaMaxima = 500
    static let nombreDelSistema = "Nexara"
    static let textoEnCola = "Guardado en el teléfono, se enviará al volver la señal."

    // MARK: Filtros

    static func incluye(_ filtro: HistorialFiltro, _ clase: ExpedienteClase) -> Bool {
        switch filtro {
        case .todo: return true
        case .cambios: return clase != .comentario
        case .notas: return clase == .comentario
        }
    }

    /// «6 movimientos», «1 movimiento», «3 de 6 movimientos».
    static func contador(visibles: Int, total: Int) -> String {
        let palabra = total == 1 ? "movimiento" : "movimientos"
        if visibles == total { return "\(total) \(palabra)" }
        return "\(visibles) de \(total) \(palabra)"
    }

    /// Lo que se anuncia al cambiar de filtro.
    static func anuncio(filtro: HistorialFiltro, visibles: Int) -> String {
        let cuales: String
        switch filtro {
        case .todo: cuales = "todo el historial"
        case .cambios: cuales = "solo los cambios"
        case .notas: cuales = "solo las notas"
        }
        if visibles == 0 { return "Mostrando \(cuales). No hay movimientos." }
        return "Mostrando \(cuales). \(visibles) \(visibles == 1 ? "movimiento" : "movimientos")."
    }

    // MARK: Notas

    static func limpiarNota(_ texto: String) -> String {
        texto.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Cuánto mide la nota para el servidor: cuenta en UTF-16 (un emoji vale 2) y sin los espacios de los
    /// bordes. Es la única medida: el aviso del campo y el error de «Agregar» la comparten.
    static func largoDeNota(_ texto: String) -> Int {
        limpiarNota(texto).utf16.count
    }

    /// Por qué una nota no se puede mandar; `nil` si va bien. El servidor cuenta en UTF-16 (1 a 500),
    /// así que aquí también.
    static func errorDeNota(_ texto: String) -> String? {
        let largo = largoDeNota(texto)
        if largo == 0 { return "Escribe la nota." }
        if largo > notaMaxima { return "Máximo \(notaMaxima) caracteres: llevas \(largo)." }
        return nil
    }

    /// «470 de 500» cuando ya falta poco para el tope; `nil` mientras sobra espacio.
    static func ayudaDeLargo(_ texto: String) -> String? {
        let largo = largoDeNota(texto)
        return largo >= notaMaxima - 50 ? "\(largo) de \(notaMaxima)" : nil
    }

    /// Las notas de este registro que esperan en la cola del teléfono (`POST expediente/:tipo/:id/notas`).
    /// Solo las de quien tiene la sesión (`dueno`, ver `DuenoDeCola`): la cola es del teléfono y puede traer
    /// notas de otra cuenta que entró antes. Lo guardado sin dueño (antes de que existiera el dato), o sin
    /// saber quién mira, se enseña como siempre.
    static func notasEnCola(_ cola: [QueuedMutation], tipo: String, registroId: Int, dueno: String? = nil) -> [NotaEnCola] {
        let sufijo = "/expediente/\(tipo)/\(registroId)/notas".lowercased()
        var notas: [NotaEnCola] = []
        for item in cola {
            guard item.method.uppercased() == "POST" else { continue }
            guard DuenoDeCola.esDe(item, clave: dueno) else { continue }
            let ruta = (URL(string: item.url)?.path ?? item.url).lowercased()
            guard ruta.hasSuffix(sufijo) else { continue }
            guard let cuerpo = item.body, let datos = cuerpo.data(using: .utf8),
                  let objeto = (try? JSONSerialization.jsonObject(with: datos)) as? [String: Any],
                  let crudo = objeto["nota"] as? String else { continue }
            let texto = limpiarNota(crudo)
            if !texto.isEmpty { notas.append(NotaEnCola(id: item.id, texto: texto)) }
        }
        return notas
    }

    // MARK: Errores

    static func fallo(de error: Error) -> HistorialFallo {
        if let api = error as? ApiError {
            switch api {
            case .http(let codigo, _):
                switch codigo {
                case 401:
                    return .sesionVencida
                case 403, 404:
                    // El API no distingue «no existe» de «no lo puedes ver»: se dice igual.
                    return .sinPermiso
                case 400:
                    return .otro("Este registro todavía no tiene historial.")
                default:
                    return .otro(api.toUserMessage(fallback: "No se pudo traer el historial."))
                }
            case .transport:
                return .sinConexion
            case .decoding:
                return .otro("No se pudo leer el historial. Inténtalo de nuevo.")
            case .invalidURL:
                return .otro("No se pudo traer el historial.")
            }
        }
        if (error as NSError).domain == NSURLErrorDomain { return .sinConexion }
        return .otro(error.toUserMessage(fallback: "No se pudo traer el historial."))
    }

    /// El aviso cuando una nota no se pudo mandar. Siempre dice que el texto sigue ahí.
    static func mensajeDeNota(_ error: Error) -> String {
        let motivo: String
        if let api = error as? ApiError, case .http(let codigo, _) = api {
            switch codigo {
            case 401: motivo = "Tu sesión venció. Inicia sesión de nuevo."
            case 403, 404: motivo = "No puedes agregar notas en este registro."
            case 429: motivo = "Mandaste muchas notas seguidas. Espera un minuto."
            default: motivo = error.toUserMessage(fallback: "No se pudo agregar la nota.")
            }
        } else {
            motivo = error.toUserMessage(fallback: "No se pudo agregar la nota.")
        }
        return conPunto(motivo) + " Tu nota sigue aquí."
    }

    /// El teléfono dejó de intentar mandar una nota guardada sin señal (el servidor la rechazó, por ejemplo
    /// porque ya no hay permiso o el registro se borró, o se acabaron los intentos). Esa nota no llegó y no
    /// va a llegar sola, así que no se pierde en silencio: vuelve al campo para revisarla, o se agrega debajo
    /// de lo que la persona ya escribía. Si ni así cabe, se cita en el aviso.
    static func alDescartarse(nota: String, campo: String) -> HistorialDescarte {
        if limpiarNota(campo).isEmpty {
            return HistorialDescarte(
                campo: nota,
                aviso: "No se pudo enviar una nota guardada. Quedó en el campo para que la revises."
            )
        }
        let junto = campo + "\n\n" + nota
        if largoDeNota(junto) <= notaMaxima {
            return HistorialDescarte(
                campo: junto,
                aviso: "No se pudo enviar una nota guardada. Quedó debajo de lo que escribías."
            )
        }
        let cita = nota.count > 80 ? String(nota.prefix(80)) + "…" : nota
        return HistorialDescarte(
            campo: campo,
            aviso: "No se pudo enviar esta nota: «\(cita)». Escríbela de nuevo."
        )
    }

    // MARK: Fechas (siempre en la hora de México)

    private static let diasDeLaSemana = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"]
    private static let mesesDelAnio = [
        "enero", "febrero", "marzo", "abril", "mayo", "junio",
        "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
    ]

    static func inicioDelDia(_ fecha: Date) -> Date {
        FechaMexico.calendario.startOfDay(for: fecha)
    }

    /// «16:12», «00:05»: 24 h en hora de México (SISTEMA-APPS: nada de «p. m.»).
    static func hora(_ fecha: Date) -> String {
        let c = FechaMexico.calendario.dateComponents([.hour, .minute], from: fecha)
        return String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0)
    }

    /// «6:00 p.m.», «6:00 p. m.», «12:05 a.m.» → «18:00», «00:05». Pasa a 24 h las horas de 12 h que el
    /// servidor deja escritas dentro de un valor («sáb 28 nov, 6:00 p.m.» → «sáb 28 nov, 18:00»);
    /// lo que ya viene en 24 h o no es una hora se queda tal cual.
    static func a24Horas(_ texto: String) -> String {
        let nsTexto = texto as NSString
        let coincidencias = patronHora12.matches(in: texto, range: NSRange(location: 0, length: nsTexto.length))
        guard !coincidencias.isEmpty else { return texto }
        var resultado = texto
        for coincidencia in coincidencias.reversed() {
            guard let hora12 = Int(nsTexto.substring(with: coincidencia.range(at: 1))),
                  (1...12).contains(hora12),
                  let minutos = Int(nsTexto.substring(with: coincidencia.range(at: 2))),
                  (0...59).contains(minutos),
                  let rango = Range(coincidencia.range, in: resultado) else { continue }
            let tarde = nsTexto.substring(with: coincidencia.range(at: 3)).lowercased() == "p"
            let hora24 = hora12 % 12 + (tarde ? 12 : 0)
            resultado.replaceSubrange(rango, with: String(format: "%02d:%02d", hora24, minutos))
        }
        return resultado
    }

    /// «6:00 p.m.», «6:00 p. m.», «6:00 PM»: hora, minutos y a.m./p.m. (con o sin puntos y espacios,
    /// también los no separables). El lookahead evita tocar palabras como «5:30 amarillo».
    private static let patronHora12 = try! NSRegularExpression(
        pattern: #"(\d{1,2}):(\d{2})\s*([ap])\.?\s?m\.?(?![\p{L}\d])"#,
        options: [.caseInsensitive]
    )

    /// «Hoy, sábado 28 de noviembre», «Viernes 27 de noviembre» (con el año si no es el de hoy).
    static func etiquetaDelDia(_ inicio: Date, ahora: Date) -> String {
        let calendario = FechaMexico.calendario
        let c = calendario.dateComponents([.year, .month, .day, .weekday], from: inicio)
        let dia = diasDeLaSemana[max(0, min(6, (c.weekday ?? 1) - 1))]
        let mes = mesesDelAnio[max(0, min(11, (c.month ?? 1) - 1))]
        let fecha = "\(c.day ?? 1) de \(mes)"
        if calendario.isDate(inicio, inSameDayAs: ahora) { return "Hoy, \(dia) \(fecha)" }
        let anio = calendario.component(.year, from: ahora) == c.year ? "" : " de \(c.year ?? 0)"
        return "\(dia.prefix(1).uppercased())\(dia.dropFirst()) \(fecha)\(anio)"
    }

    // MARK: Nombres

    /// «LG» (inicial del nombre y del último apellido), las dos primeras letras si es una sola palabra,
    /// «?» sin nombre.
    static func iniciales(_ nombre: String?) -> String {
        let palabras = (nombre ?? "").split(whereSeparator: { $0.isWhitespace })
        guard let primera = palabras.first else { return "?" }
        if palabras.count == 1 { return String(primera.prefix(2)).uppercased() }
        guard let inicio = primera.first, let fin = palabras.last?.first else { return "?" }
        return (String(inicio) + String(fin)).uppercased()
    }

    static func nombreDe(_ autor: ExpedienteAutor?) -> String {
        guard let autor else { return nombreDelSistema }
        return autor.nombre.isEmpty ? "Alguien del equipo" : autor.nombre
    }

    // MARK: Texto de cada entrada

    /// De dónde salió lo que Nexara hizo sola: «Regla R7», «Asistente de Nexara», «Proceso X». Lo que
    /// hizo una persona desde la web o la app no lleva rótulo.
    static func rotuloDeOrigen(origen: ExpedienteOrigen, motor: String?) -> String? {
        switch origen {
        case .regla: return motor.map { "Regla \($0)" } ?? "Regla automática"
        case .ia: return motor.map { "Asistente de Nexara (\($0))" } ?? "Asistente de Nexara"
        case .sistema: return motor.map { "Proceso \($0)" }
        case .web, .app, .desconocido: return nil
        }
    }

    /// «Regla R7 · El responsable anterior se dio de baja.»
    static func lineaDeOrigen(rotulo: String, nota: String?) -> String {
        guard let nota, !nota.isEmpty else { return rotulo }
        return rotulo + " · " + nota
    }

    /// Una entrada del API → su fila.
    static func fila(de entrada: ExpedienteEntrada, posicion: Int) -> HistorialFila {
        let quien = nombreDe(entrada.autor)
        let delSistema = entrada.autor == nil
        // Lo que el servidor deja escrito en 12 h («6:00 p.m.») se enseña en 24 h («18:00»).
        let campos = entrada.campos.map {
            HistorialFilaCampo(
                etiqueta: $0.etiqueta,
                antes: $0.antes.map(a24Horas),
                despues: $0.despues.map(a24Horas)
            )
        }
        let esComentario = entrada.clase == .comentario
        let rotulo = rotuloDeOrigen(origen: entrada.origen, motor: entrada.motor)
        var comentario: String?
        var detalle: String?
        var origen: String?
        if esComentario {
            comentario = entrada.nota
            origen = rotulo
        } else if let rotulo {
            origen = lineaDeOrigen(rotulo: rotulo, nota: entrada.nota)
        } else {
            detalle = entrada.nota
        }
        let horaTexto = entrada.fecha.map { hora($0) }
        return HistorialFila(
            id: entrada.id == ExpedienteEntrada.sinId ? "x\(posicion)" : "e\(entrada.id)",
            iniciales: delSistema ? "N" : iniciales(quien),
            delSistema: delSistema,
            quien: quien,
            titulo: entrada.titulo,
            hora: horaTexto,
            campos: campos,
            comentario: comentario,
            detalle: detalle,
            origen: origen,
            enCola: false,
            hablado: hablado(
                quien: quien, titulo: entrada.titulo, campos: campos, comentario: comentario,
                detalle: detalle, origen: origen, enCola: false, hora: horaTexto
            )
        )
    }

    /// Una nota que espera en la cola del teléfono.
    static func fila(enCola nota: NotaEnCola, autor: String) -> HistorialFila {
        HistorialFila(
            id: "cola-\(nota.id)",
            iniciales: iniciales(autor),
            delSistema: false,
            quien: autor,
            titulo: "comentó",
            hora: nil,
            campos: [],
            comentario: nota.texto,
            detalle: nil,
            origen: nil,
            enCola: true,
            hablado: hablado(
                quien: autor, titulo: "comentó", campos: [], comentario: nota.texto,
                detalle: nil, origen: nil, enCola: true, hora: nil
            )
        )
    }

    /// La entrada completa para VoiceOver:
    /// «Luis García cambió la entrega, de sábado 28 de noviembre, 18:00 a lunes 30 de noviembre, 18:00, 16:12»
    static func hablado(
        quien: String,
        titulo: String,
        campos: [HistorialFilaCampo],
        comentario: String?,
        detalle: String?,
        origen: String?,
        enCola: Bool,
        hora: String?
    ) -> String {
        var texto = titulo.isEmpty ? quien : "\(quien) \(titulo)"
        if let comentario, !comentario.isEmpty { texto += ": " + sinPuntoFinal(comentario) }
        for campo in campos {
            // Con un solo dato y una frase que ya lo nombra («cambió la entrega»), no se repite su etiqueta.
            let yaDicho = campos.count == 1 && titulo.lowercased().contains(campo.etiqueta.lowercased())
            let cambio = fraseDeCambio(antes: campo.antes, despues: campo.despues)
            texto += ", " + (yaDicho ? cambio : "\(campo.etiqueta): \(cambio)")
        }
        if let detalle, !detalle.isEmpty { texto += ", " + sinPuntoFinal(detalle) }
        // El punto medio de «Regla R7 · …» VoiceOver lo deletrea: se lee como una pausa.
        if let origen, !origen.isEmpty { texto += ", " + sinPuntoFinal(origen.replacingOccurrences(of: " · ", with: ", ")) }
        if enCola { texto += ", guardado en el teléfono, se enviará al volver la señal" }
        if let hora, !hora.isEmpty { texto += ", " + hora }
        return texto
    }

    static func fraseDeCambio(antes: String?, despues: String?) -> String {
        if let antes, let despues {
            return "de \(habladoDeValor(antes)) a \(habladoDeValor(despues))"
        }
        if let despues {
            return "ahora \(habladoDeValor(despues))"
        }
        if let antes {
            return "antes \(habladoDeValor(antes)), ahora sin dato"
        }
        return "sin dato"
    }

    private static let diasAbreviados: [String: String] = [
        "dom": "domingo", "lun": "lunes", "mar": "martes", "mié": "miércoles", "mie": "miércoles",
        "jue": "jueves", "vie": "viernes", "sáb": "sábado", "sab": "sábado",
    ]
    private static let mesesAbreviados: [String: String] = [
        "ene": "enero", "feb": "febrero", "mar": "marzo", "abr": "abril", "may": "mayo", "jun": "junio",
        "jul": "julio", "ago": "agosto", "sep": "septiembre", "sept": "septiembre", "oct": "octubre",
        "nov": "noviembre", "dic": "diciembre",
    ]

    /// Para VoiceOver: «sáb 28 nov, 18:00» → «sábado 28 de noviembre, 18:00». Solo toca lo que
    /// tiene forma de fecha; un nombre o una cifra se leen tal cual. Una hora de 12 h se lee en 24 h.
    static func habladoDeValor(_ valor: String) -> String {
        let valor = a24Horas(valor)
        var partes = valor.split(separator: " ", omittingEmptySubsequences: true).map { String($0) }
        guard partes.count >= 2 else { return valor }
        if let largo = diasAbreviados[partes[0].lowercased()], empiezaConDigito(partes[1]) {
            partes[0] = largo
        }
        for indice in 1..<partes.count {
            let (palabra, cola) = separarPuntuacion(partes[indice])
            if let largo = mesesAbreviados[palabra.lowercased()], soloDigitos(partes[indice - 1]) {
                partes[indice] = "de " + largo + cola
            }
        }
        return partes.joined(separator: " ")
    }

    private static func empiezaConDigito(_ texto: String) -> Bool {
        guard let primero = texto.first else { return false }
        return primero.isNumber
    }

    private static func soloDigitos(_ texto: String) -> Bool {
        !texto.isEmpty && texto.allSatisfy { $0.isNumber }
    }

    private static func separarPuntuacion(_ token: String) -> (palabra: String, cola: String) {
        var palabra = token
        var cola = ""
        while let ultimo = palabra.last, ",.;:".contains(ultimo) {
            cola = String(ultimo) + cola
            palabra.removeLast()
        }
        return (palabra, cola)
    }

    private static func sinPuntoFinal(_ texto: String) -> String {
        var limpio = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        while limpio.hasSuffix(".") { limpio.removeLast() }
        return limpio
    }

    private static func conPunto(_ texto: String) -> String {
        let limpio = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let ultimo = limpio.last else { return limpio }
        return ".!?".contains(ultimo) ? limpio : limpio + "."
    }

    // MARK: Secciones

    /// Los movimientos agrupados por día, del más reciente al más viejo. Lo que espera envío va primero.
    static func secciones(
        entradas: [ExpedienteEntrada],
        enCola: [NotaEnCola],
        filtro: HistorialFiltro,
        autorActual: String,
        ahora: Date
    ) -> [HistorialSeccion] {
        var resultado: [HistorialSeccion] = []

        if filtro != .cambios, !enCola.isEmpty {
            resultado.append(HistorialSeccion(
                id: "por-enviar",
                titulo: "Por enviar",
                filas: enCola.map { fila(enCola: $0, autor: autorActual) }
            ))
        }

        let visibles = entradas.filter { incluye(filtro, $0.clase) }
        let ordenadas = visibles.enumerated().sorted { izquierda, derecha in
            if let a = izquierda.element.fecha, let b = derecha.element.fecha {
                return a != b ? a > b : izquierda.offset < derecha.offset
            }
            if izquierda.element.fecha != nil { return true }
            if derecha.element.fecha != nil { return false }
            return izquierda.offset < derecha.offset
        }

        var dias: [Date?] = []
        var filasPorDia: [[HistorialFila]] = []
        for (posicion, par) in ordenadas.enumerated() {
            let dia = par.element.fecha.map { inicioDelDia($0) }
            let nueva = fila(de: par.element, posicion: posicion)
            if let ultimo = dias.last, ultimo == dia {
                filasPorDia[filasPorDia.count - 1].append(nueva)
            } else {
                dias.append(dia)
                filasPorDia.append([nueva])
            }
        }
        for (indice, dia) in dias.enumerated() {
            if let dia {
                resultado.append(HistorialSeccion(
                    id: "dia-\(Int(dia.timeIntervalSince1970))",
                    titulo: etiquetaDelDia(dia, ahora: ahora),
                    filas: filasPorDia[indice]
                ))
            } else {
                resultado.append(HistorialSeccion(id: "sin-fecha", titulo: "Sin fecha", filas: filasPorDia[indice]))
            }
        }
        return resultado
    }

    /// Cuántos movimientos se ven con este filtro (los de la cola cuentan como notas).
    static func cuantos(entradas: [ExpedienteEntrada], enCola: [NotaEnCola], filtro: HistorialFiltro) -> Int {
        let deLaLista = entradas.filter { incluye(filtro, $0.clase) }.count
        return deLaLista + (filtro == .cambios ? 0 : enCola.count)
    }
}
