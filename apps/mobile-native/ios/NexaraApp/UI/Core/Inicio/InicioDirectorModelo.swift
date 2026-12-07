import SwiftUI

/// El modelo del Inicio de DIRECCIÓN v2 (`InicioDirectorV2Contenido`). Pide por su cuenta lo que pinta y deja que cada
/// fuente falle sola: si una no llega (o el rol no la ve, 403), su bloque no sale y las demás siguen.
///
/// Fuentes (todas ya existen, ninguna es nueva):
///  · `workflow/my-pending` (`AprobacionesRepository`) — las aprobaciones del flujo, con importe y, si te delegaron,
///    a quién cubres (`delegadoDe`);
///  · `me/revisiones` — evidencias por aprobar; `employee-payments` — pagos en borrador;
///  · `me/board` — el equipo de hoy (se saca por excepción);
///  · `me/kpis/equipo` de los 7 días y de los 7 anteriores — las cifras y su comparación;
///  · `accounting/dinero` — caja, por cobrar y por pagar (única fuente del dinero; sin permiso o sin red no sale).
///
/// **«Deshacer» de 5 s al aprobar deslizando** (la MISMA semántica que Android, `Deshacer.ofrecerLocal`): nada se
/// manda al servidor hasta que pasan los 5 s sin tocar «Deshacer». La fila se quita al instante y en su lugar queda
/// un renglón «Aprobada · Deshacer»; si se deshace, la fila vuelve y no sale ninguna petición; si pasa el plazo,
/// `POST workflow/approvals/:id/decide` (`AprobacionesRepository.decidir`). Si el servidor lo niega (403, ya decidida,
/// sin señal), la fila vuelve y se dice por qué. Cada renglón lleva su propia cuenta. Si la persona se va de la
/// pantalla durante los 5 s, la decisión igual sale al terminar el plazo.
@MainActor
final class InicioDirectorModelo: ObservableObject {

    enum Estado: Equatable {
        case cargando
        case listo
        case error(mensaje: String, sinConexion: Bool)
    }

    /// Una aprobación hecha deslizando que aún se puede deshacer.
    struct Aviso: Identifiable, Equatable {
        /// El id de la aprobación del workflow.
        let id: Int
        let titulo: String
        /// «OC-1187 · Distribuidora Eléctrica del Valle · $48,720.50».
        let resumen: String
        let inicio: Date
        /// Ya salió la petición: no se puede deshacer.
        var enviando: Bool = false
        /// Quién delegó («Luis») cuando la aprobación se cubre por delegación: el aviso dice «en nombre de Luis».
        var enNombreDe: String? = nil
    }

    /// Lo que se pinta en la lista de «Esperan tu aprobación»: una espera o el aviso de una recién aprobada.
    enum FilaLista: Identifiable {
        case espera(InicioV2Rules.Espera)
        case aviso(Aviso)

        var id: String {
            switch self {
            case .espera(let espera): return espera.clave
            case .aviso(let aviso): return "aviso-\(aviso.id)"
            }
        }
    }

    @Published private(set) var estado: Estado = .cargando
    @Published private(set) var aprobaciones: [AprobacionPendiente]?
    @Published private(set) var revisiones: [RevisionPendiente]?
    @Published private(set) var pagos: [PagoEmpleado]?
    @Published private(set) var equipo: [TeamBoardUser]?
    @Published private(set) var kpis: KpisEquipoResumen?
    @Published private(set) var kpisAnterior: KpisEquipoResumen?
    @Published private(set) var dinero: DineroInicioRules.Resumen?
    /// Aprobaciones que ya no se pintan: las aprobadas deslizando (en espera de su plazo o ya enviadas).
    @Published private(set) var ocultas: Set<Int> = []
    @Published private(set) var avisos: [Aviso] = []
    /// Falló cargar las aprobaciones (no por falta de permiso): se dice en su sección en vez de callarse.
    @Published private(set) var errorAprobaciones: String?
    /// La recarga falló pero hay datos a la vista: aviso suave con «Reintentar».
    @Published private(set) var avisoActualizar: String?
    /// Falló una decisión (deslizando o desde la hoja): el `message` del servidor, tal cual («No puedes aprobar lo
    /// que tú mismo solicitaste.»), con el nombre de lo que se quiso aprobar delante.
    @Published var errorDecision: String?
    /// Lo que dijo el servidor de la última decisión tomada en la hoja: «Aprobada en nombre de Luis: …».
    @Published var avisoDecision: String?

    private var tareas: [Int: Task<Void, Never>] = [:]

    // MARK: Lo que se pinta

    var miUsuarioId: Int? {
        SessionStore.shared.currentUser.flatMap { Int($0.id) }
    }

    /// Las esperas que de verdad esperan: sin lo que ya se aprobó deslizando.
    var esperasVisibles: [InicioV2Rules.Espera] {
        let vivas = aprobaciones?.filter { !ocultas.contains($0.id) }
        return InicioV2Rules.esperas(aprobaciones: vivas, revisiones: revisiones, pagos: pagos)
    }

    /// La lista tal como se ve: cada aprobada deslizando deja su aviso en el mismo lugar de la fila.
    var filas: [FilaLista] {
        let todas = InicioV2Rules.esperas(aprobaciones: aprobaciones, revisiones: revisiones, pagos: pagos)
        var salida: [FilaLista] = []
        for espera in todas {
            if let id = espera.aprobacionId {
                if let aviso = avisos.first(where: { $0.id == id }) {
                    salida.append(.aviso(aviso))
                    continue
                }
                if ocultas.contains(id) { continue }
            }
            salida.append(.espera(espera))
        }
        return salida
    }

    /// ¿Hay algo que decir de las esperas? Sin ninguna fuente (todas fallaron o el rol no las ve) no hay sección.
    var hayDatosDeEspera: Bool {
        aprobaciones != nil || revisiones != nil || pagos != nil
    }

    /// «6 aprobaciones esperan · $305,732.50»; nil si no se sabe nada de las esperas.
    var fraseDelDia: String? {
        guard hayDatosDeEspera else { return nil }
        return InicioV2Rules.resumenDelDia(esperasVisibles)
    }

    var cifras: [InicioV2Rules.Cifra] {
        InicioV2Rules.cifrasDelEquipo(actual: kpis, anterior: kpisAnterior)
    }

    /// Las cuatro cifras del panel «Hoy en NEXARA»: lo que espera la decisión, lo atrasado y las dos del desempeño.
    /// Cada una sale solo si su fuente respondió (sin permiso o sin red no se inventa un cero).
    var cifrasDelDia: [InicioV2Rules.Cifra] {
        var lista: [InicioV2Rules.Cifra] = []
        if hayDatosDeEspera {
            // «Por aprobar» abre Aprobaciones: cuenta lo mismo que esa pantalla y que el mosaico de Módulos (solo el
            // flujo). Las evidencias y los pagos tienen su fila abajo, pero no suman a esta cifra.
            let esperas = esperasVisibles.filter { $0.origen == .workflow }
            let importes = esperas.compactMap { $0.importeCentavos }
            var pie = "esperan tu aprobación"
            if esperas.isEmpty {
                pie = "nada por aprobar"
            } else if importes.count == esperas.count {
                // Solo se suma si TODAS traen importe: una suma parcial sería una cifra falsa.
                pie = "\(Dinero.pesos(importes.reduce(0, +))) en total"
            }
            lista.append(InicioV2Rules.Cifra(
                clave: "por-aprobar", etiqueta: "Por aprobar", valor: "\(esperas.count)", pie: pie, comparacion: nil
            ))
        }
        if let equipo = equipoPorExcepcion {
            let atrasadas = equipo.excepciones.filter { $0.motivo == .atrasada }.count
            let pie = atrasadas == 0 ? "nadie atrasado" : (atrasadas == 1 ? "persona con actividad atrasada" : "personas con actividad atrasada")
            lista.append(InicioV2Rules.Cifra(
                clave: "atrasadas", etiqueta: "Atrasadas", valor: "\(atrasadas)", pie: pie, comparacion: nil
            ))
        }
        lista.append(contentsOf: cifras)
        return lista
    }

    /// El equipo sin quien mira: a la dirección no se le cuenta a sí misma entre «los que van bien».
    var equipoPorExcepcion: InicioV2Rules.EquipoExcepcion? {
        guard let equipo else { return nil }
        let yo = miUsuarioId
        let demas = equipo.filter { $0.id != yo }
        if demas.isEmpty { return nil }
        return InicioV2Rules.equipoPorExcepcion(demas)
    }

    /// Donde se deja lo último que se trajo (`InicioStore.ceo`), para pintarse sin esqueleto si la vista se recrea.
    private weak var semilla: InicioStore?

    /// Con la primera consulta que llegue, fuera el esqueleto: lo que falta aparece cuando llega.
    private func mostrarSiYaHayAlgo() {
        if estado == .cargando, hayDatos { estado = .listo }
    }

    private var hayDatos: Bool {
        aprobaciones != nil || revisiones != nil || pagos != nil || equipo != nil || kpis != nil
    }

    // MARK: Carga

    /// Primera carga (o la de `refreshToken`). Con lo que `InicioStore` ya trajo (`store.ceo`) se pinta de inmediato y
    /// no se enseña el esqueleto; de todos modos se pide lo propio para tener lo más reciente.
    func cargar(semillaDe store: InicioStore?) async {
        semilla = store
        if !hayDatos, let semilla = store?.ceo {
            equipo = semilla.equipo
            revisiones = semilla.revisiones
            aprobaciones = semilla.aprobaciones
            pagos = semilla.pagos
            kpis = semilla.kpis
            if hayDatos { estado = .listo }
        }
        if !hayDatos { estado = .cargando }
        await traer()
    }

    /// «Reintentar» desde el error o desde el aviso suave.
    func reintentar() async {
        if !hayDatos { estado = .cargando }
        await traer()
    }

    /// Recarga silenciosa (después de decidir o de asignar): no toca el estado ni enseña esqueleto.
    func recargar() async {
        await traer()
    }

    nonisolated private static func resultado<T>(_ trabajo: () async throws -> T) async -> Result<T, Error> {
        do {
            return .success(try await trabajo())
        } catch {
            return .failure(error)
        }
    }

    nonisolated private static func traerDinero(_ ver: Bool) async throws -> DineroResumen? {
        guard ver else { return nil }
        return try await DineroRepository.shared.resumen()
    }

    private static func esSinPermiso(_ error: Error) -> Bool {
        if let api = error as? ApiError, case .http(let codigo, _) = api { return codigo == 403 }
        return false
    }

    private static func esSinConexion(_ error: Error) -> Bool {
        if let api = error as? ApiError, case .transport = api { return true }
        return (error as NSError).domain == NSURLErrorDomain
    }

    /// Lo que llega de cada consulta del tablero, en el orden en que termina.
    /// `@unchecked`: cada valor lo arma una sola tarea y se lee una vez en el actor principal.
    private enum Pieza: @unchecked Sendable {
        case aprobaciones(Result<[AprobacionPendiente], Error>)
        case revisiones(Result<[RevisionPendiente], Error>)
        case pagos(Result<[PagoEmpleado], Error>)
        case equipo(Result<TeamBoardResponse, Error>)
        case kpis(Result<KpisEquipoResumen, Error>)
        case anterior(Result<KpisEquipoResumen, Error>)
        case dinero(Result<DineroResumen?, Error>)
    }

    private func traer() async {
        let rango = InicioCeoRules.rangoSieteDias()
        let anterior = InicioCeoRules.rangoSemanaAnterior()
        let verDinero = DineroRepository.shared.puedeVer()

        // Las siete van a la vez y cada una se pinta en cuanto llega, en el orden en que terminan: una consulta lenta o
        // que se agota (30 s) ya no deja la pantalla en esqueleto (Adam, 07-12: «se queda así demasiado»).
        var exitos = 0
        var errores: [Error] = []

        await withTaskGroup(of: Pieza.self) { grupo in
            grupo.addTask { .aprobaciones(await Self.resultado { try await AprobacionesRepository.shared.pendientes() }) }
            grupo.addTask { .revisiones(await Self.resultado { try await CoreRepository.shared.revisionesPendientes() }) }
            grupo.addTask { .pagos(await Self.resultado { try await PagosEmpleadosRepository.shared.lista() }) }
            grupo.addTask { .equipo(await Self.resultado { try await CoreRepository.shared.teamBoard() }) }
            grupo.addTask {
                .kpis(await Self.resultado {
                    try await CoreExtrasRepository.shared.kpisEquipo(desde: rango.desde, hasta: rango.hasta)
                })
            }
            grupo.addTask {
                .anterior(await Self.resultado {
                    try await CoreExtrasRepository.shared.kpisEquipo(desde: anterior.desde, hasta: anterior.hasta)
                })
            }
            grupo.addTask { .dinero(await Self.resultado { try await Self.traerDinero(verDinero) }) }

            for await pieza in grupo {
                switch pieza {
                case .aprobaciones(.success(let lista)):
                    aprobaciones = lista
                    errorAprobaciones = nil
                    exitos += 1
                case .aprobaciones(.failure(let error)):
                    if Self.esSinPermiso(error) {
                        aprobaciones = nil
                        errorAprobaciones = nil
                    } else {
                        if aprobaciones == nil {
                            errorAprobaciones = error.toUserMessage(fallback: "No se pudieron cargar tus aprobaciones")
                        }
                        errores.append(error)
                    }
                case .revisiones(.success(let lista)):
                    revisiones = lista
                    exitos += 1
                case .revisiones(.failure(let error)):
                    if Self.esSinPermiso(error) { revisiones = nil } else { errores.append(error) }
                case .pagos(.success(let lista)):
                    pagos = lista
                    exitos += 1
                case .pagos(.failure(let error)):
                    if Self.esSinPermiso(error) { pagos = nil } else { errores.append(error) }
                case .equipo(.success(let tablero)):
                    equipo = tablero.users
                    exitos += 1
                case .equipo(.failure(let error)):
                    if Self.esSinPermiso(error) { equipo = nil } else { errores.append(error) }
                case .kpis(.success(let resumen)):
                    kpis = resumen
                    exitos += 1
                case .kpis(.failure(let error)):
                    if Self.esSinPermiso(error) { kpis = nil } else { errores.append(error) }
                case .anterior(let resultado):
                    // Sin la semana anterior no hay flecha, y ya.
                    if case .success(let resumen) = resultado { kpisAnterior = resumen } else { kpisAnterior = nil }
                case .dinero(let resultado):
                    // El dinero no se queda a medias: sin permiso, sin señal o sin dato, el bloque no sale.
                    if case .success(let resumen) = resultado {
                        dinero = DineroInicioRules.resumen(resumen)
                    } else {
                        dinero = nil
                    }
                }
                mostrarSiYaHayAlgo()
            }
        }

        // Otra carga la reemplazó (cambió el `refreshToken`): su estado final ya no vale.
        if Task.isCancelled { return }
        if exitos > 0 {
            semilla?.sembrarCeo(CeoInicio(equipo: equipo, revisiones: revisiones, aprobaciones: aprobaciones, pagos: pagos, kpis: kpis))
        }
        if exitos == 0 && !hayDatos {
            let mensaje = errores.first?.toUserMessage(fallback: "No se pudo cargar el tablero de hoy")
                ?? "No se pudo cargar el tablero de hoy"
            let sinConexion = errores.contains(where: { Self.esSinConexion($0) })
            estado = .error(mensaje: mensaje, sinConexion: sinConexion)
        } else {
            estado = .listo
        }
        if exitos == 0, let primero = errores.first {
            avisoActualizar = primero.toUserMessage(fallback: "No se pudo actualizar.")
        } else {
            avisoActualizar = nil
        }
    }

    // MARK: Aprobar deslizando, con «Deshacer» de 5 s

    /// Aprueba deslizando: háptico de éxito, la fila se quita y queda el aviso «Aprobada · Deshacer». Nada sale hasta
    /// que pasa el plazo; ver el comentario de la clase.
    func aprobarDeslizando(_ espera: InicioV2Rules.Espera) {
        guard let id = espera.aprobacionId, !ocultas.contains(id) else { return }
        NxHaptics.exito()
        errorDecision = nil
        avisoDecision = nil
        ocultas.insert(id)
        let resumen = [espera.titulo, espera.importeTexto].compactMap { $0 }.joined(separator: " · ")
        avisos.append(Aviso(id: id, titulo: espera.titulo, resumen: resumen, inicio: Date(), enNombreDe: espera.delegadoNombre))
        let plazoNs = UInt64(InicioV2Rules.plazoDeshacerMs) * 1_000_000
        tareas[id] = Task { [self] in
            try? await Task.sleep(nanoseconds: plazoNs)
            if Task.isCancelled { return }
            await self.confirmar(id)
        }
    }

    /// «Deshacer»: la fila vuelve y no sale nada al servidor. Con la petición ya en camino ya no se puede.
    func deshacer(_ id: Int) {
        guard let indice = avisos.firstIndex(where: { $0.id == id }), !avisos[indice].enviando else { return }
        tareas[id]?.cancel()
        tareas[id] = nil
        avisos.remove(at: indice)
        ocultas.remove(id)
        NxHaptics.tick()
    }

    /// Pasó el plazo: ahora sí se decide en el servidor. Si lo niega, la fila vuelve con su motivo.
    private func confirmar(_ id: Int) async {
        guard let indice = avisos.firstIndex(where: { $0.id == id }), !avisos[indice].enviando else { return }
        let aviso = avisos[indice]
        avisos[indice].enviando = true
        tareas[id] = nil
        do {
            _ = try await AprobacionesRepository.shared.decidir(aprobacionId: id, aprobar: true, motivo: nil)
            avisos.removeAll { $0.id == id }
            aprobaciones?.removeAll { $0.id == id }
            await traer()
        } catch {
            NxHaptics.rechazo()
            avisos.removeAll { $0.id == id }
            ocultas.remove(id)
            // El `message` del servidor va tal cual («No puedes aprobar lo que tú mismo solicitaste.», «Esta
            // aprobación ya fue decidida»…); solo se le antepone de qué aprobación se trata.
            let motivo = error.toUserMessage(fallback: "Inténtalo otra vez.")
            errorDecision = "No se pudo aprobar \(aviso.titulo). \(motivo)"
            // 400/403…: la fila vuelve a la lista y se recarga, para que quede como la tiene el servidor.
            if AprobacionesRules.recargaTrasFallo(error) { await traer() }
        }
    }

    /// Se decidió desde la hoja de detalle (aprobar o rechazar): la fila se va y se recarga lo demás. `mensaje` es lo
    /// que dijo el servidor («Aprobada en nombre de Luis: el flujo queda cerrado.») y se enseña en la sección.
    func hojaDecidida(_ aprobacionId: Int?, mensaje: String? = nil) async {
        errorDecision = nil
        avisoDecision = mensaje
        if let id = aprobacionId {
            ocultas.insert(id)
            aprobaciones?.removeAll { $0.id == id }
        }
        await traer()
    }
}
