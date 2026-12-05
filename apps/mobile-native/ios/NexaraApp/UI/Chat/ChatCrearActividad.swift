import SwiftUI

// MARK: - «Crear actividad desde este mensaje» (dirección v2, punto 5)
//
// Mantener pulsado un mensaje con texto ofrece «Crear actividad desde este mensaje». Abre el alta de actividad
// de siempre con el texto ya puesto (título, o indicaciones si es largo): «Para mí» usa la hoja de «Tomar
// actividad» y «Para otra persona» usa «Asignar actividad». Qué se puede crear y a quién lo decide la API y las
// reglas de siempre de esos formularios; aquí no se recalcula nada.

/// De dónde sale la actividad: el texto del mensaje y quién lo escribió.
struct ChatActividadOrigen: Identifiable, Equatable {
    let id = UUID()
    let texto: String
    let autorId: Int64
    let autorNombre: String

    init(mensaje: ChatMessageRow) {
        texto = ChatV2Rules.textoParaActividad(cuerpo: mensaje.body, nombreAdjunto: mensaje.attachmentName)
        autorId = mensaje.authorId
        autorNombre = mensaje.authorName.nilIfEmpty ?? "Usuario"
    }
}

struct ChatCrearActividadSheet: View {
    enum Destino: Equatable {
        case yo
        case persona(id: Int, nombre: String)
    }

    private struct Sugerida: Identifiable {
        let id: Int
        let nombre: String
    }

    let origen: ChatActividadOrigen
    @ObservedObject var store: ChatStore
    let onCerrar: () -> Void

    @State private var destino: Destino?
    @State private var eligiendoPersona = false
    /// La persona que se eligió en la lista: se abre su formulario cuando esa hoja ya terminó de cerrarse.
    @State private var personaElegida: Destino?

    /// Quien está al otro lado de un mensaje directo y, si es otra persona, quien escribió el mensaje.
    private var sugeridas: [Sugerida] {
        var lista: [Sugerida] = []
        if let par = store.interlocutorId, let nombre = store.selectedChannel?.name {
            lista.append(Sugerida(id: Int(par), nombre: nombre))
        }
        if origen.autorId > 0,
           origen.autorId != store.currentUserId,
           !lista.contains(where: { Int64($0.id) == origen.autorId }) {
            lista.append(Sugerida(id: Int(origen.autorId), nombre: origen.autorNombre))
        }
        return lista
    }

    var body: some View {
        if let destino {
            formulario(destino)
        } else {
            elegir
        }
    }

    // MARK: Paso 1: para quién

    private var elegir: some View {
        NxSheet(title: "Crear actividad", size: .corta, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: 16) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Del mensaje de \(origen.autorNombre)")
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.muted)
                    Text(origen.texto)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(4)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                .accessibilityElement(children: .combine)

                NxFormGroup(header: "¿Para quién?") {
                    fila("Para mí", "Queda a tu nombre.") { destino = .yo }
                    ForEach(sugeridas) { persona in
                        NxInsetDivider()
                        fila("Para \(CoreFormat.shortName(persona.nombre))", "Se la asignas a esa persona.") {
                            destino = .persona(id: persona.id, nombre: persona.nombre)
                        }
                    }
                    NxInsetDivider()
                    fila("Para otra persona…", "Elige a alguien del equipo.") { eligiendoPersona = true }
                }
            }
        }
        .sheet(isPresented: $eligiendoPersona, onDismiss: abrirPersonaElegida) {
            ChatColleaguesSheet(
                title: "Asignar a",
                colleagues: store.colleagues,
                loading: store.colleaguesLoading,
                error: nil,
                onSearch: { query in Task { await store.loadColleagues(query: query) } },
                onPick: { userId in
                    let nombre = store.colleagues.first(where: { $0.id == userId })?.nombre ?? "persona"
                    personaElegida = .persona(id: Int(userId), nombre: nombre)
                    eligiendoPersona = false
                },
                onDismiss: { eligiendoPersona = false }
            )
            .task { await store.loadColleagues(query: nil) }
        }
    }

    private func abrirPersonaElegida() {
        guard let elegida = personaElegida else { return }
        personaElegida = nil
        destino = elegida
    }

    private func fila(_ titulo: String, _ detalle: String, _ accion: @escaping () -> Void) -> some View {
        NxFormRow(titulo, detalle: detalle, onClick: accion, trailing: {
            Image(systemName: "chevron.right")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(NxColors.muted)
                .accessibilityHidden(true)
        })
    }

    // MARK: Paso 2: el formulario de siempre

    @ViewBuilder
    private func formulario(_ destino: Destino) -> some View {
        switch destino {
        case .yo:
            CoreSelfAssignSheet(onCreated: { _ in alCrear() }, textoInicial: origen.texto)
        case .persona(let id, let nombre):
            // El jalón hacia abajo no cierra el formulario a medias; «Cancelar» sí.
            NxSheet(
                title: "Asignar a \(CoreFormat.shortName(nombre))",
                size: .alta,
                scrolls: false,
                swipeDisabled: true,
                onCancel: onCerrar
            ) {
                NavigationStack {
                    CoreAssignActivityView(userId: id, textoInicial: origen.texto) { _ in
                        alCrear()
                    }
                    .toolbar(.hidden, for: .navigationBar)
                }
            }
        }
    }

    private func alCrear() {
        NxHaptics.exito()
        onCerrar()
    }
}
