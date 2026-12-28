import SwiftUI

/// «Mi gente»: quien tiene personal a su cargo y permiso de darlo de alta (Antonio, Luis, David) crea la cuenta de los suyos
/// y corrige su nombre, teléfono y foto, como en `/erp/perfiles`. Se entra desde el Perfil. Android `MiGenteScreen`.
struct MiGenteView: View {
    @State private var contexto: ContextoPersonal?
    @State private var error: String?
    @State private var hecho: String?
    @State private var alta = false
    @State private var editando: PersonaDeEquipo?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                if let error { NxErrorBlock(message: error, onRetry: { Task { await cargar() } }) }
                if let contexto {
                    if contexto.puede == true { NxPrimaryButton("Dar de alta", systemImage: "plus") { alta = true } }
                    if let hecho { Text(hecho).font(NxType.bodySmall).foregroundStyle(NxColors.muted) }
                    lista(contexto.equipo ?? [])
                } else if error == nil {
                    NxSkeletonList(itemCount: 5, itemHeight: 64)
                }
            }
            .padding(NxSpacing.screenH)
        }
        .nxScreenBackground()
        .nxRecargable { await cargar() }
        .task { if contexto == nil { await cargar() } }
        .sheet(isPresented: $alta) {
            if let contexto {
                HojaPersona(contexto: contexto, persona: nil) {
                    alta = false
                    listo("Cuenta creada.")
                }
            }
        }
        .sheet(item: $editando) { persona in
            if let contexto {
                HojaPersona(contexto: contexto, persona: persona) {
                    editando = nil
                    listo("Cambios guardados.")
                }
            }
        }
    }

    @ViewBuilder
    private func lista(_ equipo: [PersonaDeEquipo]) -> some View {
        if equipo.isEmpty {
            NxEmptyState(
                title: "Nadie a tu cargo todavía",
                subtitle: "Las personas que des de alta aparecen aquí.",
                systemImage: CoreExtraModule.usuarios.systemImage
            )
        } else {
            NxAgrupada {
                ForEach(Array(equipo.enumerated()), id: \.element.id) { i, p in
                    if i > 0 { NxAgrupadaDivisor() }
                    NxFila(
                        titulo: p.nombre ?? "",
                        subtitulo: p.telefono?.nilSiVacio ?? "Sin teléfono",
                        chevron: true,
                        onClick: { editando = p },
                        leading: { NxAvatar(nombre: p.nombre ?? "", url: p.avatarUrl, size: 40, estilo: .persona).nxCaraAbre(p.id) },
                        trailing: { EmptyView() }
                    )
                }
            }
        }
    }

    private func listo(_ texto: String) {
        hecho = texto
        Task { await cargar() }
    }

    private func cargar() async {
        error = nil
        do { contexto = try await PersonalRepository.contexto() } catch { self.error = error.toUserMessage(fallback: "No se pudo cargar a tu gente") }
    }
}
