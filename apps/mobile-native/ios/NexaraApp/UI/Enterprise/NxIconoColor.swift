import SwiftUI
import UIKit

/// Íconos rellenos a color de la maqueta aprobada «Tres vertientes, un menú de cuadros» (12-12-2026), los mismos
/// dibujos que la web (`components/ui/IconoColor.tsx`) y Android (`NxIconoColor.kt`): formas sólidas de dos o tres
/// colores sobre un cuadro blanco, en una rejilla de 32 × 32. Decorativos: el nombre va escrito al lado.
enum NxIconoColor {
    private static let teal = Color(red: 0x2B / 255, green: 0xB3 / 255, blue: 0xA0 / 255)
    private static let azul = Color(red: 0x3B / 255, green: 0x7D / 255, blue: 0xD8 / 255)
    private static let azulCl = Color(red: 0x9C / 255, green: 0xC2 / 255, blue: 0xF0 / 255)
    private static let morado = Color(red: 0x7C / 255, green: 0x62 / 255, blue: 0xC9 / 255)
    private static let moradoCl = Color(red: 0xC6 / 255, green: 0xB8 / 255, blue: 0xEE / 255)
    private static let naranja = Color(red: 0xF0 / 255, green: 0x8A / 255, blue: 0x3C / 255)
    private static let amarillo = Color(red: 0xF5 / 255, green: 0xB9 / 255, blue: 0x42 / 255)
    private static let rosa = Color(red: 0xC9 / 255, green: 0x50 / 255, blue: 0x7A / 255)
    private static let cafe = Color(red: 0xA0 / 255, green: 0x61 / 255, blue: 0x2F / 255)
    private static let tinta = Color(red: 0x2C / 255, green: 0x34 / 255, blue: 0x42 / 255)
    private static let rojo = Color(red: 0xD9 / 255, green: 0x48 / 255, blue: 0x3B / 255)
    private static let gris = Color(red: 0x6B / 255, green: 0x76 / 255, blue: 0x86 / 255)
    private static let tealCl = Color(red: 0xBF / 255, green: 0xE9 / 255, blue: 0xE1 / 255)
    private static let tealOsc = Color(red: 0x14 / 255, green: 0x80 / 255, blue: 0x6F / 255)
    private static let verde = Color(red: 0x3F / 255, green: 0xAE / 255, blue: 0x6B / 255)
    private static let verdeCl = Color(red: 0xBF / 255, green: 0xE6 / 255, blue: 0xCC / 255)

    /// Dibujo por clave: `rawValue` de `CoreExtraModule` o de la vertiente.
    private static let deClave: [String: String] = [
        "erp-proyectos": "barras", "proyectos": "barras", "kpis-equipo": "desempeno",
        "erp-cotizaciones": "cotizaciones", "erp-documentos": "documentos", "erp-ventas": "ventas",
        "erp-servicios": "servicios", "servicios": "servicios", "erp-operativo": "operativo", "operativo": "operativo",
        "comercial": "comercial", "erp-almacen": "almacen", "erp-herramientas": "herramientas",
        "erp-vehiculos": "vehiculo", "reuniones": "reuniones", "erp-gastos": "tarjeta", "invoicing": "factura", "erp-control": "control", "viatics": "maleta",
        "erp-pagos-empleados": "pagos", "erp-aprobaciones": "aprobaciones", "supervision": "supervision", "users": "usuarios",
        // Pestañas de la barra de abajo (21-12): el mismo estilo de color que los módulos.
        "tab-inicio": "inicio", "tab-actividades": "actividades", "tab-chat": "chat",
        "tab-asistencia": "asistencia", "tab-modulos": "modulos",
        // Los nombres sin prefijo que también acepta Android (`NxIconoColor.DE_CLAVE`).
        "viaticos": "maleta", "gastos": "tarjeta", "vehiculos": "vehiculo", "facturas": "factura",
        "pagos-empleados": "pagos",
    ]

    /// Los dibujos por su nombre (filas de lista de la maqueta 21-12: «actividades», «desempeno», «pagos»…).
    static let nombres: Set<String> = [
        "barras", "actividades", "asistencia", "desempeno", "cotizaciones", "documentos", "planos", "maleta", "inicio",
        "modulos", "tarjeta", "pagos", "factura", "vehiculo", "herramientas", "reuniones", "ventas", "usuarios",
        "incidencias", "almacen", "aprobaciones", "comida", "chat", "servicios", "operativo", "comercial", "control", "supervision", "salida",
    ]

    static func tiene(_ clave: String?) -> Bool { clave.map { dibujo($0) != nil } ?? false }
    /// Una clave sin dibujo deja la fila sin icono y sin su hueco: toda clave nueva va en `NxIconoColorTests`.
    static func dibujo(_ clave: String) -> String? { deClave[clave] ?? (nombres.contains(clave) ? clave : nil) }

    static func pintar(_ nombre: String, en ctx: inout GraphicsContext, tam: CGSize) {
        let u = min(tam.width, tam.height) / 32
        func r(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ c: Color, _ radio: CGFloat = 0, _ a: Double = 1) {
            ctx.fill(Path(roundedRect: CGRect(x: x * u, y: y * u, width: w * u, height: h * u), cornerRadius: radio * u), with: .color(c.opacity(a)))
        }
        func c(_ x: CGFloat, _ y: CGFloat, _ rad: CGFloat, _ col: Color, _ a: Double = 1) {
            ctx.fill(Path(ellipseIn: CGRect(x: (x - rad) * u, y: (y - rad) * u, width: rad * 2 * u, height: rad * 2 * u)), with: .color(col.opacity(a)))
        }
        func camino(_ pts: [(CGFloat, CGFloat)], cerrar: Bool) -> Path {
            var p = Path()
            p.move(to: CGPoint(x: pts[0].0 * u, y: pts[0].1 * u))
            for q in pts.dropFirst() { p.addLine(to: CGPoint(x: q.0 * u, y: q.1 * u)) }
            if cerrar { p.closeSubpath() }
            return p
        }
        func p(_ col: Color, _ pts: [(CGFloat, CGFloat)]) { ctx.fill(camino(pts, cerrar: true), with: .color(col)) }
        func l(_ col: Color, _ ancho: CGFloat, _ pts: [(CGFloat, CGFloat)]) {
            ctx.stroke(camino(pts, cerrar: false), with: .color(col), style: StrokeStyle(lineWidth: ancho * u, lineCap: .round, lineJoin: .round))
        }
        func girar(_ grados: Double, _ cuerpo: () -> Void) {
            let guardado = ctx
            ctx.translateBy(x: 16 * u, y: 16 * u)
            ctx.rotate(by: .degrees(grados))
            ctx.translateBy(x: -16 * u, y: -16 * u)
            cuerpo()
            ctx = guardado
        }
        switch nombre {
        case "barras":
            r(4, 15, 6.5, 13, amarillo, 2); r(12.75, 9, 6.5, 19, azul, 2); r(21.5, 4, 6.5, 24, naranja, 2)
        case "actividades":
            r(5, 5, 22, 24, tealCl, 4); r(11, 2.5, 10, 5.5, teal, 2); c(10.5, 13, 2, teal); r(14, 11.9, 9, 2.2, tealOsc, 1.1); c(10.5, 18.5, 2, teal); r(14, 17.4, 9, 2.2, tealOsc, 1.1); c(10.5, 24, 2, naranja); r(14, 22.9, 6, 2.2, tealOsc, 1.1)
        case "asistencia":
            r(5, 4, 22, 25, azul, 4); r(12.5, 2, 7, 4.5, tinta, 2); c(16, 12.5, 4, .white); r(10, 18.5, 12, 5, .white, 2.5); c(24, 24, 6, verde); l(.white, 2.2, [(21.2, 24.2), (23.3, 26.2), (26.8, 22.4)])
        case "desempeno":
            l(naranja, 2.4, [(8.5, 7.5), (5.5, 7.5), (5.5, 10.5), (6.5, 13.5), (10.5, 15.5)]); l(naranja, 2.4, [(23.5, 7.5), (26.5, 7.5), (26.5, 10.5), (25.5, 13.5), (21.5, 15.5)]); r(8.5, 4, 15, 9, amarillo, 1.5); c(16, 13, 7.5, amarillo); r(14.5, 19, 3, 5, naranja, 0); r(9.5, 23.5, 13, 4.5, cafe, 2)
        case "cotizaciones":
            r(5, 3, 16, 21, azulCl, 3); r(10, 8, 17, 21, azul, 3); r(13.5, 13, 10, 2.2, .white, 1.1); r(13.5, 17.5, 10, 2.2, .white, 1.1, 0.8); r(13.5, 22, 6, 2.2, amarillo, 1.1)
        case "documentos":
            r(3, 5.5, 11, 6, naranja, 2); r(3, 8, 26, 19, naranja, 3); r(7, 10, 18, 8, .white, 1.5); r(3, 13, 26, 15, amarillo, 3)
        case "planos":
            r(4, 24, 12, 3.5, gris, 1.75); r(8.5, 15, 3, 10, gris, 1.5); r(4, 7, 20, 10, azul, 3.5); r(23, 8.5, 5, 7, tinta, 2); c(9, 12, 1.8, rojo)
        case "maleta":
            r(11.5, 3.5, 9, 8, tinta, 3); r(14, 6, 4, 4, .white, 1); r(3, 9, 26, 19, azul, 4); r(8.5, 9, 3, 19, azulCl, 0); r(20.5, 9, 3, 19, azulCl, 0); r(3, 16, 26, 2.4, tinta, 0, 0.25)
        case "inicio":
            r(6, 13, 20, 16, tealCl, 3); p(teal, [(16, 3), (29.5, 14.5), (2.5, 14.5)]); r(13, 19, 6, 10, tealOsc, 2)
        case "modulos":
            r(3, 3, 12, 12, azul, 3.5); r(17, 3, 12, 12, naranja, 6); r(3, 17, 12, 12, amarillo, 3.5); r(17, 17, 12, 12, teal, 3.5)
        case "tarjeta":
            r(5, 5, 20, 9, tealCl, 2.5); r(3, 9, 26, 19, teal, 4); r(19, 15, 10, 7, tealOsc, 3); c(23, 18.5, 1.5, .white)
        case "pagos":
            r(6, 5, 23, 15, verdeCl, 3); r(3, 11, 23, 15, verde, 3); c(14.5, 18.5, 3.6, .white); c(7, 15, 1.3, .white, 0.7); c(22, 22, 1.3, .white, 0.7)
        case "comida":
            c(18, 16, 11, naranja); c(18, 16, 7, .white); c(18, 16, 4, amarillo); r(3, 4, 1.6, 8, tinta, 0.8); r(5.6, 4, 1.6, 8, tinta, 0.8); r(3, 10, 4.2, 3, tinta, 1.2); r(4.2, 11, 1.8, 17, tinta, 0.9)
        case "factura":
            p(rosa, [(7, 3), (25, 3), (25, 28), (22, 26), (19, 28), (16, 26), (13, 28), (10, 26), (7, 28)]); r(11, 8.5, 10, 2.2, .white, 1.1); r(11, 13.5, 10, 2.2, .white, 1.1, 0.8); r(11, 18.5, 6, 2.2, amarillo, 1.1)
        case "vehiculo":
            p(azulCl, [(7, 14), (10, 8), (20, 8), (23, 14)]); r(3, 13, 26, 10, naranja, 3); r(3, 16, 4, 2.5, amarillo, 1); c(9.5, 23.5, 3.4, tinta); c(9.5, 23.5, 1.3, gris); c(22.5, 23.5, 3.4, tinta); c(22.5, 23.5, 1.3, gris)
        case "herramientas":
            girar(-45) { r(15, 4, 2, 14, gris, 1); r(13, 17, 6, 12, naranja, 3) }; girar(45) { r(14.5, 10, 3, 19, azul, 1.5); c(16, 8, 5.5, azul); r(14.2, 1.5, 3.6, 6, .white, 1) }
        case "reuniones":
            r(4, 6, 24, 22, moradoCl, 5); r(4, 6, 24, 7.5, morado, 3.5); r(9, 3, 2.8, 6, tinta, 1.4); r(20.2, 3, 2.8, 6, tinta, 1.4); r(9, 17, 5, 4.5, .white, 1.2); r(17, 17, 5, 4.5, naranja, 1.2)
        case "ventas":
            c(14, 18, 11, rojo); c(14, 18, 7.5, .white); c(14, 18, 4, rojo); l(azul, 2.6, [(14, 18), (26, 6)]); l(azul, 2.6, [(22.5, 4.5), (27, 5), (27.5, 9.5)])
        case "usuarios":
            c(21.5, 9.5, 4.5, azulCl); r(14, 16, 15, 11, azulCl, 5.5); c(12, 11, 5, tinta); r(3, 18, 18, 10, teal, 5)
        case "incidencias":
            p(rojo, [(16, 2.5), (27.5, 6.5), (27.5, 14.5), (25.5, 20.5), (21, 25.5), (16, 29), (11, 25.5), (6.5, 20.5), (4.5, 14.5), (4.5, 6.5)]); p(naranja, [(16, 2.5), (27.5, 6.5), (27.5, 14.5), (25.5, 20.5), (21, 25.5), (16, 29)]); r(14.5, 9, 3, 10, .white, 1.5); c(16, 22.5, 1.9, .white)
        case "almacen":
            p(amarillo, [(16, 3), (28, 9), (16, 15), (4, 9)]); p(naranja, [(4, 9), (16, 15), (16, 29), (4, 23)]); p(cafe, [(16, 15), (28, 9), (28, 23), (16, 29)])
        case "aprobaciones":
            c(16, 16, 12, teal); l(.white, 3, [(10.5, 16.5), (14.3, 20.3), (21.8, 12.3)])
        // El plan y el cierre del día: el sol sobre la hoja palomeada. Con el dibujo de Actividades eran dos módulos iguales.
        case "supervision":
            c(16, 13, 6.5, amarillo); l(naranja, 2.2, [(16, 2.8), (16, 4)]); l(naranja, 2.2, [(7.2, 6), (8.2, 7)]); l(naranja, 2.2, [(24.8, 6), (23.8, 7)])
            r(4, 15, 24, 13.5, azul, 3.5); r(8, 18.8, 8.5, 2.2, .white, 1.1); r(8, 23, 6, 2.2, .white, 1.1)
            l(.white, 2.2, [(18.8, 21.8), (20.8, 23.8), (24.4, 19.6)])
        // La puerta con flecha: «Salida» llevaba el alfiler de «Compartiendo tu ubicación».
        case "salida":
            r(5, 4, 14, 24, azul, 3); r(8, 7, 8, 18, azulCl, 1.5); c(14, 16.5, 1.3, azul)
            l(naranja, 2.8, [(17, 16), (27.5, 16)]); l(naranja, 2.8, [(23.5, 11.5), (28, 16), (23.5, 20.5)])
        case "chat":
            r(5, 3, 22, 18, azul, 4); p(azul, [(9, 19), (15, 19), (9, 26)]); c(11, 12, 1.8, .white); c(16, 12, 1.8, .white); c(21, 12, 1.8, .white)
        case "servicios":
            l(morado, 3, [(6, 18), (6, 15), (6.6, 11.58), (8.34, 8.57), (11, 6.34), (14.26, 5.15), (17.74, 5.15), (21, 6.34), (23.66, 8.57), (25.4, 11.58), (26, 15), (26, 18)]); r(3.5, 15, 6.5, 10, morado, 3); r(22, 15, 6.5, 10, morado, 3); l(teal, 2.2, [(25, 25), (25, 26), (24.1, 28.1), (22, 29), (19, 29)]); c(18, 29, 2, teal)
        case "operativo":
            c(5.5, 26, 2.2, teal); c(10.5, 27, 1.5, teal); c(15, 26, 1.5, teal); c(20, 15, 8, naranja); p(naranja, [(13, 18.5), (27, 18.5), (20, 29)]); c(20, 15, 3.2, .white)
        case "control":
            r(3, 4, 26, 24, tinta, 4.5); r(8, 10, 16, 2.4, gris, 1.2); c(13, 11.2, 3.2, teal); r(8, 19.6, 16, 2.4, gris, 1.2); c(20, 20.8, 3.2, amarillo)
        case "comercial":
            l(azul, 3, [(3, 5), (7, 5), (10, 19), (25, 19), (28, 9), (9, 9)]); p(azulCl, [(10.5, 9), (27, 9), (24.6, 17), (12.2, 17)]); c(12, 25, 2.6, naranja); c(23, 25, 2.6, naranja)
        default:
            break
        }
    }
}

/// El dibujo solo, de `lado` puntos.
extension NxIconoColor {
    @MainActor private static var cachePestanas: [String: UIImage] = [:]

    /// El dibujo como imagen de 26 pt para la barra de abajo nativa (`tabItem` solo acepta imágenes). Va con
    /// `.alwaysOriginal` para que la barra no lo pinte de un solo color.
    @MainActor
    static func imagenDePestana(_ clave: String) -> UIImage? {
        if let guardada = cachePestanas[clave] { return guardada }
        guard tiene(clave) else { return nil }
        let renderer = ImageRenderer(content: NxIconoColorDibujo(clave: clave, lado: 26))
        renderer.scale = UIScreen.main.scale
        guard let imagen = renderer.uiImage?.withRenderingMode(.alwaysOriginal) else { return nil }
        cachePestanas[clave] = imagen
        return imagen
    }
}

struct NxIconoColorDibujo: View {
    let clave: String
    var lado: CGFloat = 32

    var body: some View {
        if let nombre = NxIconoColor.dibujo(clave) {
            Canvas { ctx, tam in NxIconoColor.pintar(nombre, en: &ctx, tam: tam) }
                .frame(width: lado, height: lado)
                .accessibilityHidden(true)
        }
    }
}

/// El dibujo sobre su cuadro blanco con sombra suave, como los módulos de la maqueta.
struct NxIconoColorCuadro: View {
    let clave: String
    var lado: CGFloat = 52

    var body: some View {
        NxIconoColorDibujo(clave: clave, lado: lado * 0.68)
            .frame(width: lado, height: lado)
            .background(NxColors.card, in: RoundedRectangle(cornerRadius: lado * 0.3, style: .continuous))
            .shadow(color: Color.black.opacity(0.10), radius: 8, x: 0, y: 4)
            .accessibilityHidden(true)
    }
}
