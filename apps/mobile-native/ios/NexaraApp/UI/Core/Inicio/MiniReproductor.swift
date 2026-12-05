import SwiftUI

// MARK: - Mini-reproductor (dirección v2, punto 2)
//
// Barra de 48 pt que va SOBRE la barra inferior en las pestañas que no son Inicio mientras haya una actividad con
// el reloj corriendo: el título (y el cliente), el cronómetro y «Pausar». Tocar la barra abre la actividad. El
// cronómetro no lleva segundos (se refresca cada 20 s) ni se anuncia cada vez con VoiceOver.
//
// Cómo se conecta (el shell, `CoreShellView.barraInferior`): una sola línea ENCIMA de `NxBottomBar`:
//
//     MiniReproductorHost(
//         store: inicio,                        // el `InicioStore` que ya vive en el shell
//         esInicio: selected == .inicio,        // en Inicio la tarjeta «Ahora» ya es la actividad
//         onAbrir: { id in present(.activity(id: id, tab: nil)) }
//     )
//
// El host decide si se ve (`InicioTecnicoV2Rules.mostrarMiniReproductor`), pinta `MiniReproductor` y trae la hoja
// «Pausar» (`PausarPropiaSheet`), así que el shell no necesita estado propio. Espejo de `MiniReproductor` de
// `InicioTecnicoV2.kt` (Android).

/// La barra. Sin estado propio de navegación: quien la pone decide qué hacen `onAbrir` y `onPausar`.
struct MiniReproductor: View {
    let actividad: MyActivityItem
    /// Cuándo llegó `actividad` (`InicioStore.cargadoEnReloj`): base del cronómetro. Sin él el reloj arrancaría de
    /// cero cada vez que la barra reaparece.
    let cargado: Date
    let onAbrir: () -> Void
    let onPausar: () -> Void

    init(
        actividad: MyActivityItem,
        cargado: Date = NxClock.now,
        onAbrir: @escaping () -> Void,
        onPausar: @escaping () -> Void
    ) {
        self.actividad = actividad
        self.cargado = cargado
        self.onAbrir = onAbrir
        self.onPausar = onPausar
    }

    private var pausable: Bool {
        actividad.despachador != true && actividad.sesion.puedePausar(estatus: actividad.estatus)
    }

    var body: some View {
        TimelineView(.periodic(from: .now, by: 20)) { contexto in
            barra(ahora: NxClock.resolve(contexto.date))
        }
    }

    private func barra(ahora: Date) -> some View {
        let segundos = InicioRules.segundosTrabajados(actividad, cargado: cargado, ahora: ahora)
        let tiempo = segundos.map { InicioTecnicoV2Rules.tiempoCorrido(segundos: $0) } ?? ""
        return HStack(alignment: .center, spacing: 0) {
            Button {
                NxHaptics.tick()
                onAbrir()
            } label: {
                HStack(alignment: .center, spacing: 12) {
                    Circle()
                        .fill(NxColors.brand)
                        .frame(width: 10, height: 10)
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(InicioRules.titulo(actividad))
                            .font(NxV2Type.secundarioFuerte)
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(1)
                        if let lugar = InicioRules.lugar(actividad) {
                            Text(lugar)
                                .font(NxV2Type.nota)
                                .foregroundStyle(NxColors.muted)
                                .lineLimit(1)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    Text(tiempo)
                        .font(NxV2Type.secundarioFuerte)
                        .monospacedDigit()
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                        .accessibilityHidden(true)
                }
                .padding(.leading, 16)
                .padding(.trailing, 8)
                .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(InicioTecnicoV2Rules.etiquetaMini(actividad, segundos: segundos))
            .accessibilityAddTraits(.isButton)
            .accessibilityIdentifier("mini-reproductor")
            if pausable {
                Button {
                    NxHaptics.tick()
                    onPausar()
                } label: {
                    Text("Pausar")
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(NxColors.brandText)
                        .lineLimit(1)
                        .padding(.leading, 12)
                        .padding(.trailing, NxSpacing.screenH)
                        .frame(minWidth: NxMetrics.minTap, minHeight: 48)
                        .contentShape(Rectangle())
                }
                .buttonStyle(NxPressableStyle())
                .accessibilityLabel("Pausar \(InicioRules.titulo(actividad))")
                .accessibilityIdentifier("mini-reproductor-pausar")
            }
        }
        .frame(maxWidth: .infinity, minHeight: 48)
        .background(NxColors.card)
        .overlay(alignment: .top) {
            Rectangle()
                .fill(NxColors.border)
                .frame(height: 1)
                .accessibilityHidden(true)
        }
    }
}

/// Lo que el shell pone sobre la barra inferior: decide si el mini-reproductor se ve, lo pinta y trae su hoja
/// «Pausar». Sin actividad corriendo (o en Inicio) no ocupa nada.
struct MiniReproductorHost: View {
    @ObservedObject var store: InicioStore
    /// La pestaña de Inicio está a la vista: ahí la tarjeta «Ahora» ya es la actividad.
    let esInicio: Bool
    /// Abre la actividad por su id (por ejemplo `present(.activity(id: id, tab: nil))`).
    let onAbrir: (Int) -> Void

    @Environment(\.accessibilityReduceMotion) private var sinMovimiento
    @State private var pausando: MyActivityItem?

    private var visible: MyActivityItem? {
        guard let actividad = store.enCurso else { return nil }
        // Las capturas de la ficha de App Store (`NEXARA_DEMO_SIN_BANNER=1`) van sin el mini-reproductor: tapaba filas.
        if DemoMode.isActive && DemoMode.sinBanner { return nil }
        let ver = InicioTecnicoV2Rules.mostrarMiniReproductor(esInicio: esInicio, hayEnCurso: true, enDetalle: false)
        return ver ? actividad : nil
    }

    private var transicion: AnyTransition {
        if sinMovimiento { return AnyTransition.opacity }
        return AnyTransition.move(edge: .bottom).combined(with: AnyTransition.opacity)
    }

    var body: some View {
        VStack(spacing: 0) {
            if let actividad = visible {
                MiniReproductor(
                    actividad: actividad,
                    cargado: store.cargadoEnReloj,
                    onAbrir: { onAbrir(actividad.id) },
                    onPausar: { pausando = actividad }
                )
                .transition(transicion)
            }
            // Ancla de la hoja: la hoja no depende de que la barra siga a la vista (al pausar, la actividad deja de
            // correr y la barra se va).
            Color.clear
                .frame(height: 0)
                .accessibilityHidden(true)
                .sheet(item: $pausando) { item in
                    PausarPropiaSheet(activityId: item.id) { _ in
                        pausando = nil
                        NxHaptics.exito()
                        Task { await store.load(enabled: true) }
                    }
                }
        }
        .animation(sinMovimiento ? nil : Animation.easeOut(duration: 0.2), value: visible?.id)
    }
}
