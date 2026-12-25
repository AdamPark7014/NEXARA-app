import Foundation
import SwiftUI
import UIKit

// MARK: - Fase 0 del Inicio premium (20-12-2026)
//
// Las piezas comunes de la propuesta «Inicio premium» (la A «Jornada» y la B «Cabina» las comparten): un fondo con
// profundidad sutil, superficies de vidrio discretas, el botón principal con degradado de marca y la cabecera con el
// logo. Son del sistema de diseño (junto a `NxModuloCompacto`, `NxPrimaryButtonStyle` y `NxBellButton`) y se aplican SOLO
// en Inicio; el resto de la app sigue con sus tarjetas y su botón de tinta hasta que Adam apruebe extenderlas.
//
// Espejo de `NxInicioPremium.kt` de Android. Diferencia a propósito: Android no puede desenfocar lo que queda DETRÁS de una
// superficie (`Modifier.blur` desenfoca el propio contenido y `RenderEffect` pide API 31), así que allí el vidrio es relleno
// translúcido + filo; aquí es el material nativo de iOS (`.ultraThinMaterial`) con un velo de la tarjeta encima para que la
// letra no dependa de lo que haya detrás. Con «Reducir transparencia» activado el material ya es opaco y el velo se vuelve
// la tarjeta de siempre.

/// Constantes de la Fase 0 y las cuentas de contraste que las prueban (sin Mac: `NxInicioPremiumTests` las corre en el CI).
enum NxProfundidad {
    // Fondo: dos halos del mismo tono con alfa 0 en la orilla (sin franja gris al desvanecerse). Los de la maqueta A.
    static let marcaClaro: UInt32 = 0x168570
    static let cieloClaro: UInt32 = 0x3AA9CC
    static let marcaOscuro: UInt32 = 0x22D0AA
    static let cieloOscuro: UInt32 = 0x3AA9CC
    static let alfaMarcaClaro: Double = 0.17
    static let alfaCieloClaro: Double = 0.13
    static let alfaMarcaOscuro: Double = 0.20
    static let alfaCieloOscuro: Double = 0.16

    /// Velo de la tarjeta sobre el material: el vidrio se nota pero ninguna letra depende de lo que haya detrás.
    static let alfaVidrioClaro: Double = 0.89
    static let alfaVidrioOscuro: Double = 0.70

    // Botón principal: degradado vertical de marca. Con letra blanca, TODOS los puntos dan ≥ 4.5:1 (WCAG AA texto):
    // #148469 4.6 · #117A62 5.3 · #0F6E59 6.2 (más claro que antes, como el de la maqueta v4). (El verde de relleno de la app, #1A8F78, da 4.0 y no sirve para letra.)
    static let botonArriba: UInt32 = 0x148469
    static let botonMedio: UInt32 = 0x117A62
    static let botonAbajo: UInt32 = 0x0F6E59
    static let botonAlto: CGFloat = 50
    static let botonAltoCompacto: CGFloat = 46

    /// Luminancia relativa WCAG de un color `0xRRGGBB`.
    static func luminancia(_ hex: UInt32) -> Double {
        func canal(_ valor: UInt32) -> Double {
            let c = Double(valor) / 255
            return c <= 0.03928 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * canal((hex >> 16) & 0xFF) + 0.7152 * canal((hex >> 8) & 0xFF) + 0.0722 * canal(hex & 0xFF)
    }

    /// Razón de contraste WCAG entre dos colores `0xRRGGBB` (1 a 21).
    static func contraste(_ a: UInt32, _ b: UInt32) -> Double {
        let la = luminancia(a)
        let lb = luminancia(b)
        return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)
    }
}

// MARK: Fondo con profundidad

/// Fondo de Inicio: el gris de superficie con dos halos muy suaves (verde de marca arriba a la derecha, cielo arriba a la
/// izquierda). Claro y oscuro. No lleva `ignoresSafeArea`: quien lo usa lo pone (`.background(NxFondoProfundo().ignoresSafeArea())`).
struct NxFondoProfundo: View {
    @Environment(\.colorScheme) private var esquema
    /// iPad: la pantalla va en una columna centrada y el shell pinta la luz a todo lo ancho. Las dos la miden desde el
    /// mismo punto, así no se nota la orilla de la columna.
    @Environment(\.nxAnchoDelFondo) private var anchoDelFondo

    var body: some View {
        GeometryReader { geo in
            let propio = max(geo.size.width, 1)
            let total = max(anchoDelFondo ?? propio, propio)
            let margen = (total - propio) / 2
            luz(derecha: (total - margen) / propio, izquierda: (-0.12 * min(total, 440) - margen) / propio)
        }
        .accessibilityHidden(true)
        .allowsHitTesting(false)
    }

    private func luz(derecha: CGFloat, izquierda: CGFloat) -> some View {
        let oscuro = esquema == .dark
        let marca = oscuro ? NxProfundidad.marcaOscuro : NxProfundidad.marcaClaro
        let cielo = oscuro ? NxProfundidad.cieloOscuro : NxProfundidad.cieloClaro
        let alfaMarca = oscuro ? NxProfundidad.alfaMarcaOscuro : NxProfundidad.alfaMarcaClaro
        let alfaCielo = oscuro ? NxProfundidad.alfaCieloOscuro : NxProfundidad.alfaCieloClaro
        return ZStack {
            NxColors.surface
            RadialGradient(
                colors: [NxColors.rgb(marca, alpha: alfaMarca), NxColors.rgb(marca, alpha: 0)],
                center: UnitPoint(x: derecha, y: -0.04),
                startRadius: 0,
                endRadius: 460
            )
            RadialGradient(
                colors: [NxColors.rgb(cielo, alpha: alfaCielo), NxColors.rgb(cielo, alpha: 0)],
                center: UnitPoint(x: izquierda, y: 0.02),
                startRadius: 0,
                endRadius: 340
            )
        }
    }
}

/// El fondo del pie fijo de una pantalla (su botón principal). En el iPhone y en un panel va de orilla a orilla con una línea arriba;
/// en iPad, con la pantalla en una columna centrada, es una tarjeta redondeada: una franja blanca se cortaría a media pantalla.
struct NxLosaInferior: View {
    @Environment(\.nxAnchoDelFondo) private var anchoDelFondo

    /// ¿La pantalla va en la columna centrada, con fondo a los lados? Una hoja es más angosta que la columna y no cuenta.
    static func enColumna(propio: CGFloat, total: CGFloat?) -> Bool {
        guard let total else { return false }
        return propio >= NxColumna.anchoContenido - 1 && total > propio + 1
    }

    var body: some View {
        GeometryReader { geo in
            if Self.enColumna(propio: geo.size.width, total: anchoDelFondo) {
                RoundedRectangle(cornerRadius: 20, style: .continuous)
                    .fill(NxColors.card)
                    .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(NxColors.border, lineWidth: 1))
            } else {
                NxColors.card
                    .overlay(alignment: .top) { Rectangle().fill(NxColors.border).frame(height: 1) }
                    .ignoresSafeArea(edges: .bottom)
            }
        }
        .accessibilityHidden(true)
    }
}

private struct NxAnchoDelFondoKey: EnvironmentKey { static let defaultValue: CGFloat? = nil }
private struct NxMarcoDelFondoKey: EnvironmentKey { static let defaultValue: NxMarcoDelFondo? = nil }

/// Dónde empieza y cuánto mide de alto la luz del fondo: en iPad va debajo de la barra de la app, no desde la orilla de la pantalla.
struct NxMarcoDelFondo: Equatable {
    let arriba: CGFloat
    let alto: CGFloat
}

extension EnvironmentValues {
    /// El ancho sobre el que se pinta la luz del fondo cuando la pantalla no llega a las orillas. Lo pone `CoreShellView`.
    var nxAnchoDelFondo: CGFloat? {
        get { self[NxAnchoDelFondoKey.self] }
        set { self[NxAnchoDelFondoKey.self] = newValue }
    }

    /// Con él, lo que va fijo arriba pinta exactamente el trozo de luz que le toca. Lo pone `CoreShellView`.
    var nxMarcoDelFondo: NxMarcoDelFondo? {
        get { self[NxMarcoDelFondoKey.self] }
        set { self[NxMarcoDelFondoKey.self] = newValue }
    }
}

// MARK: Vidrio discreto

/// El relleno de una superficie de vidrio: material nativo + velo de la tarjeta + filo de 1 pt. Sin sombra (SISTEMA-APPS:
/// «sombras fuera»; el filo es lo que despega la superficie del fondo).
struct NxVidrioFondo<Forma: InsettableShape>: View {
    let forma: Forma
    @Environment(\.colorScheme) private var esquema
    @Environment(\.accessibilityReduceTransparency) private var sinTransparencia

    var body: some View {
        let velo = esquema == .dark ? NxProfundidad.alfaVidrioOscuro : NxProfundidad.alfaVidrioClaro
        forma
            .fill(.ultraThinMaterial)
            .overlay(forma.fill(NxColors.card.opacity(sinTransparencia ? 1 : velo)))
            .overlay(forma.strokeBorder(NxColors.borderSubtle, lineWidth: 1))
            .nxSombraTarjeta()
    }
}

/// La sombra baja y larga de las tarjetas de la maqueta v4: despega la tarjeta blanca del fondo gris. En oscuro no hay
/// sombra que se vea: ahí la despega su filo.
private struct NxSombraTarjeta: ViewModifier {
    @Environment(\.colorScheme) private var esquema

    func body(content: Content) -> some View {
        content.shadow(
            color: esquema == .dark ? Color.clear : NxColors.rgb(0x0F172A, alpha: 0.07),
            radius: 12,
            x: 0,
            y: 6
        )
    }
}

extension View {
    /// Va sobre el FONDO de la tarjeta (nunca sobre su contenido: la letra también proyectaría).
    func nxSombraTarjeta() -> some View { modifier(NxSombraTarjeta()) }


    /// Superficie de vidrio discreta con el radio único de tarjeta (`NxRadius.l`). Solo Inicio (Fase 0).
    func nxVidrio(radio: CGFloat = NxRadius.l) -> some View {
        background {
            NxVidrioFondo(forma: RoundedRectangle(cornerRadius: radio, style: .continuous))
        }
    }

    /// Lo mismo en círculo (la campana de la cabecera).
    func nxVidrioCirculo() -> some View {
        background {
            NxVidrioFondo(forma: Circle())
        }
    }
}

// MARK: Botón principal de marca

/// Botón principal con degradado de marca: 50 pt (46 compacto), radio único `NxRadius.boton`, letra blanca 15 seminegrita
/// (≥ 4.5:1 en todo el degradado), filo claro arriba y un resplandor verde muy corto. Deshabilitado legible (relleno
/// `seleccion` y letra `fg2`, como `NxPrimaryButtonStyle`). Reemplaza al botón de tinta SOLO en Inicio.
struct NxMarcaButtonStyle: ButtonStyle {
    var fullWidth: Bool = true
    var compacto: Bool = false

    func makeBody(configuration: Configuration) -> some View {
        NxMarcaButtonBody(configuration: configuration, fullWidth: fullWidth, compacto: compacto)
    }
}

private struct NxMarcaButtonBody: View {
    let configuration: ButtonStyleConfiguration
    let fullWidth: Bool
    let compacto: Bool
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        let forma = RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous)
        configuration.label
            .font(NxV2Type.cuerpoFuerte)
            .foregroundStyle(isEnabled ? Color.white : NxColors.fg2)
            .padding(.horizontal, 20)
            .padding(.vertical, 8)
            .frame(
                maxWidth: fullWidth ? .infinity : nil,
                minHeight: compacto ? NxProfundidad.botonAltoCompacto : NxProfundidad.botonAlto
            )
            .background { relleno(forma) }
            .overlay {
                if isEnabled {
                    forma.strokeBorder(Color.white.opacity(0.16), lineWidth: 1)
                }
            }
            .shadow(
                color: isEnabled ? NxColors.rgb(NxProfundidad.botonAbajo, alpha: 0.26) : Color.clear,
                radius: 8,
                x: 0,
                y: 4
            )
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .opacity(configuration.isPressed ? 0.9 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
            .contentShape(forma)
    }

    @ViewBuilder
    private func relleno(_ forma: RoundedRectangle) -> some View {
        if isEnabled {
            forma.fill(
                LinearGradient(
                    colors: [
                        NxColors.rgb(NxProfundidad.botonArriba),
                        NxColors.rgb(NxProfundidad.botonMedio),
                        NxColors.rgb(NxProfundidad.botonAbajo),
                    ],
                    startPoint: .top,
                    endPoint: .bottom
                )
            )
        } else {
            forma.fill(NxColors.seleccion)
        }
    }
}

/// El botón completo (icono o spinner + texto), con la misma firma que `NxPrimaryButton`. Cargando NO es deshabilitado:
/// conserva el degradado con el spinner blanco y solo ignora toques.
struct NxBotonMarca: View {
    let title: String
    var systemImage: String?
    var loading: Bool
    var enabled: Bool
    var fullWidth: Bool
    var compacto: Bool
    let action: () -> Void

    init(
        _ title: String,
        systemImage: String? = nil,
        loading: Bool = false,
        enabled: Bool = true,
        fullWidth: Bool = true,
        compacto: Bool = false,
        action: @escaping () -> Void
    ) {
        self.title = title
        self.systemImage = systemImage
        self.loading = loading
        self.enabled = enabled
        self.fullWidth = fullWidth
        self.compacto = compacto
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            HStack(alignment: .center, spacing: 8) {
                if loading {
                    ProgressView()
                        .controlSize(.small)
                        .tint(Color.white)
                        .frame(width: 18, height: 18)
                } else if let systemImage {
                    Image(systemName: systemImage)
                        .font(.body.weight(.semibold))
                        .accessibilityHidden(true)
                }
                Text(title)
                    .lineLimit(2)
                    .minimumScaleFactor(0.85)
                    .multilineTextAlignment(.center)
            }
        }
        .buttonStyle(NxMarcaButtonStyle(fullWidth: fullWidth, compacto: compacto))
        .disabled(!enabled)
        .allowsHitTesting(!loading)
    }
}

// MARK: Cabecera con el logo

/// El logotipo real, de frente y sin deformar: el emblema de `LogoNexara` (el de la pantalla de acceso y del Inicio de
/// escritorio) recortado a 384 px (`LogoNexaraEmblema`; el arte completo mide 3544 px y trae «NEXARA» en blanco debajo, que a
/// 40 pt no se lee). Va en su baldosa marina (token oscuro), como en el acceso.
struct NxLogoMarca: View {
    var lado: CGFloat = 40

    var body: some View {
        Image("LogoNexaraEmblema")
            .resizable()
            .scaledToFit()
            .frame(width: lado * 0.9, height: lado * 0.9)
            .frame(width: lado, height: lado)
            .background(NxTokens.Dark.bg, in: RoundedRectangle(cornerRadius: lado * 0.26, style: .continuous))
            .accessibilityHidden(true)
    }
}

/// Cabecera de Inicio: logo, subtítulo (la fecha) y título (el saludo o «Mi día»), la campana ÚNICA de la app sobre un
/// círculo de vidrio y la cara de quien está en la app (abre «Mi perfil»). Los textos los pone quien la usa: aquí no se
/// decide ni se cambia nada de lo que dice. Con letra de accesibilidad el logo se retira para que el título tenga lugar.
struct NxCabeceraMarca: View {
    let titulo: String
    var subtitulo: String? = nil
    /// Quién está en la app: su cara va a la derecha de la campana, como en las demás pestañas y en Android.
    var persona: (nombre: String, url: String?)? = nil
    let onOpenNotifications: () -> Void
    var onAbrirPerfil: (() -> Void)? = nil
    /// En iPad la barra de arriba ya trae el logo, la campana y la foto: aquí queda solo el saludo.
    var soloSaludo: Bool = false

    @Environment(\.dynamicTypeSize) private var tamanoLetra

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            if !soloSaludo && !tamanoLetra.isAccessibilitySize {
                NxLogoMarca(lado: 40)
            }
            VStack(alignment: .leading, spacing: 2) {
                if let subtitulo {
                    Text(subtitulo)
                        .font(NxV2Type.nota)
                        // `fg2` y no `muted`: va directo sobre el halo de marca del fondo (muted baja de 4.5:1 ahí).
                        .foregroundStyle(NxColors.fg2)
                        .lineLimit(2)
                }
                Text(titulo)
                    .font(NxFont.titulo(28, relativeTo: .title))
                    .tracking(-0.4)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                    .accessibilityAddTraits(.isHeader)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if !soloSaludo {
                NxBellButton(action: onOpenNotifications)
                    .nxVidrioCirculo()
            }
            if !soloSaludo, let persona {
                Button {
                    NxHaptics.tick()
                    onAbrirPerfil?()
                } label: {
                    NxAvatar(nombre: persona.nombre, url: persona.url, size: 40, estilo: .persona)
                        .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
                .buttonStyle(NxPressableStyle())
                .disabled(onAbrirPerfil == nil)
                .accessibilityLabel("Tu perfil")
                .accessibilityIdentifier("inicio-perfil-avatar")
            }
        }
        .padding(.top, 16)
        .padding(.bottom, 4)
    }
}

// MARK: - Anillo con brillo (A1 «Obra»)

/// Las partes del anillo del día, en un sitio y sin dibujar nada (a la vista de las pruebas). Espejo de `NxAnilloMedidas`
/// de Android.
enum NxAnilloMedidas {
    /// El cielo del logotipo: el anillo interior (la evidencia), con su luz propia.
    static let cielo: UInt32 = 0x3AA9CC
    static let cieloClaro: UInt32 = 0x7CCBE3

    /// El grosor del anillo exterior, proporcional al tamaño: ~8,5 % del diámetro. El interior, más fino.
    static func grosorExterior(_ tamano: CGFloat) -> CGFloat { tamano * 0.085 }
    static func grosorInterior(_ tamano: CGFloat) -> CGFloat { tamano * 0.052 }

    /// «36 min» → («36», «min»); «2 h» → («2», «h»); «1 h 5 min» → («1:05», «h»). Lo que no encaja (la hora de una actividad
    /// programada, «—») se queda entero y sin unidad. La cifra va grande en el centro del anillo y la unidad pequeña debajo.
    static func partirTiempo(_ texto: String) -> (cifra: String, unidad: String) {
        let partes = texto.split(separator: " ").map(String.init)
        if partes.count == 4, partes[1] == "h", partes[3] == "min", let horas = Int(partes[0]), let minutos = Int(partes[2]) {
            return (String(format: "%d:%02d", horas, minutos), "h")
        }
        if partes.count == 2, Int(partes[0]) != nil, partes[1] == "min" || partes[1] == "h" {
            return (partes[0], partes[1])
        }
        return (texto, "")
    }
}

/// El anillo grande de la tarjeta «Ahora» (A1 «Obra», que Adam eligió el 20-12): dos trazos concéntricos con brillo. El exterior es
/// el tiempo corrido contra el plan (teal → verde de marca, ámbar si ya se pasó); el interior, más fino y del cielo del logotipo,
/// es la evidencia (pasos hechos de los que lleva la actividad). Al aparecer los trazos crecen desde cero en 0,8 s (nada con
/// «Reducir movimiento»). El brillo son tres pasadas del mismo trazo, más anchas y más tenues. Sin plan o sin evidencia el trazo
/// correspondiente no se dibuja: queda la pista. En el centro va `contenido` (la cifra del tiempo). Sin porcentaje: la cifra y el
/// plan ya lo dicen (Ola 2, 19-12). Quien lo usa pone la lectura de VoiceOver: el anillo se oculta a sí mismo.
struct NxAnilloBrillo<Contenido: View>: View {
    let avanceTiempo: Double?
    let avanceEvidencia: Double?
    var excedida: Bool
    var tamano: CGFloat
    let contenido: Contenido

    @State private var mostrado = false
    @Environment(\.accessibilityReduceMotion) private var reducir
    @Environment(\.colorScheme) private var esquema

    init(
        avanceTiempo: Double?,
        avanceEvidencia: Double?,
        excedida: Bool = false,
        tamano: CGFloat = 140,
        @ViewBuilder contenido: () -> Contenido
    ) {
        self.avanceTiempo = avanceTiempo
        self.avanceEvidencia = avanceEvidencia
        self.excedida = excedida
        self.tamano = tamano
        self.contenido = contenido()
    }

    /// Las tres pasadas del brillo: de la más ancha y tenue a la más cercana al trazo.
    private let brillos: [(ancho: CGFloat, alfa: Double)] = [(2.4, 0.08), (1.8, 0.12), (1.35, 0.20)]

    var body: some View {
        let gE = NxAnilloMedidas.grosorExterior(tamano)
        let gI = NxAnilloMedidas.grosorInterior(tamano)
        // Lugar para que el brillo (hasta 2,4 veces el grosor) no se corte en el borde del marco.
        let margen = gE * 1.2
        // Los círculos se miden por la línea central del trazo.
        let ladoE = tamano - 2 * margen - gE
        let ajuste = gE / 2 + gE * 0.55 + gI / 2
        let ladoI = ladoE - 2 * ajuste
        let finalTiempo = CGFloat(min(1, max(0, avanceTiempo ?? 0)))
        let finalEvidencia = CGFloat(min(1, max(0, avanceEvidencia ?? 0)))
        let pista = NxColors.borderStrong.opacity(esquema == .dark ? 0.30 : 0.26)
        ZStack {
            Circle().stroke(pista, lineWidth: gE).frame(width: ladoE, height: ladoE)
            Circle().stroke(pista, lineWidth: gI).frame(width: ladoI, height: ladoI)
            trazo(
                llegada: finalTiempo,
                ancho: gE,
                lado: ladoE,
                desde: excedida ? NxColors.warning : NxSpectrum.teal,
                hasta: excedida ? NxColors.warning : NxColors.brand
            )
            trazo(
                llegada: finalEvidencia,
                ancho: gI,
                lado: ladoI,
                desde: NxColors.rgb(NxAnilloMedidas.cieloClaro),
                hasta: NxColors.rgb(NxAnilloMedidas.cielo)
            )
            contenido
        }
        .frame(width: tamano, height: tamano)
        .onAppear {
            guard !reducir else { return }
            withAnimation(.easeOut(duration: 0.8)) { mostrado = true }
        }
        .accessibilityHidden(true)
    }

    private func trazo(llegada: CGFloat, ancho: CGFloat, lado: CGFloat, desde: Color, hasta: Color) -> some View {
        let progreso = (mostrado || reducir) ? llegada : 0
        let gradiente = AngularGradient(
            colors: [desde, hasta, hasta],
            center: .center,
            startAngle: .degrees(0),
            endAngle: .degrees(360 * Double(max(0.05, llegada)))
        )
        return ZStack {
            ForEach(0..<brillos.count, id: \.self) { i in
                Circle()
                    .trim(from: 0, to: progreso)
                    .stroke(gradiente, style: StrokeStyle(lineWidth: ancho * brillos[i].ancho, lineCap: .round))
                    .opacity(brillos[i].alfa)
            }
            Circle()
                .trim(from: 0, to: progreso)
                .stroke(gradiente, style: StrokeStyle(lineWidth: ancho, lineCap: .round))
        }
        .rotationEffect(.degrees(-90))
        .frame(width: lado, height: lado)
    }
}
