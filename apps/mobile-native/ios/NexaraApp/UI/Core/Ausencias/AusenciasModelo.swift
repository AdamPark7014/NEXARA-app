import SwiftUI

/// Lo que se abre encima de «Vacaciones y permisos».
enum HojaAusencias: Identifiable {
    case pedir
    case dar
    case persona(PersonaAusencias)
    case ficha(Ausencia, nombre: String?, puedeQuitar: Bool)
    case omitidos([DiaOmitido])

    var id: String {
        switch self {
        case .pedir: return "pedir"
        case .dar: return "dar"
        case .persona(let p): return "persona-\(p.id)"
        case .ficha(let a, _, _): return "ficha-\(a.id)"
        case .omitidos: return "omitidos"
        }
    }
}

/// Lo propio y el mes del equipo. Un fallo al refrescar no borra lo que ya se veía, y se guarda una cosa a la vez.
@MainActor
final class AusenciasModelo: ObservableObject {
    @Published private(set) var mio: MisAusencias?
    @Published private(set) var errorMio: String?
    @Published private(set) var equipo: CalendarioAusencias?
    @Published private(set) var errorEquipo: String?
    /// El API contestó 403: quien mira no tiene equipo y solo ve lo suyo.
    @Published private(set) var sinEquipo = false
    /// `AAAA-MM`.
    @Published private(set) var mes = AusenciasReglas.mes(de: AttendanceClock.dayString(NxClock.now))
    /// Los días elegidos de cada persona: se dan todos de una vez y pueden ser distintos.
    @Published private(set) var eleccion: [Int: Set<String>] = [:]
    @Published private(set) var enviando = false
    @Published var errorEnvio: String?
    @Published var aviso: String?
    @Published var hoja: HojaAusencias?

    private let repo = AusenciasRepository.shared

    var diasElegidos: Int { eleccion.values.reduce(0) { $0 + $1.count } }

    func cargarMio() async {
        do {
            mio = try await repo.mias()
            errorMio = nil
        } catch is CancellationError {
            return
        } catch {
            errorMio = error.toUserMessage(fallback: "No se pudieron cargar tus días")
        }
    }

    func cargarEquipo() async {
        let pedido = mes
        do {
            let datos = try await repo.calendario(desde: AusenciasReglas.primero(pedido), hasta: AusenciasReglas.ultimo(pedido))
            guard pedido == mes else { return }
            equipo = datos
            errorEquipo = nil
        } catch is CancellationError {
            return
        } catch {
            guard pedido == mes else { return }
            if case ApiError.http(403, _) = error { sinEquipo = true }
            errorEquipo = error.toUserMessage(fallback: "No se pudo cargar el calendario")
        }
    }

    func mover(a nuevo: String) {
        guard nuevo != mes else { return }
        mes = nuevo
        Task { await cargarEquipo() }
    }

    func alternar(_ userId: Int, _ dia: String) {
        var suyos = eleccion[userId] ?? []
        if suyos.remove(dia) == nil { suyos.insert(dia) }
        eleccion[userId] = suyos.isEmpty ? nil : suyos
    }

    func quitarSeleccion() { eleccion = [:] }

    func cerrar() {
        guard !enviando else { return }
        errorEnvio = nil
        hoja = nil
    }

    /// Cada rango seguido es una solicitud. Si una falla a la mitad, `onFaltan` recibe solo los días que no salieron: al
    /// reintentar no se repite lo que ya se mandó.
    func pedir(tipo: String, fechas: Set<String>, horas: HorasDePermiso?, motivo: String, onFaltan: @escaping (Set<String>) -> Void) {
        enviar("No se pudo enviar. Lo que elegiste sigue aquí para reintentar.") { [self] in
            var faltan = fechas
            do {
                for rango in AusenciasReglas.enRangos(fechas) {
                    try await repo.solicitar(
                        tipo: tipo, desde: rango.desde, hasta: rango.hasta,
                        motivo: motivo.trimmingCharacters(in: .whitespacesAndNewlines), horas: horas
                    )
                    faltan = faltan.filter { $0 < rango.desde || $0 > rango.hasta }
                }
            } catch {
                if faltan.count != fechas.count {
                    onFaltan(faltan)
                    await cargarMio()
                }
                throw error
            }
            hoja = nil
            await cargarMio()
            aviso = "Solicitud enviada. Te avisamos en cuanto la autoricen."
        }
    }

    func dar(tipo: String, horas: HorasDePermiso?, motivo: String) {
        let asignaciones = eleccion.sorted { $0.key < $1.key }.map { DiasDePersona(userId: $0.key, fechas: $0.value.sorted()) }
        let texto = motivo.trimmingCharacters(in: .whitespacesAndNewlines)
        enviar("No se pudo guardar. Tu selección sigue aquí para reintentar.") { [self] in
            let omitidos = try await repo.asignar(
                tipo: tipo, asignaciones: asignaciones, motivo: texto.isEmpty ? nil : texto, horas: horas
            )
            quitarSeleccion()
            hoja = omitidos.isEmpty ? nil : .omitidos(omitidos)
            if omitidos.isEmpty { aviso = "Listo. Ya le avisamos a cada quien." }
            await cargarEquipo()
        }
    }

    func quitar(_ a: Ausencia) {
        guard let userId = a.userId else { return }
        enviar("No se pudo quitar") { [self] in
            try await repo.quitar(userId: userId, fechas: AusenciasReglas.diasDe(a))
            hoja = nil
            aviso = "Se quitó. Ya le avisamos."
            await cargarEquipo()
        }
    }

    func decidir(_ a: Ausencia, aprobar: Bool, motivo: String?) {
        enviar("No se pudo guardar") { [self] in
            try await repo.decidir(id: a.id, aprobar: aprobar, motivo: motivo)
            hoja = nil
            aviso = aprobar ? "Autorizado. Ya le avisamos." : "Rechazado. Ya le avisamos."
            await cargarEquipo()
        }
    }

    func cancelar(_ a: Ausencia) {
        enviar("No se pudo cancelar") { [self] in
            try await repo.cancelar(id: a.id)
            hoja = nil
            aviso = "Solicitud cancelada."
            await cargarMio()
        }
    }

    private func enviar(_ fallo: String, _ hacer: @escaping @MainActor () async throws -> Void) {
        guard !enviando else { return }
        enviando = true
        errorEnvio = nil
        Task { @MainActor in
            do {
                try await hacer()
            } catch {
                errorEnvio = error.toUserMessage(fallback: fallo)
            }
            enviando = false
        }
    }
}
