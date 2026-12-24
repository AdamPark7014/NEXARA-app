import SwiftUI

/// «Mensajes del proyecto» en el portal de proyectos (24-12-2026) — Android `MensajesProyectoDialog`, web
/// `MensajesProyecto.tsx`. Es la misma conversación que la sala de servicio, con los mensajes de la sala del proyecto.
struct PortalProyectoMensajesView: View {
    @StateObject private var modelo: ServicioPortalModel
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scenePhase

    init(proyecto: PortalProject) {
        _modelo = StateObject(wrappedValue: ServicioPortalModel(proyecto: proyecto))
    }

    var body: some View {
        NavigationStack {
            ServicioPortalMensajesView(modelo: modelo)
                .navigationTitle("Mensajes")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Cerrar") { dismiss() }
                    }
                }
        }
        // Pregunta por lo nuevo solo con la app en primer plano; al cerrar la hoja, SwiftUI cancela la tarea.
        .task(id: scenePhase == .active) {
            if scenePhase == .active { await modelo.sondear() }
        }
    }
}
