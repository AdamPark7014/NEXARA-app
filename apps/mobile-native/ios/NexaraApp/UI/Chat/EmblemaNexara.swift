import CoreGraphics
import Foundation

/// Emblema de NEXARA en vectores: las 13 piezas del logotipo, de atrás hacia adelante, y sus tres degradados naranja.
/// Es el mismo arte de la web (`apps/web/components/sitio/emblema-datos.ts`, calcado de `logo_nexara.png`) y de
/// Android (`ui/chat/EmblemaNexara.kt`); una unidad son 10 px del original. No editar a mano: se regenera desde ese
/// archivo. Lo dibuja `PresenciaAsistente`.
enum EmblemaNexara {
    static let ancho: CGFloat = 203.3
    static let alto: CGFloat = 225.8

    /// Degradado lineal en unidades del emblema: de (x1, y1) a (x2, y2), tres colores `0xRRGGBB`.
    struct Degradado {
        let x1: CGFloat
        let y1: CGFloat
        let x2: CGFloat
        let y2: CGFloat
        let colores: [UInt32]
    }

    /// Una pieza: su trazo (`M x y L x y … Z`, solo rectas), su color `0xRRGGBB` y su degradado (-1 = color liso).
    struct Pieza {
        let d: String
        let color: UInt32
        let degradado: Int
    }

    static let degradados: [Degradado] = [
        Degradado(x1: 100.6, y1: 53.2, x2: 55.2, y2: 137.1, colores: [0xF8BD24, 0xEC8A37, 0xE1503C]),
        Degradado(x1: 199.8, y1: 140.3, x2: 66.8, y2: 217.2, colores: [0xE2523C, 0xEC8B37, 0xF7BC24]),
        Degradado(x1: 197.7, y1: 162.4, x2: 92.6, y2: 224.3, colores: [0xE2563C, 0xF19D34, 0xFBC223]),
    ]

    static let piezas: [Pieza] = [
        Pieza(d: "M80 11.9L75.9 14.7L98.3 30.2L49.6 58.6L49.6 148.9L32.1 114.3L30.9 81.2L19.6 74.4L19.6 51.8L14.9 54.8L13.8 120.2L4.9 134.6L4.8 135.2L21.8 146.6L50.8 164.6L84.3 184.5L93 188.7L89.8 190.4L85.4 191.6L81.1 191.7L76.8 190.9L67.9 187.5L59.9 183.4L50.5 177.9L15.4 155.6L8.1 150.1L4.5 146.1L2.2 142.1L1 138.1L0.4 131.5L0.4 145.1L5.2 152.7L9.4 156.8L18.7 163.7L42.9 178.7L59.1 188.1L64.9 191.1L70.9 193.7L75.8 195.3L80.6 196.2L76.7 198.9L73.9 200.1L72.9 207.7L192.3 139.5L196.8 134.9L200.2 129.3L202.2 123.4L203 117.8L198.5 114.9L189 135.2L181.7 139.2L181.6 54.7L176.4 49.2L177.6 53.6L177.6 66.1L176.8 69.8L175.4 72.7L173.7 74.9L165.7 81.2L165.6 111.5L148.1 144.8L148 55.1L114.3 34.9Z", color: 0x1D2228, degradado: -1),
        Pieza(d: "M201.2 138.6L200.1 142.1L198.3 145.4L195 149.2L192.1 151.4L93.9 208.7L76.4 215.6L76.3 216L78.2 218.5L79.8 220L80.7 220.4L88.4 218.3L96.2 214.8L107.8 208.6L190.3 160.8L194.3 157.4L199.5 149.5Z", color: 0x0D1114, degradado: -1),
        Pieza(d: "M14.8 55L0.4 90L0.4 131.6L1.1 139.3L3.1 144.3L6.3 148.6L8.9 151.1L12.8 154.1L50.3 178L62.9 185.2L71.8 189.4L76.6 191L80.1 191.7L85.6 191.7L89.2 190.8L92.8 189.2L93.2 188.8L93.1 188.4L88.7 186.6L84.5 184.4L38.9 157.1L17.5 143.6L4.9 135L13.9 120.4L15 60Z", color: 0x571519, degradado: -1),
        Pieza(d: "M0.4 145L0 150.2L0.8 154.6L2.6 159L5.5 163.4L9.7 167.9L13.7 171.3L29.7 182.3L42.3 189.9L53.2 195.9L59.1 198.8L63 200.2L67 201L70.3 201L72.8 200.6L76.2 199.4L80.9 196.2L73 194.3L62.1 189.5L47.6 181.3L18.9 163.6L14.5 160.6L6.8 154.2L5 152.1L1.4 146.1Z", color: 0x5C1818, degradado: -1),
        Pieza(d: "M102 40.8L53.8 122.3L54 149.6L102.2 67Z", color: 0xEC8934, degradado: 0),
        Pieza(d: "M181.5 51.2L181.6 139.3L189.1 135.3L198.7 114.9L199.7 111.8L200.2 108.7L200.2 96.4L199.1 91.8L182 51.8Z", color: 0xF18C1C, degradado: -1),
        Pieza(d: "M203 118.2L201.6 125.3L199.3 130.8L195.7 136L192 139.5L69.4 209.7L51.4 217L58.5 218.1L64.7 218.1L69.7 217.5L78.1 215.2L93.2 209.2L192.2 151.5L194.9 149.5L197.3 147L199.2 144.2L200.7 140.7L203 128.2Z", color: 0xEC8935, degradado: 1),
        Pieza(d: "M200.3 148L194.6 156.8L190.5 160.5L102.3 211.5L89.6 217.7L85.6 219.1L79.5 220.5L79.5 220.8L85.7 223.7L90 225L93.6 225.6L101.3 225.6L107.7 223.9L194.4 171.6L197.9 165.7L199.5 161.4L200.6 154.6Z", color: 0xF09632, degradado: 2),
        Pieza(d: "M76 14.5L74.2 15.1L19.5 51.8L19.5 74.6L30.9 81.5L32 114.5L49.5 149.5L49.7 58.7L98.5 30.3L97.7 29.4Z", color: 0x20A385, degradado: -1),
        Pieza(d: "M96.1 105.9L83.2 129.5L83.2 179.8L96.3 186.5Z", color: 0x20A385, degradado: -1),
        Pieza(d: "M96 1.1L92 3.2L79.8 12L114 34.9L148 55.3L148.2 144.9L165.7 111.6L165.7 81.5L174.1 74.7L176.7 70.4L177.6 66.7L177.6 53.1L176.9 50.1L175.1 46.8L172.3 44.1L107.9 1.5L106.2 0.6L103.9 0L99.9 0.1Z", color: 0x6EC6D9, degradado: -1),
        Pieza(d: "M102.3 129.7L102.4 145.2L122.3 157.6L142.4 157.6Z", color: 0x6EC6D9, degradado: -1),
        Pieza(d: "M119.5 76.2L110.2 89.4L144.7 159.2L144.7 133.5Z", color: 0xAA549A, degradado: -1),
    ]

    /// Los polígonos de un trazo: cada `M` empieza uno y `Z` lo cierra. Devuelve, por polígono, sus puntos en orden.
    /// Un trazo con menos de tres puntos no dibuja nada y se descarta.
    static func poligonos(_ d: String) -> [[CGPoint]] {
        d.split(separator: "M").compactMap { tramo -> [CGPoint]? in
            let numeros = tramo
                .split(whereSeparator: { $0 == "L" || $0 == "Z" || $0 == " " })
                .compactMap { Double($0) }
            guard numeros.count >= 6, numeros.count % 2 == 0 else { return nil }
            return stride(from: 0, to: numeros.count, by: 2).map { i in
                CGPoint(x: numeros[i], y: numeros[i + 1])
            }
        }
    }
}
