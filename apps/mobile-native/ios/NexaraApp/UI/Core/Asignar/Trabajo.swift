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
    let onReintentar: () -> Void

    var body: some View {
        SeccionDestinoGasto(
            destino: $para.destino,
            eleccion: $para.eleccion,
            foraneo: .constant(false),
            opciones: opciones,
            habilitado: habilitado,
            conForaneo: false,
            titulo: "¿Para qué es?",
            onReintentar: onReintentar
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
    /// Mis actividades no se pudieron leer.
    @Published private(set) var actividadesNoCargaron = false
    @Published private(set) var destinos: OpcionesDestino?
    @Published private var miActividad: ActividadAsignable?
    /// La que trae corriendo: viene puesta al abrir y se puede cambiar.
    @Published private(set) var propuesta: ActividadAsignable?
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
        let opciones = Task { await HerramientasRepository.shared.destinosParaPedir() }
        if let quien {
            await quien.cargar()
        } else {
            let mias = await leerDeApoyo { try await HerramientasRepository.shared.misActividades() }
            actividadesNoCargaron = mias == nil
            if let mias {
                misActividades = mias.map(\.paraElegir)
                // Solo si la persona no ha elegido nada.
                if propuesta == nil, miActividad == nil, para.eleccion == nil, let suya = HerramientasRepository.sugerida(mias) {
                    propuesta = suya
                    miActividad = suya
                }
            }
        }
        destinos = await opciones.value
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
                onReintentar: quien.actividadesNoCargaron ? { Task { await quien.cargarActividades() } } : nil,
                onElegir: elegir
            )
        } else if !t.misActividades.isEmpty || t.actividadesNoCargaron {
            CampoActividad(
                actividades: t.misActividades,
                elegida: t.actividad,
                habilitado: habilitado,
                onReintentar: t.actividadesNoCargaron && t.misActividades.isEmpty ? reintentar : nil,
                onElegir: elegir
            )
            // El día de la propuesta también propone las fechas.
            .onChange(of: t.propuesta?.id, initial: true) { _, id in
                if id != nil { onActividad(t.propuesta?.fecha) }
            }
        }
        if t.actividad == nil {
            SeccionParaQue(para: $t.para, opciones: t.destinos, habilitado: habilitado, onReintentar: reintentar)
        }
    }

    private func reintentar() { Task { await t.cargar() } }

    private func elegir(_ a: ActividadAsignable?) {
        t.elegir(actividad: a)
        onActividad(a?.fecha)
    }
}
