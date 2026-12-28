import Combine
import SwiftUI

/// Lo que se está haciendo con la reunión: el botón que se tocó gira y los demás esperan.
enum AccionReunion {
    case video, cerrar, cancelar, lista, acuerdo, acuerdoEstado, actividad, aprobar, deshacer, invitados
    case concluir, regenerar, borrar, enviar, guardarAcuerdos, editarMinuta, texto, transcripcion, pdf

    var fallo: String {
        switch self {
        case .video: return "No se pudo cambiar la videollamada"
        case .cerrar: return "No se pudo cerrar la reunión"
        case .cancelar: return "No se pudo cancelar la reunión"
        case .lista: return "No se pudo guardar la lista"
        case .acuerdo: return "No se pudo registrar"
        case .acuerdoEstado: return "No se pudo actualizar el acuerdo"
        case .actividad: return "No se pudo crear la actividad"
        case .aprobar: return "No se pudo aprobar la minuta"
        case .deshacer: return "No se pudo deshacer"
        case .invitados: return "No se pudieron guardar los invitados"
        case .concluir: return "No se pudo concluir la grabación"
        case .regenerar: return "No se pudo escribir la minuta otra vez"
        case .borrar: return "No se pudo borrar la grabación"
        case .enviar: return "No se pudo enviar la minuta"
        case .guardarAcuerdos: return "No se pudieron guardar los acuerdos"
        case .editarMinuta: return "No se pudieron guardar los cambios"
        case .texto: return "No se pudo escribir la minuta con ese texto"
        case .transcripcion: return "No se pudo bajar la transcripción"
        case .pdf: return "No se pudo bajar el PDF"
        }
    }
}

/// Una reunión de cerca: su minuta, sus acuerdos y su grabación. Gemelo de `ReunionDetalleViewModel.kt`.
@MainActor
final class ReunionDetalleModelo: ObservableObject {
    let id: Int
    let hoy = NxHoraMexico.hoy()

    @Published private(set) var reunion: ReunionDetalle?
    @Published private(set) var error: String?
    /// La conduce: lo dice el servidor (`acceso`); a uno anterior se le cree al rol. Aquí solo esconde botones.
    @Published private(set) var conduce = false

    /// La minuta para quien no conduce.
    @Published private(set) var leer: MinutaParaLeer?
    /// Todavía no se sabe si hay minuta.
    @Published private(set) var buscandoMinuta = true

    @Published private(set) var videollamadasActivas = false
    /// Los clientes que quien mira puede invitar; vacío: no se le ofrece.
    @Published private(set) var clientes: [ClienteInvitableDto] = []
    @Published private(set) var invitacion: String?
    /// Resumen corto para el cliente, solo en la reunión de una llamada de cliente que se atendió.
    @Published private(set) var resumen: ResumenClienteDto?
    @Published private(set) var resumenCarril: String?

    @Published private(set) var grabacion: GrabacionEstado?
    @Published private(set) var grabacionNegada = false
    @Published private(set) var errorGrabacion: String?
    @Published private(set) var notas: [GrabacionNota] = []
    /// Partes que quedaron en el teléfono sin subir (la app se cerró o no hubo señal).
    @Published private(set) var partesEnTelefono = 0
    @Published private(set) var subiendoPartes = false

    @Published private(set) var propuestas: [MinutaReglas.Propuesta] = []
    /// Aprobada y por repartirse: los segundos que quedan para arrepentirse (0: ya se está repartiendo).
    @Published private(set) var quedan: Int?
    @Published private(set) var tardada = false
    /// Lo que impide aprobar y en cuál acuerdo.
    @Published private(set) var falta: (indice: Int, texto: String)?

    @Published var transcripcion: String?
    @Published var pdf: Data?

    @Published private(set) var ocupado: AccionReunion?
    /// El acuerdo que se está moviendo.
    @Published private(set) var moviendo: Int?
    @Published var mensaje: String?
    @Published var avisoError: String?

    private let repo = ReunionesRepository.shared
    private let llamadas = LlamadasRepository.shared
    private let grabando = GrabacionReunionActiva.shared
    private var vigia: Task<Void, Never>?
    private var cuenta: Task<Void, Never>?
    private var cola: ColaDePartes?
    private var sigueCola: AnyCancellable?
    private var claveBorrador: String?

    /// Los borradores a medio corregir, por reunión y minuta. Viven mientras la app esté abierta.
    private static var borradores: [String: [MinutaReglas.Propuesta]] = [:]
    /// Vueltas preguntando seguido cómo salió el reparto antes de decir que va lento.
    private static let vueltasSeguidas = 20

    init(id: Int) { self.id = id }

    deinit {
        vigia?.cancel()
        cuenta?.cancel()
    }

    /// Un servidor anterior al 24-12-2026: guarda los acuerdos, pero no sabe aprobar ni deshacer.
    var servidorAnterior: Bool { reunion != nil && reunion?.acceso == nil }
    var miId: Int? { SessionStore.shared.currentUser.flatMap { Int($0.id) } }
    var enVivo: Bool { grabando.activa && grabando.motor?.reunionId == id }
    var minuta: MinutaIA? { PanelReunionRules.minutaDe(grabacion, leer) }
    var contexto: PanelReunionRules.Contexto? {
        reunion.map {
            PanelReunionRules.contexto(
                $0, grabacion, leer: leer, hoy: hoy, conduce: conduce, enVivo: enVivo,
                puedeBorrar: CoreOrg.puedeBorrarDefinitivo(SessionStore.shared.currentUser?.email)
            )
        }
    }

    /// Quién es, buscando donde haya: el equipo, los convocados, quien conduce o lo que dijo la minuta.
    func persona(_ id: Int?, equipo: [ReunionPersona]) -> PersonaBreve? {
        guard let id else { return nil }
        if let p = equipo.first(where: { $0.id == id }) { return PersonaBreve(id: id, nombre: p.nombre, avatarUrl: p.avatarUrl) }
        if let u = reunion?.asistentes?.first(where: { $0.userId == id })?.user { return u }
        if let f = reunion?.facilitador, f.id == id { return f }
        let nombradas = (grabacion?.minuta?.acuerdos ?? []).flatMap { [$0.responsable].compactMap { $0 } + $0.candidatos }
        return nombradas.first { $0.id == id }.map { PersonaBreve(id: id, nombre: $0.nombre) }
    }

    // MARK: Carga

    func cargar() async {
        guard reunion == nil else { return await refrescar() }
        error = nil
        do {
            let r = try await repo.reunion(id: id)
            conduce = r.acceso?.conducir ?? ReunionesAccionesRules.puedeConducir(SessionStore.shared.currentUser)
            reunion = r
        } catch {
            if !Task.isCancelled { self.error = error.toUserMessage(fallback: "No se pudo abrir la reunión") }
            return
        }
        if conduce {
            await consultarGrabacion(primera: true)
            subirLoQueQuedo()
            vigilar()
        } else {
            seguirLectura()
        }
        await cargarLlamadas()
    }

    /// Al volver de editarla o de verla en otro lado: se relee sin vaciar la pantalla.
    func refrescar() async {
        await refrescarReunion()
        if conduce { await consultarGrabacion() } else { await leerMinuta() }
        await cargarLlamadas()
    }

    private func refrescarReunion() async {
        if let nueva = try? await repo.reunion(id: id) { reunion = nueva }
    }

    /// Quien no conduce la lee; mientras NEXARA la escribe se vuelve a preguntar de vez en cuando.
    private func seguirLectura() {
        vigia?.cancel()
        vigia = Task { [weak self] in
            await self?.leerMinuta()
            while !Task.isCancelled, let v = self?.leer, v.existe, v.estado != "LISTA", v.estado != "ERROR" {
                try? await Task.sleep(nanoseconds: 15_000_000_000)
                await self?.leerMinuta()
                if self?.leer?.estado == "LISTA" { await self?.refrescarReunion() }
            }
        }
    }

    private func leerMinuta() async {
        do {
            leer = try await repo.minutaParaLeer(id: id)
            errorGrabacion = nil
        } catch {
            if leer == nil, !Task.isCancelled { errorGrabacion = error.toUserMessage(fallback: "No se pudo ver la minuta") }
        }
        buscandoMinuta = false
    }

    /// Videollamada y cliente: no depende de conducir la junta, sino de a quién atiende quien mira. Decide el servidor.
    private func cargarLlamadas() async {
        guard let r = reunion, await llamadas.activo() else { return }
        videollamadasActivas = true
        switch r.estado {
        case "CANCELADA": clientes = []
        case "REALIZADA":
            clientes = []
            if let v = await llamadas.resumenDeReunion(Int64(id)), v.terminada == true { resumen = v }
        default: clientes = r.medio == "LLAMADA" ? [] : await llamadas.clientesInvitables()
        }
    }

    // MARK: El audio que quedó en el teléfono

    private var carpeta: URL { GrabadoraReunion.carpeta(reunionId: id) }

    private func recontar() { partesEnTelefono = PartesEnDisco.cuantas(carpeta: carpeta) }

    /// Si la app se cerró en medio de una junta, lo que quedó sin subir se sube ahora. Solo si no se está grabando.
    private func subirLoQueQuedo() {
        guard !grabando.activa else { return }
        recontar()
        subirPendientes()
    }

    /// «Subir lo que falta». Sin señal se queda reintentando.
    func subirPendientes() {
        guard !grabando.activa, cola == nil, partesEnTelefono > 0 else { return }
        Task {
            await subirYEsperar()
            await consultarGrabacion()
        }
    }

    private func subirYEsperar() async {
        let c = cola ?? ColaDePartes(reunionId: id)
        if cola == nil {
            cola = c
            sigueCola = c.$porSubir.combineLatest(c.$sinRed, c.$aviso).dropFirst().sink { [weak self] faltan, sinRed, aviso in
                self?.partesEnTelefono = faltan
                self?.avisoError = sinRed ? "Sin señal: \(GrabacionReglas.textoPendientes(faltan)). Se reintenta solo." : aviso
            }
            subiendoPartes = true
            c.agregar(PartesEnDisco.leer(carpeta: carpeta).map { .init(datos: $0.datos, archivo: $0.archivo) })
        }
        await c.esperar()
        soltarCola()
    }

    private func soltarCola() {
        (sigueCola, cola) = (nil, nil)
        subiendoPartes = false
        recontar()
    }

    /// «Dejar para después»: se deja de esperar la señal; las partes siguen guardadas en el teléfono.
    func dejarSubidaParaDespues() {
        cola?.detener()
        soltarCola()
        avisoError = nil
    }

    // MARK: Estado de la grabación (servidor)

    private func consultarGrabacion(primera: Bool = false) async {
        let previo = grabacion
        do {
            let e = try await repo.grabacion(reunionId: id, notasDesde: primera ? 0 : notas.count)
            notas = primera ? e.notas : GrabacionReglas.juntarNotas(previas: notas, nuevas: e.notas, desde: e.notasDesde)
            (grabacionNegada, errorGrabacion, buscandoMinuta) = (false, nil, false)
            recibir(e)
            if let previo, previo.estado != "LISTA", e.estado == "LISTA", e.minuta != nil {
                // La minuta se acaba de escribir: la reunión puede haber cambiado (título, estado, acuerdos).
                await refrescarReunion()
                mensaje = "La minuta está lista"
                NxHaptics.exito()
            }
        } catch {
            if case ApiError.http(let codigo, _) = error, codigo == 403 || codigo == 404 {
                (grabacionNegada, errorGrabacion, buscandoMinuta) = (true, nil, false)
            } else if grabacion == nil, !Task.isCancelled {
                (errorGrabacion, buscandoMinuta) = (error.toUserMessage(fallback: "No se pudo ver la minuta"), false)
            }
        }
    }

    func reintentarMinuta() async {
        errorGrabacion = nil
        buscandoMinuta = true
        if conduce { await consultarGrabacion(primera: true) } else { await leerMinuta() }
    }

    /// Lo que dice el servidor. El borrador que se corrige es el de esa minuta: si se volvió a escribir, empieza de nuevo; si solo
    /// se fue a ver otra reunión, sigue como se dejó.
    private func recibir(_ e: GrabacionEstado) {
        let clave = "\(id):\(e.minutaAt ?? "")"
        grabacion = e
        if e.existe, e.estado == "LISTA", let m = e.minuta, e.acuerdosConfirmadosAt == nil {
            if clave != claveBorrador || propuestas.isEmpty { propuestas = Self.borradores[clave] ?? MinutaReglas.propuestas(de: m) }
            claveBorrador = clave
        } else {
            Self.borradores[clave] = nil
            (propuestas, falta) = ([], nil)
        }
        if e.repartirAt == nil, e.acuerdosConfirmadosAt == nil {
            dejarDeContar() // se deshizo, aquí o en otro lado
        } else if e.repartirAt != nil, cuenta == nil {
            contar()
        }
    }

    /// Pregunta cómo va solo cuando algo se mueve: se graba aquí, se escribe la minuta o la graba otra persona.
    private func vigilar() {
        vigia?.cancel()
        vigia = Task { [weak self] in
            var ultima = Date.distantPast
            var ultimaFase: MotorGrabacionReunion.Fase?
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 1_000_000_000)
                guard let self, !Task.isCancelled else { return }
                let propia = self.grabando.motor?.reunionId == self.id
                let fase = propia ? self.grabando.fase : nil
                if fase != ultimaFase {
                    // Cambió algo en el teléfono (terminó de subir, concluyó, se dejó para después): se pregunta ya.
                    ultimaFase = fase
                    self.recontar()
                    if fase == .sinConcluir, let aviso = self.grabando.motor?.aviso { self.avisoError = aviso }
                    await self.consultarGrabacion()
                    ultima = Date()
                    continue
                }
                let lista = self.grabacion?.estado == "LISTA"
                let enOtroLado = !propia && self.reunion?.enCurso == true && self.grabacion?.estado == "GRABANDO"
                guard let cada = GrabacionReglas.cadaCuantoPreguntar(
                    grabandoAqui: fase == .grabando || fase == .pausada,
                    concluyendo: self.grabacion?.estado == "CONCLUYENDO" || (!lista && fase == .concluida),
                    enOtroLado: enOtroLado
                ), Date().timeIntervalSince(ultima) >= cada else { continue }
                ultima = Date()
                await self.consultarGrabacion()
                if enOtroLado { await self.refrescarReunion() }
            }
        }
    }

    // MARK: Aprobar y repartir

    /// Con algo sin asignar no se aprueba: se dice cuál, y quien llama lo abre.
    func aprobar(correo: Bool) async {
        falta = MinutaReglas.loQueFalta(propuestas)
        guard falta == nil else { return }
        await ejecutar(.aprobar) {
            do {
                self.recibir(try await self.repo.aprobar(reunionId: self.id, acuerdos: MinutaReglas.cuerposParaGuardar(self.propuestas), correo: correo))
                NxHaptics.exito()
            } catch {
                // Alguien más la aprobó mientras tanto: se enseña como quedó.
                if let e = try? await self.repo.grabacion(reunionId: self.id), e.acuerdosConfirmadosAt != nil || e.repartirAt != nil { self.recibir(e) }
                throw error
            }
        }
    }

    func deshacerAprobacion() async {
        await ejecutar(.deshacer, exito: "Sigue por aprobar") {
            do {
                self.recibir(try await self.repo.deshacerAprobacion(reunionId: self.id))
            } catch {
                if let e = try? await self.repo.grabacion(reunionId: self.id) { self.recibir(e) }
                throw error
            }
        }
    }

    private func dejarDeContar() {
        cuenta?.cancel()
        cuenta = nil
        (quedan, tardada) = (nil, false)
    }

    /// Los segundos para arrepentirse los cuenta este teléfono (su hora puede no ser la del servidor); después se pregunta cómo salió.
    private func contar() {
        let id = id
        cuenta = Task { [weak self] in
            for n in stride(from: PanelReunionRules.segundosParaDeshacer, to: 0, by: -1) {
                self?.quedan = n
                self?.tardada = false
                try? await Task.sleep(nanoseconds: 1_000_000_000)
                if Task.isCancelled { return }
            }
            self?.quedan = 0
            var vueltas = 0
            while !Task.isCancelled, self != nil {
                try? await Task.sleep(nanoseconds: vueltas < Self.vueltasSeguidas ? 1_500_000_000 : 5_000_000_000)
                if Task.isCancelled { return }
                vueltas += 1
                if vueltas == Self.vueltasSeguidas { self?.tardada = true }
                guard let e = try? await ReunionesRepository.shared.grabacion(reunionId: id), !Task.isCancelled else { continue }
                let deshecha = e.repartirAt == nil && e.acuerdosConfirmadosAt == nil
                let salio = e.acuerdosConfirmadosAt != nil && (e.reparto?.resultado != nil || e.reparto?.incompleto == true)
                guard deshecha || salio else { continue }
                guard let self else { return }
                self.cuenta = nil
                (self.quedan, self.tardada) = (nil, false)
                self.recibir(e)
                await self.refrescarReunion()
                return
            }
        }
    }

    // MARK: Grabar

    /// Abre el micrófono (el permiso ya se pidió en la pantalla) y sigue donde se quedó.
    func grabar() {
        guard ocupado == nil else { return }
        if cola != nil { dejarSubidaParaDespues() }
        avisoError = grabando.iniciar(reunionId: id, servidor: grabacion)
        mensaje = nil
    }

    /// La grabación quedó a medias: se sube lo del teléfono y se concluye con lo que hay.
    func concluirConLoGrabado() async {
        await ejecutar(.concluir) {
            self.recontar()
            if self.partesEnTelefono > 0 { await self.subirYEsperar() }
            guard self.partesEnTelefono == 0 else { return } // se dejó para después
            self.recibir(try await self.repo.concluirGrabacion(reunionId: self.id))
        }
    }

    /// Texto pegado o dictado en lugar de audio.
    func minutaDesdeTexto(_ texto: String) async -> Bool {
        await ejecutar(.texto, exito: "Listo, se está escribiendo la minuta") {
            self.recibir(try await self.repo.minutaDesdeTexto(reunionId: self.id, texto: texto))
            self.notas = []
        }
    }

    func regenerar() async {
        await ejecutar(.regenerar, exito: "Escribiendo la minuta otra vez…") {
            self.recibir(try await self.repo.regenerarMinuta(reunionId: self.id))
        }
    }

    func borrarGrabacion() async {
        await ejecutar(.borrar, exito: "Grabación borrada") {
            try await self.repo.borrarGrabacion(reunionId: self.id)
            if self.grabando.motor?.reunionId == self.id { self.grabando.soltar() }
            PartesEnDisco.borrar(carpeta: self.carpeta)
            (self.grabacion, self.notas, self.propuestas, self.partesEnTelefono) = (nil, [], [], 0)
            await self.consultarGrabacion(primera: true)
            await self.refrescarReunion()
        }
    }

    // MARK: Minuta

    func cambiarPropuesta(_ i: Int, _ cambio: (inout MinutaReglas.Propuesta) -> Void) {
        guard propuestas.indices.contains(i) else { return }
        cambio(&propuestas[i])
        if falta?.indice == i { falta = nil }
        guardarBorrador()
    }

    func agregarPropuesta(_ p: MinutaReglas.Propuesta) {
        propuestas.append(p)
        guardarBorrador()
    }

    /// Lo corregido sin aprobar no se pierde al ver otra reunión.
    private func guardarBorrador() { if let claveBorrador { Self.borradores[claveBorrador] = propuestas } }

    /// Un servidor anterior no aprueba: guarda los acuerdos de una vez.
    func guardarPropuestas() async {
        let cuerpos = MinutaReglas.cuerposParaGuardar(propuestas)
        guard !cuerpos.isEmpty else {
            avisoError = "No hay nada marcado para guardar."
            return
        }
        await ejecutar(.guardarAcuerdos) {
            let r = try await self.repo.confirmarAcuerdos(reunionId: self.id, cuerpos)
            let texto = MinutaReglas.resultadoDeAcuerdos(r)
            if r.errores.isEmpty { self.mensaje = texto } else { self.avisoError = texto }
            await self.consultarGrabacion()
            await self.refrescarReunion()
        }
    }

    func editarMinuta(_ b: MinutaReglas.Borrador) async -> Bool {
        await ejecutar(.editarMinuta, exito: "Cambios guardados") {
            self.recibir(try await self.repo.editarMinuta(reunionId: self.id, MinutaReglas.cuerpo(b)))
        }
    }

    func enviarMinuta() async {
        await ejecutar(.enviar) {
            let n = try await self.repo.enviarMinuta(reunionId: self.id)
            self.mensaje = "Minuta enviada a \(ReunionesAccionesRules.personas(n))"
        }
    }

    func verTranscripcion() async {
        await ejecutar(.transcripcion) {
            self.transcripcion = try await self.repo.transcripcion(reunionId: self.id).nilSiVacio ?? "No hay transcripción de esta reunión."
        }
    }

    /// La hoja de la reunión; con `asunto`, solo lo de esa empresa o proyecto.
    func verPdf(asunto: String? = nil) async {
        await ejecutar(.pdf) { self.pdf = try await self.repo.acta(id: self.id, asunto: asunto) }
    }

    // MARK: Conducir la reunión

    func alternarVideollamada() async {
        let activa = reunion?.videollamada == true
        await ejecutar(.video, exito: activa ? "Videollamada quitada" : "Videollamada lista: entra cuando quieras") {
            let v = try await self.repo.videollamada(reunionId: self.id, activa: !activa)
            self.reunion?.videollamada = v.activa
            if let codigo = v.salaCodigo { self.reunion?.salaCodigo = codigo }
        }
    }

    /// Se invitó a un cliente: el servidor vuelve videollamada la reunión y le manda el enlace.
    func quedoInvitado(_ v: ClienteInvitadoDto) async {
        reunion?.videollamada = true
        if let codigo = v.codigo { reunion?.salaCodigo = codigo }
        invitacion = LlamadaTextos.avisoDeInvitacion(v)
        await refrescarReunion()
    }

    func quedoMandado(_ v: ResumenEnviadoDto) {
        resumenCarril = v.carril
        resumen?.enviadoAt = v.enviadoAt
        mensaje = "Resumen mandado al cliente"
    }

    /// «Marcar como realizada», con las notas que ya tenga.
    func cerrarReunion() async {
        await ejecutar(.cerrar, exito: "Quedó como realizada") {
            try await self.repo.cerrar(reunionId: self.id, notas: self.reunion?.notas)
            await self.refrescarReunion()
        }
    }

    func cancelarReunion() async {
        await ejecutar(.cancelar, exito: "Reunión cancelada") {
            try await self.repo.cambiar(reunionId: self.id, ReunionCambioCuerpo(estado: "CANCELADA", avisar: true))
            await self.refrescarReunion()
        }
    }

    func pasarLista(_ lista: [ReunionAsistenciaCuerpo]) async -> Bool {
        await ejecutar(.lista, exito: "Lista guardada") {
            try await self.repo.pasarLista(reunionId: self.id, lista)
            await self.refrescarReunion()
        }
    }

    func guardarInvitados(_ lista: [ReunionInvitadoCuerpo]) async -> Bool {
        await ejecutar(.invitados, exito: "Invitados guardados") {
            try await self.repo.guardarInvitados(reunionId: self.id, lista)
            await self.refrescarReunion()
        }
    }

    // MARK: Acuerdos guardados

    func registrar(_ cuerpo: ReunionAcuerdoCuerpo) async -> Bool {
        await ejecutar(.acuerdo) {
            let a = try await self.repo.registrarAcuerdo(reunionId: self.id, cuerpo)
            let tipo = ReunionesAccionesRules.tiposDeAcuerdo.first { $0.clave == cuerpo.tipo }?.nombre ?? "Acuerdo"
            let pedida = a.solicitada == true ? a.avisoActividad : nil
            self.mensaje = pedida ?? (a.activity?.id != nil ? "Acuerdo guardado y ya es actividad" : "\(tipo) en la reunión")
            self.avisoError = pedida == nil ? a.avisoActividad : nil
            await self.refrescarReunion()
        }
    }

    /// Lo propio va por su ruta: quien no conduce solo mueve lo suyo.
    func mover(_ a: AcuerdoReunion, _ o: AcuerdosReunionRules.Opcion) async {
        guard let estado = o.estado else { return }
        await sobreUno(a.id, .acuerdoEstado, exito: o.listo) {
            if self.conduce {
                try await self.repo.editarAcuerdo(reunionId: self.id, acuerdoId: a.id, ReunionAcuerdoCambio(estado: estado))
            } else {
                _ = try await self.repo.cambiarMiAcuerdo(id: a.id, estado: estado)
            }
        }
    }

    func crearActividad(_ a: AcuerdoReunion) async {
        await sobreUno(a.id, .actividad) {
            let r = try await self.repo.actividadParaAcuerdo(reunionId: self.id, acuerdoId: a.id)
            if let aviso = r.avisoActividad, r.solicitada != true { self.avisoError = aviso } else { self.mensaje = r.avisoActividad ?? "Ya es actividad" }
        }
    }

    func corregir(_ acuerdoId: Int, _ cambio: ReunionAcuerdoCambio) async -> Bool {
        await sobreUno(acuerdoId, .acuerdo, exito: "Quedó corregido") {
            try await self.repo.editarAcuerdo(reunionId: self.id, acuerdoId: acuerdoId, cambio)
        }
    }

    @discardableResult
    private func sobreUno(_ acuerdoId: Int, _ accion: AccionReunion, exito: String? = nil, _ paso: @escaping () async throws -> Void) async -> Bool {
        guard ocupado == nil else { return false }
        moviendo = acuerdoId
        defer { moviendo = nil }
        return await ejecutar(accion, exito: exito) {
            try await paso()
            await self.refrescarReunion()
        }
    }

    /// Un solo toque a la vez. Regresa si se pudo.
    @discardableResult
    private func ejecutar(_ accion: AccionReunion, exito: String? = nil, _ paso: () async throws -> Void) async -> Bool {
        guard ocupado == nil else { return false }
        (ocupado, avisoError, mensaje) = (accion, nil, nil)
        defer { ocupado = nil }
        do {
            try await paso()
            if let exito { mensaje = exito }
            return true
        } catch {
            avisoError = error.toUserMessage(fallback: accion.fallo)
            NxHaptics.rechazo()
            return false
        }
    }
}
