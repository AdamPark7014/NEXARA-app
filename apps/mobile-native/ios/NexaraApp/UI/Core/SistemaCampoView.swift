import SwiftUI

/// «Sistema» de la actividad al asignar (Adam, 20-12-2026): una lista de opción múltiple con los ocho sistemas, «Sin
/// sistema» y «Otro…», que abre un campo para escribir cuál es. Espejo de `SistemaCampo.tsx` de la web.
///
/// Dentro de un `Form`: es una `Section`. El valor sale por `sistema` ya armado (`SistemasActividadRules`): un sistema de
/// la lista, `Otro: <texto>` o vacío (= sin sistema). Si quien lo abre cambia `sistema` por fuera (por ejemplo lo vacía al
/// cambiar de tipo), la lista se vuelve a leer sola.
struct SistemaCampoSection: View {
    @Binding var sistema: String
    let catalogo: CatalogoTipos?
    /// Ya intentó guardar: el aviso de «Otro…» sale aunque todavía no haya escrito nada.
    var intentado: Bool = false

    @State private var opcion: String
    @State private var textoOtro: String

    init(sistema: Binding<String>, catalogo: CatalogoTipos?, intentado: Bool = false) {
        self._sistema = sistema
        self.catalogo = catalogo
        self.intentado = intentado
        let lista = SistemasActividadRules.lista(catalogo)
        self._opcion = State(initialValue: SistemasActividadRules.opcion(de: sistema.wrappedValue, lista: lista))
        self._textoOtro = State(initialValue: SistemasActividadRules.nombreOtro(sistema.wrappedValue))
    }

    private var lista: [String] { SistemasActividadRules.lista(catalogo) }
    private var prefijo: String { SistemasActividadRules.prefijo(catalogo) }
    private var esOtro: Bool { opcion == SistemasActividadRules.opcionOtro }

    /// Lo que falta del texto de «Otro…»; nil = bien. Antes de escribir nada, callado hasta que intente guardar.
    private var aviso: String? {
        guard esOtro, intentado || !textoOtro.isEmpty else { return nil }
        return SistemasActividadRules.validar(
            sistema,
            minimo: SistemasActividadRules.minimo(catalogo),
            maximo: SistemasActividadRules.maximo(catalogo)
        )
    }

    var body: some View {
        Section {
            selector
            if esOtro {
                campoOtro
            }
        } header: {
            Text("Sistema")
        } footer: {
            Text("Opcional. Si no está en la lista, elige «Otro…» y escribe cuál es.")
        }
    }

    private var selector: some View {
        Picker("Sistema", selection: $opcion) {
            Text("Sin sistema").tag("")
            ForEach(lista, id: \.self) { nombre in
                Text(nombre).tag(nombre)
            }
            Text(SistemasActividadRules.etiquetaOtro(catalogo)).tag(SistemasActividadRules.opcionOtro)
        }
        .accessibilityLabel("Sistema")
        // Los cambios se atienden en el selector (no en la `Section`: un modificador en la sección se repite en cada fila).
        .onChange(of: opcion) { _, _ in volcar() }
        .onChange(of: textoOtro) { _, _ in volcar() }
        .onChange(of: sistema) { _, nuevo in releer(nuevo) }
    }

    @ViewBuilder
    private var campoOtro: some View {
        TextField("¿Qué sistema es?", text: $textoOtro)
            .textInputAutocapitalization(.sentences)
            .accessibilityLabel("¿Qué sistema es?")
        if let aviso {
            Text(aviso)
                .font(NxType.bodySmall)
                .foregroundStyle(CorePalette.red)
        }
    }

    /// Lo elegido en pantalla → `sistema`.
    private func volcar() {
        let nuevo = SistemasActividadRules.armar(opcion: opcion, textoOtro: textoOtro, prefijo: prefijo)
        if nuevo != sistema { sistema = nuevo }
    }

    /// Un cambio de `sistema` hecho por fuera → lo que muestra la lista.
    private func releer(_ valor: String) {
        let actual = SistemasActividadRules.armar(opcion: opcion, textoOtro: textoOtro, prefijo: prefijo)
        if valor == actual { return }
        opcion = SistemasActividadRules.opcion(de: valor, lista: lista)
        textoOtro = SistemasActividadRules.nombreOtro(valor)
    }
}
