import SwiftUI

// MARK: - Mini-reproductor (dirección v2, punto 2)
//
// Barra de 48 pt que va SOBRE la barra inferior en las pestañas que no son Inicio mientras haya una actividad con
// el reloj corriendo: el título (y el cliente), el cronómetro y «Pausar». Tocar la barra abre la actividad. El
// cronómetro no lleva segundos (se refresca cada 20 s) ni se anuncia cada vez con VoiceOver.
//
// Cómo se conecta (el shell, `CoreShellView.flotantes`, Ola 1 del 19-12-2026): como `safeAreaInset` inferior de la pestaña
// Módulos, justo ENCIMA de la barra nativa (ocupa su lugar: no tapa filas) y nunca en detalles, formularios ni hojas:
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
                    NxPuntoEnVivo()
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
                .padding(.leading, 8)
                .padding(.trailing, 8)
                .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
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
                    // Botón con ícono, de nivel 2 (tintado) y el radio único de los botones (antes una píldora suelta).
                    Label("Pausar", systemImage: "pause.fill")
                        .labelStyle(.titleAndIcon)
                        .font(NxV2Type.notaFuerte)
                        .foregroundStyle(NxColors.brandText)
                        .lineLimit(1)
                        .padding(.horizontal, 12)
                        .frame(minHeight: 32)
                        .background(NxColors.brandSoft, in: RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous))
                        .padding(.trailing, 8)
                        .frame(minWidth: NxMetrics.minTap, minHeight: 48)
                        .contentShape(Rectangle())
                }
                .buttonStyle(NxPressableStyle())
                .accessibilityLabel("Pausar \(InicioRules.titulo(actividad))")
                .accessibilityIdentifier("mini-reproductor-pausar")
            }
        }
        .frame(maxWidth: .infinity, minHeight: 52)
        // Ola 1 (19-12): ya no flota sobre la lista —va en su propio lugar sobre la barra—, así que sin material, sin sombra
        // de 12 ni filo de marca: una tarjeta plana del radio único, con una sombra casi invisible que la separa del fondo.
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                .strokeBorder(NxColors.bordeDeTarjeta, lineWidth: 1)
        )
        .shadow(color: Color.black.opacity(0.06), radius: 4, x: 0, y: 1)
        .padding(.horizontal, 10)
        .padding(.top, 6)
        .padding(.bottom, 6)
    }
}

/// El punto verde de «en curso», con un pulso que se expande y se desvanece cada 1.6 s (quieto si «Reducir
/// movimiento» está activo). Es la seña de «en vivo» de la app.
struct NxPuntoEnVivo: View {
    var tamano: CGFloat = 10

    @State private var pulso = false
    @Environment(\.accessibilityReduceMotion) private var reducir
    /// Quieto también en las pruebas de interfaz (reloj congelado): una animación sin fin no deja que la app quede
    /// «en reposo» y las capturas esperarían de más.
    private var sinMovimiento: Bool { reducir || DemoClock.relojFijoPedido }

    var body: some View {
        ZStack {
            if !sinMovimiento {
                Circle()
                    .fill(NxColors.brand.opacity(0.45))
                    .frame(width: tamano, height: tamano)
                    .scaleEffect(pulso ? 2.4 : 1)
                    .opacity(pulso ? 0 : 0.9)
            }
            Circle()
                .fill(NxColors.brand)
                .frame(width: tamano, height: tamano)
        }
        .frame(width: tamano * 2.4, height: tamano * 2.4)
        .onAppear {
            guard !sinMovimiento else { return }
            withAnimation(.easeOut(duration: 1.6).repeatForever(autoreverses: false)) { pulso = true }
        }
        .accessibilityHidden(true)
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
                // Ronda 3 (19-12-2026): un `safeAreaInset` sin fondo deja pasar la lista por detrás (a ras de arriba el
                // «Cuenta» de Módulos quedaba bajo la cápsula). La barra lleva su propio fondo opaco y un filo, como la
                // barra de pestañas: la lista llega hasta aquí y se detiene.
                .frame(maxWidth: .infinity)
                .background(NxColors.surface)
                .overlay(alignment: .top) {
                    Rectangle()
                        .fill(NxColors.border)
                        .frame(height: 1)
                        .accessibilityHidden(true)
                }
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
