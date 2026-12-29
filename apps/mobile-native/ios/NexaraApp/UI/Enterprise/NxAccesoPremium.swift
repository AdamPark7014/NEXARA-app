import SwiftUI
import UIKit

// MARK: - Pantallas de acceso premium (20-12-2026)
//
// Maqueta `pantallas-premium/login.html` (dirección A «Jornada», la que Adam eligió): el panel de marca del inicio de sesión,
// el glifo de Face ID con sus anillos, «Activa Face ID» y el desbloqueo al volver. Se apoyan en `NxInicioPremium.swift` (fondo
// con halos, vidrio y botón de marca) y en el emblema recortado `LogoNexaraEmblema` (384 px; el arte completo mide 3544 px).
// Espejo de `NxAccesoPremium.kt` de Android. Todo lo dibujable va aquí; las pantallas solo lo componen.

/// Las medidas y colores del acceso en un sitio. El panel de marca es siempre marino, en claro y en oscuro.
enum NxAcceso {
    static let panelArriba: UInt32 = 0x10304A
    static let panelMedio: UInt32 = 0x0C1D31
    static let panelAbajo: UInt32 = 0x0A1422
    /// Letra de apoyo sobre el panel marino: ≥ 4.5:1 sobre todo el degradado y sobre las luces donde va el lema.
    static let apoyoPanel: UInt32 = 0xB5C7DA
    static let tealPanel: UInt32 = 0x2BD0AC
    static let cieloPanel: UInt32 = 0x5CC4E6

    /// Alto del panel SIN la barra de estado: en la maqueta mide 322 con 54 de barra del iPhone.
    static let altoPanel: CGFloat = 268
    /// Panel con el teléfono acostado: solo la marca en una fila.
    static let altoPanelCorto: CGFloat = 120
    /// Cuánto se mete la hoja del formulario sobre el panel y su radio.
    static let solapeHoja: CGFloat = 70
    static let radioHoja: CGFloat = 34
    /// Pantalla corta (acostado): debajo de este alto el panel va reducido.
    static let altoCorto: CGFloat = 500

    /// Los dos colores del glifo y de la barra de pasos: del verde de marca al cielo del logotipo (más claros en oscuro).
    static func g1(oscuro: Bool) -> UInt32 { oscuro ? 0x2BD0AC : 0x168570 }
    static func g2(oscuro: Bool) -> UInt32 { oscuro ? 0x5CC4E6 : 0x3AA9CC }

    /// El tamaño del glifo según el alto disponible: se achica en teléfonos bajos para no obligar a desplazar.
    static func tamanoGlifo(alto: CGFloat, base: CGFloat) -> CGFloat {
        if alto < NxAcceso.altoCorto { return base * 0.46 }
        if alto < 640 { return base * 0.70 }
        if alto < 740 { return base * 0.85 }
        return base
    }
}

// MARK: Baldosa del logo

/// El logo real, de frente y sin deformar: el emblema recortado en una baldosa (22 % de radio, filo claro). `marino`: sólida
/// marina (el desbloqueo, sobre el fondo de la app); sin él, vidrio claro sobre el panel marino del login.
struct NxBaldosaLogo: View {
    var lado: CGFloat = 64
    var marino: Bool = false

    var body: some View {
        let forma = RoundedRectangle(cornerRadius: lado * 0.22, style: .continuous)
        Image("LogoNexaraEmblema")
            .resizable()
            .scaledToFit()
            .frame(width: lado * 0.78, height: lado * 0.78)
            .frame(width: lado, height: lado)
            .background(relleno(forma))
            .overlay(forma.strokeBorder(Color.white.opacity(marino ? 0.14 : 0.22), lineWidth: 1))
            .accessibilityHidden(true)
    }

    @ViewBuilder
    private func relleno(_ forma: RoundedRectangle) -> some View {
        if marino {
            forma.fill(
                LinearGradient(
                    colors: [NxColors.rgb(NxAcceso.panelArriba), NxColors.rgb(NxAcceso.panelAbajo)],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
            )
        } else {
            forma.fill(
                LinearGradient(
                    colors: [Color.white.opacity(0.16), Color.white.opacity(0.05)],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
            )
        }
    }
}

// MARK: Panel de marca

/// El panel de marca de arriba del login: marino con luz verde y cielo, retícula de puntos que se desvanece y los anillos de la
/// dirección A como textura; la baldosa del logo, «NEXARA» con letra abierta y el lema. Mide `altoPanel` más la barra de estado
/// (`insetSuperior`). Acostado (`corto`), solo la marca en una fila. Es un fondo: no se lee con VoiceOver (la marca ya la dice
/// el título de la pantalla).
struct NxPanelMarca: View {
    var insetSuperior: CGFloat
    var corto: Bool = false
    /// Pantalla ancha: el panel va de orilla a orilla y la marca se alinea con la columna del formulario.
    var margen: CGFloat = 0

    var body: some View {
        let alto = (corto ? NxAcceso.altoPanelCorto : NxAcceso.altoPanel) + insetSuperior
        ZStack(alignment: .topLeading) {
            Canvas { contexto, tamano in
                pintar(contexto: &contexto, tamano: tamano)
            }
            if corto {
                HStack(spacing: 14) {
                    NxBaldosaLogo(lado: 44)
                    Text("NEXARA")
                        .font(NxFont.titulo(26, relativeTo: .title))
                        .tracking(5)
                        .foregroundStyle(Color.white)
                }
                .padding(.leading, 30 + margen)
                .padding(.top, insetSuperior + 16)
            } else {
                VStack(alignment: .leading, spacing: 0) {
                    NxBaldosaLogo(lado: 64)
                    Text("NEXARA")
                        .font(NxFont.titulo(32, relativeTo: .title))
                        .tracking(6.4)
                        .foregroundStyle(Color.white)
                        .padding(.top, 16)
                    Text("Tu operación, en tiempo real")
                        .font(NxFont.fijo(size: 16, weight: .regular))
                        .foregroundStyle(NxColors.rgb(NxAcceso.apoyoPanel))
                        .padding(.top, 10)
                }
                .padding(.leading, 30 + margen)
                .padding(.top, insetSuperior + 24)
            }
        }
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .frame(height: alto)
        .clipped()
        .accessibilityHidden(true)
    }

    private func pintar(contexto: inout GraphicsContext, tamano: CGSize) {
        let w = tamano.width
        let h = tamano.height
        let lleno = CGRect(origin: .zero, size: tamano)
        // El degradado de 160° de la maqueta: de arriba a la izquierda a abajo a la derecha, con el centro en el 56 %.
        contexto.fill(
            Path(lleno),
            with: .linearGradient(
                Gradient(stops: [
                    .init(color: NxColors.rgb(NxAcceso.panelArriba), location: 0),
                    .init(color: NxColors.rgb(NxAcceso.panelMedio), location: 0.56),
                    .init(color: NxColors.rgb(NxAcceso.panelAbajo), location: 1),
                ]),
                startPoint: CGPoint(x: w * 0.30, y: 0),
                endPoint: CGPoint(x: w * 0.70, y: h)
            )
        )
        // Luz verde desde la esquina de arriba a la derecha y luz de cielo desde abajo a la izquierda (mismo tono, alfa 0 al final).
        contexto.fill(
            Path(lleno),
            with: .radialGradient(
                Gradient(colors: [NxColors.rgb(NxAcceso.tealPanel, alpha: 0.30), NxColors.rgb(NxAcceso.tealPanel, alpha: 0)]),
                center: CGPoint(x: w, y: 0),
                startRadius: 0,
                endRadius: w * 0.78
            )
        )
        contexto.fill(
            Path(lleno),
            with: .radialGradient(
                Gradient(colors: [NxColors.rgb(NxAcceso.cieloPanel, alpha: 0.20), NxColors.rgb(NxAcceso.cieloPanel, alpha: 0)]),
                center: CGPoint(x: 0, y: h),
                startRadius: 0,
                endRadius: w * 0.62
            )
        )
        // Retícula de puntos cada 16 pt, que se desvanece en diagonal (visible arriba a la izquierda, nada pasado el 65 %).
        let paso: CGFloat = 16
        let radio: CGFloat = 0.6
        var y = paso / 2
        while y < h {
            var x = paso / 2
            while x < w {
                let t = (x / w * 0.45 + y / h * 0.55) / 0.65
                let alfa = 0.22 * Double(max(0, min(1, 1 - t)))
                if alfa > 0.005 {
                    let punto = Path(ellipseIn: CGRect(x: x - radio, y: y - radio, width: radio * 2, height: radio * 2))
                    contexto.fill(punto, with: .color(Color.white.opacity(alfa)))
                }
                x += paso
            }
            y += paso
        }
        if corto { return }
        // Anillos finos de la dirección A como textura: dos filos, una pista gruesa y el arco con cabo redondo.
        let centro = CGPoint(x: w - 68, y: 86)
        let pincel = GraphicsContext.Shading.linearGradient(
            Gradient(colors: [NxColors.rgb(NxAcceso.tealPanel), NxColors.rgb(NxAcceso.cieloPanel)]),
            startPoint: CGPoint(x: centro.x - 132, y: centro.y - 132),
            endPoint: CGPoint(x: centro.x + 132, y: centro.y + 132)
        )
        func circulo(_ r: CGFloat) -> Path {
            Path(ellipseIn: CGRect(x: centro.x - r, y: centro.y - r, width: r * 2, height: r * 2))
        }
        var tenue = contexto
        tenue.opacity = 0.16
        tenue.stroke(circulo(132), with: pincel, lineWidth: 1)
        tenue.opacity = 0.22
        tenue.stroke(circulo(98), with: pincel, lineWidth: 1)
        tenue.opacity = 0.10
        tenue.stroke(circulo(64), with: pincel, lineWidth: 10)
        var arco = Path()
        arco.addArc(center: centro, radius: 64, startAngle: .degrees(-100), endAngle: .degrees(70), clockwise: false)
        var fuerte = contexto
        fuerte.opacity = 0.5
        fuerte.stroke(arco, with: pincel, style: StrokeStyle(lineWidth: 10, lineCap: .round))
    }
}

// MARK: Glifo de Face ID

/// El glifo grande de «Activa Face ID» y del desbloqueo: una baldosa de vidrio con el símbolo del método (el que dibuja el
/// sistema), tres anillos (dos filos y un arco con cabo redondo en degradado) y un resplandor verde detrás. Con `escaneo` el
/// arco da más vuelta y una línea de luz cruza el símbolo (el desbloqueo). Estático: sin animación que distraiga. El tamaño base
/// es 260 pt (el de la maqueta); todo escala con `tamano`. Decorativo: el botón de al lado ya dice qué hacer.
struct NxGlifoBiometrico: View {
    let simbolo: String
    var tamano: CGFloat = 260
    var escaneo: Bool = false

    @Environment(\.colorScheme) private var esquema

    var body: some View {
        let oscuro = esquema == .dark
        let k = tamano / 260
        let g1 = NxColors.rgb(NxAcceso.g1(oscuro: oscuro))
        let g2 = NxColors.rgb(NxAcceso.g2(oscuro: oscuro))
        let baldosa = 132 * k
        let forma = RoundedRectangle(cornerRadius: 40 * k, style: .continuous)
        ZStack {
            Canvas { contexto, area in
                let centro = CGPoint(x: area.width / 2, y: area.height / 2)
                let e = area.width / 260
                let resplandor = Path(ellipseIn: CGRect(x: centro.x - 160 * e, y: centro.y - 160 * e, width: 320 * e, height: 320 * e))
                contexto.fill(
                    resplandor,
                    with: .radialGradient(
                        Gradient(colors: [NxColors.rgb(0x1FB89A, alpha: 0.30), NxColors.rgb(0x1FB89A, alpha: 0)]),
                        center: centro,
                        startRadius: 0,
                        endRadius: 160 * e
                    )
                )
                let pincel = GraphicsContext.Shading.linearGradient(
                    Gradient(colors: [g1, g2]),
                    startPoint: .zero,
                    endPoint: CGPoint(x: area.width, y: area.height)
                )
                func circulo(_ r: CGFloat) -> Path {
                    Path(ellipseIn: CGRect(x: centro.x - r, y: centro.y - r, width: r * 2, height: r * 2))
                }
                var filo = contexto
                filo.opacity = 0.28
                filo.stroke(circulo(126 * e), with: pincel, lineWidth: max(1, e))
                filo.opacity = 0.40
                filo.stroke(circulo(104 * e), with: pincel, lineWidth: max(1, e))
                // 150/378 del perímetro de la maqueta (con escaneo, 330/528) = 102° (225°) desde −100°.
                var arco = Path()
                arco.addArc(
                    center: centro,
                    radius: 84 * e,
                    startAngle: .degrees(-100),
                    endAngle: .degrees(-100 + (escaneo ? 225 : 102)),
                    clockwise: false
                )
                var trazo = contexto
                trazo.opacity = 0.85
                trazo.stroke(arco, with: pincel, style: StrokeStyle(lineWidth: 7 * e, lineCap: .round))
            }
            .frame(width: tamano, height: tamano)

            ZStack {
                Image(systemName: simbolo)
                    .font(.system(size: 82 * k, weight: .regular))
                    .foregroundStyle(NxColors.brandText)
                if escaneo {
                    Capsule()
                        .fill(LinearGradient(colors: [g1.opacity(0), g1, g2, g2.opacity(0)], startPoint: .leading, endPoint: .trailing))
                        .frame(width: baldosa - 28 * k, height: 3)
                        .offset(y: baldosa * 0.04)
                }
            }
            .frame(width: baldosa, height: baldosa)
            .background {
                NxVidrioFondo(forma: forma)
            }
        }
        .frame(width: tamano, height: tamano)
        .accessibilityHidden(true)
    }
}

// MARK: Enlaces de pantalla completa

/// El texto-botón de una línea que va bajo el botón principal («Ahora no», «Cerrar sesión»): ≥ 52 pt de alto, 17 seminegrita.
struct NxEnlaceAcceso: View {
    let texto: String
    var color: Color = NxColors.fg2
    var enabled: Bool = true
    var identificador: String? = nil
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(texto)
                .font(NxV2Type.cuerpoFuerte)
                .foregroundStyle(color)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .frame(maxWidth: .infinity, minHeight: 52)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
        .accessibilityIdentifier(identificador ?? "")
    }
}

/// El secundario del desbloqueo («Usar código del teléfono»): relleno suave de tinta con filo, 52 pt.
struct NxSecundarioAcceso: View {
    let texto: String
    var enabled: Bool = true
    var identificador: String? = nil
    let action: () -> Void

    var body: some View {
        let forma = RoundedRectangle(cornerRadius: 17, style: .continuous)
        Button(action: action) {
            Text(texto)
                .font(NxV2Type.cuerpoFuerte)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .frame(maxWidth: .infinity, minHeight: 52)
                .background(NxColors.fg.opacity(0.055), in: forma)
                .overlay(forma.strokeBorder(NxColors.fg.opacity(0.08), lineWidth: 1))
                .contentShape(forma)
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
        .accessibilityIdentifier(identificador ?? "")
    }
}

// MARK: Barra de estado y paso

/// «Paso 2 de 2»: las dos barras llenas (el primer paso fue entrar) y el texto.
struct NxPasosAcceso: View {
    @Environment(\.colorScheme) private var esquema

    var body: some View {
        let oscuro = esquema == .dark
        let relleno = LinearGradient(
            colors: [NxColors.rgb(NxAcceso.g1(oscuro: oscuro)), NxColors.rgb(NxAcceso.g2(oscuro: oscuro))],
            startPoint: .leading,
            endPoint: .trailing
        )
        VStack(spacing: 8) {
            HStack(spacing: 6) {
                ForEach(0..<2, id: \.self) { _ in
                    Capsule().fill(relleno).frame(width: 28, height: 5)
                }
            }
            .accessibilityHidden(true)
            Text("Paso 2 de 2")
                .font(NxV2Type.notaFuerte)
                .foregroundStyle(NxColors.fg2)
        }
    }
}
