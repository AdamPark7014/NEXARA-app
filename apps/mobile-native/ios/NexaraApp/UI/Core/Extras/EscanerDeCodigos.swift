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
    let onMovimiento: () -> Void

    @ObservedObject private var session = SessionStore.shared
    @State private var buscando = false
    @State private var error: String?
    @State private var aviso: String?
    @State private var resultado: ResultadoEscaneo?
    @State private var almacenes: [StockAlmacenRef]?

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
        MoreTarjeta {
            Text(titulo)
                .font(NxType.titleSmall)
                .foregroundStyle(NxColors.fg)
                .accessibilityAddTraits(.isHeader)
            Text(EscaneoReglas.subtituloEscaner(enAlmacen: enAlmacen, puedeAbrirAlmacen: puedeAbrirAlmacen))
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)

            // La acción llena de la pantalla es escanear; con un resultado a la vista, la llena es la del
            // resultado (entregar, recibir, registrar) y escanear pasa a contorno.
            HerrEscanearOEscribir(
                titulo: titulo,
                formatos: formatos,
                buscando: buscando,
                etiquetaCampo: EscaneoReglas.etiquetaCampoEscaner(puedeAbrirAlmacen: puedeAbrirAlmacen),
                mayusculas: !enAlmacen,
                primario: resultado == nil
            ) { valor in
                Task { await buscar(valor) }
            }

            if let error {
                Text(error)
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
                almacenes = (try? await EscaneoRepository.shared.almacenes()) ?? []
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

/// Escanear con la cámara y, debajo, UN solo campo de búsqueda para escribir el código a mano
/// (etiquetas rotas o sin luz): el mismo `NxSearchField` de toda la app, sin un botón «Buscar» aparte
/// (la tecla «Buscar» del teclado lo manda). Un lector USB o Bluetooth que teclea el código y Enter
/// entra por el mismo campo. Entrega el texto tal cual; quien lo usa lo limpia y valida.
struct HerrEscanearOEscribir: View {
    let titulo: String
    let formatos: FormatosDeEscaneo
    let buscando: Bool
    var etiquetaCampo: String = "Código de barras"
    var mayusculas: Bool = false
    /// Con `true` el botón de la cámara es el lleno de la pantalla; con `false`, de contorno.
    var primario: Bool = true
    let onCodigo: (String) -> Void

    @State private var escaneando = false
    @State private var manual = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if primario {
                NxPrimaryButton(
                    buscando ? "Buscando…" : "Escanear con la cámara",
                    systemImage: "barcode.viewfinder",
                    enabled: !buscando
                ) { escaneando = true }
            } else {
                NxSecondaryButton(
                    buscando ? "Buscando…" : "Escanear con la cámara",
                    systemImage: "barcode.viewfinder",
                    enabled: !buscando,
                    fullWidth: true
                ) { escaneando = true }
            }
            NxSearchField(text: $manual, placeholder: etiquetaCampo, enabled: !buscando)
                .textInputAutocapitalization(mayusculas ? .characters : .never)
                .keyboardType(.asciiCapable)
                .onSubmit { enviar() }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .fullScreenCover(isPresented: $escaneando) {
            BarcodeScannerSheet(
                titulo: titulo,
                formatos: formatos,
                onCodigo: { codigo in
                    escaneando = false
                    manual = codigo
                    onCodigo(codigo)
                },
                onCancel: { escaneando = false }
            )
        }
    }

    private func enviar() {
        let valor = manual.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !valor.isEmpty, !buscando else { return }
        onCodigo(valor)
    }
}
