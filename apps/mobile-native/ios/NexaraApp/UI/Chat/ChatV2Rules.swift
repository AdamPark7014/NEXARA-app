import Foundation
import CoreGraphics

// MARK: - Chat de la dirección v2 (Adam, 04-12-2026): reglas puras
//
// Todo lo que el Chat decide sin pintar nada, para probarlo sin pantalla (`ChatV2Tests`) y para que las dos
// apps digan lo mismo (Android: `NotaDeVozRules`, `ChatFormato`, `FilaCanal`, `ChatListFilter`):
//  - qué acciones salen al deslizar o mantener pulsada una conversación (solo las que la API soporta: fijar es
//    local, «Leído» es `PATCH chat/channels/:id/read` y «Silenciar» es `PATCH chat/channels/:id/mute`);
//  - la nota de voz: gestos, mínimo y máximo, nombre del archivo, reloj, velocidad y onda;
//  - la cotización como tarjeta accionable: cuándo «Espera tu aprobación» y quién puede «Aprobar»;
//  - la cita de una respuesta, el texto de «Crear actividad desde este mensaje» y los mosaicos del «+».

/// Un mensaje o una nota de voz que todavía no está en el servidor: se ve en la conversación con su reloj, y
/// si falla, con «Reintentar».
struct ChatPendiente: Identifiable, Equatable {
    enum Tipo: Equatable { case texto, nota }

    enum Estado: Equatable {
        /// Va en camino (subiendo la nota o esperando la respuesta).
        case enviando
        /// Sin señal: el teléfono lo guardó y lo manda al volver la conexión.
        case enCola
        /// No salió; el texto dice por qué.
        case fallo(String)
    }

    let id: UUID
    let channelId: Int64
    let parentId: Int64?
    let tipo: Tipo
    /// Texto del mensaje (vacío en una nota de voz).
    let texto: String
    /// Archivo de la nota en la caché del teléfono (solo en notas).
    let archivo: URL?
    let nombreArchivo: String
    let duracionMs: Int
    var estado: Estado
    let creadoEn: Date
    /// Carril de la sala del cliente donde va (`ChatSala.swift`); `nil` fuera de una sala o en un hilo.
    var audienciaId: Int64? = nil
}

/// Una nota de voz recién grabada, lista para subir.
struct ChatNotaGrabada: Equatable {
    let archivo: URL
    let duracionMs: Int
}

enum ChatV2Rules {
    // MARK: Medidas

    /// Una burbuja nunca pasa del 82 % del ancho de la fila (crítica de la dirección v2).
    static let anchoMaximoBurbuja: CGFloat = 0.82
    /// Radio de la burbuja (la esquina de la «cola» baja a 6).
    static let radioBurbuja: CGFloat = 18
    static let radioCola: CGFloat = 6
    /// Lado de los mosaicos de la hoja «+».
    static let ladoMosaico: CGFloat = 72
    /// Deslizar un mensaje hacia la derecha: desde 56 pt al soltar es «Responder»; la burbuja no pasa de 80.
    static let umbralResponder: CGFloat = 56
    static let maximoDeslizarResponder: CGFloat = 80

    // MARK: Fila de la lista de conversaciones

    enum AccionFila: String, Equatable {
        case fijar, quitarFijado, marcarLeido, silenciar, activarSonido
    }

    struct AccionesDeFila: Equatable {
        /// Aparecen al deslizar hacia la derecha (la primera se dispara con un deslizamiento largo).
        var inicio: [AccionFila]
        /// Aparecen al deslizar hacia la izquierda.
        var fin: [AccionFila]
    }

    /// Las mismas acciones que Android (`FilaCanal`): «Fijar» y «Leído» a la derecha, «Silenciar» a la
    /// izquierda. «No leído» y «Archivar» no existen en la API y no se inventan.
    static func accionesDeFila(
        esFavorito: Bool,
        sinLeer: Bool,
        silenciado: Bool,
        puedeSilenciar: Bool
    ) -> AccionesDeFila {
        var inicio: [AccionFila] = [esFavorito ? .quitarFijado : .fijar]
        if sinLeer { inicio.append(.marcarLeido) }
        var fin: [AccionFila] = []
        if puedeSilenciar { fin.append(silenciado ? .activarSonido : .silenciar) }
        return AccionesDeFila(inicio: inicio, fin: fin)
    }

    /// Palabra corta para el botón que aparece al deslizar (76 pt de ancho).
    static func titulo(_ accion: AccionFila) -> String {
        switch accion {
        case .fijar: return "Fijar"
        case .quitarFijado: return "Quitar"
        case .marcarLeido: return "Leído"
        case .silenciar: return "Silenciar"
        case .activarSonido: return "Activar"
        }
    }

    /// Frase completa para el menú de mantener pulsado y para VoiceOver.
    static func tituloLargo(_ accion: AccionFila) -> String {
        switch accion {
        case .fijar: return "Fijar conversación"
        case .quitarFijado: return "Quitar de fijados"
        case .marcarLeido: return "Marcar como leído"
        case .silenciar: return "Silenciar"
        case .activarSonido: return "Activar sonido"
        }
    }

    static func icono(_ accion: AccionFila) -> String {
        switch accion {
        case .fijar: return "pin"
        case .quitarFijado: return "pin.slash"
        case .marcarLeido: return "checkmark.message"
        case .silenciar: return "bell.slash"
        case .activarSonido: return "bell"
        }
    }

    /// El servidor rechaza silenciar una vista supervisada o de solo lectura (`setChannelMuted`, 403).
    static func puedeSilenciar(supervisado: Bool, soloLectura: Bool) -> Bool {
        !supervisado && !soloLectura
    }

    /// «Silenciaste operaciones» / «Reactivaste operaciones».
    static func avisoDeSilencio(nombre: String, silenciado: Bool) -> String {
        silenciado ? "Silenciaste \(nombre)" : "Reactivaste \(nombre)"
    }

    /// Una sola fuente por cifra: los mensajes sin leer de toda la lista (lo mismo que suma la pestaña Chat).
    static func totalSinLeer(_ canales: [ChatChannelRow]) -> Int {
        canales.reduce(0) { $0 + max(0, $1.unreadCount) }
    }

    /// La cifra de cada filtro. «No leídos» cuenta MENSAJES (igual que la insignia de la pestaña); si solo hay
    /// conversaciones marcadas sin mensajes por contar, cuenta esas conversaciones.
    static func conteoDeFiltro(_ filtro: ChatListFilter, canales: [ChatChannelRow], favoritos: Set<Int64>) -> Int {
        if filtro == .noLeidos {
            let mensajes = totalSinLeer(canales)
            if mensajes > 0 { return mensajes }
        }
        return ChatListFiltering.count(canales, filtro, favoritos)
    }

    /// «OP» para «operaciones»: las dos primeras letras o números del nombre; «#» si no tiene ninguna.
    static func monograma(_ nombre: String) -> String {
        let simbolos = nombre.filter { $0.isLetter || $0.isNumber }
        let dos = String(simbolos.prefix(2)).uppercased()
        return dos.isEmpty ? "#" : dos
    }

    /// Lo que VoiceOver lee de una fila: «operaciones, 3 mensajes sin leer, fijada. 16:42. Mariana: …».
    static func etiquetaDeFila(
        nombre: String,
        sinLeer: Int,
        fijado: Bool,
        silenciado: Bool,
        hora: String,
        vistaPrevia: String
    ) -> String {
        var partes: [String] = [nombre]
        if sinLeer > 0 { partes.append(sinLeer == 1 ? "1 mensaje sin leer" : "\(sinLeer) mensajes sin leer") }
        if fijado { partes.append("fijada") }
        if silenciado { partes.append("silenciada") }
        if !hora.isEmpty { partes.append(hora) }
        var texto = partes.joined(separator: ", ")
        if !vistaPrevia.isEmpty { texto += ". " + vistaPrevia }
        return texto
    }

    // MARK: Vista previa de la lista

    enum VistaPrevia: Equatable {
        case texto(String)
        case adjunto(String)
        case notaDeVoz(duracionMs: Int?)
    }

    /// Lo que va en la segunda línea de la fila. Un adjunto de audio se dice «Nota de voz · 0:12» con su
    /// micrófono; cualquier otro adjunto, con su clip.
    static func vistaPrevia(_ crudo: String) -> VistaPrevia? {
        // Una ubicación compartida se lee «Ubicación compartida», sin la liga larga de Mapas, y un reenvío lleva «↪» en
        // lugar de su primera línea (20-12-2026).
        var visible = crudo
        if let reenviado = ChatReenvio.leer(crudo), !reenviado.resto.isEmpty {
            visible = "↪ " + reenviado.resto
        } else if let delServidor = ChatReenvio.vistaPreviaDelServidor(crudo) {
            // El servidor arma esta vista previa: quita «↪» y «📍», junta los saltos de línea y, en un canal, pone «<Nombre>: »
            // delante (`chat.service.ts` `preview`): «Ana: Reenviado de Ana · #ops Hola». No se puede partir sin perder
            // dónde acaba el canal: se deja entero con su «↪» después de los dos puntos.
            visible = delServidor
        }
        if ChatUbicacion.leer(visible) != nil { visible = ChatUbicacion.paraVistaPrevia(visible) }
        guard let base = ChatMarkup.preview(visible) else { return nil }
        if base.isAttachment {
            if esNotaDeVoz(nombre: base.text) { return .notaDeVoz(duracionMs: duracionDeNombre(base.text)) }
            return .adjunto(base.text)
        }
        // En un canal la vista previa puede traer al autor delante: «Mariana: Archivo: nota-de-voz-…».
        if let rango = base.text.range(of: "archivo: ", options: .caseInsensitive) {
            let resto = String(base.text[rango.upperBound...])
            if esNotaDeVoz(nombre: resto) { return .notaDeVoz(duracionMs: duracionDeNombre(resto)) }
        }
        return .texto(base.text)
    }

    /// La frase que se lee (y la que ve VoiceOver) de una vista previa.
    static func textoDeVistaPrevia(_ vista: VistaPrevia?) -> String {
        guard let vista else { return "" }
        switch vista {
        case .texto(let texto): return texto
        case .adjunto(let nombre): return nombre
        case .notaDeVoz(let duracion):
            if let duracion { return "Nota de voz · \(reloj(milisegundos: duracion))" }
            return "Nota de voz"
        }
    }

    // MARK: Nota de voz

    enum GestoNota: Equatable { case seguir, bloquear, cancelar }

    /// Menos de un segundo es un toque, no una nota.
    static let minimoNotaMs = 1_000
    /// Dos minutos, como el dictado.
    static let maximoNotaMs = 120_000
    static let umbralBloqueo: CGFloat = 64
    static let umbralCancelar: CGFloat = 96
    static let barrasDeOnda = 26
    static let velocidades: [Float] = [1, 1.5, 2]
    private static let extensionesDeAudio = [".m4a", ".aac", ".mp3", ".ogg", ".opus", ".wav", ".amr", ".3gp", ".caf"]

    /// `izquierda` y `arriba` = cuánto se movió el dedo desde que se pulsó el micrófono, en puntos.
    static func gesto(izquierda: CGFloat, arriba: CGFloat) -> GestoNota {
        if izquierda >= umbralCancelar && izquierda > arriba { return .cancelar }
        if arriba >= umbralBloqueo { return .bloquear }
        return .seguir
    }

    static func debeEnviar(milisegundos: Int) -> Bool {
        milisegundos >= minimoNotaMs
    }

    /// ¿Este adjunto es una nota de voz (o un audio)? Por el nombre que le pone la app o por su extensión.
    static func esNotaDeVoz(nombre: String?) -> Bool {
        let limpio = (nombre ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if limpio.isEmpty { return false }
        return limpio.hasPrefix("nota-de-voz") || extensionesDeAudio.contains { limpio.hasSuffix($0) }
    }

    /// «nota-de-voz-1733000000000-12s.m4a»: el nombre de Android más los segundos al final, para poder decir la
    /// duración en la burbuja y en la lista sin bajar el audio.
    static func nombreDeArchivo(ahoraMs: Int64, duracionMs: Int) -> String {
        let segundos = max(1, (duracionMs + 500) / 1000)
        return "nota-de-voz-\(ahoraMs)-\(segundos)s.m4a"
    }

    // MARK: Duración de la nota (`duracionMs` del API)

    /// El API acepta de 1 ms a una hora (`DURACION_MAX_MS`); fuera de eso contesta 400 y no guarda el archivo.
    static let duracionMinimaApiMs = 1
    static let duracionMaximaApiMs = 3_600_000

    /// La duración tal como se manda al API, o `nil` (no se manda el campo) si no es un entero de 1 a 3,600,000.
    static func duracionParaApi(_ milisegundos: Int?) -> Int? {
        guard let milisegundos,
              milisegundos >= duracionMinimaApiMs,
              milisegundos <= duracionMaximaApiMs else { return nil }
        return milisegundos
    }

    /// Los campos de texto del multipart de `POST chat/upload`: solo `duracionMs`, y solo si es válida.
    static func camposDeSubida(duracionMs: Int?) -> [String: String] {
        guard let valida = duracionParaApi(duracionMs) else { return [:] }
        return ["duracionMs": String(valida)]
    }

    /// La duración de una nota: la que guardó el API; si el mensaje no la trae (notas de antes), la que dice el
    /// nombre del archivo («nota-de-voz-<ms>-<N>s.m4a»); y si tampoco, `nil`.
    static func duracionDeNota(duracionMs: Int?, nombre: String) -> Int? {
        duracionParaApi(duracionMs) ?? duracionDeNombre(nombre)
    }

    /// Lo que dice la nota ANTES de reproducirla: «0:07», o «Nota de voz» si no se sabe cuánto dura.
    static func textoDeNotaSinReproducir(duracionMs: Int?, nombre: String) -> String {
        guard let conocida = duracionDeNota(duracionMs: duracionMs, nombre: nombre) else { return "Nota de voz" }
        return reloj(milisegundos: conocida)
    }

    /// Los segundos que trae el nombre («…-12s.m4a» → 12 000 ms); `nil` si no los trae (notas de Android).
    static func duracionDeNombre(_ nombre: String) -> Int? {
        let base = (nombre.trimmingCharacters(in: .whitespacesAndNewlines) as NSString).deletingPathExtension
        guard let guion = base.lastIndex(of: "-") else { return nil }
        let cola = base[base.index(after: guion)...]
        guard cola.hasSuffix("s") else { return nil }
        let digitos = cola.dropLast()
        guard !digitos.isEmpty, digitos.count <= 5,
              digitos.allSatisfy({ $0.isASCII && $0.isNumber }),
              let segundos = Int(digitos) else { return nil }
        return segundos * 1000
    }

    /// «0:07» · «1:05».
    static func reloj(milisegundos: Int) -> String {
        let total = max(0, milisegundos) / 1000
        let segundos = total % 60
        return "\(total / 60):\(segundos < 10 ? "0" : "")\(segundos)"
    }

    /// 1× → 1.5× → 2× → 1×. Una velocidad desconocida vuelve a 1×.
    static func siguienteVelocidad(_ actual: Float) -> Float {
        guard let indice = velocidades.firstIndex(of: actual) else { return velocidades[0] }
        return velocidades[(indice + 1) % velocidades.count]
    }

    static func textoDeVelocidad(_ velocidad: Float) -> String {
        velocidad == velocidad.rounded() ? "\(Int(velocidad))×" : "\(velocidad)×"
    }

    /// Altura de 0.06 a 1 de una barra de la onda en vivo a partir de los decibeles del micrófono
    /// (−160 es silencio, 0 es el máximo). Lo que está por debajo de −50 dB se dibuja como silencio.
    static func amplitud(decibeles: Float) -> CGFloat {
        let normal = min(max((Double(decibeles) + 50) / 50, 0), 1)
        return CGFloat(0.06 + 0.94 * normal)
    }

    /// Alturas de 0.25 a 1 para dibujar una onda estable por nota (no es el audio real: es un identificador
    /// visual, igual que en Android).
    static func ondaDeAdorno(semilla: String, barras: Int = 28) -> [CGFloat] {
        var h: Int32 = 17
        for escalar in semilla.unicodeScalars {
            h = (h &* 31 &+ Int32(truncatingIfNeeded: escalar.value)) & 0x7fffffff
        }
        var alturas: [CGFloat] = []
        for i in 0..<max(barras, 0) {
            h = (h &* 1_103_515_245 &+ 12_345 &+ Int32(truncatingIfNeeded: i)) & 0x7fffffff
            alturas.append(0.25 + CGFloat(h % 1000) / 1000 * 0.75)
        }
        return alturas
    }

    // MARK: Texto de un mensaje

    /// El servidor guarda «Archivo: nombre» como cuerpo cuando solo se manda un adjunto: ese texto no se repite
    /// sobre la burbuja.
    static func textoVisible(cuerpo: String, nombreAdjunto: String) -> String {
        let limpio = cuerpo.trimmingCharacters(in: .whitespacesAndNewlines)
        let adjunto = nombreAdjunto.trimmingCharacters(in: .whitespacesAndNewlines)
        if !adjunto.isEmpty, limpio.caseInsensitiveCompare("Archivo: \(adjunto)") == .orderedSame { return "" }
        return limpio
    }

    // MARK: Cita de una respuesta

    struct Cita: Equatable {
        let autor: String
        let texto: String
    }

    static let maximoCita = 140

    /// Lo que se cita del mensaje al que se responde: autor y las primeras palabras (o «Nota de voz» /
    /// «Archivo adjunto» si no tiene texto).
    static func cita(de mensaje: ChatMessageRow?) -> Cita? {
        guard let mensaje else { return nil }
        let visible = textoVisible(cuerpo: mensaje.body, nombreAdjunto: mensaje.attachmentName)
        var resumen = ChatMarkup.readable(visible)
            .components(separatedBy: .whitespacesAndNewlines)
            .filter { !$0.isEmpty }
            .joined(separator: " ")
        if resumen.isEmpty {
            if mensaje.attachmentName.isEmpty && mensaje.attachmentUrl.isEmpty {
                resumen = "Mensaje"
            } else {
                resumen = esNotaDeVoz(nombre: mensaje.attachmentName) ? "Nota de voz" : "Archivo adjunto"
            }
        }
        if resumen.count > maximoCita {
            resumen = String(resumen.prefix(maximoCita - 1)).trimmingCharacters(in: .whitespaces) + "…"
        }
        return Cita(autor: mensaje.authorName.nilIfEmpty ?? "Usuario", texto: resumen)
    }

    /// El texto con el que arranca «Crear actividad desde este mensaje»: legible, en un solo renglón y sin pasar
    /// de 300 caracteres. Vacío si el mensaje no tiene texto.
    static func textoParaActividad(cuerpo: String, nombreAdjunto: String = "") -> String {
        // Sin la línea «↪ Reenviado de…» de un mensaje reenviado (20-12-2026).
        let visible = ChatReenvio.sinEncabezado(textoVisible(cuerpo: cuerpo, nombreAdjunto: nombreAdjunto))
        let plano = ChatMarkup.readable(visible)
            .components(separatedBy: .whitespacesAndNewlines)
            .filter { !$0.isEmpty }
            .joined(separator: " ")
        return String(plano.prefix(300))
    }

    // MARK: Cotización como tarjeta accionable

    static let chipEsperaAprobacion = "Espera tu aprobación"
    static let tituloConfirmarAprobar = "¿Aprobar esta cotización?"
    static let textoConfirmarAprobar = "Queda ganada y ya no se reabre."

    /// `/erp/cotizaciones/7312` → 7312.
    static func cotizacionId(de href: String) -> Int? {
        guard let liga = ChatLigas.parsearLiga(href), liga.tipo == .cotizacion else { return nil }
        return Int(liga.id)
    }

    /// Dirección decide lo que está «Enviada» (`CotizacionesRules.puedeGanar`): ahí sale el chip ámbar y el
    /// botón «Aprobar» de la tarjeta (`POST cotizaciones/:id/aprobar`; en la ficha de la cotización la acción se llama
    /// «La ganamos»). Para el resto de las personas la tarjeta solo se revisa.
    static func esperaAprobacion(tipo: ChatTipoLiga, acceso: Bool, estado: String?, esDireccion: Bool) -> Bool {
        guard tipo == .cotizacion, acceso, esDireccion else { return false }
        return CotizacionesRules.estado(estado) == .enviada
    }

    /// Igual que Android y que las aprobaciones de Inicio: de $5,000 en adelante (o sin importe en pesos) aprobar NO es de un
    /// toque desde el chat: «Aprobar» abre la ficha de la cotización, donde se decide con todo a la vista. Solo lo pequeño
    /// se aprueba aquí, con su confirmación.
    static func aprobacionPorHoja(monto: ChatLigaMonto?) -> Bool {
        guard let monto, monto.moneda.uppercased() == "MXN", monto.total.isFinite else { return true }
        return Int((monto.total * 100).rounded()) >= InicioV2Rules.umbralDeslizarCentavos
    }

    /// «Revisar» siempre que la tarjeta se pueda abrir; «Aprobar» solo si espera la aprobación de quien mira.
    static func botonesDeCotizacion(esperaAprobacion: Bool, aprobada: Bool) -> [String] {
        (esperaAprobacion && !aprobada) ? ["Revisar", "Aprobar"] : ["Revisar"]
    }

    // MARK: Mosaicos del «+»

    enum Mosaico: String, CaseIterable, Identifiable {
        case camara, fotos, archivo, ubicacion, cotizacion, actividad, evidencia

        var id: String { rawValue }

        /// Las ligas del sistema van en su propia sección de la hoja; el resto son cosas que se adjuntan.
        var esLiga: Bool {
            switch self {
            case .cotizacion, .actividad, .evidencia: return true
            case .camara, .fotos, .archivo, .ubicacion: return false
            }
        }

        var titulo: String {
            switch self {
            case .camara: return "Cámara"
            case .fotos: return "Fotos"
            case .archivo: return "Archivo"
            case .ubicacion: return "Ubicación"
            case .cotizacion: return "Cotización"
            case .actividad: return "Actividad"
            case .evidencia: return "Evidencia"
            }
        }

        var systemImage: String {
            switch self {
            case .camara: return "camera"
            case .fotos: return "photo.on.rectangle"
            case .archivo: return "doc"
            case .ubicacion: return "mappin.and.ellipse"
            case .cotizacion: return ChatTipoLiga.cotizacion.systemImage
            case .actividad: return ChatTipoLiga.actividad.systemImage
            case .evidencia: return "checkmark.seal"
            }
        }

        /// Lo que VoiceOver dice además del título.
        var ayuda: String {
            switch self {
            case .camara: return "Toma una foto y la manda"
            case .fotos: return "Elige una imagen de tu galería"
            case .archivo: return "Adjunta un PDF"
            case .ubicacion: return "Comparte tu ubicación actual con un enlace a Mapas"
            case .cotizacion: return "Pon una cotización en el mensaje"
            case .actividad: return "Pon el folio de una actividad en el mensaje"
            case .evidencia: return "Pon una evidencia en el mensaje"
            }
        }
    }

    /// Ubicación (20-12-2026) viaja como un mensaje de texto con un enlace de Mapas (`ChatUbicacion`): el API no recibe
    /// nada más. Sin cámara (simulador) no sale el mosaico de Cámara; en un hilo no se ofrece Ubicación.
    static func mosaicos(camaraDisponible: Bool, conUbicacion: Bool = true) -> [Mosaico] {
        Mosaico.allCases.filter { mosaico in
            if mosaico == .camara && !camaraDisponible { return false }
            if mosaico == .ubicacion && !conUbicacion { return false }
            return true
        }
    }

    // MARK: Conexión

    /// La franja ámbar de 32 pt: sin señal dice la hora de la última actualización o cuánto queda por enviar; con
    /// señal y cola pendiente dice cuánto falta. `nil` = todo en orden, no se muestra.
    static func franjaDeConexion(enLinea: Bool, pendientes: Int, hora: String) -> String? {
        let cola = pendientes == 1 ? "1 cambio por enviar" : "\(pendientes) cambios por enviar"
        if enLinea { return pendientes > 0 ? cola : nil }
        if pendientes > 0 { return "Sin conexión · \(cola)" }
        return hora.isEmpty ? "Sin conexión" : "Sin conexión · \(hora)"
    }

    /// Una nota o mensaje pendiente dicho en palabras.
    static func textoDeEstado(_ estado: ChatPendiente.Estado, esNota: Bool) -> String {
        switch estado {
        case .enviando: return esNota ? "Subiendo la nota…" : "Enviando…"
        case .enCola: return "Sin conexión · se enviará al volver la señal"
        case .fallo(let motivo): return motivo
        }
    }
}
