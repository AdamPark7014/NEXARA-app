import Foundation

/// «Pedir compra» en Almacén (Adam, 24-12-2026), sin pantalla. Gemela de `PedirCompraRules.kt` y de
/// `lib/pedidos-compra-api.ts` en la web. Quién puede pedir lo dice el servidor (`puedePedir`).
enum PedirCompraReglas {
    /// «Pedir material» desde Inicio: Almacén abre con la hoja puesta. Se apaga al usarse.
    static var pedirAlAbrir = false

    struct Renglon: Equatable, Identifiable {
        var clave: Int
        var material = ""
        var cantidad = "1"
        var id: Int { clave }
    }

    struct Formulario: Equatable {
        var para = ""
        var renglones = [Renglon(clave: 1)]
        /// `AAAA-MM-DD`, o vacío.
        var paraCuando = ""
        var urgente = false
        var detalle = ""

        var sucio: Bool {
            !limpio(para).isEmpty || !limpio(detalle).isEmpty || renglones.contains { !limpio($0.material).isEmpty }
        }

        mutating func agregarRenglon() {
            renglones.append(Renglon(clave: (renglones.map(\.clave).max() ?? 0) + 1))
        }

        mutating func quitarRenglon(_ clave: Int) {
            renglones.removeAll { $0.clave == clave }
        }
    }

    enum Tono { case espera, bien, mal, neutro }

    static let maxRenglones = 50

    static func limpio(_ texto: String) -> String { texto.trimmingCharacters(in: .whitespacesAndNewlines) }

    static func cantidadDe(_ texto: String) -> Double? {
        guard let valor = Double(limpio(texto).replacingOccurrences(of: ",", with: ".")), valor.isFinite, valor > 0 else { return nil }
        return valor
    }

    /// Lo que falta para mandarlo; `nil` si ya está. Los renglones en blanco no cuentan.
    static func falta(_ f: Formulario) -> String? {
        if limpio(f.para).count < 3 { return "Escribe para qué es la compra" }
        let escritos = f.renglones.filter { !limpio($0.material).isEmpty }
        if escritos.isEmpty { return "Agrega al menos un material" }
        guard let malo = escritos.first(where: { cantidadDe($0.cantidad) == nil }) else { return nil }
        return "Revisa la cantidad de «\(limpio(malo.material))»"
    }

    static func cuerpo(_ f: Formulario) -> PedirCompraCuerpo {
        let detalle = limpio(f.detalle)
        return PedirCompraCuerpo(
            title: limpio(f.para),
            priority: f.urgente ? "URGENTE" : "NORMAL",
            description: detalle.isEmpty ? nil : detalle,
            requiredDate: f.paraCuando.isEmpty ? nil : f.paraCuando,
            items: f.renglones
                .filter { !limpio($0.material).isEmpty }
                .map { PedirCompraCuerpo.Material(description: limpio($0.material), quantity: cantidadDe($0.cantidad) ?? 0) }
        )
    }

    static func tono(_ estado: String?) -> Tono {
        switch estado {
        case "APPROVED", "ORDERED": return .bien
        case "REJECTED": return .mal
        case "CANCELLED": return .neutro
        default: return .espera
        }
    }

    /// «2 × Bobina UTP», un renglón por material.
    static func materiales(_ p: PedidoCompra) -> String {
        (p.materiales ?? [])
            .map { "\(AlmacenReglas.cantidad($0.cantidad ?? 0)) × \($0.descripcion ?? "")" }
            .joined(separator: "\n")
    }

    /// Cuántos siguen sin decidir: lo que dice la fila «Mis pedidos».
    static func resumen(_ pedidos: [PedidoCompra]) -> String {
        let espera = pedidos.filter { tono($0.estado) == .espera }.count
        return espera == 0 ? "Ninguno por aprobar" : "\(espera) por aprobar"
    }
}
