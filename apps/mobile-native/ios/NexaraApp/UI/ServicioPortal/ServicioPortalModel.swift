import Foundation

/// Estado y acciones del portal de servicio (18-12-2026) — Android `ServicioPortalViewModel`. Una sola instancia para las
/// tres pestañas: lo que se hace en una (levantar un ticket, copiar un aviso) se ve en las otras.
///
/// Sin `X-Company-Id` a propósito: la empresa va dentro del token del portal. Sin cola sin conexión para nada de esto
/// (`ApiClient.isNeverQueued`): un ticket, un mensaje o un visto bueno del cliente salen en el momento o se le dice que no
/// hay señal; encolados con un token de 12 h podrían caer ya sin sesión.
@MainActor
final class ServicioPortalModel: ObservableObject {
    private let repo = ServicioPortalRepository.shared

    @Published var yo: ServicioPortalYo?
    @Published var esSucursal: Bool
    /// Aviso verde de arriba («Listo. Tu folio es…»).
    @Published var aviso: String?

    // MARK: Llamadas
    /// «Llamar a NEXARA» solo se ofrece si el servidor dice que están encendidas.
    @Published var llamadasActivas = false
    @Published var invitaciones: [InvitacionPortalDto] = []

    // MARK: Tickets
    @Published var verCerrados = false
    /// `nil` mientras carga por primera vez.
    @Published var tickets: [ServicioPortalTicket]?
    @Published var errorTickets: String?
    @Published var ticket: ServicioPortalTicket?
    @Published var errorTicket: String?
    @Published var ocupado = false
    @Published var errorAccion: String?

    // MARK: Mensajes
    @Published var carriles: [ServicioPortalCarril] = []
    @Published var mensajes: [ServicioPortalMensaje] = []
    @Published var carrilId: Int?
    @Published var cargandoSala = true
    @Published var errorSala: String?
    @Published var enviando = false

    // MARK: Caja fuerte
    @Published var caja: ServicioPortalCaja?
    @Published var cargandoCaja = true
    @Published var errorCaja: String?
    @Published var cajaOcupado = false
    /// Ficha de 5 minutos: vive solo en memoria, nunca en el teléfono.
    @Published var cajaFicha: String?
    @Published var cajaHasta: Date?
    /// Contraseñas a la vista (id del secreto → contraseña); cada una se tapa sola a los 30 s.
    @Published var cajaVisible: [Int: String] = [:]

    /// Con proyecto, la conversación es la de su sala (portal de proyectos); sin él, la de la cuenta de servicio.
    let proyecto: PortalProject?
    private var arrancado = false
    private var tapar: [Int: Task<Void, Never>] = [:]

    init(proyecto: PortalProject? = nil) {
        self.proyecto = proyecto
        esSucursal = ServicioPortalRules.esSucursal(SessionStore.shared.currentUser)
    }

    var tituloBarra: String { ServicioPortalRules.tituloBarra(yo) }
    var subtituloBarra: String? { ServicioPortalRules.subtituloBarra(yo) }

    func arrancar() async {
        guard !arrancado else { return }
        arrancado = true
        Task { await self.cargarYo() }
        await cargarTickets()
    }

    private func cargarYo() async {
        // Solo adorna la barra y dice si es la cuenta o una sucursal: si falla, la pantalla sigue con lo de la sesión.
        guard let y = try? await repo.yo() else { return }
        yo = y
        esSucursal = y.tipo == "sucursal"
    }

    /// Videollamadas de hoy y si se ofrece «Llamar», mientras la app está a la vista. Con una por empezar pregunta cada 15 s
    /// para abrirla sola; si no, cada minuto. Si falla no se enseña error: es un extra de la pantalla.
    func vigilarLlamadas() async {
        while !Task.isCancelled {
            if let e = try? await LlamadaClienteRepository.shared.estadoPortal(), !Task.isCancelled {
                llamadasActivas = e.activas == true
                invitaciones = LlamadaClienteRules.vigentes(e.invitaciones)
            }
            try? await Task.sleep(nanoseconds: LlamadaClienteRules.cadaSegundos(invitaciones) * 1_000_000_000)
        }
    }

    /// La sala de un proyecto no llama: «Llamar a NEXARA» es de la cuenta de servicio, como en la web.
    var puedeLlamar: Bool { llamadasActivas && proyecto == nil }

    /// Una petición cancelada (se fue la pantalla, nuevo jalón) no es un error que enseñar.
    private func fueCancelada(_ error: Error) -> Bool {
        if Task.isCancelled { return true }
        if let u = error as? URLError, u.code == .cancelled { return true }
        if case ApiError.transport(let e) = error, let u = e as? URLError, u.code == .cancelled { return true }
        return false
    }

    // MARK: Tickets

    func cambiarVista(cerrados: Bool) {
        guard cerrados != verCerrados else { return }
        verCerrados = cerrados
        tickets = nil
        Task { await self.cargarTickets() }
    }

    func cargarTickets() async {
        errorTickets = nil
        let pedidos = verCerrados
        do {
            let filas = try await repo.tickets(cerrados: pedidos)
            // Cambió de pestaña mientras viajaba: esa respuesta ya no es de lo que se está viendo.
            guard verCerrados == pedidos else { return }
            tickets = filas
        } catch {
            guard !fueCancelada(error), verCerrados == pedidos else { return }
            errorTickets = error.toUserMessage(fallback: "No se pudieron cargar tus tickets")
        }
    }

    func abrirTicket(_ id: Int) async {
        if ticket?.id != id { ticket = nil }
        errorTicket = nil
        errorAccion = nil
        do {
            ticket = try await repo.ticket(id)
        } catch {
            guard !fueCancelada(error) else { return }
            errorTicket = error.toUserMessage(fallback: "No se pudo abrir el ticket")
        }
    }

    /// Devuelve el id del ticket nuevo, o `nil` si no se pudo (el motivo queda en `errorAccion`).
    func levantar(titulo: String, descripcion: String, quien: String, sucursalId: Int?) async -> Int? {
        guard !ocupado else { return nil }
        guard let tituloLimpio = ServicioPortalRules.recortar(titulo, max: ServicioPortalRules.tituloMax) else { return nil }
        ocupado = true
        errorAccion = nil
        defer { ocupado = false }
        do {
            let r = try await repo.levantar(
                titulo: tituloLimpio,
                descripcion: ServicioPortalRules.recortar(descripcion, max: ServicioPortalRules.detalleMax),
                quien: ServicioPortalRules.recortar(quien, max: ServicioPortalRules.quienMax),
                sucursalId: sucursalId
            )
            aviso = ServicioPortalRules.avisoCreado(r)
            if verCerrados {
                verCerrados = false
                tickets = nil
            }
            Task { await self.cargarTickets() }
            return r.id
        } catch {
            guard !fueCancelada(error) else { return nil }
            errorAccion = error.toUserMessage(fallback: "No se pudo levantar el ticket")
            return nil
        }
    }

    /// El visto bueno (1 a 5 estrellas) o «No, sigue fallando» con el motivo. `true` si quedó guardado.
    func responder(id: Int, conforme: Bool, estrellas: Int, comentario: String) async -> Bool {
        guard !ocupado else { return false }
        ocupado = true
        errorAccion = nil
        do {
            try await repo.conformidad(
                id: id,
                conforme: conforme,
                calificacion: conforme ? ServicioPortalRules.estrellas(estrellas) : nil,
                comentario: ServicioPortalRules.recortar(comentario, max: ServicioPortalRules.comentarioMax)
            )
            aviso = ServicioPortalRules.avisoRespuesta(conforme: conforme)
            ocupado = false
            await abrirTicket(id)
            Task { await self.cargarTickets() }
            return true
        } catch {
            ocupado = false
            guard !fueCancelada(error) else { return false }
            errorAccion = error.toUserMessage(fallback: "No se pudo guardar tu respuesta")
            return false
        }
    }

    // MARK: Mensajes

    /// Mientras la pantalla de mensajes está a la vista y la app activa, pregunta por lo nuevo cada 6 s (como la web). Se
    /// detiene sola cuando la tarea que la llama se cancela (la pantalla se fue o la app pasó a segundo plano).
    func sondear() async {
        await cargarSala()
        var vuelta = 0
        while !Task.isCancelled {
            try? await Task.sleep(nanoseconds: UInt64(ServicioPortalRules.sondeoSegundos * 1_000_000_000))
            if Task.isCancelled { break }
            vuelta += 1
            let hasta = mensajes.last?.id
            let desde = ServicioPortalRules.tocaCompleta(vuelta) ? nil : hasta
            guard let r = try? await pedirSala(desde: desde) else { continue }
            if Task.isCancelled { break }
            mensajes = ServicioPortalRules.alDia(mensajes, r.mensajes ?? [], hasta: hasta, completa: desde == nil)
        }
    }

    private func pedirSala(desde: Int?) async throws -> ServicioPortalSala {
        if let proyecto { return try await repo.salaProyecto(proyecto.id, desde: desde) }
        return try await repo.sala(desde: desde)
    }

    func cargarSala() async {
        errorSala = nil
        do {
            let v = try await pedirSala(desde: nil)
            let nuevos = v.carriles ?? carriles
            carriles = nuevos
            if let actual = carrilId, nuevos.contains(where: { $0.id == actual }) {
                carrilId = actual
            } else {
                carrilId = nuevos.first?.id
            }
            mensajes = ServicioPortalRules.juntar(mensajes, v.mensajes ?? [])
            cargandoSala = false
        } catch {
            guard !fueCancelada(error) else { return }
            cargandoSala = false
            errorSala = error.toUserMessage(fallback: "No se pudieron cargar tus mensajes")
        }
    }

    func elegirCarril(_ id: Int) {
        carrilId = id
        errorSala = nil
    }

    /// `true` si el mensaje salió (el redactor se vacía solo entonces).
    func escribir(_ texto: String) async -> Bool {
        let t = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let carril = carrilId, !t.isEmpty, !enviando else { return false }
        enviando = true
        errorSala = nil
        defer { enviando = false }
        do {
            let recortado = String(t.prefix(ServicioPortalRules.textoMax))
            let m: ServicioPortalMensaje
            if let proyecto {
                m = try await repo.escribirProyecto(proyecto.id, texto: recortado)
            } else {
                m = try await repo.escribir(carrilId: carril, texto: recortado)
            }
            mensajes = ServicioPortalRules.juntar(mensajes, [m])
            return true
        } catch {
            guard !fueCancelada(error) else { return false }
            errorSala = error.toUserMessage(fallback: "No se pudo mandar tu mensaje")
            return false
        }
    }

    // MARK: Caja fuerte

    func cargarCaja() async {
        errorCaja = nil
        if caja == nil { cargandoCaja = true }
        do {
            caja = try await repo.caja()
            cargandoCaja = false
        } catch {
            guard !fueCancelada(error) else { return }
            cargandoCaja = false
            errorCaja = ServicioPortalRules.mensajeCaja(error, porOmision: "No se pudo cargar tu caja fuerte")
        }
    }

    func abrirCaja(contrasena: String) async {
        guard !contrasena.isEmpty, !cajaOcupado else { return }
        cajaOcupado = true
        errorCaja = nil
        defer { cajaOcupado = false }
        do {
            let f = try await repo.abrirCaja(contrasena: contrasena)
            cajaFicha = f.ficha
            cajaHasta = ServicioPortalRules.venceCaja(f, ahora: Date())
            NxHaptics.tick()
        } catch {
            guard !fueCancelada(error) else { return }
            errorCaja = ServicioPortalRules.mensajeCaja(error, porOmision: "No se pudo abrir la caja")
        }
    }

    /// `true` si se guardó; si no, el motivo queda en `errorCaja`.
    func configurarCaja(entrada: String, nueva: String, correo: String) async -> Bool {
        await guardarEnCaja("No se pudo guardar la contraseña de tu caja") { [repo] in
            try await repo.configurarCaja(entrada: entrada, nueva: nueva, correo: correo.trimmingCharacters(in: .whitespacesAndNewlines))
        }
    }

    func guardarEquipo(sucursalId: Int?, etiqueta: String, usuario: String, contrasena: String) async -> Bool {
        guard let ficha = cajaFicha else {
            errorCaja = "La caja se cerró. Ábrela otra vez para guardar."
            return false
        }
        let nombre = etiqueta.trimmingCharacters(in: .whitespacesAndNewlines)
        let quien = usuario.trimmingCharacters(in: .whitespacesAndNewlines)
        return await guardarEnCaja("No se pudo guardar el equipo") { [repo] in
            try await repo.guardarEquipo(
                sucursalId: sucursalId, etiqueta: nombre, usuario: quien.isEmpty ? nil : quien, contrasena: contrasena.isEmpty ? nil : contrasena, ficha: ficha
            )
        }
    }

    private func guardarEnCaja(_ siFalla: String, enviar: () async throws -> Void) async -> Bool {
        guard !cajaOcupado else { return false }
        cajaOcupado = true
        errorCaja = nil
        defer { cajaOcupado = false }
        do {
            try await enviar()
            NxHaptics.tick()
        } catch {
            if !fueCancelada(error) { errorCaja = ServicioPortalRules.mensajeCaja(error, porOmision: siFalla) }
            return false
        }
        await cargarCaja()
        return true
    }

    /// Cierra la caja y tapa todo: sin ficha, sin contraseñas a la vista.
    func cerrarCaja() {
        tapar.values.forEach { $0.cancel() }
        tapar = [:]
        cajaFicha = nil
        cajaHasta = nil
        cajaVisible = [:]
    }

    func verSecreto(_ id: Int) async {
        guard let ficha = cajaFicha, !cajaOcupado else { return }
        cajaOcupado = true
        errorCaja = nil
        defer { cajaOcupado = false }
        do {
            let v = try await repo.verSecreto(id: id, ficha: ficha)
            // La caja se cerró mientras viajaba: esa contraseña ya no se enseña.
            guard cajaFicha == ficha else { return }
            cajaVisible[id] = v.contrasena
            programarTapado(id)
        } catch {
            guard !fueCancelada(error) else { return }
            // Ficha vencida o rechazada: se cierra para volver a abrirla.
            if ServicioPortalRules.fichaVencida(error) { cerrarCaja() }
            errorCaja = ServicioPortalRules.mensajeCaja(error, porOmision: "No se pudo ver la contraseña")
        }
    }

    func taparSecreto(_ id: Int) {
        tapar[id]?.cancel()
        tapar[id] = nil
        cajaVisible[id] = nil
    }

    /// Una contraseña vista se tapa sola a los 30 s. Verla otra vez reinicia la cuenta.
    private func programarTapado(_ id: Int) {
        tapar[id]?.cancel()
        tapar[id] = Task { [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(CajaTicketRules.visible * 1_000_000_000))
            guard !Task.isCancelled else { return }
            self?.taparSecreto(id)
        }
    }
}
