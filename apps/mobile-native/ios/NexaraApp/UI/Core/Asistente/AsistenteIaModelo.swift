import Foundation

// El estado de «Asignar con IA y por voz» (dirección v2, punto 4): dictar o escribir → transcribir →
// interpretar → propuestas editables → crear con `POST activities` (permisos de siempre). Todo pasa por NUESTRA API;
// nunca por Anthropic. Gemelo de `AsistenteIaViewModel.kt`.

// MARK: - ¿Puede esta persona usarlo?

/// Quién decide es la API (`asistente.puedeUsar`): un 403 o `disponible: false` = el botón NO se pinta, y mientras no
/// se sabe tampoco. Se pregunta una vez por minuto como mucho (y otra vez enseguida si todavía no se sabía).
@MainActor
final class AsistenteIaAcceso: ObservableObject {
    static let shared = AsistenteIaAcceso()

    @Published private(set) var estado: AsistenteAcceso = .desconocido

    private var ultimaConsulta: Date?
    private var consultando = false
    private var usuario: String?

    private init() {}

    /// Pregunta a la API si esta cuenta puede usar el asistente. Un fallo de red deja lo que ya se sabía.
    func refrescar(forzar: Bool = false) async {
        let actual = SessionStore.shared.currentUser?.id
        if usuario != actual {
            // Otra cuenta (se cerró sesión y entró otra persona): lo que se sabía ya no vale.
            usuario = actual
            estado = .desconocido
            ultimaConsulta = nil
        }
        guard actual != nil, !consultando else { return }
        if !forzar, estado != .desconocido, let ultima = ultimaConsulta, Date().timeIntervalSince(ultima) < 60 { return }
        consultando = true
        defer { consultando = false }
        do {
            let dto = try await AsistenteIaRepository.shared.estado()
            guard usuario == SessionStore.shared.currentUser?.id else { return }
            estado = AsistenteIaRules.acceso(dto)
            ultimaConsulta = Date()
        } catch {
            // Sin señal o error del servidor: se queda como estaba (desconocido = sin botón).
        }
    }
}

// MARK: - La hoja

@MainActor
final class AsistenteIaModelo: ObservableObject {
    /// En qué punto está la hoja. Las fases se excluyen: nunca dos a la vez.
    enum Fase: Equatable {
        case verificando, reposo, grabando, transcribiendo, pensando, propuestas, noDisponible
    }

    @Published private(set) var fase: Fase = .verificando
    @Published var texto = ""
    /// Manos libres: la grabación sigue sin tener el dedo encima.
    @Published private(set) var bloqueado = false
    @Published private(set) var ondas: [Double] = Array(repeating: 0.06, count: AsistenteIaRules.barrasOnda)
    @Published private(set) var msGrabados = 0
    @Published private(set) var propuestas: [AsistentePropuesta] = []
    @Published private(set) var aclaracion: String?
    @Published private(set) var personas: [AsistentePersona] = []
    /// Las listas de la API para corregir una tarjeta (clientes, proyectos, sucursales) y qué recibe cada persona.
    @Published private(set) var opciones = AsistenteOpciones()
    /// Los tipos por área, para cambiar por otro de la misma.
    @Published private(set) var catalogo: CatalogoTipos?
    /// Lo que se ha dicho de este pedido, en orden: la API lo interpreta todo junto cada vez que se contesta.
    @Published private(set) var conversacion: [AsistenteMensaje] = []
    /// Lo que la API preguntó en la última lectura (las que siguen abiertas: `preguntasAbiertas`).
    @Published private(set) var preguntas: [AsistentePregunta] = []
    /// Las opcionales que la persona se saltó: no se le repiten en este pedido.
    @Published private(set) var omitidas: Set<String> = []
    /// La API pregunta en el chat. Falso con una API anterior: cada tarjeta contesta su `duda`, como antes.
    @Published private(set) var conChat = false
    /// Se está leyendo una respuesta del chat: las tarjetas siguen a la vista, pero no se crea ninguna.
    @Published private(set) var contestando = false
    @Published private(set) var falla: AsistenteIaRules.Falla?
    @Published private(set) var mensajeFalla: String?
    /// La frase de la API cuando la IA no está (se enseña tal cual).
    @Published private(set) var mensajeNoDisponible: String?
    @Published private(set) var microfonoNegado = false
    /// El audio que no pasó por la señal: se manda otra vez sin volver a hablar.
    @Published private(set) var audioPendiente: URL?
    /// El primer toque al micrófono explica para qué se pide; el sistema pregunta después.
    @Published var explicandoMicrofono = false
    /// Falso si la API dice que no hay transcriptor: se escribe.
    @Published private(set) var vozDisponible = true
    /// Reestructura 3.17: solo para sí («Asignarme con IA»). La tarjeta dice «Para ti» y crea con `me/activities`.
    @Published private(set) var paraMi = false
    /// Quien escribe, según la API: quien reparte también se asigna lo suyo («yo voy a…»).
    private var quienEscribe: AsistentePersona?
    /// Una frase corta bajo el micrófono («Listo: mantén pulsado el micrófono»).
    @Published private(set) var aviso: String?

    /// Se llama cada vez que una actividad queda creada (las listas de atrás se recargan).
    var alCrear: (() -> Void)?

    private let repositorio = AsistenteIaRepository.shared
    private let grabador = GrabadorVoz()
    private var tareaBucle: Task<Void, Never>?
    private var tareaInterpretar: Task<Void, Never>?
    private var tareaTranscribir: Task<Void, Never>?
    private var tareaCrearTodas: Task<Void, Never>?
    private var idsCreados: [Int] = []
    /// Cada tarjeta como llegó de la IA, por su índice: así se sabe qué ajustó la persona a mano.
    private var originales: [Int: AsistentePropuesta] = [:]
    /// El índice de una tarjeta no se repite mientras la hoja está abierta, aunque se conteste o se empiece otro pedido:
    /// una creación que venía en camino nunca cae en una tarjeta distinta.
    private var siguienteIndice = 0
    /// Capturas del demo (`NEXARA_DEMO_ASISTENTE=escuchando`): la hoja se ve «escuchando» sin abrir el micrófono.
    private var simulado = false

    // MARK: Lo que la hoja pregunta

    var ocupado: Bool { fase == .transcribiendo || fase == .pensando }
    var grabandoOTrabajando: Bool { fase == .grabando || ocupado }
    /// Ya hay propuestas y se está contestando: la voz contesta ahí mismo, sin quitar las tarjetas de la vista.
    var respondiendo: Bool { conChat && !propuestas.isEmpty }
    /// Se ven las propuestas: también mientras se graba o se transcribe la respuesta.
    var viendoPropuestas: Bool { fase == .propuestas || (respondiendo && grabandoOTrabajando) }
    /// A dónde vuelve la hoja cuando termina la voz.
    private var faseQuieta: Fase { respondiendo ? .propuestas : .reposo }
    var hayCreadas: Bool { propuestas.contains { $0.yaCreada } }
    var todasCreadas: Bool { !propuestas.isEmpty && propuestas.allSatisfy { $0.yaCreada } }
    var hayCreandose: Bool { propuestas.contains { $0.creandose } }

    var clientes: [AsistenteReferencia] { opciones.clientes }

    var preguntasAbiertas: [AsistentePregunta] {
        AsistenteIaRules.preguntasAbiertas(preguntas, en: propuestas).filter { $0.obligatoria || !omitidas.contains($0.id) }
    }

    /// Lo que dijo la persona, para mostrarlo y para el formulario normal.
    var pedidoCompleto: String {
        let dicho = AsistenteIaRules.pedidoCompleto(conversacion)
        return dicho.isEmpty ? texto : dicho
    }

    func proyectos(para propuesta: AsistentePropuesta) -> [AsistenteProyecto] {
        AsistenteIaRules.proyectosDisponibles(propuesta, opciones.proyectos)
    }

    func sucursales(para propuesta: AsistentePropuesta) -> [AsistenteSucursal] {
        AsistenteIaRules.sucursalesDisponibles(propuesta, opciones.sucursales)
    }

    /// Las que ya se pueden crear (sin bloqueos ni creándose).
    var listasParaCrear: [AsistentePropuesta] {
        propuestas.filter { !$0.yaCreada && !$0.creandose && bloqueos(de: $0).isEmpty }
    }

    func persona(id: Int?) -> AsistentePersona? {
        guard let id else { return nil }
        return personas.first { $0.id == id }
    }

    /// El correo con el que se aplican las reglas de encargo («¿la hace o la reparte?»). Lo propio se hace en persona: sin
    /// correo se respeta el encargo que mandó la API (ejecución), que es lo único que acepta el alta.
    private func correoParaReglas(_ id: Int?) -> String? {
        if !paraMi, let id, id == quienEscribe?.id { return nil }
        return persona(id: id)?.email
    }

    /// Lo que esa persona puede recibir: la lista de la API y, si no viene (API anterior), la del formulario normal.
    private func tiposQueRecibe(_ propuesta: AsistentePropuesta) -> [CoreActivityKind] {
        let yo = SessionStore.shared.currentUser
        let locales = CoreActivityRules.kindsForAssignment(
            creator: yo,
            targetEmail: persona(id: propuesta.responsableId)?.email
        )
        guard let id = propuesta.responsableId else { return locales }
        return AsistenteIaRules.tiposQueRecibe(
            opciones.recibe?[String(id)],
            locales: locales,
            esUnoMismo: paraMi || yo?.id == String(id)
        )
    }

    /// Los tipos que se ofrecen para cambiarlo: lo que recibe esa persona y quien asigna puede crear.
    func tiposPermitidos(para propuesta: AsistentePropuesta) -> [CoreActivityKind] {
        let recibe = tiposQueRecibe(propuesta)
        let crea = CoreActivityRules.kindsForCreator(SessionStore.shared.currentUser)
        let comunes = recibe.filter { crea.contains($0) }
        return comunes.isEmpty ? recibe : comunes
    }

    func bloqueos(de propuesta: AsistentePropuesta) -> [String] {
        AsistenteIaRules.bloqueos(
            propuesta,
            permitidos: tiposQueRecibe(propuesta),
            destinoEmail: correoParaReglas(propuesta.responsableId),
            paraMi: paraMi,
            proyectos: proyectos(para: propuesta).count,
            altas: opciones.altas
        )
    }

    /// Lo que hay que pedirle a un superior; nil = se puede asignar directo.
    func solicitud(de propuesta: AsistentePropuesta) -> AsistenteSolicitud? {
        AsistenteIaRules.solicitud(propuesta, opciones.altas)
    }

    func tiposDelArea(de propuesta: AsistentePropuesta) -> [(tipo: TipoActividad, nombre: String)] {
        guard let unico = propuesta.unico else { return [] }
        return TiposActividadRules.delArea(catalogo, area: unico.area, kinds: tiposPermitidos(para: propuesta), actual: unico.clave)
    }

    func regla(de propuesta: AsistentePropuesta) -> AsistenteEncargoRegla {
        AsistenteIaRules.reglaEncargo(
            tipo: propuesta.tipo,
            destinoEmail: correoParaReglas(propuesta.responsableId),
            elegido: propuesta.encargo
        )
    }

    // MARK: Abrir y cerrar

    /// Cada vez que se abre la hoja: estado limpio y se pregunta si la cuenta puede usarla.
    func abrir(textoInicial: String = "") {
        detenerTodo()
        reiniciar()
        texto = String(textoInicial.prefix(AsistenteIaRules.maxTexto))
        Task { [weak self] in await self?.verificar(textoInicial: textoInicial) }
        Task { [weak self] in await self?.cargarPersonas() }
    }

    /// Al cerrarse la hoja: nada queda grabando ni pensando.
    func cerrar() {
        detenerTodo()
        tirarAudio()
    }

    /// Antes de cerrar con actividades ya creadas, vuelve a ofrecer «Deshacer» (la hoja tapaba el aviso).
    func ofrecerDeshacer() {
        guard !idsCreados.isEmpty else { return }
        let total = idsCreados.count
        DeshacerCentro.shared.ofrecer(
            total == 1 ? "Actividad asignada" : "\(total) actividades asignadas",
            tipo: DeshacerCentro.tipoActividad,
            ids: idsCreados,
            detalle: "Le avisamos en unos segundos"
        )
    }

    private func reiniciar() {
        fase = .verificando
        bloqueado = false
        ondas = Array(repeating: 0.06, count: AsistenteIaRules.barrasOnda)
        msGrabados = 0
        propuestas = []
        aclaracion = nil
        opciones = AsistenteOpciones()
        limpiarChat()
        falla = nil
        mensajeFalla = nil
        mensajeNoDisponible = nil
        microfonoNegado = false
        explicandoMicrofono = false
        aviso = nil
        idsCreados = []
        simulado = false
    }

    private func limpiarChat() {
        conversacion = []
        preguntas = []
        omitidas = []
        conChat = false
        contestando = false
        originales = [:]
    }

    private func detenerTodo() {
        tareaInterpretar?.cancel()
        tareaTranscribir?.cancel()
        tareaCrearTodas?.cancel()
        detenerBucle()
        grabador.cancelar()
    }

    private func verificar(textoInicial: String) async {
        var estado: AsistenteEstadoDto?
        do {
            estado = try await repositorio.estado()
        } catch {
            // Sin señal: se deja intentar (el botón ya se había pintado con lo que se sabía).
            estado = nil
        }
        let acceso = AsistenteIaRules.acceso(estado)
        switch acceso {
        case .sinIa(let mensaje):
            mensajeNoDisponible = mensaje
            fase = .noDisponible
        case .sinAcceso:
            mensajeNoDisponible = AsistenteIaRules.mensajeSinAcceso
            fase = .noDisponible
        case .paraMi:
            paraMi = true
            personas = [Self.yoDeLaSesion()].compactMap { $0 }
            fallthrough
        case .disponible, .desconocido:
            fase = .reposo
            if let muestra = Self.muestraDelDemo() {
                aplicarMuestraDelDemo(muestra)
            } else if !AsistenteIaRules.limpio(textoInicial).isEmpty {
                interpretar()
            }
        }
        vozDisponible = await repositorio.vozDisponible()
    }

    private func cargarPersonas() async {
        if let lista = try? await repositorio.personas(), !paraMi {
            personas = AsistenteIaRules.conQuienEscribe(lista, yo: quienEscribe)
        }
    }

    /// Reintenta la verificación (desde «IA no disponible»).
    func reintentar() {
        let pendiente = texto
        reiniciar()
        texto = pendiente
        Task { [weak self] in await self?.verificar(textoInicial: pendiente) }
        Task { [weak self] in await self?.cargarPersonas() }
    }

    // MARK: Escribir

    func escribir(_ nuevo: String) {
        texto = String(nuevo.prefix(AsistenteIaRules.maxTexto))
        if falla != nil {
            falla = nil
            mensajeFalla = nil
        }
    }

    // MARK: Voz

    /// Se pulsó el micrófono. Con permiso graba; sin haberlo pedido, explica antes; negado, dice cómo prenderlo.
    func alPresionar(manosLibres: Bool = false) {
        guard fase == faseQuieta, vozDisponible, !contestando, !hayCreandose else { return }
        aviso = nil
        switch GrabadorVoz.permiso() {
        case .concedido:
            empezarAGrabar(manosLibres: manosLibres)
        case .noPreguntado:
            explicandoMicrofono = true
        case .negado:
            microfonoNegado = true
            falla = .sinMicrofono
            mensajeFalla = AsistenteIaRules.mensaje(.sinMicrofono)
        }
    }

    /// «Permitir micrófono» de la frase que explica el permiso: sale el aviso del sistema.
    func pedirPermiso() async {
        explicandoMicrofono = false
        let concedido = await GrabadorVoz.pedirPermiso()
        if concedido {
            microfonoNegado = false
            falla = nil
            mensajeFalla = nil
            aviso = "Listo: mantén pulsado el micrófono para hablar"
        } else {
            microfonoNegado = true
            falla = .sinMicrofono
            mensajeFalla = AsistenteIaRules.mensaje(.sinMicrofono)
        }
    }

    private func empezarAGrabar(manosLibres: Bool) {
        guard fase == faseQuieta else { return }
        guard grabador.iniciar() else {
            falla = .grabacion
            mensajeFalla = AsistenteIaRules.mensaje(.grabacion)
            return
        }
        tirarAudio()
        falla = nil
        mensajeFalla = nil
        msGrabados = 0
        ondas = Array(repeating: 0.06, count: AsistenteIaRules.barrasOnda)
        bloqueado = manosLibres
        fase = .grabando
        NxHaptics.tick()
        iniciarBucle()
    }

    /// El dedo pasó el umbral hacia arriba: la grabación sigue sola.
    func bloquear() {
        guard fase == .grabando, !bloqueado else { return }
        bloqueado = true
        NxHaptics.impacto()
    }

    /// Soltó el dedo: se sube y se transcribe. En manos libres soltar no hace nada (termina «Terminar»).
    func alSoltar() {
        guard fase == .grabando, !bloqueado else { return }
        terminarDeGrabar()
    }

    /// Soltó (o tocó «Terminar» en manos libres, o llegó al tope de dos minutos): se sube y se transcribe.
    func terminarDeGrabar() {
        guard fase == .grabando else { return }
        let ms = max(msGrabados, grabador.transcurridoMs())
        detenerBucle()
        let archivo = grabador.detener()
        bloqueado = false
        guard let archivo else {
            fase = faseQuieta
            return
        }
        guard AsistenteIaRules.grabacionUtil(ms: ms) else {
            // Un toque sin querer no se transcribe.
            try? FileManager.default.removeItem(at: archivo)
            fase = faseQuieta
            return
        }
        NxHaptics.exito()
        fase = .transcribiendo
        tareaTranscribir?.cancel()
        tareaTranscribir = Task { [weak self] in
            await self?.transcribir(archivo)
        }
    }

    /// Deslizó a la izquierda o tocó «Cancelar»: se tira el audio.
    func cancelarGrabacion() {
        guard fase == .grabando else { return }
        detenerBucle()
        grabador.cancelar()
        bloqueado = false
        fase = faseQuieta
        NxHaptics.rechazo()
    }

    /// El audio que no pasó por la señal, otra vez y sin volver a hablar.
    func reintentarAudio() {
        guard fase == faseQuieta, !contestando, !hayCreandose, let archivo = audioPendiente else { return }
        audioPendiente = nil
        falla = nil
        mensajeFalla = nil
        fase = .transcribiendo
        tareaTranscribir?.cancel()
        tareaTranscribir = Task { [weak self] in
            await self?.transcribir(archivo)
        }
    }

    private func tirarAudio() {
        if let audioPendiente { try? FileManager.default.removeItem(at: audioPendiente) }
        audioPendiente = nil
    }

    private func transcribir(_ archivo: URL) async {
        do {
            let dictado = try await repositorio.transcribir(archivo: archivo)
            guard !Task.isCancelled else { return }
            // Al contestar, cada cosa va en su renglón (así no se pega con una opción ya tocada).
            let junto = respondiendo
                ? AsistenteIaRules.unirRespuesta(actual: texto, dictado: dictado)
                : AsistenteIaRules.unirDictado(actual: texto, dictado: dictado)
            texto = String(junto.prefix(AsistenteIaRules.maxTexto))
            fase = faseQuieta
            if dictado.isEmpty {
                falla = .otra
                mensajeFalla = "No se entendió el audio. Habla más cerca o escribe el encargo."
            } else if respondiendo {
                contestar()
            } else {
                interpretar()
            }
        } catch {
            guard !Task.isCancelled else { return }
            let resultado = AsistenteIaRules.clasificar(error, transcribiendo: true)
            audioPendiente = FileManager.default.fileExists(atPath: archivo.path) ? archivo : nil
            fase = faseQuieta
            falla = resultado.falla
            mensajeFalla = resultado.mensaje
        }
    }

    private func iniciarBucle() {
        tareaBucle?.cancel()
        tareaBucle = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 80_000_000)
                guard let self, !Task.isCancelled else { return }
                self.actualizarGrabacion()
            }
        }
    }

    private func detenerBucle() {
        tareaBucle?.cancel()
        tareaBucle = nil
    }

    private func actualizarGrabacion() {
        guard fase == .grabando, !simulado else { return }
        msGrabados = grabador.transcurridoMs()
        ondas = Array(ondas.dropFirst()) + [grabador.nivel()]
        if !grabador.sigueGrabando {
            // Llegó al tope de dos minutos o el sistema la cortó: lo grabado se manda.
            terminarDeGrabar()
        }
    }

    // MARK: Interpretar

    func interpretar() {
        guard let consulta = AsistenteIaRules.textoParaInterpretar(texto) else { return }
        guard fase != .pensando else { return }
        falla = nil
        mensajeFalla = nil
        fase = .pensando
        tareaInterpretar?.cancel()
        tareaInterpretar = Task { [weak self] in
            await self?.pedirPropuestas(consulta)
        }
    }

    private func pedirPropuestas(_ consulta: String) async {
        do {
            let respuesta = try await repositorio.interpretar(consulta)
            guard !Task.isCancelled else { return }
            aplicar(respuesta, dicho: consulta)
        } catch {
            guard !Task.isCancelled else { return }
            let resultado = AsistenteIaRules.clasificar(error)
            if resultado.falla == .sinIa {
                mensajeNoDisponible = resultado.mensaje
                fase = .noDisponible
            } else {
                fase = .reposo
                falla = resultado.falla
                mensajeFalla = resultado.mensaje
            }
        }
    }

    private func aplicar(_ respuesta: AsistenteRespuestaDto, dicho: String) {
        let nuevas = tarjetasNuevas(respuesta)
        let nota = AsistenteIaRules.limpio(respuesta.aclaracion)
        propuestas = nuevas
        aclaracion = nota.isEmpty ? nil : nota
        limpiarChat()
        aplicarOpciones(respuesta)
        if nuevas.isEmpty {
            fase = .reposo
            falla = .otra
            mensajeFalla = nota.isEmpty ? "No entendí qué actividad asignar. Dime a quién, qué y cuándo." : nota
            return
        }
        recordarOriginales(nuevas)
        if respuesta.preguntas != nil {
            conChat = true
            preguntas = AsistenteIaRules.preguntasDe(respuesta.preguntas)
            conversacion = AsistenteIaRules.conTurno([], dicho: dicho, respuesta: respuesta)
            // La misma caja queda vacía para contestar o corregir; lo dicho se ve arriba.
            texto = ""
        }
        fase = .propuestas
    }

    private func tarjetasNuevas(_ respuesta: AsistenteRespuestaDto) -> [AsistentePropuesta] {
        let nuevas = AsistenteIaRules.tarjetas(respuesta, desde: siguienteIndice)
        siguienteIndice += nuevas.count
        return nuevas
    }

    private func recordarOriginales(_ tarjetas: [AsistentePropuesta]) {
        for tarjeta in tarjetas { originales[tarjeta.indice] = tarjeta }
    }

    private func aplicarOpciones(_ respuesta: AsistenteRespuestaDto) {
        opciones = AsistenteIaRules.opciones(respuesta.opciones)
        opciones.altas = AsistenteIaRules.altas(respuesta.altas)
        if catalogo == nil, (respuesta.propuestas ?? []).contains(where: { $0.tipoUnico != nil }) {
            Task { [weak self] in
                let leido = await TiposActividadRules.cargar()
                if let leido { self?.catalogo = leido }
            }
        }
        if let yo = respuesta.yo, let id = yo.id {
            let nombre = AsistenteIaRules.limpio(yo.nombre)
            let persona = AsistentePersona(id: id, nombre: nombre.isEmpty ? "Tú" : nombre, email: yo.email, horaEntrada: yo.horaEntrada)
            quienEscribe = persona
            personas = paraMi ? [persona] : AsistenteIaRules.conQuienEscribe(personas, yo: persona)
        }
    }

    // MARK: Contestar en el chat

    /// Manda lo escrito en la caja: contesta lo que falta o corrige lo que ya se dijo.
    func contestar() {
        enviarRespuesta(texto)
    }

    /// Contestó las preguntas de la IA; `respuestas` vacío = se saltó todo lo opcional. Lo que ya había escrito en la caja
    /// se va junto. Si falla, el texto se queda ahí y reintentar no lo repite.
    func contestarPreguntas(_ respuestas: String, omitidas saltadas: [String]) {
        guard conChat, !contestando, !hayCreandose else { return }
        omitidas.formUnion(saltadas)
        guard !AsistenteIaRules.limpio(respuestas).isEmpty else { return }
        escribir(ModulosIaRules.conLoEscrito(texto, respuestas: respuestas))
        enviarRespuesta(texto)
    }

    private func enviarRespuesta(_ escrito: String) {
        guard conChat, fase == .propuestas, !contestando, !hayCreandose,
              AsistenteIaRules.respuestaParaMandar(escrito) != nil else { return }
        let aMano = AsistenteIaRules.resueltoAMano(preguntas, en: propuestas)
        guard let respuesta = AsistenteIaRules.respuestaParaMandar((aMano + [escrito]).joined(separator: "\n")) else { return }
        falla = nil
        mensajeFalla = nil
        contestando = true
        let previa = AsistenteIaRules.conversacionParaMandar(conversacion)
        tareaInterpretar?.cancel()
        tareaInterpretar = Task { [weak self] in
            await self?.pedirCorreccion(respuesta, previa: previa)
        }
    }

    private func pedirCorreccion(_ dicho: String, previa: [AsistenteMensaje]) async {
        do {
            let respuesta = try await repositorio.interpretar(dicho, conversacion: previa)
            // Cancelada = se cerró la hoja o se empezó otro pedido: quien canceló ya dejó el estado limpio.
            guard !Task.isCancelled else { return }
            contestando = false
            aplicarCorreccion(respuesta, dicho: dicho)
        } catch {
            guard !Task.isCancelled else { return }
            contestando = false
            // Las tarjetas y lo escrito se quedan: solo se dice qué pasó.
            let resultado = AsistenteIaRules.clasificar(error)
            falla = resultado.falla
            mensajeFalla = resultado.mensaje
        }
    }

    /// La API devuelve todo el pedido ya corregido: se reemplazan las tarjetas sin perder lo creado ni lo ajustado a mano.
    private func aplicarCorreccion(_ respuesta: AsistenteRespuestaDto, dicho: String) {
        let nuevas = tarjetasNuevas(respuesta)
        let nota = AsistenteIaRules.limpio(respuesta.aclaracion)
        guard !nuevas.isEmpty else {
            falla = .otra
            mensajeFalla = nota.isEmpty ? "No entendí la respuesta. Escríbela con otras palabras." : nota
            return
        }
        let anteriores = originales
        propuestas = AsistenteIaRules.reemplazar(actuales: propuestas, originales: anteriores, nuevas: nuevas)
        // De lo creado se guarda cómo llegó: si la persona lo ajustó antes de crearlo, así se le reconoce la próxima vez.
        originales = anteriores.filter { entrada in propuestas.contains { $0.indice == entrada.key } }
        recordarOriginales(nuevas)
        aclaracion = nota.isEmpty ? nil : nota
        preguntas = AsistenteIaRules.preguntasDe(respuesta.preguntas)
        conversacion = AsistenteIaRules.conTurno(conversacion, dicho: dicho, respuesta: respuesta)
        aplicarOpciones(respuesta)
        texto = ""
    }

    /// «Empezar otro pedido»: la hoja como recién abierta. Lo que ya se creó, creado está (y se puede deshacer al cerrar).
    func empezarOtro() {
        guard !hayCreandose else { return }
        tareaInterpretar?.cancel()
        limpiarChat()
        propuestas = []
        aclaracion = nil
        falla = nil
        mensajeFalla = nil
        texto = ""
        fase = .reposo
    }

    /// Responde la duda de una propuesta: se reinterpreta solo esa con la respuesta; las demás no se tocan.
    func aclarar(_ indice: Int, respuesta: String) {
        guard let actual = propuestas.first(where: { $0.indice == indice }),
              !AsistenteIaRules.limpio(respuesta).isEmpty, !actual.aclarando, !actual.yaCreada else { return }
        let consulta = AsistenteIaRules.textoAclarado(actual, respuesta: respuesta, paraMi: paraMi)
        editar(indice) { $0.aclarando = true; $0.falloAclaracion = nil }
        Task { [weak self] in
            guard let self else { return }
            do {
                let r = try await self.repositorio.interpretar(consulta)
                let nuevas = self.tarjetasNuevas(r)
                guard var primera = nuevas.first else {
                    let nota = AsistenteIaRules.limpio(r.aclaracion)
                    self.editar(indice) { $0.aclarando = false; $0.falloAclaracion = nota.isEmpty ? "Sigo sin entender de qué es. Escríbelo con otras palabras." : nota }
                    return
                }
                guard let posicion = self.propuestas.firstIndex(where: { $0.indice == indice }) else { return }
                primera.indice = indice
                self.propuestas[posicion] = primera
                self.propuestas.append(contentsOf: nuevas.dropFirst())
                self.recordarOriginales([primera] + nuevas.dropFirst())
                for cliente in AsistenteIaRules.opciones(r.opciones).clientes where !self.clientes.contains(where: { $0.id == cliente.id }) {
                    self.opciones.clientes.append(cliente)
                }
            } catch {
                let mensaje = AsistenteIaRules.clasificar(error).mensaje
                self.editar(indice) { $0.aclarando = false; $0.falloAclaracion = mensaje }
            }
        }
    }

    /// «Cambiar lo que dije»: vuelve al texto (solo si todavía no se creó nada: así no se duplica).
    func volverAEscribir() {
        guard !hayCreadas else { return }
        tareaCrearTodas?.cancel()
        fase = .reposo
        propuestas = []
        aclaracion = nil
        limpiarChat()
        falla = nil
        mensajeFalla = nil
    }

    // MARK: Editar una propuesta

    func editar(_ indice: Int, _ cambio: (inout AsistentePropuesta) -> Void) {
        guard let posicion = propuestas.firstIndex(where: { $0.indice == indice }) else { return }
        guard !propuestas[posicion].yaCreada, !propuestas[posicion].creandose else { return }
        var copia = propuestas[posicion]
        cambio(&copia)
        propuestas[posicion] = copia
    }

    func elegirTipo(_ indice: Int, _ tipo: CoreActivityKind) {
        editar(indice) { $0 = AsistenteIaRules.conTipo($0, tipo) }
    }

    func elegirPersona(_ indice: Int, _ persona: AsistentePersona) {
        editar(indice) { propuesta in
            propuesta.responsableId = persona.id
            propuesta.responsableNombre = persona.nombre
            propuesta.textoResponsable = nil
            // La hora que era «la entrada de quien ejecuta» cambia con la persona.
            if propuesta.horaPorEntrada && !propuesta.horaDicha { propuesta.hora = nil }
        }
    }

    func elegirCliente(_ indice: Int, _ cliente: AsistenteReferencia?) {
        editar(indice) { $0 = AsistenteIaRules.conCliente($0, cliente) }
    }

    func elegirProyecto(_ indice: Int, _ proyecto: AsistenteProyecto?) {
        editar(indice) { $0 = AsistenteIaRules.conProyectoElegido($0, proyecto) }
    }

    func elegirTipoDelArea(_ indice: Int, _ tipo: TipoActividad) {
        editar(indice) { $0 = AsistenteIaRules.conTipoDelArea($0, tipo) }
    }

    func escribirCliente(_ indice: Int, _ nombre: String) {
        editar(indice) { $0 = AsistenteIaRules.conClienteNuevo($0, nombre) }
    }

    func escribirProyecto(_ indice: Int, _ nombre: String) {
        editar(indice) { $0 = AsistenteIaRules.conProyectoNuevo($0, nombre) }
    }

    func elegirSucursal(_ indice: Int, _ sucursal: AsistenteSucursal?) {
        editar(indice) { $0 = AsistenteIaRules.conSucursal($0, sucursal) }
    }

    /// Un lugar escrito a mano, que no está en la lista de sucursales.
    func elegirLugar(_ indice: Int, _ lugar: String) {
        editar(indice) { $0 = AsistenteIaRules.conLugar($0, lugar) }
    }

    func elegirSubtipo(_ indice: Int, _ subtipo: String) {
        editar(indice) { $0 = AsistenteIaRules.conSubtipo($0, subtipo) }
    }

    /// Día y hora elegidos a mano: la hora ya es «dicha» y deja de depender de la persona.
    func elegirCuando(_ indice: Int, dia: String, hora: String) {
        editar(indice) { propuesta in
            propuesta.dia = dia
            propuesta.hora = hora
            propuesta.horaDicha = true
            propuesta.horaPorEntrada = false
        }
    }

    func elegirDia(_ indice: Int, dia: String) {
        editar(indice) { $0.dia = dia }
    }

    // MARK: Crear

    func crear(_ indice: Int) {
        Task { [weak self] in
            await self?.crearUna(indice)
        }
    }

    /// «Asignar todas»: una por una; si alguna falla, las demás siguen y su tarjeta dice por qué.
    func crearTodas() {
        let indices = listasParaCrear.map { $0.indice }
        guard !indices.isEmpty, !contestando else { return }
        tareaCrearTodas?.cancel()
        tareaCrearTodas = Task { [weak self] in
            for indice in indices {
                guard let self, !Task.isCancelled else { return }
                await self.crearUna(indice)
            }
        }
    }

    private func crearUna(_ indice: Int) async {
        guard let propuesta = propuestas.first(where: { $0.indice == indice }),
              !propuesta.yaCreada, !propuesta.creandose, !contestando else { return }
        guard bloqueos(de: propuesta).isEmpty else { return }
        cambiarCreacion(indice, .creando)
        let destino = persona(id: propuesta.responsableId)
        var cuerpo = AsistenteIaRules.payloadFinal(
            propuesta,
            entradaDelResponsable: destino?.horaEntrada,
            destinoEmail: correoParaReglas(propuesta.responsableId)
        )
        do {
            if solicitud(de: propuesta) != nil {
                if cuerpo["responsableId"] == nil, let yo = quienEscribe?.id { cuerpo["responsableId"] = .int(yo) }
                let extras = paraMi ? AsistenteExtras()
                    : AsistenteIaRules.extras(propuesta, payload: cuerpo, destinoEmail: correoParaReglas(propuesta.responsableId))
                let mensaje = try await repositorio.solicitarAlta(cuerpo, extras: extras)
                cambiarCreacion(indice, .solicitada(mensaje))
                NxHaptics.exito()
                return
            }
            let resultado = try await repositorio.crear(cuerpo, paraMi: paraMi)
            switch resultado {
            case .enCola:
                cambiarCreacion(indice, .enCola)
            case .creada(let id):
                cambiarCreacion(indice, .creada(id))
                idsCreados.append(id)
                // Al autoasignarse no hay nada que armar: la API ya la dejó a su nombre. Si no, como la web y Android:
                // puntos de foto, herramientas y equipo (lo que falle se dice, la actividad ya existe).
                if !paraMi,
                   let nota = await repositorio.completarActividad(id, propuesta: propuesta, cuerpo: cuerpo, destinoEmail: correoParaReglas(propuesta.responsableId)) {
                    marcarAviso(indice, nota)
                }
                // Área Comercial: se liga a su cliente final, como en la web y Android.
                if let comercial = AsistenteIaRules.ligaComercial(propuesta) {
                    do {
                        try await repositorio.ligarComercial(actividad: id, clienteFinalId: comercial)
                    } catch {
                        marcarAviso(indice, "Se creó, pero no quedó en Comercial · «\(propuesta.clienteComercial?.nombre ?? "")». Lígala desde su detalle.")
                    }
                }
                ofrecerDeshacer()
                alCrear?()
            }
            NxHaptics.exito()
        } catch {
            cambiarCreacion(indice, .fallo(error.toUserMessage(fallback: "No se pudo crear la actividad")))
        }
    }

    /// Quien escribe, con lo que la sesión ya sabe (la hora de entrada llega con la respuesta de la IA).
    private static func yoDeLaSesion() -> AsistentePersona? {
        guard let u = SessionStore.shared.currentUser, let id = Int(u.id) else { return nil }
        let nombre = AsistenteIaRules.limpio(u.nombre)
        return AsistentePersona(id: id, nombre: nombre.isEmpty ? "Tú" : nombre, email: u.email, horaEntrada: nil)
    }

    private func cambiarCreacion(_ indice: Int, _ creacion: AsistenteCreacion) {
        guard let posicion = propuestas.firstIndex(where: { $0.indice == indice }) else { return }
        propuestas[posicion].creacion = creacion
    }

    private func marcarAviso(_ indice: Int, _ nota: String) {
        guard let posicion = propuestas.firstIndex(where: { $0.indice == indice }) else { return }
        // Varios avisos de una misma tarjeta (equipo, Comercial…) se suman: ninguno tapa al otro.
        if let anterior = propuestas[posicion].avisoPosterior {
            propuestas[posicion].avisoPosterior = "\(anterior) \(nota)"
        } else {
            propuestas[posicion].avisoPosterior = nota
        }
    }

    // MARK: Capturas del demo

    /// `NEXARA_DEMO_ASISTENTE` solo cuenta con el demo activo: `texto` (el dictado ya escrito), `propuestas` (ya
    /// interpretado: dos personas con la misma instalación y dos preguntas), `solicitar` (cliente nuevo sin permiso de alta), `escuchando` (grabando en manos libres, sin
    /// abrir el micrófono) o `sinia` (la IA no responde: «IA no disponible»).
    private static func muestraDelDemo() -> String? {
        guard DemoMode.isActive else { return nil }
        let valor = ProcessInfo.processInfo.environment["NEXARA_DEMO_ASISTENTE"]?
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
        guard let valor, ["texto", "propuestas", "solicitar", "escuchando", "sinia"].contains(valor) else { return nil }
        return valor
    }

    private func aplicarMuestraDelDemo(_ muestra: String) {
        texto = DemoStore.asistenteTranscripcion
        switch muestra {
        case "propuestas", "sinia":
            interpretar()
        case "solicitar":
            texto = DemoStore.asistentePedidoSinPermiso
            interpretar()
        case "escuchando":
            simulado = true
            bloqueado = true
            msGrabados = 7_000
            ondas = AsistenteIaRules.ondaDeMuestra(barras: AsistenteIaRules.barrasOnda)
            fase = .grabando
        default:
            break
        }
    }
}
