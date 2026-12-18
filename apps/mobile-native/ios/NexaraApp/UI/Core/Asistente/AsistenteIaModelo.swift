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
    @Published private(set) var clientes: [AsistenteReferencia] = []
    @Published private(set) var falla: AsistenteIaRules.Falla?
    @Published private(set) var mensajeFalla: String?
    /// La frase de la API cuando la IA no está (se enseña tal cual).
    @Published private(set) var mensajeNoDisponible: String?
    @Published private(set) var microfonoNegado = false
    /// El primer toque al micrófono explica para qué se pide; el sistema pregunta después.
    @Published var explicandoMicrofono = false
    /// Falso si la API dice que no hay transcriptor: se escribe.
    @Published private(set) var vozDisponible = true
    /// Reestructura 3.17: solo para sí («Asignarme con IA»). La tarjeta dice «Para ti» y crea con `me/activities`.
    @Published private(set) var paraMi = false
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
    /// Capturas del demo (`NEXARA_DEMO_ASISTENTE=escuchando`): la hoja se ve «escuchando» sin abrir el micrófono.
    private var simulado = false

    // MARK: Lo que la hoja pregunta

    var ocupado: Bool { fase == .transcribiendo || fase == .pensando }
    var grabandoOTrabajando: Bool { fase == .grabando || ocupado }
    var hayCreadas: Bool { propuestas.contains { $0.yaCreada } }
    var todasCreadas: Bool { !propuestas.isEmpty && propuestas.allSatisfy { $0.yaCreada } }
    var hayCreandose: Bool { propuestas.contains { $0.creandose } }

    /// Las que ya se pueden crear (sin bloqueos ni creándose).
    var listasParaCrear: [AsistentePropuesta] {
        propuestas.filter { !$0.yaCreada && !$0.creandose && bloqueos(de: $0).isEmpty }
    }

    func persona(id: Int?) -> AsistentePersona? {
        guard let id else { return nil }
        return personas.first { $0.id == id }
    }

    /// Los tipos que quien asigna puede dar a esa persona (los mismos del formulario normal).
    func tiposPermitidos(para propuesta: AsistentePropuesta) -> [CoreActivityKind] {
        let correo = persona(id: propuesta.responsableId)?.email
        return CoreActivityRules.kindsForAssignment(creator: SessionStore.shared.currentUser, targetEmail: correo)
    }

    func bloqueos(de propuesta: AsistentePropuesta) -> [String] {
        AsistenteIaRules.bloqueos(
            propuesta,
            permitidos: tiposPermitidos(para: propuesta),
            destinoEmail: persona(id: propuesta.responsableId)?.email,
            paraMi: paraMi
        )
    }

    func regla(de propuesta: AsistentePropuesta) -> AsistenteEncargoRegla {
        AsistenteIaRules.reglaEncargo(
            tipo: propuesta.tipo,
            destinoEmail: persona(id: propuesta.responsableId)?.email,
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
        clientes = []
        falla = nil
        mensajeFalla = nil
        mensajeNoDisponible = nil
        microfonoNegado = false
        explicandoMicrofono = false
        aviso = nil
        idsCreados = []
        simulado = false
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
            personas = lista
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
        guard fase == .reposo, vozDisponible else { return }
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
        guard fase == .reposo else { return }
        guard grabador.iniciar() else {
            falla = .grabacion
            mensajeFalla = AsistenteIaRules.mensaje(.grabacion)
            return
        }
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
            fase = .reposo
            return
        }
        guard AsistenteIaRules.grabacionUtil(ms: ms) else {
            // Un toque sin querer no se transcribe.
            try? FileManager.default.removeItem(at: archivo)
            fase = .reposo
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
        fase = .reposo
        NxHaptics.rechazo()
    }

    private func transcribir(_ archivo: URL) async {
        do {
            let dictado = try await repositorio.transcribir(archivo: archivo)
            guard !Task.isCancelled else { return }
            texto = String(AsistenteIaRules.unirDictado(actual: texto, dictado: dictado).prefix(AsistenteIaRules.maxTexto))
            fase = .reposo
            if dictado.isEmpty {
                falla = .otra
                mensajeFalla = "No se entendió el audio. Habla más cerca o escribe el encargo."
            } else {
                interpretar()
            }
        } catch {
            guard !Task.isCancelled else { return }
            let resultado = AsistenteIaRules.clasificar(error, transcribiendo: true)
            fase = .reposo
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
            aplicar(respuesta)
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

    private func aplicar(_ respuesta: AsistenteRespuestaDto) {
        var nuevas: [AsistentePropuesta] = []
        for (indice, dto) in (respuesta.propuestas ?? []).enumerated() {
            nuevas.append(AsistenteIaRules.aPropuesta(dto, indice: indice))
        }
        let nota = AsistenteIaRules.limpio(respuesta.aclaracion)
        propuestas = nuevas
        aclaracion = nota.isEmpty ? nil : nota
        var opciones: [AsistenteReferencia] = []
        for referencia in respuesta.opciones?.clientes ?? [] {
            let nombre = AsistenteIaRules.limpio(referencia.nombre)
            if let id = referencia.id, id > 0, !nombre.isEmpty {
                opciones.append(AsistenteReferencia(id: id, nombre: nombre))
            }
        }
        clientes = opciones
        if paraMi, let yo = respuesta.yo, let id = yo.id {
            let nombre = AsistenteIaRules.limpio(yo.nombre)
            personas = [AsistentePersona(id: id, nombre: nombre.isEmpty ? "Tú" : nombre, email: yo.email, horaEntrada: yo.horaEntrada)]
        }
        if nuevas.isEmpty {
            fase = .reposo
            falla = .otra
            mensajeFalla = nota.isEmpty ? "No entendí qué actividad asignar. Dime a quién, qué y cuándo." : nota
        } else {
            fase = .propuestas
        }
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
                let nuevas = r.propuestas ?? []
                guard let primera = nuevas.first else {
                    let nota = AsistenteIaRules.limpio(r.aclaracion)
                    self.editar(indice) { $0.aclarando = false; $0.falloAclaracion = nota.isEmpty ? "Sigo sin entender de qué es. Escríbelo con otras palabras." : nota }
                    return
                }
                guard let posicion = self.propuestas.firstIndex(where: { $0.indice == indice }) else { return }
                self.propuestas[posicion] = AsistenteIaRules.aPropuesta(primera, indice: indice)
                var siguiente = (self.propuestas.map(\.indice).max() ?? indice) + 1
                for dto in nuevas.dropFirst() {
                    self.propuestas.append(AsistenteIaRules.aPropuesta(dto, indice: siguiente))
                    siguiente += 1
                }
                for referencia in r.opciones?.clientes ?? [] {
                    let nombre = AsistenteIaRules.limpio(referencia.nombre)
                    if let id = referencia.id, id > 0, !nombre.isEmpty, !self.clientes.contains(where: { $0.id == id }) {
                        self.clientes.append(AsistenteReferencia(id: id, nombre: nombre))
                    }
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
        editar(indice) { propuesta in
            propuesta.clienteId = cliente?.id
            propuesta.clienteNombre = cliente?.nombre
            propuesta.clienteNuevo = nil
        }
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
        guard !indices.isEmpty else { return }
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
              !propuesta.yaCreada, !propuesta.creandose else { return }
        guard bloqueos(de: propuesta).isEmpty else { return }
        cambiarCreacion(indice, .creando)
        let destino = persona(id: propuesta.responsableId)
        let cuerpo = AsistenteIaRules.payloadFinal(
            propuesta,
            entradaDelResponsable: destino?.horaEntrada,
            destinoEmail: destino?.email
        )
        do {
            let resultado = try await repositorio.crear(cuerpo, paraMi: paraMi)
            switch resultado {
            case .enCola:
                cambiarCreacion(indice, .enCola)
            case .creada(let id):
                cambiarCreacion(indice, .creada(id))
                idsCreados.append(id)
                // Al autoasignarse no se arma equipo: la API ya la dejó a su nombre.
                let nota = paraMi ? nil : await sumarAlEquipo(actividad: id, propuesta: propuesta, cuerpo: cuerpo, destinoEmail: destino?.email)
                if let nota { marcarAviso(indice, nota) }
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

    /// Como «Asignar actividad»: LEAD y ayudantes con el tiempo estimado. Si falla, la actividad ya existe: se dice.
    private func sumarAlEquipo(
        actividad: Int,
        propuesta: AsistentePropuesta,
        cuerpo: [String: AsistenteJson],
        destinoEmail: String?
    ) async -> String? {
        let pasos = AsistenteIaRules.pasosEquipo(propuesta, payload: cuerpo, destinoEmail: destinoEmail)
        for paso in pasos {
            do {
                try await CoreRepository.shared.addTeamMember(
                    activityId: actividad,
                    userId: paso.userId,
                    rol: paso.rol,
                    indicaciones: paso.indicaciones,
                    horasPlan: paso.horasPlan
                )
            } catch {
                return "La actividad se creó, pero no se guardó el equipo: \(error.toUserMessage()). Ponlo desde la actividad."
            }
        }
        return nil
    }

    private func cambiarCreacion(_ indice: Int, _ creacion: AsistenteCreacion) {
        guard let posicion = propuestas.firstIndex(where: { $0.indice == indice }) else { return }
        propuestas[posicion].creacion = creacion
    }

    private func marcarAviso(_ indice: Int, _ nota: String) {
        guard let posicion = propuestas.firstIndex(where: { $0.indice == indice }) else { return }
        propuestas[posicion].avisoPosterior = nota
    }

    // MARK: Capturas del demo

    /// `NEXARA_DEMO_ASISTENTE` solo cuenta con el demo activo: `texto` (el dictado ya escrito), `propuestas` (ya
    /// interpretado: 2 propuestas), `escuchando` (grabando en manos libres, sin abrir el micrófono) o `sinia` (la IA no
    /// responde: «IA no disponible»).
    private static func muestraDelDemo() -> String? {
        guard DemoMode.isActive else { return nil }
        let valor = ProcessInfo.processInfo.environment["NEXARA_DEMO_ASISTENTE"]?
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
        guard let valor, ["texto", "propuestas", "escuchando", "sinia"].contains(valor) else { return nil }
        return valor
    }

    private func aplicarMuestraDelDemo(_ muestra: String) {
        texto = DemoStore.asistenteTranscripcion
        switch muestra {
        case "propuestas", "sinia":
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
