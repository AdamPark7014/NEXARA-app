import SwiftUI

/// El escáner de Almacén y el de Herramientas son el mismo (Adam, 07-10: «las que se
/// escanean son las de almacén»): cualquiera de los dos resuelve una etiqueta de
/// herramienta o un código de artículo (`EscaneoReglas.resolver` decide qué se busca
/// primero) y pinta lo encontrado con las tarjetas de siempre:
/// - herramienta → `HerramientaEscaneadaVista` + `AccionDeHerramienta` (entregar/recibir);
/// - artículo → `ProductoEscaneadoVista` + `MovimientoPorCodigoVista` (entrada/salida);
/// - no existe → `AltaPorCodigoVista` si se puede dar de alta; si no, «No es una
///   herramienta registrada.» con el código debajo.
///
/// Quien no puede abrir Almacén (`CoreNavigation.canOpenExtra`) solo busca herramientas,
/// como antes. `enAlmacen` solo cambia textos: el título y cómo se explica un 403.
/// Una tarjeta blanca (`MoreTarjeta`). Espejo de `EscanerUnificado.kt` en Android.
struct EscanerDeCodigos: View {
    let enAlmacen: Bool
    /// Lo escrito, cuando el mismo campo también filtra una lista (Almacén); `nil`: el campo guarda lo suyo.
    var texto: Binding<String>? = nil
    /// Lo escrito ya se ve en la lista: «Buscar» solo baja el teclado, no lo busca como código.
    var yaEsta: (String) -> Bool = { _ in false }
    let onMovimiento: () -> Void

    @ObservedObject private var session = SessionStore.shared
    @State private var buscando = false
    @State private var error: String?
    @State private var aviso: String?
    @State private var resultado: ResultadoEscaneo?
    @State private var almacenes: [StockAlmacenRef]?
    @State private var almacenesNoCargaron = false

    /// En Almacén, por estar ahí (el shell solo la abre así); en Herramientas, si su rol
    /// también abre Almacén. Se relee con la sesión: el menú se actualiza solo.
    private var puedeAbrirAlmacen: Bool {
        enAlmacen || CoreNavigation.canOpenExtra(session.currentUser, .almacen)
    }

    private var titulo: String {
        EscaneoReglas.tituloEscaner(enAlmacen: enAlmacen, puedeAbrirAlmacen: puedeAbrirAlmacen)
    }

    /// Code 128 va en los dos; con Almacén se suman EAN/UPC de los artículos. En
    /// Herramientas la muestra de la demostración sigue siendo una herramienta.
    private var formatos: FormatosDeEscaneo {
        if enAlmacen { return .producto }
        return puedeAbrirAlmacen ? .herramientaOProducto : .etiquetaHerramienta
    }

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            HerrEscanearOEscribir(
                titulo: titulo,
                formatos: formatos,
                buscando: buscando,
                etiquetaCampo: texto != nil ? "Producto, clave o código" : EscaneoReglas.etiquetaCampoEscaner(puedeAbrirAlmacen: puedeAbrirAlmacen),
                mayusculas: !enAlmacen,
                texto: texto,
                yaEsta: yaEsta
            ) { valor in
                Task { await buscar(valor) }
            }
            if error != nil || aviso != nil || resultado != nil { MoreTarjeta { respuesta } }
        }
    }

    @ViewBuilder
    private var respuesta: some View {
            if let error {
                Text(error).nxSeVe(error)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let aviso {
                Text(aviso)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.successText)
                    .fixedSize(horizontal: false, vertical: true)
            }

            resultadoVista
    }

    @ViewBuilder
    private var resultadoVista: some View {
        switch resultado {
        case .herramienta(let r):
            HerrDivisor()
            HerramientaEscaneadaVista(r: r)
            if let accion = EscaneoReglas.accion(r), let prestamoId = r.prestamo?.id {
                AccionDeHerramienta(r: r, accion: accion, prestamoId: prestamoId) { mensaje in
                    onMovimiento()
                    Task { await buscar(r.codigo ?? "", avisoPrevio: mensaje) }
                }
                .id(prestamoId)
            }
            Button("Escanear otra") { reiniciar() }
                .buttonStyle(HerrBotonContornoStyle(anchoCompleto: true))
        case .articulo(let r):
            HerrDivisor()
            ProductoEscaneadoVista(r: r)
            NxAvisoDeApoyo(almacenesNoCargaron ? [ListaDeApoyoRules.almacenes] : []) { Task { await cargarAlmacenes() } }
            MovimientoPorCodigoVista(r: r, almacenes: almacenes) { mensaje in
                onMovimiento()
                Task { await buscar(r.codigoBarras ?? r.product?.sku ?? "", avisoPrevio: mensaje) }
            }
            // Android `remember(r.codigoBarras)`: otro código empieza el formulario de cero.
            .id(r.codigoBarras ?? r.product?.sku ?? "")
            Button("Escanear otro") { reiniciar() }
                .buttonStyle(HerrBotonContornoStyle(anchoCompleto: true))
        case .noEncontrado(let codigo, let puedeDarDeAlta):
            HerrDivisor()
            if puedeDarDeAlta {
                AltaPorCodigoVista(
                    codigo: codigo,
                    onCreado: { Task { await buscar(codigo, avisoPrevio: "Producto dado de alta.") } },
                    onLigado: { nombre in
                        Task { await buscar(codigo, avisoPrevio: "Código ligado a \(nombre). Desde ahora el lector lo reconoce.") }
                    },
                    onCancelar: { resultado = nil }
                )
                .id(codigo)
            } else {
                Text(EscaneoReglas.noEsHerramienta)
                    .font(NxType.titleMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                Text("Código «\(codigo)»")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                Button("Escanear otra") { reiniciar() }
                    .buttonStyle(HerrBotonContornoStyle(anchoCompleto: true))
            }
        case nil:
            EmptyView()
        }
    }

    private func reiniciar() {
        resultado = nil
        aviso = nil
        error = nil
    }

    @MainActor
    private func cargarAlmacenes() async {
        almacenes = await leerDeApoyo { try await EscaneoRepository.shared.almacenes() }
        almacenesNoCargaron = almacenes == nil
    }

    @MainActor
    private func buscar(_ valor: String, avisoPrevio: String? = nil) async {
        let puedeAlmacen = puedeAbrirAlmacen
        if let motivo = EscaneoReglas.motivoInvalido(valor, puedeAbrirAlmacen: puedeAlmacen) {
            error = motivo
            return
        }
        buscando = true
        error = nil
        aviso = avisoPrevio
        defer { buscando = false }
        do {
            let nuevo = try await EscaneoRepository.shared.resolver(valor, puedeAbrirAlmacen: puedeAlmacen)
            resultado = nuevo
            if case .articulo = nuevo, almacenes == nil {
                await cargarAlmacenes()
            }
        } catch {
            resultado = nil
            self.error = EscaneoReglas.mensaje(
                error,
                accion: enAlmacen ? "consultar el almacén" : "consultar herramientas",
                fallback: "No se pudo buscar el código"
            )
        }
    }
}


// MARK: - Escanear o escribir

/// UN solo campo de búsqueda para escribir el código a mano, con la cámara a un lado
/// (etiquetas rotas o sin luz): el mismo `NxSearchField` de toda la app, sin un botón «Buscar» aparte
/// (la tecla «Buscar» del teclado lo manda). Un lector USB o Bluetooth que teclea el código y Enter
/// entra por el mismo campo. Entrega el texto tal cual; quien lo usa lo limpia y valida.
struct HerrEscanearOEscribir: View {
    let titulo: String
    let formatos: FormatosDeEscaneo
    let buscando: Bool
    var etiquetaCampo: String = "Código de barras"
    var mayusculas: Bool = false
    var texto: Binding<String>? = nil
    var yaEsta: (String) -> Bool = { _ in false }
    let onCodigo: (String) -> Void

    @State private var escaneando = false
    @State private var manual = ""

    var body: some View {
        // Un solo renglón: el código a mano y, a un toque, la cámara. Igual que en Android.
        HStack(spacing: NxSpacing.s) {
            NxSearchField(text: texto ?? $manual, placeholder: buscando ? "Buscando…" : etiquetaCampo, enabled: !buscando)
                .textInputAutocapitalization(mayusculas ? .characters : .never)
                // En Almacén también se escriben nombres, con ñ y acentos.
                .keyboardType(texto == nil ? .asciiCapable : .default)
                .onSubmit { enviar() }
            Button {
                NxHaptics.tick()
                escaneando = true
            } label: {
                Image(systemName: "barcode.viewfinder")
                    .font(.system(size: 20, weight: .semibold))
                    .foregroundStyle(NxColors.brandText)
                    .frame(width: 48, height: 48)
                    .background(NxColors.brandSoft, in: RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous))
            }
            .buttonStyle(NxPressableStyle())
            .disabled(buscando)
            .accessibilityLabel("Escanear con la cámara")
        }
        .fullScreenCover(isPresented: $escaneando) {
            BarcodeScannerSheet(
                titulo: titulo,
                formatos: formatos,
                onCodigo: { codigo in
                    escaneando = false
                    if let texto { texto.wrappedValue = "" } else { manual = codigo }
                    onCodigo(codigo)
                },
                onCancel: { escaneando = false }
            )
        }
    }

    private func enviar() {
        let valor = (texto?.wrappedValue ?? manual).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !valor.isEmpty, !buscando, !yaEsta(valor) else { return }
        onCodigo(valor)
        // El resultado sale en su tarjeta; con el código puesto la lista de abajo se quedaba vacía.
        texto?.wrappedValue = ""
    }
}
