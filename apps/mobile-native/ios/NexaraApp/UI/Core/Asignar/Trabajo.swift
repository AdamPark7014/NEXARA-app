import Combine
import SwiftUI

/// Para qué es cuando no hay actividad, con lo que se elige de proyectos y clientes.
struct ParaQue {
    var destino: DestinoGasto? = .proyecto
    var eleccion: OpcionDestino?

    var elegido: DestinoElegido? {
        DestinoGastoRules.elegido(
            destino,
            proyectoId: destino == .proyecto ? eleccion?.id : nil,
            clienteId: destino == .servicio ? eleccion?.id : nil,
            foraneo: false
        )
    }

    var falta: String? {
        guard elegido == nil else { return nil }
        return destino == .servicio ? "Elige el cliente o la actividad." : "Elige el proyecto o la actividad."
    }
}

struct SeccionParaQue: View {
    @Binding var para: ParaQue
    let opciones: OpcionesDestino?
    let habilitado: Bool

    var body: some View {
        SeccionDestinoGasto(
            destino: $para.destino,
            eleccion: $para.eleccion,
            foraneo: .constant(false),
            opciones: opciones,
            habilitado: habilitado,
            conForaneo: false,
            titulo: "¿Para qué es?"
        )
    }
}

/// A quién, a qué actividad o para qué: lo que comparten pedir y asignar herramienta o material. Con actividad, lo elegido se carga a ese
/// trabajo y ya no se pregunta para qué. Web: `Trabajo.tsx`; espejo Android: `Trabajo.kt`.
final class Trabajo: ObservableObject {
    /// Solo existe al asignar.
    let quien: ParaQuien?
    @Published var para = ParaQue()
    @Published private(set) var misActividades: [ActividadAsignable] = []
    @Published private(set) var destinos: OpcionesDestino?
    @Published private var miActividad: ActividadAsignable?
    private var escucha: AnyCancellable?

    init(asigna: Bool, fija: ActividadFija? = nil) {
        quien = asigna ? ParaQuien(fija: fija) : nil
        // Lo que cambia «A quién» también redibuja el formulario.
        escucha = quien?.objectWillChange.sink { [weak self] _ in self?.objectWillChange.send() }
    }

    var actividad: ActividadAsignable? { quien == nil ? miActividad : quien?.actividad }

    var faltaQuien: String? { quien != nil && quien?.persona == nil ? "Elige a quién." : nil }

    var falta: String? { actividad == nil ? para.falta : nil }

    /// `nil` con actividad: el destino sale de ella.
    var destino: DestinoElegido? { actividad == nil ? para.elegido : nil }

    var nombreDeQuien: String { quien?.persona.map(AsignarReglas.nombre) ?? "esa persona" }

    func elegir(actividad nueva: ActividadAsignable?) {
        if let quien { quien.elegir(actividad: nueva) } else { miActividad = nueva }
    }

    /// Si algo no llega se puede seguir: «Operativo» no necesita proyectos y la actividad es opcional.
    @MainActor
    func cargar() async {
        async let opciones = HerramientasRepository.shared.destinosParaPedir()
        if let quien {
            await quien.cargar()
        } else {
            let mias = (try? await HerramientasRepository.shared.misActividades()) ?? []
            misActividades = mias.map {
                ActividadAsignable(id: $0.id, folio: $0.anNumber, titulo: $0.titulo, fecha: $0.fechaMaxima, de: $0.client?.name)
            }
        }
        destinos = await opciones ?? OpcionesDestino()
    }
}

struct CamposTrabajo: View {
    @ObservedObject var t: Trabajo
    let habilitado: Bool
    /// Recibe el día de la elegida, para proponer las fechas.
    let onActividad: (String?) -> Void

    var body: some View {
        if let quien = t.quien {
            CampoActividad(
                actividades: quien.actividades,
                elegida: t.actividad,
                habilitado: habilitado,
                fija: quien.fija != nil,
                esperaPersona: quien.personaId == nil,
                onElegir: elegir
            )
        } else if !t.misActividades.isEmpty {
            CampoActividad(actividades: t.misActividades, elegida: t.actividad, habilitado: habilitado, onElegir: elegir)
        }
        if t.actividad == nil { SeccionParaQue(para: $t.para, opciones: t.destinos, habilitado: habilitado) }
    }

    private func elegir(_ a: ActividadAsignable?) {
        t.elegir(actividad: a)
        onActividad(a?.fecha)
    }
}
