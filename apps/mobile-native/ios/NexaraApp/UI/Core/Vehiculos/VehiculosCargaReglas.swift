import Foundation

/// Cuándo se pinta Vehículos. Quien revisa recibe la lista, los préstamos, lo que le toca decidir y los daños por revisar en
/// lecturas aparte; pintadas conforme llegaban, «Prestados» y «Te toca decidir» aparecían arriba y recorrían lo que ya se iba
/// a tocar. Se pinta todo junto. Espejo: `VehiculosCargaRules.kt`.
enum VehiculosCargaReglas {
    /// Tope de la espera (4 s, en nanosegundos): con una lectura lenta la pantalla no se queda en gris, aunque luego algo se acomode.
    static let esperaMaximaNs: UInt64 = 4_000_000_000

    /// `listaLeida`: la lista ya contestó, bien o mal. `revisa`: la persona trae las lecturas de quien gestiona.
    /// `loDemasLeido`: esas lecturas ya contestaron, bien o mal. A quien no revisa solo le llega la lista.
    static func pintaTodo(listaLeida: Bool, revisa: Bool, loDemasLeido: Bool, esperaVencida: Bool) -> Bool {
        listaLeida && (!revisa || loDemasLeido || esperaVencida)
    }
}
