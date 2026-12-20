import SwiftUI
import MapKit

// MARK: - Mapas de la Asistencia «Obra» (20-12-2026)
//
// Dos mapas de MapKit nativo, SIN interacción (la pantalla sigue desplazándose con el dedo encima), con el tema del sistema:
//  · `AsistenciaMapaPropio`: dónde está la persona antes de registrar su entrada y en «Tu salida».
//  · `AsistenciaMapaEquipoPortada`: el equipo con GPS, en la portada de «Equipo».
// Los chips de vidrio (estado, precisión, «Actualizar») los pone quien usa el mapa, encima. En el modo demostración no hay
// losetas: se dibuja `FondoDeMapaDemo`, como en el recorrido de Trayectoria.

/// El chip de vidrio sobre el mapa: cápsula con el material del sistema y el velo de la tarjeta (letra legible sea
/// cual sea el mapa de atrás).
struct AsistenciaMapaChip<Contenido: View>: View {
    let contenido: Contenido

    init(@ViewBuilder _ contenido: () -> Contenido) {
        self.contenido = contenido()
    }

    var body: some View {
        contenido
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background { NxVidrioFondo(forma: Capsule()) }
    }
}

/// Punto de color + texto corto («Ubicación lista», «±12 m», «En vivo · 09:41»).
struct AsistenciaChipTexto: View {
    let texto: String
    var tono: NxTone? = nil
    var systemImage: String? = nil

    @Environment(\.dynamicTypeSize) private var tamano

    var body: some View {
        AsistenciaMapaChip {
            HStack(spacing: 6) {
                if let systemImage {
                    Image(systemName: systemImage)
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(tono?.fg ?? NxColors.brandText)
                        .accessibilityHidden(true)
                } else if let tono {
                    Circle().fill(tono.solid).frame(width: 8, height: 8).accessibilityHidden(true)
                }
                // Con letra de accesibilidad el chip se parte en líneas en vez de salirse del mapa.
                Text(texto)
                    .font(NxV2Type.notaFuerte)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(tamano.isAccessibilitySize ? 3 : 1)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// Los chips de una fila del mapa: uno junto a otro (los de `derecha` pegados al borde) si caben; con letra grande, uno
/// debajo de otro en lugar de salirse del mapa.
struct AsistenciaFilaChips<Izquierda: View, Derecha: View>: View {
    let izquierda: Izquierda
    let derecha: Derecha

    init(@ViewBuilder izquierda: () -> Izquierda, @ViewBuilder derecha: () -> Derecha) {
        self.izquierda = izquierda()
        self.derecha = derecha()
    }

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .top, spacing: 8) {
                izquierda
                Spacer(minLength: 8)
                derecha
            }
            VStack(alignment: .leading, spacing: 6) {
                izquierda
                derecha
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

extension AsistenciaFilaChips where Derecha == EmptyView {
    init(@ViewBuilder izquierda: () -> Izquierda) {
        self.init(izquierda: izquierda, derecha: { EmptyView() })
    }
}

/// La capa de chips encima de un mapa: la fila de estado arriba y la de precisión abajo. El pie queda 26 pt arriba del borde:
/// ahí MapKit pone su logotipo y «Legal», que no se tapan.
struct AsistenciaCapaDeChips<Arriba: View, Abajo: View>: View {
    let arriba: Arriba
    let abajo: Abajo

    init(@ViewBuilder arriba: () -> Arriba, @ViewBuilder abajo: () -> Abajo) {
        self.arriba = arriba()
        self.abajo = abajo()
    }

    var body: some View {
        VStack(spacing: 0) {
            arriba
            Spacer(minLength: 0)
            abajo
        }
        .padding(.horizontal, 10)
        .padding(.top, 8)
        .padding(.bottom, 26)
    }
}

/// Tú: el punto azul «cielo» del anillo de evidencia, con su halo.
struct AsistenciaPuntoPropio: View {
    var body: some View {
        ZStack {
            Circle().fill(NxColors.rgb(NxAnilloMedidas.cielo, alpha: 0.25)).frame(width: 34, height: 34)
            Circle()
                .fill(NxColors.rgb(NxAnilloMedidas.cielo))
                .frame(width: 16, height: 16)
                .overlay(Circle().strokeBorder(Color.white, lineWidth: 3))
        }
    }
}

// MARK: - Mi posición

/// La posición propia sobre el mapa. Sin posición (sin permiso, sin lectura todavía) queda un fondo liso con un icono: el
/// chip de estado de quien lo usa explica por qué.
struct AsistenciaMapaPropio: View {
    let punto: InicioMapaReglas.Punto?
    let alto: CGFloat

    @State private var camara: MapCameraPosition = .automatic
    @Environment(\.accessibilityReduceMotion) private var reducirMovimiento
    @Environment(\.dynamicTypeSize) private var tamano

    /// Con letra de accesibilidad los chips de encima ocupan más: el mapa crece con ellos.
    private var altoReal: CGFloat { tamano.isAccessibilitySize ? alto * 2 : alto }

    /// El mapa nunca abarca menos que esto: se reconoce la calle.
    private static let metrosMinimos: Double = 400

    var body: some View {
        ZStack {
            if DemoMode.isActive {
                FondoDeMapaDemo()
                if punto != nil { AsistenciaPuntoPropio() }
            } else if let punto {
                Map(position: $camara, interactionModes: []) {
                    Annotation("", coordinate: punto.coordenada, anchor: .center) {
                        AsistenciaPuntoPropio()
                    }
                }
                .mapStyle(.standard)
                .allowsHitTesting(false)
            } else {
                NxColors.sunken
                Image(systemName: "location.slash")
                    .font(.system(size: 22, weight: .regular))
                    .foregroundStyle(NxColors.muted)
            }
        }
        .frame(maxWidth: .infinity)
        .frame(height: altoReal)
        .clipped()
        .onAppear { centrar(animado: false) }
        .onChange(of: punto) { _, _ in centrar(animado: true) }
        // Lo que dice el mapa lo dicen los chips de encima: para VoiceOver es adorno.
        .accessibilityHidden(true)
    }

    private func centrar(animado: Bool) {
        guard let punto, let encuadre = InicioMapaReglas.encuadre([punto], minimoMetros: Self.metrosMinimos) else { return }
        if animado && !reducirMovimiento {
            withAnimation(.easeInOut(duration: 0.4)) { camara = .region(encuadre.region) }
        } else {
            camara = .region(encuadre.region)
        }
    }
}

// MARK: - El equipo

/// El equipo con GPS en la portada de «Equipo»: un pin por persona (su foto o iniciales, con aro verde si comparte ahora).
/// La cámara encuadra a todos con zoom mínimo de calle. Sin personas queda un fondo liso (quien lo usa pone el chip).
struct AsistenciaMapaEquipoPortada: View {
    let personas: [MapaEquipoRules.Persona]
    let alto: CGFloat

    @State private var camara: MapCameraPosition = .automatic
    @Environment(\.accessibilityReduceMotion) private var reducirMovimiento
    @Environment(\.dynamicTypeSize) private var tamano

    /// Con letra de accesibilidad los chips de encima ocupan más: el mapa crece con ellos.
    private var altoReal: CGFloat { tamano.isAccessibilitySize ? alto * 2 : alto }

    private var encuadre: InicioMapaReglas.Encuadre? { InicioMapaReglas.encuadreEquipo(personas) }

    var body: some View {
        ZStack {
            if DemoMode.isActive {
                demo
            } else if !personas.isEmpty {
                Map(position: $camara, interactionModes: []) {
                    ForEach(personas) { persona in
                        Annotation(
                            "",
                            coordinate: CLLocationCoordinate2D(latitude: persona.lat, longitude: persona.lng),
                            anchor: .center
                        ) {
                            pin(persona)
                        }
                    }
                }
                .mapStyle(.standard)
                .allowsHitTesting(false)
            } else {
                NxColors.sunken
                Image(systemName: "location.slash")
                    .font(.system(size: 22, weight: .regular))
                    .foregroundStyle(NxColors.muted)
            }
        }
        .frame(maxWidth: .infinity)
        .frame(height: altoReal)
        .clipped()
        .onAppear { centrar(animado: false) }
        .onChange(of: encuadre) { _, _ in centrar(animado: true) }
        .accessibilityHidden(true)
    }

    private func pin(_ persona: MapaEquipoRules.Persona) -> some View {
        NxAvatar(
            nombre: persona.nombre,
            url: persona.avatarUrl,
            size: 30,
            estilo: .persona,
            borde: persona.activo ? NxColors.success : Color.white
        )
    }

    /// Demo: sin losetas; cada persona en su lugar relativo sobre el fondo dibujado.
    private var demo: some View {
        GeometryReader { geo in
            ZStack {
                FondoDeMapaDemo()
                ForEach(personas) { persona in
                    pin(persona).position(posicion(persona, en: geo.size))
                }
            }
        }
    }

    private func posicion(_ persona: MapaEquipoRules.Persona, en tamano: CGSize) -> CGPoint {
        let lats = personas.map { $0.lat }
        let lngs = personas.map { $0.lng }
        guard let minLat = lats.min(), let maxLat = lats.max(), let minLng = lngs.min(), let maxLng = lngs.max() else {
            return CGPoint(x: tamano.width / 2, y: tamano.height / 2)
        }
        let rangoLng = max(maxLng - minLng, 0.0001)
        let rangoLat = max(maxLat - minLat, 0.0001)
        let margen: CGFloat = 26
        let x = margen + CGFloat((persona.lng - minLng) / rangoLng) * max(0, tamano.width - margen * 2)
        let y = margen + CGFloat((maxLat - persona.lat) / rangoLat) * max(0, tamano.height - margen * 2)
        return CGPoint(x: x, y: y)
    }

    private func centrar(animado: Bool) {
        guard let encuadre else { return }
        if animado && !reducirMovimiento {
            withAnimation(.easeInOut(duration: 0.4)) { camara = .region(encuadre.region) }
        } else {
            camara = .region(encuadre.region)
        }
    }
}
