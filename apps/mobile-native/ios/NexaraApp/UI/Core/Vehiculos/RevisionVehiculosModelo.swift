import SwiftUI

/// Estado de la bandeja «Revisión» de vehículos: los daños que propuso la IA al comparar la salida con el regreso
/// y las incidencias abiertas (`RevisionVehiculosView`). Confirmar un daño abre una incidencia con responsable, costo
/// y quién paga; descartarlo le enseña a la IA. Cobrarle al responsable lo decide dirección.
///
/// Sin cola sin conexión: cada decisión depende de cómo esté el daño en ese momento y la pantalla necesita la
/// respuesta. Un fallo al refrescar NO borra lo que ya se veía (cinta ámbar); la primera carga fallida sí es un
/// error con «Reintentar». Los errores del servidor se enseñan tal cual, en español.
@MainActor
final class RevisionVehiculosModelo: ObservableObject {
    @Published private(set) var danos: [HallazgoDanoVehiculo] = []
    @Published private(set) var incidencias: [IncidenciaVehiculo] = []
    @Published private(set) var cargando = true
    @Published private(set) var refrescando = false
    /// La primera carga falló y no hay nada que enseñar.
    @Published private(set) var error: String?
    /// Un refresco falló pero ya había datos: cinta, no pantalla en blanco.
    @Published private(set) var errorRefresco: String?
    /// Ya se leyó al menos una vez (una bandeja sin nada también cuenta: está al día).
    @Published private(set) var cargado = false
    @Published var verCerradas = false
    /// Id de la incidencia con una acción en curso (evita el doble toque).
    @Published private(set) var incidenciaOcupada: Int?
    /// Una decisión sobre un daño se está enviando.
    @Published private(set) var enviando = false
    /// Lo que contestó el servidor cuando dijo que no; la hoja abierta lo enseña y no se cierra.
    @Published var errorAccion: String?
    /// Snackbar de abajo.
    @Published var aviso: String?

    private let repo = CapturaGuiadaRepository.shared
    private var arrancado = false

    var visibles: [IncidenciaVehiculo] { RevisionVehiculosRules.visibles(incidencias, verCerradas: verCerradas) }
    var cobrosPendientes: Int { RevisionVehiculosRules.cobrosPendientes(incidencias) }

    func hallazgo(id: Int) -> HallazgoDanoVehiculo? { danos.first { $0.id == id } }

    // MARK: Carga

    /// La primera carga la dispara la pantalla, y solo una vez.
    func arrancar() async {
        guard !arrancado else { return }
        arrancado = true
        await cargar(refrescar: false)
    }

    func refrescar() async { await cargar(refrescar: true) }

    func reintentar() {
        let refresco = cargado
        Task { await cargar(refrescar: refresco) }
    }

    func cargar(refrescar: Bool) async {
        if refrescar { refrescando = true } else { cargando = true }
        error = nil
        do {
            let nuevosDanos = try await repo.danos(estatus: "PROPUESTO")
            let nuevasIncidencias = try await repo.incidencias()
            danos = nuevosDanos
            incidencias = nuevasIncidencias
            cargado = true
            errorRefresco = nil
        } catch {
            let texto = error.toUserMessage(fallback: "No se pudo cargar la revisión de vehículos")
            if cargado {
                // Con datos ya en pantalla, un refresco fallido no los tapa.
                errorRefresco = texto
            } else {
                self.error = texto
            }
        }
        cargando = false
        refrescando = false
    }

    func alternarCerradas() { verCerradas.toggle() }

    // MARK: Decisiones sobre un daño

    /// Confirmar: abre la incidencia con quien llevó la unidad como responsable. `true` si el servidor la aceptó
    /// (la hoja se cierra); si no, `errorAccion` dice por qué y la hoja sigue abierta.
    func confirmar(_ hallazgo: HallazgoDanoVehiculo, costo: String, quienPaga: String, nota: String) async -> Bool {
        guard !enviando else { return false }
        if let falta = RevisionVehiculosRules.faltaParaConfirmar(costo: costo) {
            errorAccion = falta
            return false
        }
        enviando = true
        errorAccion = nil
        defer { enviando = false }
        do {
            try await repo.confirmarDano(
                id: hallazgo.id,
                responsableId: RevisionVehiculosRules.responsableId(hallazgo),
                costoEstimado: RevisionVehiculosRules.costoOpcional(costo),
                quienPaga: quienPaga,
                nota: nota
            )
            aviso = "Daño confirmado: se abrió la incidencia"
            await cargar(refrescar: true)
            return true
        } catch {
            errorAccion = error.toUserMessage(fallback: "No se pudo guardar la revisión")
            return false
        }
    }

    func descartar(_ hallazgo: HallazgoDanoVehiculo, motivo: String, nota: String) async -> Bool {
        guard !enviando else { return false }
        if let falta = RevisionVehiculosRules.faltaParaDescartar(motivo: motivo) {
            errorAccion = falta
            return false
        }
        enviando = true
        errorAccion = nil
        defer { enviando = false }
        do {
            try await repo.descartarDano(id: hallazgo.id, motivo: motivo, nota: nota)
            aviso = "Descartado. La IA lo toma en cuenta la próxima vez"
            await cargar(refrescar: true)
            return true
        } catch {
            errorAccion = error.toUserMessage(fallback: "No se pudo guardar la revisión")
            return false
        }
    }

    // MARK: Incidencias

    /// Abierta → en reparación → cerrada.
    func avanzar(_ incidencia: IncidenciaVehiculo) {
        guard incidenciaOcupada == nil,
              let siguiente = RevisionVehiculosRules.siguienteEstatus(incidencia.estatus) else { return }
        incidenciaOcupada = incidencia.id
        Task {
            do {
                _ = try await repo.actualizarIncidencia(id: incidencia.id, estatus: siguiente)
                aviso = RevisionVehiculosRules.avisoAvance(siguiente)
                incidenciaOcupada = nil
                await cargar(refrescar: true)
            } catch {
                incidenciaOcupada = nil
                aviso = error.toUserMessage(fallback: "No se pudo actualizar la incidencia")
            }
        }
    }

    /// Solo dirección: aprobar cobrarle el daño al responsable, o que lo absorba la empresa.
    func decidirCobro(_ incidencia: IncidenciaVehiculo, aprobar: Bool) {
        guard incidenciaOcupada == nil else { return }
        incidenciaOcupada = incidencia.id
        Task {
            do {
                _ = try await repo.revisarCobro(id: incidencia.id, aprobar: aprobar)
                aviso = aprobar ? "Cobro al responsable aprobado" : "Cobro rechazado: lo absorbe la empresa"
                incidenciaOcupada = nil
                await cargar(refrescar: true)
            } catch {
                incidenciaOcupada = nil
                aviso = error.toUserMessage(fallback: "No se pudo decidir el cobro")
            }
        }
    }
}
