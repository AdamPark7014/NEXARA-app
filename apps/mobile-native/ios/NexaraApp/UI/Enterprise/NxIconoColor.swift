import SwiftUI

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

    /// Dibujo por clave: `rawValue` de `CoreExtraModule` o de la vertiente.
    private static let deClave: [String: String] = [
        "erp-proyectos": "barras", "proyectos": "barras", "kpis-equipo": "desempeno",
        "erp-cotizaciones": "cotizaciones", "erp-documentos": "documentos", "erp-ventas": "ventas",
        "erp-servicios": "servicios", "servicios": "servicios", "erp-operativo": "operativo", "operativo": "operativo",
        "comercial": "comercial", "erp-almacen": "almacen", "erp-herramientas": "herramientas",
        "erp-vehiculos": "vehiculo", "reuniones": "reuniones", "erp-gastos": "tarjeta", "viatics": "tarjeta",
        "erp-pagos-empleados": "tarjeta", "erp-aprobaciones": "aprobaciones", "users": "usuarios",
    ]

    static func tiene(_ clave: String?) -> Bool { clave.map { deClave[$0] != nil } ?? false }
    static func dibujo(_ clave: String) -> String? { deClave[clave] }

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
        switch nombre {
        case "barras":
            r(5, 15, 6, 12, amarillo, 2); r(13, 9, 6, 18, azul, 2); r(21, 4, 6, 23, amarillo, 2, 0.85); r(21, 4, 6, 10, naranja, 2)
        case "desempeno":
            c(16, 16, 12, teal, 0.35); c(16, 16, 7.5, teal); c(16, 16, 3.5, morado)
        case "cotizaciones", "documentos":
            r(6, 4, 15, 19, nombre == "documentos" ? naranja : azulCl, 3); r(11, 9, 15, 19, azul, 3)
            r(14.5, 15, 8, 2.2, .white, 1.1); r(14.5, 20, 6, 2.2, .white, 1.1)
        case "tarjeta":
            r(3, 7, 26, 18, rosa, 4); r(3, 11, 26, 4, teal); r(7, 19, 8, 2.5, .white, 1.25, 0.85)
        case "vehiculo":
            p(cafe, [(8, 13), (10.5, 8), (21.5, 8), (24, 13)]); r(3, 13, 26, 9, naranja, 3); c(9.5, 23, 3.2, tinta); c(22.5, 23, 3.2, tinta)
        case "herramientas":
            var a = ctx
            a.translateBy(x: 16 * u, y: 16 * u); a.rotate(by: .degrees(45)); a.translateBy(x: -16 * u, y: -16 * u)
            a.fill(Path(roundedRect: CGRect(x: 14 * u, y: 2 * u, width: 4.5 * u, height: 28 * u), cornerRadius: 2.25 * u), with: .color(azul))
            var b = ctx
            b.translateBy(x: 16 * u, y: 16 * u); b.rotate(by: .degrees(-45)); b.translateBy(x: -16 * u, y: -16 * u)
            b.fill(Path(roundedRect: CGRect(x: 14 * u, y: 2 * u, width: 4.5 * u, height: 28 * u), cornerRadius: 2.25 * u), with: .color(naranja))
        case "reuniones":
            r(4, 6, 24, 21, moradoCl, 5); r(4, 6, 24, 7, morado, 3.5); r(9, 17, 5, 4.5, .white, 1.2); r(17, 17, 5, 4.5, .white, 1.2)
        case "ventas":
            p(azul, [(4, 6), (28, 6), (19, 17), (19, 25), (13, 28), (13, 17)]); p(amarillo, [(4, 6), (28, 6), (24.4, 10.4), (7.6, 10.4)])
        case "usuarios":
            c(16, 10, 5.5, tinta); p(teal, [(5, 26), (7, 20), (12, 16.5), (20, 16.5), (25, 20), (27, 26)])
        case "almacen":
            p(cafe, [(16, 3), (28, 9), (28, 23), (16, 29), (4, 23), (4, 9)])
            l(amarillo, 2.4, [(4, 9), (16, 15), (28, 9)]); l(amarillo, 2.4, [(16, 15), (16, 29)])
        case "aprobaciones":
            c(16, 16, 12, teal); l(.white, 3, [(10.5, 16.5), (14.3, 20.3), (21.8, 12.3)])
        case "servicios":
            r(12, 3, 8, 26, morado, 2.5); r(3, 12, 26, 8, teal, 2.5, 0.9)
        case "operativo":
            c(8, 8, 3.5, azul); l(cafe, 4.5, [(6, 17), (13, 24), (27, 7)])
        case "comercial":
            l(azul, 3, [(3, 5), (7, 5), (10, 19), (25, 19), (28, 9), (9, 9)])
            p(azulCl, [(10.5, 9), (27, 9), (24.6, 17), (12.2, 17)]); c(12, 25, 2.6, naranja); c(23, 25, 2.6, naranja)
        default:
            break
        }
    }
}

/// El dibujo solo, de `lado` puntos.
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
        NxIconoColorDibujo(clave: clave, lado: lado * 0.58)
            .frame(width: lado, height: lado)
            .background(NxColors.card, in: RoundedRectangle(cornerRadius: lado * 0.3, style: .continuous))
            .shadow(color: Color.black.opacity(0.10), radius: 8, x: 0, y: 4)
            .accessibilityHidden(true)
    }
}
