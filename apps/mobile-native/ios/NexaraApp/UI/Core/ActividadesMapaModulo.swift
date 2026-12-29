import SwiftUI
import MapKit

// MARK: - Mapas de Actividades «Obra» (21-12-2026)
//
// Los mapas de MapKit nativo del módulo Actividades, con el tema del sistema (oscuro en tema oscuro):
//  · `ActividadesMapaFranja`: el mapa de la tarjeta «Dónde es» de la ficha. Sin interacción (la pantalla sigue
//    desplazándose con el dedo encima); chips de vidrio con la dirección y la distancia.
//  · `ActividadesMapaRuta`: el mapa a pantalla completa de la Ruta del día: paradas numeradas, la línea entre ellas y, si
//    ya hay permiso, el punto de quien mira.
// Las reglas (punto válido, encuadre, distancia) son las de Inicio (`InicioMapaReglas`) y las de la Ruta
// (`ActividadesPremiumReglas`); aquí solo se pinta. Nunca se pide permiso de ubicación: el punto propio sale de la última
// posición que el sistema ya guardó (`DeviceLocation.shared.ultimaConocida()`).

/// El chip de vidrio sobre el mapa: cápsula con el material del sistema y el velo de la tarjeta (letra legible sea cual
/// sea el mapa de atrás).
struct ActividadesMapaChip<Contenido: View>: View {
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

/// El pin de una parada: círculo del verde profundo de la marca (la letra blanca da más de 6:1), aro blanco y el número de
/// la actividad en la cola. Sin número es solo el punto del lugar. La seleccionada es más grande y lleva halo.
struct ActividadesMapaPin: View {
    var numero: Int? = nil
    var seleccionada: Bool = false

    var body: some View {
        let lado: CGFloat = seleccionada ? 34 : 28
        ZStack {
            if seleccionada {
                Circle().fill(NxColors.brand.opacity(0.18)).frame(width: lado + 18, height: lado + 18)
            }
            Circle()
                .fill(NxColors.rgb(NxProfundidad.botonMedio))
                .frame(width: lado, height: lado)
                .overlay(Circle().strokeBorder(Color.white, lineWidth: 3))
            if let numero {
                Text("\(numero)")
                    .font(NxFont.fijo(size: seleccionada ? 15 : 13, weight: .bold))
                    .monospacedDigit()
                    .foregroundStyle(Color.white)
            }
        }
    }
}

/// Tú: el punto azul «cielo» del anillo de evidencia.
struct ActividadesMapaPuntoPropio: View {
    var body: some View {
        ZStack {
            Circle().fill(NxColors.rgb(NxAnilloMedidas.cielo, alpha: 0.25)).frame(width: 30, height: 30)
            Circle()
                .fill(NxColors.rgb(NxAnilloMedidas.cielo))
                .frame(width: 14, height: 14)
                .overlay(Circle().strokeBorder(Color.white, lineWidth: 3))
        }
    }
}

// MARK: - La franja de la ficha

/// La franja de mapa de la tarjeta «Dónde es» de la ficha (Android `ActivityPlaceCard`): el pin del lugar y, si ya se
/// sabe, el punto de quien mira; abajo, la dirección y qué tan lejos está. Tocarla abre las indicaciones.
struct ActividadesMapaFranja: View {
    let destino: InicioMapaReglas.Destino
    /// El nombre con el que se abre Mapas (el cliente o la sucursal).
    let lugar: String
    var alto: CGFloat = 148

    @State private var propia: InicioMapaReglas.Punto?
    @State private var camara: MapCameraPosition
    @Environment(\.accessibilityReduceMotion) private var reducirMovimiento
    @Environment(\.dynamicTypeSize) private var tamanoLetra

    init(destino: InicioMapaReglas.Destino, lugar: String, alto: CGFloat = 148) {
        self.destino = destino
        self.lugar = lugar
        self.alto = alto
        _camara = State(
            initialValue: .region(InicioMapaReglas.encuadreAhora(lugar: destino.punto, propia: nil).region)
        )
    }

    private var encuadre: InicioMapaReglas.Encuadre {
        InicioMapaReglas.encuadreAhora(lugar: destino.punto, propia: propia)
    }

    private var cercania: String? {
        ActividadesPremiumReglas.textoCercania(lugar: destino.punto, propia: propia)
    }

    var body: some View {
        Button {
            NxHaptics.tick()
            InicioMapaIndicaciones.abrir(punto: destino.punto, nombre: lugar)
        } label: {
            ZStack(alignment: .bottom) {
                mapa
                HStack(alignment: .center, spacing: 8) {
                    if let direccion = destino.direccion {
                        ActividadesMapaChip {
                            HStack(spacing: 6) {
                                Image(systemName: "mappin.and.ellipse")
                                    .font(.system(size: 12, weight: .semibold))
                                    .foregroundStyle(NxColors.brandText)
                                Text(direccion)
                                    .font(NxV2Type.notaFuerte)
                                    .foregroundStyle(NxColors.fg)
                                    .lineLimit(1)
                                    .truncationMode(.tail)
                            }
                        }
                    }
                    Spacer(minLength: 0)
                    if let cercania {
                        ActividadesMapaChip {
                            Text(cercania)
                                .font(NxV2Type.notaFuerte)
                                .foregroundStyle(NxColors.fg)
                                .lineLimit(1)
                        }
                        .fixedSize()
                    }
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 8)
            }
            // Con letra de accesibilidad los chips crecen: la franja también, para que no se encimen ni se corten.
            .frame(height: tamanoLetra.isAccessibilitySize ? alto * 1.4 : alto)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .clipped()
        .accessibilityLabel(["Mapa de \(lugar)", cercania].compactMap { $0 }.joined(separator: ". "))
        .accessibilityHint("Abre Mapas con las indicaciones")
        .accessibilityIdentifier("actividades-mapa-franja")
        .task { await seguirPosicion() }
        .onChange(of: encuadre) { _, nuevo in moverCamara(nuevo) }
    }

    // MARK: Mapa

    private var mapa: some View {
        Map(position: $camara, interactionModes: []) {
            Annotation("", coordinate: destino.punto.coordenada, anchor: .center) {
                ActividadesMapaPin()
            }
            // Ya en el sitio (<80 m): solo el pin del lugar (dos pines encimados no dicen nada).
            if let propia, !InicioMapaReglas.enElSitio(lugar: destino.punto, propia: propia) {
                Annotation("", coordinate: propia.coordenada, anchor: .center) {
                    ActividadesMapaPuntoPropio()
                }
            }
        }
        .mapStyle(.standard)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func moverCamara(_ nuevo: InicioMapaReglas.Encuadre) {
        if reducirMovimiento {
            camara = .region(nuevo.region)
        } else {
            withAnimation(.easeInOut(duration: 0.4)) { camara = .region(nuevo.region) }
        }
    }

    /// El punto azul: la última posición que el sistema guardó (sin pedir permiso), al abrir y cada minuto.
    @MainActor
    private func seguirPosicion() async {
        while !Task.isCancelled {
            let nueva = InicioMapaReglas.posicionPropia(DeviceLocation.shared.ultimaConocida())
            if nueva != propia { propia = nueva }
            try? await Task.sleep(nanoseconds: 60_000_000_000)
        }
    }
}

// MARK: - La Ruta del día: el mapa a pantalla completa

/// El mapa de la Ruta del día: un pin numerado por parada (el número es el lugar de la actividad en la cola), una línea
/// entre ellas en el orden de la cola y el punto de quien mira si ya se sabe. Se mueve y se acerca con los dedos; tocar un
/// pin elige esa parada. La cámara es de quien lo usa (`camara`): así los botones «Centrar» y el carrusel la mueven.
struct ActividadesMapaRuta: View {
    let paradas: [ActividadesPremiumReglas.Parada]
    let propia: InicioMapaReglas.Punto?
    /// La actividad elegida (su parada va más grande).
    let seleccionada: Int?
    @Binding var camara: MapCameraPosition
    let onSeleccionar: (Int) -> Void

    var body: some View {
        Map(position: $camara) {
            if paradas.count > 1 {
                MapPolyline(coordinates: paradas.map { $0.punto.coordenada })
                    .stroke(NxColors.brand, lineWidth: 4)
            }
            ForEach(paradas) { parada in
                Annotation("", coordinate: parada.punto.coordenada, anchor: .center) {
                    Button {
                        NxHaptics.tick()
                        onSeleccionar(parada.id)
                    } label: {
                        ActividadesMapaPin(numero: parada.numero, seleccionada: seleccionada == parada.id)
                            .frame(minWidth: NxMetrics.minTap, minHeight: NxMetrics.minTap)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Parada \(parada.numero)")
                    .accessibilityHint("Elige esta parada")
                }
            }
            if let propia {
                Annotation("", coordinate: propia.coordenada, anchor: .center) {
                    ActividadesMapaPuntoPropio().accessibilityHidden(true)
                }
            }
        }
        .mapStyle(.standard)
        .accessibilityIdentifier("actividades-mapa-ruta")
    }
}
