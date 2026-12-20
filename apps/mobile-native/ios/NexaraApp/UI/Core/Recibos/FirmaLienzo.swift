import SwiftUI
import UIKit

// Firma con el dedo (docs/RECIBOS-NOMINA.md): un lienzo, sus trazos y el PNG que se manda al servidor.
//
// El PNG sale de los mismos trazos que se ven (no de una captura de pantalla): tinta oscura sobre fondo transparente, a
// 1200 px de ancho —el API pide un PNG de 1 MB como máximo y no vacío—. El lienzo siempre se ve como papel blanco,
// también en tema oscuro: la tinta es oscura y así se firma igual que en el PDF.

enum FirmaRender {
    /// Ancho del PNG que se manda; el alto sale de la proporción del lienzo (nunca menos de 200 px).
    static let anchoDeSalida: CGFloat = 1200
    /// Grosor de la línea, en puntos del lienzo.
    static let grosor: CGFloat = 3
    /// Tinta mínima, en puntos del lienzo, para dar por buena una firma (una raya de dedo cuenta; un toque suelto no).
    static let tintaMinima: CGFloat = 40

    static let colorDeTinta = UIColor(red: 0.043, green: 0.071, blue: 0.125, alpha: 1)

    /// Largo total de todos los trazos.
    static func tinta(_ trazos: [[CGPoint]]) -> CGFloat {
        var total: CGFloat = 0
        for trazo in trazos {
            guard trazo.count > 1 else { continue }
            for i in 1..<trazo.count {
                total += hypot(trazo[i].x - trazo[i - 1].x, trazo[i].y - trazo[i - 1].y)
            }
        }
        return total
    }

    /// Hay firma si se trazó lo bastante: un lienzo vacío o un toque no se firman.
    static func hayFirma(_ trazos: [[CGPoint]]) -> Bool {
        tinta(trazos) >= tintaMinima
    }

    /// El trazo como curva suave (punto medio entre cada par de puntos).
    static func camino(_ puntos: [CGPoint]) -> Path {
        var camino = Path()
        guard let primero = puntos.first else { return camino }
        camino.move(to: primero)
        if puntos.count == 1 {
            camino.addLine(to: CGPoint(x: primero.x + 0.1, y: primero.y))
            return camino
        }
        for i in 1..<puntos.count {
            let a = puntos[i - 1]
            let b = puntos[i]
            let medio = CGPoint(x: (a.x + b.x) / 2, y: (a.y + b.y) / 2)
            camino.addQuadCurve(to: medio, control: a)
        }
        if let ultimo = puntos.last { camino.addLine(to: ultimo) }
        return camino
    }

    /// El PNG de la firma, o `nil` si no hay lienzo o trazos.
    static func png(trazos: [[CGPoint]], lienzo: CGSize) -> Data? {
        guard lienzo.width > 10, lienzo.height > 10, hayFirma(trazos) else { return nil }
        let k = anchoDeSalida / lienzo.width
        let alto = max((lienzo.height * k).rounded(), CGFloat(RecibosNominaRules.firmaAlto))
        let formato = UIGraphicsImageRendererFormat()
        formato.scale = 1
        formato.opaque = false
        let renderer = UIGraphicsImageRenderer(size: CGSize(width: anchoDeSalida, height: alto), format: formato)
        let imagen = renderer.image { contexto in
            let cg = contexto.cgContext
            cg.setStrokeColor(colorDeTinta.cgColor)
            cg.setLineWidth(grosor * k)
            cg.setLineCap(.round)
            cg.setLineJoin(.round)
            for trazo in trazos {
                let escalado = trazo.map { CGPoint(x: $0.x * k, y: $0.y * k) }
                cg.addPath(camino(escalado).cgPath)
                cg.strokePath()
            }
        }
        return imagen.pngData()
    }
}

/// El papel donde se firma. Quien lo usa guarda los trazos y el tamaño del lienzo para generar el PNG.
struct FirmaLienzo: View {
    @Binding var trazos: [[CGPoint]]
    @Binding var tamano: CGSize
    var habilitado: Bool = true

    /// El trazo que el dedo está haciendo ahora.
    @State private var actual: [CGPoint] = []

    var body: some View {
        let vistos = actual.isEmpty ? trazos : trazos + [actual]
        ZStack {
            Color.white
            Canvas { contexto, _ in
                for trazo in vistos {
                    contexto.stroke(
                        FirmaRender.camino(trazo),
                        with: .color(Color(uiColor: FirmaRender.colorDeTinta)),
                        style: StrokeStyle(lineWidth: FirmaRender.grosor, lineCap: .round, lineJoin: .round)
                    )
                }
            }
            if vistos.isEmpty {
                Text("Firma aquí con el dedo")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(Color(uiColor: .systemGray))
                    .allowsHitTesting(false)
            }
            // Una línea de firma, como en el papel.
            VStack {
                Spacer()
                Rectangle()
                    .fill(Color(uiColor: .systemGray3))
                    .frame(height: 1)
                    .padding(.horizontal, 20)
                    .padding(.bottom, 28)
            }
            .allowsHitTesting(false)
        }
        .background {
            GeometryReader { geo in
                Color.clear
                    .onAppear { tamano = geo.size }
                    .onChange(of: geo.size) { _, nuevo in tamano = nuevo }
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                .strokeBorder(NxColors.borderStrong, lineWidth: 1)
        )
        .contentShape(Rectangle())
        .gesture(
            DragGesture(minimumDistance: 0, coordinateSpace: .local)
                .onChanged { valor in
                    guard habilitado else { return }
                    actual.append(valor.location)
                }
                .onEnded { valor in
                    guard habilitado else { return }
                    actual.append(valor.location)
                    trazos.append(actual)
                    actual = []
                }
        )
        .accessibilityElement()
        .accessibilityLabel("Lienzo para firmar con el dedo")
        .accessibilityHint("Traza tu firma con el dedo. Con VoiceOver activo, toca dos veces y mantén para dibujar.")
        .accessibilityAddTraits(.allowsDirectInteraction)
    }
}
