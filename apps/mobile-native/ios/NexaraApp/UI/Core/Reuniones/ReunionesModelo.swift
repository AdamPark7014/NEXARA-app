import SwiftUI

/// Reuniones: la agenda con lo que está pasando ahora y las minutas. Todo sale de `reuniones/tablero`, que dice además lo que se
/// le deja hacer a quien mira. Las llamadas y los acuerdos abiertos llevan lo suyo aparte. Gemelo de `ReunionesViewModel.kt`.
@MainActor
final class ReunionesModelo: ObservableObject {
    @Published private(set) var tablero: TableroReuniones?
    /// Se está viendo lo guardado en el teléfono.
    @Published private(set) var sinSenal = false
    /// No hay nada que enseñar.
    @Published private(set) var error: String?
    /// Falló algo con datos en pantalla: se avisa, no se borra nada.
    @Published var aviso: String?

    @Published private(set) var minutas: [ReunionFila]?
    @Published private(set) var errorMinutas: String?
    @Published private(set) var hayMas = false
    @Published private(set) var cargandoMas = false

    /// A quién se le timbra (`t12`) o a quién se deja pasar (`e4`).
    @Published private(set) var ocupado: String?
    @Published var mensaje: String?
    @Published private(set) var empezando = false

    private let repo = ReunionesRepository.shared
    private let llamadas = LlamadasRepository.shared
    private var peticion = 0

    var hoy: String { tablero?.hoy ?? "" }
    var convoca: Bool { tablero?.acceso?.convocar == true }

    /// Mientras la pantalla se ve: al abrirla y cada cuánto, más seguido si algo está pasando.
    func vigilar() async {
        while !Task.isCancelled {
            await cargarTablero()
            let seguido = ReunionesTablero.seMueve(ahora: tablero?.ahora ?? [], agenda: tablero?.agenda ?? [])
            do { try await Task.sleep(nanoseconds: (seguido ? 10 : 60) * 1_000_000_000) } catch { return }
        }
    }

    func refrescar() async {
        aviso = nil
        await cargarTablero()
        if minutas != nil { await cargarMinutas() }
    }

    private func cargarTablero() async {
        peticion += 1
        let n = peticion
        do {
            let t = try await repo.tablero(convoca: ReunionesAccionesRules.puedeConducir(SessionStore.shared.currentUser))
            guard n == peticion else { return } // ya hay una más nueva en camino
            (tablero, sinSenal, error, aviso) = (t.datos, t.sinSenal, nil, nil)
        } catch {
            guard n == peticion, !Task.isCancelled else { return }
            let texto = error.toUserMessage(fallback: "No se pudieron cargar las reuniones.")
            if tablero == nil { self.error = texto } else { aviso = texto }
        }
    }

    // MARK: Minutas

    /// Al entrar a la pestaña. Refrescar no tira las antiguas que ya se pidieron.
    func cargarMinutas() async {
        guard !hoy.isEmpty else { return }
        do {
            let filas = try await repo.reuniones(hasta: hoy)
            minutas = ReunionesTablero.juntarMinutas(minutas ?? [], filas)
            hayMas = hayMas || filas.count == ReunionesTablero.topeLista
            errorMinutas = nil
        } catch {
            if !Task.isCancelled { errorMinutas = error.toUserMessage(fallback: "No se pudieron cargar las minutas.") }
        }
    }

    func masAntiguas() async {
        guard let ultima = minutas?.last, !cargandoMas else { return }
        cargandoMas = true
        errorMinutas = nil
        defer { cargandoMas = false }
        do {
            let filas = try await repo.reuniones(hasta: ReunionesTablero.claveDia(ultima.fecha))
            let ids = Set((minutas ?? []).map(\.id))
            let nuevas = filas.filter { !ids.contains($0.id) }
            minutas = (minutas ?? []) + nuevas
            hayMas = !nuevas.isEmpty && filas.count == ReunionesTablero.topeLista
        } catch {
            errorMinutas = error.toUserMessage(fallback: "No se pudieron cargar las más antiguas.")
        }
    }

    // MARK: Ahora

    func timbrar(_ a: AhoraReunion, _ p: FaltanteReunion) async {
        guard let persona = p.id else { return }
        await hacer("t\(persona)", falla: "No se le pudo timbrar.") {
            try await self.llamadas.timbrar(reunionId: a.id, userId: persona)
            return "Le está sonando a \(ReunionesTablero.primerNombre(p.nombre))"
        }
    }

    func admitir(_ a: AhoraReunion, _ e: EsperandoReunion, _ pasa: Bool) async {
        guard let llamada = a.llamadaId, let participante = e.participanteId else { return }
        await hacer("e\(participante)", falla: "No se pudo responder.") {
            _ = try await self.llamadas.admitir(Int64(llamada), participanteId: Int64(participante), pasa: pasa)
            return nil
        }
    }

    private func hacer(_ clave: String, falla: String, _ paso: () async throws -> String?) async {
        guard ocupado == nil else { return } // un solo toque a la vez
        ocupado = clave
        defer { ocupado = nil }
        do {
            // Timbrar o abrir la puerta más tarde ya no sirve: sin señal se dice, no se encola.
            try await CoreRepository.requireOnline()
            let dicho = try await paso()
            await cargarTablero()
            mensaje = dicho
        } catch {
            mensaje = error.toUserMessage(fallback: falla)
        }
    }

    // MARK: Grabar

    /// Crea la reunión de ahora con quienes están. Regresa su id: ahí es donde se graba.
    func crearParaGrabar(_ presentes: Set<Int>) async -> Int? {
        guard !empezando else { return nil } // el doble toque no crea dos
        empezando = true
        defer { empezando = false }
        do {
            return try await repo.crear(ReunionesAccionesRules.paraGrabar(presentes: presentes))
        } catch {
            mensaje = error.toUserMessage(fallback: "No se pudo empezar la reunión.")
            return nil
        }
    }
}
