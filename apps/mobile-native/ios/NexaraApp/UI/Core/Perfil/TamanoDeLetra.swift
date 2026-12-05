import SwiftUI

// MARK: - Tamaño de letra propio (Perfil v2, «Tamaño de letra» con vista previa)
//
// Lo elegido vive en el teléfono (`UserDefaults`), no en la cuenta: lo que a una directora de 60 años le queda
// cómodo no tiene por qué cambiar el teléfono de otra persona. Se SUMA al tamaño de letra del sistema (Ajustes
// › Pantalla › Tamaño del texto): cada paso mueve el escalón de Dynamic Type hacia arriba o abajo con tope, como en
// Android (`NxPreferencias.escalaTotal`).
//
// Cómo se aplica: `nxTamanoDeLetra()` va UNA vez en la raíz (`NexaraApp`) y pone `.dynamicTypeSize(...)` a toda la
// app. Ojo con su alcance: solo cambia el texto que sigue Dynamic Type (`Font.system(.body)` y compañía, o sea
// `NxV2Type` y las pantallas de la dirección v2). La escala vieja (`NxType`, tamaños fijos a propósito) no se mueve
// hasta que cada pantalla pase a `NxV2Type`.

/// El paso elegido (0…4). Un solo almacén para toda la app.
final class TamanoDeLetraStore: ObservableObject {
    static let shared = TamanoDeLetraStore()
    static let clave = "nexara.apariencia.tamano_letra"

    @Published private(set) var paso: Int

    private init() {
        let guardado = UserDefaults.standard.object(forKey: TamanoDeLetraStore.clave) as? Int
        paso = PerfilV2Rules.pasoValido(guardado ?? PerfilV2Rules.pasoNormal)
    }

    /// Guarda el paso nuevo. Lo mismo de antes no escribe ni avisa.
    func cambiar(_ nuevo: Int) {
        let valido = PerfilV2Rules.pasoValido(nuevo)
        guard valido != paso else { return }
        paso = valido
        UserDefaults.standard.set(valido, forKey: TamanoDeLetraStore.clave)
    }
}

enum TamanoDeLetra {
    /// El tamaño de Dynamic Type que corresponde al del sistema más el paso propio.
    static func tamano(sistema: DynamicTypeSize, paso: Int) -> DynamicTypeSize {
        let todos = DynamicTypeSize.allCases
        let actual = todos.firstIndex(of: sistema) ?? 3
        let indice = PerfilV2Rules.indiceFinal(sistema: actual, paso: paso)
        return todos[min(max(indice, 0), todos.count - 1)]
    }
}

// MARK: Entorno

private struct NxTamanoDelSistemaKey: EnvironmentKey {
    static let defaultValue: DynamicTypeSize = .large
}

extension EnvironmentValues {
    /// El tamaño de letra del SISTEMA, antes de sumarle el paso propio. Lo pone `nxTamanoDeLetra()`; la vista
    /// previa del Perfil lo necesita para enseñar cómo quedaría.
    var nxTamanoDelSistema: DynamicTypeSize {
        get { self[NxTamanoDelSistemaKey.self] }
        set { self[NxTamanoDelSistemaKey.self] = newValue }
    }
}

private struct TamanoDeLetraRaiz: ViewModifier {
    @ObservedObject private var almacen = TamanoDeLetraStore.shared
    /// Lo que dice el teléfono: se lee aquí, por encima del `.dynamicTypeSize` que se pone abajo.
    @Environment(\.dynamicTypeSize) private var delSistema

    func body(content: Content) -> some View {
        content
            .environment(\.nxTamanoDelSistema, delSistema)
            .dynamicTypeSize(TamanoDeLetra.tamano(sistema: delSistema, paso: almacen.paso))
    }
}

extension View {
    /// Aplica el tamaño de letra propio a todo lo de adentro. Va en la raíz de la app, una sola vez.
    func nxTamanoDeLetra() -> some View {
        modifier(TamanoDeLetraRaiz())
    }
}
