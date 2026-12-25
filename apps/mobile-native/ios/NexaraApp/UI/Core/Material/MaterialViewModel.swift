import Foundation

/// «Material» dentro de Herramientas. Un refresco fallido conserva lo que ya se veía y lo dice encima.
@MainActor
final class MaterialViewModel: ObservableObject {
    /// Qué puede asignar quien mira; `nil` hasta que contesta la API.
    @Published private(set) var puede: PuedeAsignar?
    /// `nil` hasta saber si ve lo de todos o solo lo suyo.
    @Published private(set) var vista: MaterialReglas.Vista?
    @Published private(set) var filas: [SolicitudMaterial]?
    @Published private(set) var error: String?
    @Published private(set) var ocupada: Int?

    let miId: Int? = SessionStore.shared.currentUser.flatMap { Int($0.id) }

    var opera: Bool { puede?.material == true }

    /// Cada lectura lleva su número: si una vieja contesta después de una nueva, se ignora.
    private var lectura = 0

    /// Lo que puede hacer manda también en el botón de «Préstamos», así que se pregunta al abrir el módulo.
    func arrancar() async {
        if vista == nil && lectura == 0 { await leer() }
    }

    func refrescar() async { await leer() }

    func cambiarVista(_ nueva: MaterialReglas.Vista) {
        guard nueva != vista else { return }
        vista = nueva
        filas = nil
        error = nil
        Task { await self.leer() }
    }

    /// Devuelve lo que se le dice a quien canceló; `nil` si ya había otra en camino.
    func cancelar(_ x: SolicitudMaterial) async -> String? {
        guard ocupada == nil else { return nil }
        ocupada = x.id
        let aviso: String
        do {
            try await MaterialRepository.shared.cancelar(id: x.id)
            aviso = MaterialReglas.estatus(x) == .apartado ? "Cancelado. Lo apartado quedó libre." : "Solicitud cancelada."
        } catch {
            aviso = error.toUserMessage(fallback: "No se pudo cancelar")
        }
        ocupada = nil
        await leer()
        return aviso
    }

    private func leer() async {
        lectura += 1
        let mia = lectura
        do {
            if puede == nil {
                let permisos = try await AsignacionesRepository.shared.opciones().puede ?? PuedeAsignar()
                guard mia == lectura else { return }
                puede = permisos
                if vista == nil { vista = permisos.material == true ? .abiertas : .mio }
            }
            let cual = vista ?? .mio
            let nuevas = cual == .mio
                ? try await MaterialRepository.shared.mio()
                : try await MaterialRepository.shared.deTodos(soloAbiertas: cual == .abiertas)
            guard mia == lectura else { return }
            filas = nuevas
            error = nil
        } catch {
            guard mia == lectura else { return }
            self.error = error.toUserMessage(fallback: "No se pudo cargar el material")
        }
    }
}
