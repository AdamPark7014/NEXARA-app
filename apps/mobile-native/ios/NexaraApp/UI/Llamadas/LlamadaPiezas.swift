import SwiftUI
import LiveKit

// Las piezas de las pantallas de llamada (16-12-2026; aparte desde el 24-12-2026): las comparten la llamada del equipo
// (`LlamadaPantalla`), sus detalles (`LlamadaDetalles`) y la del cliente en su portal (`LlamadaClientePantalla`).

enum LlamadaTono {
    static let tinta = Color(rgb: 0x07090C)
    static let escena = Color(rgb: 0x06090D)
    static let tarjeta = Color(rgb: 0x10141A)
    static let cuadro = Color(rgb: 0x121923)
    static let avatar = Color(rgb: 0x1D2734)
    static let linea = Color.white.opacity(0.08)
    static let linea2 = Color.white.opacity(0.15)
    static let vidrio = Color.white.opacity(0.10)
    static let texto = Color(rgb: 0xEEF2F7)
    static let tenue = Color(rgb: 0xA3ACBA)
    static let tenue2 = Color(rgb: 0x8D97A8)
    static let habla = Color(rgb: 0x2FAE92)
    static let hablaTexto = Color(rgb: 0x5FD3B6)
    static let ocupado = Color(rgb: 0xF2C14E)
    static let coral = Color(rgb: 0xE0694A)
    static let accion = Color(rgb: 0x17806A)
    static let claro = Color(rgb: 0xEEF2F7)
    static let claroTexto = Color(rgb: 0x07090C)
}

extension Color {
    init(rgb: UInt32) {
        self.init(red: Double((rgb >> 16) & 0xFF) / 255, green: Double((rgb >> 8) & 0xFF) / 255, blue: Double(rgb & 0xFF) / 255)
    }
}

/// Tinta con la retícula tenue de la plataforma.
struct LlamadaFondo: View {
    var body: some View {
        LlamadaTono.tinta
            .overlay(
                Canvas { ctx, size in
                    var p = Path()
                    for x in stride(from: 0, through: size.width, by: 64) {
                        p.move(to: CGPoint(x: x, y: 0))
                        p.addLine(to: CGPoint(x: x, y: size.height))
                    }
                    for y in stride(from: 0, through: size.height, by: 64) {
                        p.move(to: CGPoint(x: 0, y: y))
                        p.addLine(to: CGPoint(x: size.width, y: y))
                    }
                    ctx.stroke(p, with: .color(.white.opacity(0.022)), lineWidth: 1)
                }
            )
            .ignoresSafeArea()
            .accessibilityHidden(true)
    }
}

/// Texto chico en mayúsculas monoespaciadas, como en la web.
struct LlamadaEtiqueta: View {
    let texto: String
    var color: Color = LlamadaTono.tenue2

    var body: some View {
        Text(texto.uppercased())
            .font(.system(size: 10.5, weight: .medium, design: .monospaced))
            .tracking(1.5)
            .foregroundStyle(color)
            .lineLimit(1)
    }
}

/// Las iniciales; la foto, si la tiene, se pinta encima en cuanto llega.
struct LlamadaAvatar: View {
    let nombre: String
    let tam: CGFloat
    var foto: String?

    var body: some View {
        Text(LlamadaTextos.iniciales(nombre))
            .font(NxFont.fijo(size: tam * 0.33, weight: .semibold))
            .foregroundStyle(Color(rgb: 0xE8EDF3))
            .frame(width: tam, height: tam)
            .background(LlamadaTono.avatar, in: Circle())
            .overlay {
                if let foto, !foto.isEmpty { NxAvatarFoto(url: foto).frame(width: tam, height: tam).clipShape(Circle()) }
            }
            .overlay(Circle().stroke(Color.white.opacity(0.10), lineWidth: 1))
            .accessibilityHidden(true)
    }
}

/// Tres barritas junto al nombre: verdes y altas cuando esa persona habla.
struct LlamadaBarras: View {
    let habla: Bool
    private let alturas: [CGFloat] = [6, 11, 8]

    var body: some View {
        HStack(alignment: .bottom, spacing: 2) {
            ForEach(0..<3, id: \.self) { i in
                Capsule()
                    .fill(habla ? LlamadaTono.habla : LlamadaTono.tenue2)
                    .frame(width: 3, height: habla ? alturas[i] : 4)
            }
        }
        .frame(height: 12, alignment: .bottom)
        .animation(.easeOut(duration: 0.15), value: habla)
        .accessibilityHidden(true)
    }
}

/// Botón de texto en cápsula: «Admitir» (claro), «Rechazar» y las opciones del asistente (vidrio).
struct LlamadaPastilla: View {
    let texto: String
    var clara = false
    var ancha = false
    var habilitada = true
    let accion: () -> Void

    var body: some View {
        Button(action: accion) {
            Text(texto)
                .font(NxFont.fijo(size: 14.5, weight: .medium))
                .foregroundStyle(clara ? LlamadaTono.claroTexto : LlamadaTono.texto)
                .lineLimit(1)
                .minimumScaleFactor(0.85)
                .padding(.horizontal, 16)
                .frame(maxWidth: ancha ? .infinity : nil, minHeight: 44)
                .background(clara ? LlamadaTono.claro : LlamadaTono.vidrio, in: Capsule())
                .contentShape(Capsule())
        }
        .buttonStyle(LlamadaPresion())
        .disabled(!habilitada)
        .opacity(habilitada ? 1 : 0.5)
    }
}

struct LlamadaPresion: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.94 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

/// Un botón de la barra. Encendido = claro con el ícono oscuro (como la web); colgar y contestar llevan su color.
struct LlamadaBoton: View {
    let icono: String
    let etiqueta: String
    var activo = false
    var tinte: Color?
    var tam: CGFloat = 52
    var ancho: CGFloat?
    var conEtiqueta = true
    var habilitado = true
    let accion: () -> Void

    var body: some View {
        VStack(spacing: 6) {
            Button(action: accion) {
                Image(systemName: icono)
                    .font(.system(size: tam * 0.36, weight: .semibold))
                    .foregroundStyle(tinte != nil ? Color.white : (activo ? LlamadaTono.claroTexto : LlamadaTono.texto))
                    .frame(width: ancho ?? tam, height: tam)
                    .background(tinte ?? (activo ? LlamadaTono.claro : LlamadaTono.vidrio), in: Capsule())
                    .opacity(habilitado ? 1 : 0.4)
            }
            .buttonStyle(LlamadaPresion())
            .disabled(!habilitado)
            .accessibilityLabel(etiqueta)
            if conEtiqueta {
                Text(etiqueta)
                    .font(NxFont.fijo(size: 11))
                    .foregroundStyle(LlamadaTono.tenue)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .accessibilityHidden(true)
            }
        }
    }
}

// MARK: - Mosaico

/// Los cuadros llenan el escenario: de pie, dos personas una sobre otra y luego de dos en dos; acostado, en una fila.
/// Una fila con menos cuadros queda centrada con el mismo ancho (`LlamadaTextos.filasMosaico`).
struct LlamadaMosaico: View {
    let cuadros: [CuadroLlamada]
    let acostado: Bool

    var body: some View {
        GeometryReader { geo in
            let ancho = geo.size.width, alto = geo.size.height
            let filas = LlamadaTextos.filasMosaico(cuadros.count, acostado: acostado || ancho > alto * 1.25)
            let columnas = CGFloat(filas.max() ?? 1)
            let hueco: CGFloat = 8
            let w = max(0, (ancho - hueco * (columnas - 1)) / columnas)
            let h = max(0, (alto - hueco * CGFloat(max(filas.count - 1, 0))) / CGFloat(max(filas.count, 1)))
            VStack(spacing: hueco) {
                ForEach(Array(filas.enumerated()), id: \.offset) { i, enFila in
                    let inicio = filas.prefix(i).reduce(0, +)
                    HStack(spacing: hueco) {
                        ForEach(cuadros[inicio..<min(inicio + enFila, cuadros.count)]) { c in
                            LlamadaCuadro(c: c).frame(width: w, height: h)
                        }
                    }
                }
            }
            .frame(width: ancho, height: alto)
        }
    }
}

struct LlamadaCuadro: View {
    let c: CuadroLlamada

    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .bottomLeading) {
                RoundedRectangle(cornerRadius: 16, style: .continuous).fill(LlamadaTono.cuadro)
                if let track = c.video {
                    SwiftUIVideoView(track, layoutMode: .fill, mirrorMode: c.local ? .mirror : .off)
                        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                } else {
                    LlamadaAvatar(nombre: c.nombre, tam: min(112, max(44, min(g.size.width, g.size.height) * 0.34)), foto: c.foto)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
                HStack(spacing: 7) {
                    LlamadaBarras(habla: c.hablando)
                    Text(c.local ? "Tú" : c.nombre)
                        .font(NxFont.fijo(size: 12.5, weight: .semibold))
                        .foregroundStyle(LlamadaTono.texto)
                        .lineLimit(1)
                }
                .padding(.horizontal, 9)
                .padding(.vertical, 5)
                .background(Color(rgb: 0x04070B).opacity(0.72), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                .padding(8)
            }
        }
        .overlay(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .stroke(c.hablando ? LlamadaTono.habla : Color.white.opacity(0.10), lineWidth: c.hablando ? 2 : 1)
        )
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(c.hablando ? "\(c.local ? "Tú" : c.nombre), hablando" : (c.local ? "Tú" : c.nombre))
    }
}
