import SwiftUI

// MARK: - Piezas de Actividades en lenguaje de lista (maqueta v4, 24-12-2026)

/// «✦ Asignar» en tinta, a la derecha del título. Quien reparte elige entre dictarla y tomar un formato; quien solo se
/// autoasigna va directo a la hoja de la IA. Sin permiso para ninguna, no ocupa lugar.
struct ActividadesAsignarBoton: View {
    /// Puede asignar con formatos.
    let asigna: Bool
    let onFormatos: () -> Void
    let onCreada: () -> Void

    @ObservedObject private var acceso = AsistenteIaAcceso.shared
    @State private var hoja = false

    private var conIa: Bool { acceso.estado.muestraBoton }

    var body: some View {
        ZStack {
            // Deja algo pintado siempre: sin él, `task` no corre y el acceso nunca se pregunta.
            Color.clear.frame(width: 0, height: 0)
            if asigna && conIa {
                Menu {
                    Button { hoja = true } label: { Label("Dilo y la IA la arma", systemImage: "sparkles") }
                    Button(action: onFormatos) { Label("Elegir un formato", systemImage: "list.bullet.rectangle") }
                } label: {
                    pildora("Asignar")
                }
                .accessibilityLabel("Asignar actividad")
                .accessibilityIdentifier("actividades-asignar")
            } else if asigna {
                Button {
                    NxHaptics.tick()
                    onFormatos()
                } label: { pildora("Asignar") }
                    .buttonStyle(NxPressableStyle())
                    .accessibilityLabel("Asignar actividad")
                    .accessibilityIdentifier("actividades-asignar")
            } else if conIa {
                Button {
                    NxHaptics.tick()
                    hoja = true
                } label: { pildora("Asignarme") }
                    .buttonStyle(NxPressableStyle())
                    .accessibilityLabel("Asignarme con IA")
                    .accessibilityIdentifier("actividades-asignar")
            }
        }
        .fixedSize()
        .task { await acceso.refrescar() }
        .sheet(isPresented: $hoja) { AsignarConIaSheet(onCreada: onCreada) }
    }

    private func pildora(_ texto: String) -> some View {
        HStack(spacing: 6) {
            Image(systemName: "sparkle")
                .font(.system(size: 12, weight: .bold))
                .accessibilityHidden(true)
            Text(texto)
                .font(NxV2Type.secundarioFuerte)
                .lineLimit(1)
        }
        .foregroundStyle(NxColors.surface)
        .padding(.horizontal, 14)
        .frame(height: 36)
        .background(NxColors.fg, in: Capsule())
        .frame(minHeight: NxMetrics.minTap)
        .contentShape(Rectangle())
    }
}

/// Las cifras del equipo en UNA tarjeta de celdas iguales; tocar una filtra y tocarla otra vez vuelve a todos.
struct ActividadesTiraDeCifras: View {
    let items: [NxMetric]
    let seleccion: String?
    var pie: String? = nil
    let onSelect: (String) -> Void

    @Environment(\.dynamicTypeSize) private var tamanoLetra

    var body: some View {
        // Con letra de accesibilidad, dos por renglón: en cuatro se cortaría la palabra.
        let columnas = Array(
            repeating: GridItem(.flexible(), spacing: 0),
            count: tamanoLetra.isAccessibilitySize ? 2 : max(items.count, 1)
        )
        VStack(alignment: .leading, spacing: 0) {
            LazyVGrid(columns: columnas, spacing: 0) {
                ForEach(Array(items.enumerated()), id: \.element.clave) { i, m in
                    celda(m, separador: i > 0)
                }
            }
            if let pie {
                Rectangle().fill(NxColors.borderSubtle).frame(height: 1)
                Text(pie)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg2)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 10)
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .nxVidrio()
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("equipo-cifras")
    }

    private func celda(_ m: NxMetric, separador: Bool) -> some View {
        let elegida = seleccion == m.clave
        return Button {
            NxHaptics.tick()
            onSelect(m.clave)
        } label: {
            VStack(alignment: .leading, spacing: 1) {
                Text(m.valor)
                    .font(NxV2Type.cifra)
                    .monospacedDigit()
                    .foregroundStyle(m.color ?? NxColors.fg)
                Text(m.etiqueta.lowercased())
                    .font(NxV2Type.nota)
                    .foregroundStyle(elegida ? NxColors.fg : NxColors.muted)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(elegida ? NxColors.brandSoft : Color.clear)
            .overlay(alignment: .leading) {
                if separador { Rectangle().fill(NxColors.borderSubtle).frame(width: 1) }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel([m.etiqueta, m.valor, m.pista].compactMap { $0 }.joined(separator: ", "))
        .accessibilityHint(elegida ? "Quita el filtro" : "Muestra solo a estas personas")
        .accessibilityAddTraits(elegida ? [.isButton, .isSelected] : .isButton)
    }
}

/// Una persona del equipo en un renglón: foto con el punto de su estado, su línea y, a la derecha, el avance o el globo
/// para escribirle. Tocar el renglón abre su día.
struct EquipoPersonaFila: View {
    let user: TeamBoardUser
    let meId: Int?
    let onOpen: () -> Void
    let onRefresh: () async -> Void

    private var trabajando: Bool { ActividadesEquipo.aro(user.status) == .trabajando }
    private var esYo: Bool { meId != nil && user.id == meId }

    var body: some View {
        let linea = ActividadesListaReglas.persona(user)
        let nombre = CoreFormat.shortName(user.nombre)
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 0) {
                Button(action: onOpen) {
                    NxFilaMaqueta(
                        .persona(nombre: user.nombre, url: user.avatarUrl, punto: ActividadesEquipo.aro(user.status).color),
                        titulo: (nombre.isEmpty ? "—" : nombre) + (esYo ? " (tú)" : ""),
                        subtitulo: linea.texto,
                        colorSubtitulo: linea.tono?.fg ?? NxColors.muted
                    ) {
                        if trabajando, let avance = ActividadesListaReglas.avance(user) {
                            NxValorFila(valor: avance)
                        }
                    }
                }
                .buttonStyle(NxPressableStyle())
                .accessibilityElement(children: .combine)
                .accessibilityHint("Abre su día")
                if !trabajando {
                    EquipoEscribirIcono(userId: user.id, nombre: user.nombre)
                        .padding(.trailing, 10)
                }
            }
            .nxRenglonAbierto(-user.id)
            // Pulsación larga: escribirle o llamarle sin abrir su día.
            .equipoContactoMenu(userId: user.id, telefono: user.telefono)
            // Solo si falta decir de quién es: lo ya ligado se cambia dentro de la actividad.
            if let abierta = user.openActivities?.first,
               LigarRules.deQuien(cliente: abierta.cliente, proyecto: abierta.proyecto) == nil {
                LigarDesdeElEquipo(actividad: abierta) { Task { await onRefresh() } }
            }
        }
    }
}

/// Una lista que enseña las primeras y guarda el resto detrás de «Ver N más».
struct ActividadesListaCorta<Item: Identifiable, Fila: View>: View {
    let items: [Item]
    var visibles: Int = 5
    let fila: (Item) -> Fila

    @State private var todas = false

    init(_ items: [Item], visibles: Int = 5, @ViewBuilder fila: @escaping (Item) -> Fila) {
        self.items = items
        self.visibles = visibles
        self.fila = fila
    }

    var body: some View {
        // Por uno no se esconde nada: el renglón de «Ver 1 más» ocuparía lo mismo.
        let corta = items.count > visibles + 1
        let vista = corta && !todas ? Array(items.prefix(visibles)) : items
        NxAgrupada(vidrio: true) {
            ForEach(Array(vista.enumerated()), id: \.element.id) { i, item in
                if i > 0 { NxAgrupadaDivisor() }
                fila(item)
            }
            if corta {
                NxAgrupadaDivisor()
                Button {
                    withAnimation(.snappy) { todas.toggle() }
                } label: {
                    Text(todas ? "Ver menos" : "Ver \(items.count - visibles) más")
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(NxColors.brandText)
                        .frame(maxWidth: .infinity, minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
    }
}
