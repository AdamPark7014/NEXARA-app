import SwiftUI

// La presencia del Asistente NEXARA: una esfera oscura con el emblema, que respira. Es la misma de la web
// (`apps/web/components/asistente/Presencia.tsx`) y de Android (`ui/chat/PresenciaAsistente.kt`): mismos colores del
// logotipo, mismos tiempos (`PresenciaRitmo`) y los mismos cuatro estados. Va igual sobre tema claro y oscuro porque
// la esfera trae su propio fondo.

/// - `estado`: cómo está el asistente. En reposo respira, atento se acerca, pensando una luz le da la vuelta y al
///   hablar suelta dos ondas.
/// - `talla`: lado del orbe. El halo se sale un poco de esa caja, como en la web: déjale aire alrededor.
/// - `quieta`: sin movimiento (listas largas). También queda quieta si el teléfono pide reducir el movimiento.
struct PresenciaAsistente: View {
    var estado: ChatEstadoPresencia = .reposo
    var talla: CGFloat = 40
    var quieta: Bool = false

    @Environment(\.accessibilityReduceMotion) private var reducirMovimiento
    @State private var inicio = Date()
    @State private var inicioDelEstado = Date()

    /// El halo y las ondas se salen de la caja del orbe: el lienzo mide el doble para no recortarlos. No estorba al
    /// tacto (no recibe toques) ni al acomodo (la caja que cuenta es `talla`).
    private static let margen: CGFloat = 2

    var body: some View {
        // En la demostración queda quieta: una animación continua impide que las pruebas de interfaz vean la app en
        // reposo (lo mismo que hace el esqueleto de carga).
        let anima = !quieta && !reducirMovimiento && !DemoMode.isActive
        Group {
            if anima {
                TimelineView(.animation) { linea in
                    lienzo(
                        t: linea.date.timeIntervalSince(inicio),
                        tEstado: max(0, linea.date.timeIntervalSince(inicioDelEstado)),
                        anima: true
                    )
                }
            } else {
                lienzo(t: 0, tEstado: 0, anima: false)
            }
        }
        .frame(width: talla * Self.margen, height: talla * Self.margen)
        .frame(width: talla, height: talla)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
        .onChange(of: estado) { _, _ in inicioDelEstado = Date() }
    }

    private func lienzo(t: Double, tEstado: Double, anima: Bool) -> some View {
        let como = self.estado
        let radio = talla / 2
        return Canvas { ctx, lado in
            PresenciaDibujo.dibujar(ctx, lado: lado, radio: radio, estado: como, t: t, tEstado: tEstado, anima: anima)
        }
    }
}

/// Lo que se pinta en cada cuadro. Todo va en coordenadas del lienzo: nada depende de transformar el contexto.
private enum PresenciaDibujo {
    /// La rueda de color del borde y del halo: los cinco colores del logotipo, cerrada en el primero.
    static let rueda = Gradient(colors: [
        PresenciaDibujo.color(0x6EC6D9),
        PresenciaDibujo.color(0x2FBF9F),
        PresenciaDibujo.color(0xFBC223),
        PresenciaDibujo.color(0xF0704A),
        PresenciaDibujo.color(0xC56AB6),
        PresenciaDibujo.color(0x6EC6D9),
    ])
    static let esfera = PresenciaDibujo.color(0x0A1220)
    static let nucleo = Gradient(colors: [
        PresenciaDibujo.color(0x22344E),
        PresenciaDibujo.color(0x101B2C),
        PresenciaDibujo.color(0x0A1220),
    ])
    static let brillo = Gradient(colors: [Color.white.opacity(0.3), Color.white.opacity(0)])
    static let onda = PresenciaDibujo.color(0x6EC6D9)
    static let luz = Color.white.opacity(0.9)

    /// La web arranca la rueda en 200° contados desde arriba; el lienzo cuenta desde la derecha.
    static let giroBase = 110.0
    /// Parte de la esfera que ocupa el núcleo (el resto es el borde de color) y ancho del emblema, como en la web.
    static let nucleoRadio: CGFloat = 0.82
    static let emblemaAncho: CGFloat = 0.57

    /// Una pieza del emblema lista para pintarse, en unidades del emblema.
    struct PiezaLista {
        let trazo: Path
        let color: Color
        let degradado: Int
    }

    static let piezas: [PiezaLista] = EmblemaNexara.piezas.map { pieza in
        var trazo = Path()
        for puntos in EmblemaNexara.poligonos(pieza.d) {
            trazo.addLines(puntos)
            trazo.closeSubpath()
        }
        return PiezaLista(trazo: trazo, color: PresenciaDibujo.color(pieza.color), degradado: pieza.degradado)
    }

    static let degradados: [Gradient] = EmblemaNexara.degradados.map { degradado in
        Gradient(colors: degradado.colores.map { PresenciaDibujo.color($0) })
    }

    static func color(_ rgb: UInt32) -> Color {
        Color(
            red: Double((rgb >> 16) & 0xFF) / 255,
            green: Double((rgb >> 8) & 0xFF) / 255,
            blue: Double(rgb & 0xFF) / 255
        )
    }

    private static func circulo(_ centro: CGPoint, _ radio: CGFloat) -> Path {
        Path(ellipseIn: CGRect(x: centro.x - radio, y: centro.y - radio, width: radio * 2, height: radio * 2))
    }

    static func dibujar(
        _ ctx: GraphicsContext,
        lado: CGSize,
        radio: CGFloat,
        estado: ChatEstadoPresencia,
        t: Double,
        tEstado: Double,
        anima: Bool
    ) {
        let c = CGPoint(x: lado.width / 2, y: lado.height / 2)
        let respiro = anima ? PresenciaRitmo.respiro(estado, t: t) : 0
        let esferaRadio = radio * CGFloat(PresenciaRitmo.escalaEsfera(respiro: respiro))

        // Halo: la rueda de color asomando difusa detrás de la esfera, más abierta y más encendida cuando inhala.
        let haloRadio = radio * CGFloat(PresenciaRitmo.escalaHalo(respiro: respiro))
        var halo = ctx
        halo.opacity = PresenciaRitmo.opacidadHalo(respiro: respiro)
        halo.addFilter(.blur(radius: radio * 0.2))
        halo.fill(
            circulo(c, haloRadio * 1.04),
            with: .conicGradient(rueda, center: c, angle: .degrees(giroBase))
        )

        // Esfera y borde: dos ruedas de color que giran en sentidos contrarios.
        ctx.fill(circulo(c, esferaRadio), with: .color(esfera))
        let giro = anima ? PresenciaRitmo.giroBorde(t: t) : 0
        let giroContrario = anima ? PresenciaRitmo.giroBordeContrario(t: t) : 0
        var borde = ctx
        borde.opacity = 0.92
        borde.fill(
            circulo(c, esferaRadio),
            with: .conicGradient(rueda, center: c, angle: .degrees(giroBase + giro))
        )
        borde.opacity = 0.4
        borde.fill(
            circulo(c, esferaRadio),
            with: .conicGradient(rueda, center: c, angle: .degrees(giroBase + 140 + giroContrario))
        )

        // Núcleo oscuro con su brillo de cristal arriba a la izquierda. Primero el color liso: el degradado va encima.
        let nucleoPath = circulo(c, esferaRadio * nucleoRadio)
        ctx.fill(nucleoPath, with: .color(esfera))
        ctx.fill(
            nucleoPath,
            with: .radialGradient(
                nucleo,
                center: CGPoint(x: c.x, y: c.y - esferaRadio * 0.3),
                startRadius: 0,
                endRadius: esferaRadio * 1.1
            )
        )
        ctx.fill(
            nucleoPath,
            with: .radialGradient(
                brillo,
                center: CGPoint(x: c.x - esferaRadio * 0.4, y: c.y - esferaRadio * 0.6),
                startRadius: 0,
                endRadius: esferaRadio * 0.72
            )
        )

        // Emblema, centrado; late según el estado.
        let latido = PresenciaRitmo.escalaEmblema(estado, tEstado: anima ? tEstado : 0)
        let escala = esferaRadio * 2 * emblemaAncho / EmblemaNexara.ancho * CGFloat(latido)
        let colocar = CGAffineTransform(
            translationX: c.x - EmblemaNexara.ancho * escala / 2,
            y: c.y - EmblemaNexara.alto * escala / 2
        ).scaledBy(x: escala, y: escala)
        for pieza in piezas {
            let trazo = pieza.trazo.applying(colocar)
            if pieza.degradado >= 0, pieza.degradado < degradados.count {
                let puntos = EmblemaNexara.degradados[pieza.degradado]
                ctx.fill(
                    trazo,
                    with: .linearGradient(
                        degradados[pieza.degradado],
                        startPoint: CGPoint(x: puntos.x1, y: puntos.y1).applying(colocar),
                        endPoint: CGPoint(x: puntos.x2, y: puntos.y2).applying(colocar)
                    )
                )
            } else {
                ctx.fill(trazo, with: .color(pieza.color))
            }
        }

        guard anima else { return }

        // Pensando: una luz blanca le da la vuelta por dentro del borde.
        if estado == .pensando {
            let r = esferaRadio * 0.86
            let desde = PresenciaRitmo.giroLuz(tEstado: tEstado) - 90
            let pasos = 12
            var arco = Path()
            for paso in 0...pasos {
                let grados = desde + 64.0 * Double(paso) / Double(pasos)
                let radianes = grados * Double.pi / 180
                let punto = CGPoint(x: c.x + r * CGFloat(cos(radianes)), y: c.y + r * CGFloat(sin(radianes)))
                if paso == 0 { arco.move(to: punto) } else { arco.addLine(to: punto) }
            }
            ctx.stroke(
                arco,
                with: .color(luz),
                style: StrokeStyle(lineWidth: esferaRadio * 0.07, lineCap: .round, lineJoin: .round)
            )
        }

        // Hablando: dos ondas que se abren y se apagan.
        if let abierta = PresenciaRitmo.onda(estado, tEstado: tEstado) {
            var capa = ctx
            capa.opacity = abierta.opacidad
            capa.stroke(
                circulo(c, esferaRadio * CGFloat(abierta.escala)),
                with: .color(onda),
                lineWidth: esferaRadio * 0.06
            )
        }
    }
}
