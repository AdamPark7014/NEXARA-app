import SwiftUI

/// El organigrama para todo el personal, de lectura. Se entra desde el Perfil; dirección y RH lo tienen en Usuarios.
/// Android `OrganigramaScreen`.
struct OrganigramaPantalla: View {
    @State private var recarga = 0

    var body: some View {
        ScrollView {
            OrganigramaView(editable: false, recarga: recarga).padding(NxSpacing.screenH)
        }
        .nxScreenBackground()
        .nxRecargable { recarga += 1 }
    }
}

/// La lista, con su gente debajo de cada jefe. Con `editable` (dirección) se toca a alguien para cambiarle el jefe o
/// ponerlo al lado de otro.
struct OrganigramaView: View {
    let editable: Bool
    var recarga = 0

    @State private var raices: [PersonaOrg]?
    @State private var error: String?
    @State private var consulta = ""
    @State private var editando: PersonaOrg?

    var body: some View {
        let filas = OrganigramaRules.filas(raices ?? [])
        let visibles = OrganigramaRules.buscar(filas, consulta)
        VStack(alignment: .leading, spacing: 12) {
            if let error { NxErrorBlock(message: error, onRetry: { Task { await cargar() } }) }
            if raices == nil {
                if error == nil { NxSkeletonList(itemCount: 6, itemHeight: 64) }
            } else {
                if filas.count > OrganigramaRules.conBusqueda {
                    NxSearchField(text: $consulta, placeholder: "Nombre, puesto o área")
                }
                if filas.isEmpty {
                    NxEmptyState(title: "Sin personas en el organigrama", subtitle: "", systemImage: CoreExtraModule.usuarios.systemImage)
                } else if visibles.isEmpty {
                    NxEmptyState(
                        title: "Sin coincidencias",
                        subtitle: "",
                        systemImage: "magnifyingglass",
                        actionLabel: "Limpiar búsqueda",
                        onAction: { consulta = "" }
                    )
                } else {
                    lista(visibles)
                }
            }
        }
        .task(id: recarga) { await cargar() }
        .sheet(item: $editando) { persona in
            HojaColocar(persona: persona, opciones: OrganigramaRules.opciones(filas, para: persona)) {
                Task { await cargar() }
            }
        }
    }

    private func lista(_ visibles: [OrganigramaRules.Fila]) -> some View {
        NxAgrupada(pie: editable ? "Toca a alguien para cambiar a quién reporta." : nil) {
            ForEach(Array(visibles.enumerated()), id: \.element.id) { i, fila in
                if i > 0 { NxAgrupadaDivisor() }
                renglon(fila)
            }
        }
    }

    private func renglon(_ fila: OrganigramaRules.Fila) -> some View {
        let nombre = fila.persona.nombre?.nilSiVacio ?? "Sin nombre"
        let abrir: (() -> Void)? = editable ? { editando = fila.persona } : nil
        return NxFila(
            titulo: nombre,
            subtitulo: OrganigramaRules.subtitulo(fila).nilSiVacio,
            chevron: editable,
            onClick: abrir,
            leading: { NxAvatar(nombre: nombre, url: fila.persona.avatarUrl, size: 36, estilo: .persona).nxCaraAbre(fila.persona.id) },
            trailing: { EmptyView() }
        )
        .padding(.leading, CGFloat(fila.nivel) * 18)
    }

    private func cargar() async {
        do {
            raices = try await PersonalRepository.organigrama()
            error = nil
        } catch {
            if !Task.isCancelled { self.error = error.toUserMessage(fallback: "No se pudo cargar el organigrama") }
        }
    }
}

/// A quién reporta (cambia quién le aprueba) y al lado de quién se dibuja (solo dibujo). Se manda solo lo que cambió.
private struct HojaColocar: View {
    let persona: PersonaOrg
    let opciones: [PersonaOrg]
    let onCambio: () -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioPersonal()
    /// Lo que ya quedó en el servidor: si lo segundo falla, no se vuelve a mandar lo primero.
    @State private var jefeGuardado: Int?
    @State private var jefe: Int?
    @State private var lateral: Int?

    init(persona: PersonaOrg, opciones: [PersonaOrg], onCambio: @escaping () -> Void) {
        self.persona = persona
        self.opciones = opciones
        self.onCambio = onCambio
        _jefeGuardado = State(initialValue: persona.managerId)
        _jefe = State(initialValue: persona.managerId)
        _lateral = State(initialValue: persona.lateralDeId)
    }

    var body: some View {
        NxSheet(
            title: persona.nombre?.nilSiVacio ?? "Organigrama",
            actionLabel: "Guardar",
            actionEnabled: jefe != jefeGuardado || lateral != persona.lateralDeId,
            actionLoading: envio.ocupado,
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() },
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: 14) {
                ErrorEnHoja(texto: envio.error)
                elegir("Reporta a", jefe, "Nadie: sin jefe") { jefe = $0 }
                if let aviso = OrganigramaRules.avisoDeJefe(antes: jefeGuardado, ahora: jefe, nombre: nombre(jefe)) { nota(aviso) }
                elegir("Al lado de", lateral, "En su lugar") { lateral = $0 }
                nota("Solo cambia dónde se dibuja: no manda sobre esa persona ni cuenta como su gente.")
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
    }

    private func nombre(_ id: Int?) -> String? { opciones.first { $0.id == id }?.nombre }

    private func nota(_ texto: String) -> some View {
        Text(texto).font(NxType.bodySmall).foregroundStyle(NxColors.muted).fixedSize(horizontal: false, vertical: true)
    }

    private func elegir(_ etiqueta: String, _ elegida: Int?, _ vacio: String, _ onElegir: @escaping (Int?) -> Void) -> some View {
        ElegirEnMenu(etiqueta: etiqueta, valor: nombre(elegida), vacio: vacio) {
            Button(vacio) { onElegir(nil) }
            ForEach(opciones) { p in
                Button([p.nombre, p.puesto?.nilSiVacio].compactMap { $0 }.joined(separator: " · ")) { onElegir(p.id) }
            }
        }
    }

    private func guardar() {
        envio.enviar("No se pudo guardar el cambio") {
            if jefe != jefeGuardado {
                try await PersonalRepository.cambiarJefe(persona.id, a: jefe)
                jefeGuardado = jefe
                onCambio()
            }
            if lateral != persona.lateralDeId {
                try await PersonalRepository.colocarAlLado(persona.id, de: lateral)
                onCambio()
            }
            dismiss()
        }
    }
}
