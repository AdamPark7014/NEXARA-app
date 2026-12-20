import SwiftUI
import MapKit

// MARK: - Mapas de Actividades «Obra» (21-12-2026)
//
// Los mapas de MapKit nativo del módulo Actividades, con el tema del sistema (oscuro en tema oscuro):
//  · `ActividadesMapaFranja`: la franja de arriba de la actividad protagonista y de la ficha. Sin interacción (la pantalla
//    sigue desplazándose con el dedo encima); chips de vidrio con el estado, el semáforo, el lugar y «Cómo llegar».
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
                    .font(.system(size: seleccionada ? 15 : 13, weight: .bold))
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

// MARK: - La franja de la actividad protagonista y de la ficha

/// La franja de mapa: ancho completo, esquinas superiores del radio de la tarjeta. Arriba, el estado («1 · En curso») y el
/// semáforo, que abren la actividad; abajo, el lugar y «Cómo llegar» (Mapas con indicaciones en coche). Tocar el mapa
/// también abre las indicaciones. La franja va 1 pt hacia adentro para que el borde de la tarjeta quede a la vista.
struct ActividadesMapaFranja: View {
    let destino: InicioMapaReglas.Destino
    /// El cliente o proyecto de la actividad; si falta, la dirección del destino.
    let lugar: String?
    let estadoTexto: String
    let estadoTono: NxTone
    var semaforoTexto: String? = nil
    var semaforoColor: Color? = nil
    /// El número de la actividad en la cola (dentro del pin); nil = el punto del lugar sin número.
    var numero: Int? = nil
    var alto: CGFloat = 112
    /// La ficha dice además qué tan lejos está quien mira («A 1,2 km», «Ya estás en el sitio»).
    var conCercania: Bool = false
    /// Qué hace tocar el estado y el semáforo (en la lista abre la actividad). nil = no se tocan (la ficha ya ES la actividad).
    let onDetalle: (() -> Void)?

    @State private var propia: InicioMapaReglas.Punto?
    @State private var camara: MapCameraPosition
    @Environment(\.accessibilityReduceMotion) private var reducirMovimiento
    @Environment(\.dynamicTypeSize) private var tamanoLetra

    init(
        destino: InicioMapaReglas.Destino,
        lugar: String?,
        estadoTexto: String,
        estadoTono: NxTone,
        semaforoTexto: String? = nil,
        semaforoColor: Color? = nil,
        numero: Int? = nil,
        alto: CGFloat = 112,
        conCercania: Bool = false,
        onDetalle: (() -> Void)? = nil
    ) {
        self.destino = destino
        self.lugar = lugar
        self.estadoTexto = estadoTexto
        self.estadoTono = estadoTono
        self.semaforoTexto = semaforoTexto
        self.semaforoColor = semaforoColor
        self.numero = numero
        self.alto = alto
        self.conCercania = conCercania
        self.onDetalle = onDetalle
        _camara = State(
            initialValue: .region(InicioMapaReglas.encuadreAhora(lugar: destino.punto, propia: nil).region)
        )
    }

    private var encuadre: InicioMapaReglas.Encuadre {
        InicioMapaReglas.encuadreAhora(lugar: destino.punto, propia: propia)
    }

    private var nombreDelLugar: String? {
        let cliente = (lugar ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if !cliente.isEmpty { return cliente }
        return destino.direccion
    }

    private var cercania: String? {
        guard conCercania else { return nil }
        return ActividadesPremiumReglas.textoCercania(lugar: destino.punto, propia: propia)
    }

    var body: some View {
        ZStack {
            mapa
            // Tocar el mapa abre las indicaciones. La capa va aparte porque el mapa no recibe toques; para VoiceOver y las
            // pruebas de interfaz el camino es el botón «Cómo llegar».
            Rectangle()
                .fill(Color.clear)
                .contentShape(Rectangle())
                .onTapGesture { abrirIndicaciones() }
                .accessibilityHidden(true)
            VStack(spacing: 0) {
                HStack(alignment: .top, spacing: 8) {
                    chipEstado
                    Spacer(minLength: 8)
                    chipSemaforo
                }
                Spacer(minLength: 0)
                HStack(alignment: .bottom, spacing: 8) {
                    VStack(alignment: .leading, spacing: 4) {
                        chipLugar
                        chipCercania
                    }
                    Spacer(minLength: 8)
                    botonComoLlegar
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
        }
        .frame(maxWidth: .infinity)
        // Con letra de accesibilidad los chips crecen: la franja también, para que no se encimen ni se corten.
        .frame(height: tamanoLetra.isAccessibilitySize ? alto * 1.7 : alto)
        .clipShape(
            UnevenRoundedRectangle(
                topLeadingRadius: NxRadius.l - 1,
                bottomLeadingRadius: 0,
                bottomTrailingRadius: 0,
                topTrailingRadius: NxRadius.l - 1,
                style: .continuous
            )
        )
        .padding(.top, 1)
        .padding(.horizontal, 1)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("actividades-mapa-franja")
        .task { await seguirPosicion() }
        .onChange(of: encuadre) { _, nuevo in moverCamara(nuevo) }
    }

    // MARK: Mapa

    private var mapa: some View {
        Map(position: $camara, interactionModes: []) {
            Annotation("", coordinate: destino.punto.coordenada, anchor: .center) {
                ActividadesMapaPin(numero: numero, seleccionada: false)
            }
            // Ya en el sitio (<80 m): solo el pin del lugar (dos pines encimados no dicen nada).
            if let propia, !InicioMapaReglas.enElSitio(lugar: destino.punto, propia: propia) {
                Annotation("", coordinate: propia.coordenada, anchor: .center) {
                    ActividadesMapaPuntoPropio()
                }
            }
        }
        .mapStyle(.standard)
        // El mapa se funde con la tarjeta por abajo; los chips de abajo van encima, sin máscara.
        .mask(
            LinearGradient(
                stops: [
                    Gradient.Stop(color: Color.black, location: 0.62),
                    Gradient.Stop(color: Color.clear, location: 1),
                ],
                startPoint: .top,
                endPoint: .bottom
            )
        )
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    // MARK: Chips

    @ViewBuilder
    private var chipEstado: some View {
        let chip = ActividadesMapaChip {
            HStack(spacing: 6) {
                Circle().fill(estadoTono.solid).frame(width: 8, height: 8)
                Text(estadoTexto)
                    .font(NxV2Type.notaFuerte)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
            }
        }
        if let onDetalle {
            Button(action: onDetalle) {
                chip
                    .frame(minHeight: NxMetrics.minTap, alignment: .top)
                    .contentShape(Rectangle())
            }
            .buttonStyle(NxPressableStyle())
            // La cabecera de la tarjeta lleva estado, semáforo y lugar para VoiceOver y abre lo mismo.
            .accessibilityHidden(true)
        } else {
            chip
                .padding(.vertical, 4)
                .accessibilityHidden(true)
        }
    }

    @ViewBuilder
    private var chipSemaforo: some View {
        if let semaforoTexto {
            if let onDetalle {
                Button(action: onDetalle) {
                    ActividadesMapaChip {
                        HStack(spacing: 6) {
                            Circle().fill(semaforoColor ?? NxColors.muted).frame(width: 8, height: 8)
                            Text(semaforoTexto)
                                .font(NxV2Type.notaFuerte)
                                .foregroundStyle(NxColors.fg)
                                .lineLimit(1)
                            Image(systemName: "chevron.right")
                                .font(.system(size: 10, weight: .bold))
                                .foregroundStyle(NxColors.muted)
                        }
                    }
                    .frame(minHeight: NxMetrics.minTap, alignment: .top)
                    .contentShape(Rectangle())
                }
                .buttonStyle(NxPressableStyle())
                .accessibilityHidden(true)
            } else {
                ActividadesMapaChip {
                    HStack(spacing: 6) {
                        Circle().fill(semaforoColor ?? NxColors.muted).frame(width: 8, height: 8)
                        Text(semaforoTexto)
                            .font(NxV2Type.notaFuerte)
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(1)
                    }
                }
                .padding(.vertical, 4)
                .accessibilityHidden(true)
            }
        }
    }

    @ViewBuilder
    private var chipLugar: some View {
        if let nombre = nombreDelLugar {
            ActividadesMapaChip {
                HStack(spacing: 6) {
                    Image(systemName: "mappin.and.ellipse")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(NxColors.brandText)
                    Text(nombre)
                        .font(NxV2Type.notaFuerte)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                        .truncationMode(.tail)
                }
            }
            .accessibilityHidden(true)
        }
    }

    @ViewBuilder
    private var chipCercania: some View {
        if let cercania {
            ActividadesMapaChip {
                Text(cercania)
                    .font(NxV2Type.notaFuerte)
                    .foregroundStyle(NxColors.fg2)
                    .lineLimit(1)
            }
            .accessibilityLabel(cercania)
        }
    }

    private var botonComoLlegar: some View {
        Button {
            abrirIndicaciones()
        } label: {
            ActividadesMapaChip {
                HStack(spacing: 6) {
                    Image(systemName: "location.fill")
                        .font(.system(size: 12, weight: .semibold))
                        .accessibilityHidden(true)
                    Text(InicioMapaReglas.tituloComoLlegar)
                        .font(NxV2Type.notaFuerte)
                        .lineLimit(1)
                }
                .foregroundStyle(NxColors.brandText)
            }
            .fixedSize()
            .frame(minHeight: NxMetrics.minTap, alignment: .bottom)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityLabel(InicioMapaReglas.etiquetaComoLlegar(lugar: nombreDelLugar))
        .accessibilityHint("Abre Mapas con las indicaciones")
        .accessibilityIdentifier("actividades-como-llegar")
    }

    // MARK: Acciones

    private func abrirIndicaciones() {
        NxHaptics.tick()
        InicioMapaIndicaciones.abrir(punto: destino.punto, nombre: nombreDelLugar)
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
