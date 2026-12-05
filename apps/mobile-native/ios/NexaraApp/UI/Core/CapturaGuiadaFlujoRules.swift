import Foundation

/// Reglas del flujo de captura guiada de vehículo en 5 pasos (una pantalla por paso, pensada para el campo: una
/// mano, de pie junto a la unidad y, a veces, sin señal). Solo Foundation: se lee y se prueba sin pantalla.
///
/// La regla de negocio es de la API (`apps/api/src/vehicles/captura-guiada.ts`) y la de datos vive en
/// `CapturaGuiadaRules`; aquí solo se decide qué sigue, cuándo se puede continuar y por qué no, y cuánto vale un
/// avance guardado en el teléfono.
enum CapturaGuiadaFlujoRules {

    // MARK: Los 5 pasos

    /// Id del paso del video (el único que no es una foto de un slot).
    static let idVuelta = "vuelta"

    struct PasoGuiado: Equatable, Identifiable {
        /// 1 a 5.
        let numero: Int
        let id: String
        let etiqueta: String
        let instruccion: String

        var esVideo: Bool { id == CapturaGuiadaFlujoRules.idVuelta }
        /// El paso 5: la foto del odómetro y la aguja, y lo que la persona confirma.
        var esLecturaKm: Bool { id == CapturaGuiadaRules.slotKmGasolina }
        /// El campo de imagen del multipart; el video no tiene (lleva sus ocho cuadros).
        var slot: String? { esVideo ? nil : id }

        /// Icono de línea del paso.
        var icono: String {
            switch id {
            case CapturaGuiadaFlujoRules.idVuelta: return "video"
            case "asientos-traseros": return "carseat.right"
            case "asientos-delanteros": return "carseat.left"
            case "tablero": return "gauge.with.dots.needle.bottom.50percent"
            default: return "fuelpump"
            }
        }
    }

    /// Los 5 pasos. La estructura (qué es cada paso) es fija; del servidor solo se toman los textos, y si no vinieron o
    /// no coinciden se usan los de siempre.
    static func pasos(servidor: [CapturaGuiadaRules.Paso]) -> [PasoGuiado] {
        CapturaGuiadaRules.pasos.map { base in
            let remoto = servidor.first { $0.id == base.id }
            return PasoGuiado(
                numero: base.paso,
                id: base.id,
                etiqueta: texto(remoto?.etiqueta) ?? base.etiqueta,
                instruccion: texto(remoto?.instruccion) ?? base.instruccion
            )
        }
    }

    /// «Paso 2 de 5».
    static func progresoTexto(indice: Int, total: Int) -> String {
        "Paso \(min(max(indice, 0), max(total - 1, 0)) + 1) de \(total)"
    }

    // MARK: Lo que se lleva capturado

    /// Lo capturado hasta ahora, sin los archivos: lo que las reglas necesitan para decidir.
    struct Avance: Equatable {
        /// El video grabado y sus ocho cuadros.
        var videoListo = false
        /// Los slots de las fotos de los pasos 2 a 5 ya tomadas.
        var fotos: Set<String> = []
        /// Lo que dice el campo de kilómetros (con o sin comas).
        var odometro = ""
        var combustible: NivelCombustible? = nil
        /// `false` en una salida de inventario a la que todavía no se le elige la actividad.
        var actividadLista = true
    }

    /// Los kilómetros del campo (sin comas ni letras); `nil` si está vacío.
    static func odometroKm(_ texto: String) -> Int? {
        let digitos = GasolinaRules.soloDigitos(texto)
        guard !digitos.isEmpty else { return nil }
        return Int(digitos)
    }

    /// ¿El paso ya tiene lo que pide?
    static func completo(_ paso: PasoGuiado, _ avance: Avance) -> Bool {
        if paso.esVideo { return avance.videoListo && avance.actividadLista }
        guard let slot = paso.slot, avance.fotos.contains(slot) else { return false }
        if paso.esLecturaKm { return odometroKm(avance.odometro) != nil && avance.combustible != nil }
        return true
    }

    /// Por qué «Continuar» está apagado (nada apagado sin decir por qué); `nil` si el paso está completo.
    static func motivoApagado(_ paso: PasoGuiado, _ avance: Avance) -> String? {
        if completo(paso, avance) { return nil }
        if paso.esVideo {
            return avance.videoListo
                ? "Elige la actividad a la que va la unidad."
                : "Graba la vuelta completa para continuar."
        }
        guard let slot = paso.slot, avance.fotos.contains(slot) else {
            return paso.esLecturaKm
                ? "Toma la foto del kilometraje y la gasolina para continuar."
                : "Toma la foto «\(paso.etiqueta)» para continuar."
        }
        if odometroKm(avance.odometro) == nil { return "Confirma los kilómetros del tablero." }
        return "Elige el nivel de gasolina."
    }

    /// El primer paso al que le falta algo; si todos están completos, el último (para enviar).
    static func primerPasoIncompleto(_ pasos: [PasoGuiado], _ avance: Avance) -> Int {
        pasos.firstIndex { !completo($0, avance) } ?? max(pasos.count - 1, 0)
    }

    /// ¿Hay algo capturado que se perdería al salir sin guardar?
    static func tieneAvance(_ avance: Avance) -> Bool {
        avance.videoListo
            || !avance.fotos.isEmpty
            || !avance.odometro.trimmingCharacters(in: .whitespaces).isEmpty
            || avance.combustible != nil
    }

    /// En una salida de inventario la API pide la actividad a la que va la unidad.
    static func pideActividad(_ accion: ChecklistVehiculoAccion) -> Bool {
        if case .salida(_, let inventario) = accion { return inventario }
        return false
    }

    // MARK: Kilometraje contra el último registro

    /// Contra qué km se compara el que se escribe: en el regreso, con el que salió; en la salida, con el último
    /// registro de la unidad.
    static func kmAnterior(esSalida: Bool, odometroInicio: Int?, ultimoRegistroKm: Int?) -> Int? {
        esSalida ? ultimoRegistroKm : (odometroInicio ?? ultimoRegistroKm)
    }

    /// El mismo texto que la validación de `CapturaGuiadaRules.validar` y que el servidor, para avisar antes de enviar.
    static func avisoKmMenor(km: Int?, kmAnterior: Int?) -> String? {
        guard let km, let kmAnterior, km < kmAnterior else { return nil }
        return "El kilometraje (\(km)) es menor al último registro de la unidad (\(kmAnterior))"
    }

    /// «Km del viaje» bajo el campo: contra qué se compara lo que se escribe. En la salida, el último registro de la
    /// unidad; en el regreso, con cuánto salió y, si ya hay km final, lo recorrido.
    static func referenciaKm(esSalida: Bool, odometroInicio: Int?, ultimoRegistroKm: Int?, km: Int?) -> String? {
        if esSalida {
            guard let ultimo = ultimoRegistroKm else { return nil }
            return "Último registro de la unidad: \(GasolinaRules.km(ultimo))"
        }
        guard let inicio = odometroInicio else { return nil }
        if let recorridos = GasolinaRules.kmDelViaje(inicio: inicio, final: km) {
            return "Salió con \(GasolinaRules.km(inicio)) · recorriste \(GasolinaRules.km(recorridos))"
        }
        return "Salió con \(GasolinaRules.km(inicio))"
    }

    /// Lo que dice el rótulo sobre los campos del paso 5 según cómo vaya la lectura de la foto.
    static func rotuloLectura(_ lectura: LecturaTablero) -> String {
        switch lectura {
        case .leyendo: return "Leyendo la foto…"
        case .leida: return "Esto leímos en la foto: confírmalo"
        case .noSePudo: return "No se pudo leer la foto: escríbelo aquí"
        case .sinFoto: return "Confirma lo que dice el tablero"
        }
    }

    /// «AN-1042 · Cambio de cámaras»; sin datos, «Actividad 1042».
    static func etiquetaActividad(id: Int, anNumber: String?, titulo: String?) -> String {
        let partes = [texto(anNumber), texto(titulo)].compactMap { $0 }
        return partes.isEmpty ? "Actividad \(id)" : partes.joined(separator: " · ")
    }

    /// Un fallo de envío sin señal no pierde nada: se dice que el avance sigue en el teléfono.
    static func errorDeEnvio(_ mensaje: String) -> String {
        let limpio = mensaje.trimmingCharacters(in: .whitespacesAndNewlines)
        return limpio.hasPrefix("Sin conexión") ? "\(limpio) Tu avance queda guardado en este teléfono." : limpio
    }

    // MARK: Video de la vuelta

    /// No se puede detener antes del mínimo: el servidor rechaza una vuelta de menos de 10 segundos.
    static func puedeDetener(transcurridoSeg: Double) -> Bool {
        transcurridoSeg >= Double(CapturaGuiadaRules.duracionMinSeg)
    }

    /// Se detiene sola al llegar al máximo.
    static func debeDetenerse(transcurridoSeg: Double) -> Bool {
        transcurridoSeg >= Double(CapturaGuiadaRules.duracionMaxSeg)
    }

    /// Segundos que faltan para poder detener (0 si ya se puede).
    static func faltanSegundos(transcurridoSeg: Double) -> Int {
        let faltan = Double(CapturaGuiadaRules.duracionMinSeg) - max(transcurridoSeg, 0)
        return faltan > 0 ? Int(faltan.rounded(.up)) : 0
    }

    /// Lo que dice el grabador mientras graba: «Sigue caminando: faltan 4 s» o «Puedes terminar».
    static func pistaGrabando(transcurridoSeg: Double) -> String {
        let faltan = faltanSegundos(transcurridoSeg: transcurridoSeg)
        if faltan > 0 { return "Sigue caminando: faltan \(faltan) s." }
        if debeDetenerse(transcurridoSeg: transcurridoSeg) { return "Listo, ya diste la vuelta." }
        return "Cuando termines la vuelta, toca detener."
    }

    /// «0:07 / 0:20».
    static func relojTexto(transcurridoSeg: Double) -> String {
        "\(CapturaGuiadaRules.reloj(transcurridoSeg)) / \(CapturaGuiadaRules.reloj(Double(CapturaGuiadaRules.duracionMaxSeg)))"
    }

    // MARK: Avance guardado en el teléfono

    /// La API acepta fotos de hasta 12 horas (`VENTANA_CAPTURA_HORAS`); un avance se descarta una hora antes para que
    /// la última foto no llegue ya vencida.
    static let vigenciaBorradorHoras = 11.0

    /// ¿El avance guardado todavía sirve? `primeraCaptura` es la hora de lo más viejo que lleva; sin capturas no hay
    /// nada que venza.
    static func borradorVigente(primeraCaptura: Date?, ahora: Date) -> Bool {
        guard let primeraCaptura else { return true }
        return ahora.timeIntervalSince(primeraCaptura) / 3600 < vigenciaBorradorHoras
    }

    /// Nombre seguro de la carpeta del avance: una por persona y por movimiento (salida o regreso de esa unidad).
    static func clave(usuario: String?, path: String) -> String {
        let persona = (usuario ?? "sin-sesion").trimmingCharacters(in: .whitespacesAndNewlines)
        let crudo = "\(persona)-\(path)"
        let permitidos = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-_"))
        let limpio = crudo.unicodeScalars.map { permitidos.contains($0) ? Character($0) : "_" }
        return String(limpio)
    }

    /// «Guardado a las 08:50 · sigues en el paso 3 de 5.»
    static func textoRetomado(guardadoEn: Date, indice: Int, total: Int) -> String {
        "Guardado a las \(NxFormat.time(guardadoEn)) · sigues en el \(progresoTexto(indice: indice, total: total).lowercased())."
    }

    // MARK: Auxiliar

    private static func texto(_ valor: String?) -> String? {
        guard let t = valor?.trimmingCharacters(in: .whitespacesAndNewlines), !t.isEmpty else { return nil }
        return t
    }
}
