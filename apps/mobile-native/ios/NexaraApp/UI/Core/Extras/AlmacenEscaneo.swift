import SwiftUI

/// Escáner de la pantalla de Almacén. Desde el 07-10 es el escáner único
/// (`EscanerDeCodigos`, «Escanear artículo o herramienta»): lee EAN-13/EAN-8/UPC-A/UPC-E/
/// Code 128 con la cámara (o se teclea). Un artículo enseña sus existencias por almacén y
/// deja registrar una entrada o una salida; si el código no existe, ofrece darlo de alta
/// con los datos del catálogo internacional ya puestos. Una etiqueta de herramienta
/// enseña la herramienta y deja entregarla o recibirla.
///
/// Espejo de `AlmacenEscaneo.kt` en Android. Va como primera fila de la lista de
/// `AlmacenView`. Aquí siguen las piezas del artículo (producto, movimiento y alta).
struct EscanerDeAlmacen: View {
    /// Lo escrito filtra la lista de abajo y, si nada coincide, «Buscar» lo busca como código.
    let texto: Binding<String>
    let yaEsta: (String) -> Bool
    let onMovimiento: () -> Void

    var body: some View {
        EscanerDeCodigos(enAlmacen: true, texto: texto, yaEsta: yaEsta, onMovimiento: onMovimiento)
    }
}

// MARK: - Piezas de Material 3

/// `HorizontalDivider` de Material 3: 1 de alto en `outlineVariant` (#E2E8F0).
private struct DivisorDeEscaner: View {
    var body: some View {
        Rectangle()
            .fill(NxColors.border)
            .frame(maxWidth: .infinity)
            .frame(height: 1)
            .accessibilityHidden(true)
    }
}

/// Error de un paso del escáner: 14 normal en rojo.
private struct TextoDeError: View {
    let texto: String

    var body: some View {
        Text(texto)
            .font(NxType.bodyMedium)
            .foregroundStyle(NxColors.dangerText)
            .fixedSize(horizontal: false, vertical: true)
            .nxSeVe(texto)
    }
}

/// `RadioButton` de Material 3: círculo de 20 con filo de 2 (marca elegido, gris si no)
/// y punto de 10, en un área de toque de 48.
private struct RadioMaterial: View {
    let seleccionado: Bool

    var body: some View {
        ZStack {
            Circle()
                .strokeBorder(seleccionado ? NxColors.brand : NxColors.muted, lineWidth: 2)
                .frame(width: 20, height: 20)
            if seleccionado {
                Circle()
                    .fill(NxColors.brand)
                    .frame(width: 10, height: 10)
            }
        }
        .frame(width: 48, height: 48)
        .accessibilityHidden(true)
    }
}

/// Botón lleno de marca (radio 12, el único verde de la app).
private func botonLleno(alto: CGFloat, llenaAncho: Bool = false) -> HerrBotonLlenoStyle {
    HerrBotonLlenoStyle(alto: alto, anchoCompleto: llenaAncho)
}

// MARK: - Textos

/// Espejo de `AlmacenEscaneoTexto` en Android. Una frase, con el mismo hecho.
private enum AlmacenEscaneoTexto {
    /// No hay producto con ese código y, si es nuevo, se puede dar de alta con él.
    static func vacio(_ codigo: String) -> String {
        "No hay producto con el código «\(codigo)»: si es un producto nuevo, puedes darlo de alta con este código."
    }

    /// Los datos vienen del catálogo y hay que revisarlos antes de guardar.
    static let avisoCatalogo = "Datos sugeridos del catálogo internacional: revísalos antes de guardar."
}

// MARK: - Producto

/// Android `ProductoEscaneado`: nombre, la clave y el tipo de código en renglones
/// distintos, aviso de caja, la existencia total y, por almacén, el nombre y la
/// cantidad en renglones distintos.
struct ProductoEscaneadoVista: View {
    let r: ProductoPorCodigo

    /// «Clave ABC» y, debajo, «EAN-13 750…». Vacío si no hay ninguno.
    private var detalle: String {
        let tipo = CodigoBarras.clasificar(r.codigoBarras).tipo.etiqueta
        return [
            r.product?.sku?.nilSiVacio.map { "Clave \($0)" },
            r.codigoBarras.map { "\(tipo) \($0)" },
        ]
        .compactMap { $0 }
        .joined(separator: "\n")
    }

    var body: some View {
        let existencias = r.existencias ?? []
        VStack(alignment: .leading, spacing: 8) {
            Text(r.product?.name?.nilSiVacio ?? "Producto")
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
            if !detalle.isEmpty {
                Text(detalle)
                    .font(NxType.labelMedium)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if r.esCaja {
                Text("Leíste una caja: las cantidades cuentan \(EscaneoReglas.unidad(r)).")
                    .font(NxType.labelMedium)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Text("Existencia total: \(AlmacenReglas.cantidad(EscaneoReglas.totalExistencia(existencias)))")
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
            if existencias.isEmpty {
                Text("Sin existencia en ningún almacén.")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
            }
            ForEach(Array(existencias.enumerated()), id: \.offset) { _, e in
                VStack(alignment: .leading, spacing: 8) {
                    Text(e.almacen?.nilSiVacio ?? "Almacén")
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(cantidadTexto(e))
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// «14 (4 reservados)» o solo «14».
    private func cantidadTexto(_ e: ExistenciaCodigo) -> String {
        let cantidad = AlmacenReglas.cantidad(e.cantidad)
        guard let reservado = e.reservado, reservado > 0 else { return cantidad }
        return "\(cantidad) (\(AlmacenReglas.cantidad(reservado)) reservado\(reservado == 1 ? "" : "s"))"
    }
}

// MARK: - Movimiento

/// Android `MovimientoPorCodigo`: entrada o salida, el almacén (en salida solo donde hay
/// existencia), la cantidad en la unidad de lo escaneado y una nota opcional. La salida pide
/// además su evidencia (21-11-2026): quién se lo lleva, para qué actividad y la foto de lo
/// que sale; los números de serie son opcionales en entradas y salidas.
struct MovimientoPorCodigoVista: View {
    let r: ProductoPorCodigo
    let almacenes: [StockAlmacenRef]?
    /// Mientras se registra: la hoja que lo contiene no se cierra a la mitad.
    var onOcupado: (Bool) -> Void = { _ in }
    let onHecho: (String) -> Void

    /// `inicial`: con qué movimiento abre el formulario; quien llegó por el botón «Salida» ya lo eligió.
    init(
        r: ProductoPorCodigo,
        almacenes: [StockAlmacenRef]?,
        inicial: EscaneoReglas.Movimiento = .entrada,
        onOcupado: @escaping (Bool) -> Void = { _ in },
        onHecho: @escaping (String) -> Void
    ) {
        self.r = r
        self.almacenes = almacenes
        self.onOcupado = onOcupado
        self.onHecho = onHecho
        _movimiento = State(initialValue: inicial)
    }

    @State private var movimiento: EscaneoReglas.Movimiento
    @State private var almacenId: Int?
    @State private var destinoId: Int?
    @State private var cantidadTexto = ""
    @State private var notas = ""
    @State private var guardando = false
    @State private var error: String?

    @State private var receptores: [ReceptorDeMaterial] = []
    @State private var errorReceptores: String?
    @State private var recibe: ReceptorDeMaterial?
    @State private var actividades: [HerramientaActividad] = []
    @State private var actividad: HerramientaActividad?
    @State private var fotos: [CapturedGeoPhoto] = []
    @State private var seriesTexto = ""
    @State private var camara = false
    @State private var presentacion: EmpaqueCodigo?

    private var esSalida: Bool { movimiento == .salida }

    private var opciones: [EscaneoReglas.OpcionAlmacen] {
        EscaneoReglas.almacenesPara(movimiento, existencias: r.existencias, almacenes: almacenes)
    }

    /// Lo elegido deja de valer si cambia el tipo de movimiento; con una sola opción no hay que elegir.
    private var elegido: Int? {
        let lista = opciones
        if let almacenId, lista.contains(where: { $0.id == almacenId }) { return almacenId }
        return lista.count == 1 ? lista.first?.id : nil
    }

    private var esOtro: Bool { EscaneoReglas.otrosMovimientos.contains(movimiento) }

    private var destinos: [EscaneoReglas.OpcionAlmacen] {
        guard movimiento == .traspaso else { return [] }
        return EscaneoReglas.destinosDeTraspaso(origenId: elegido, existencias: r.existencias, almacenes: almacenes)
    }

    private var destino: Int? {
        let lista = destinos
        if let destinoId, lista.contains(where: { $0.id == destinoId }) { return destinoId }
        return lista.count == 1 ? lista.first?.id : nil
    }

    /// Contar por caja: solo si se leyó el producto (una etiqueta de caja ya trae su presentación).
    private var captura: ProductoPorCodigo {
        guard let presentacion else { return r }
        return ProductoPorCodigo(
            match: "empaque", codigoBarras: r.codigoBarras, tipo: r.tipo, packaging: presentacion,
            product: r.product, existencias: r.existencias
        )
    }

    private var unidad: String { EscaneoReglas.unidad(captura) }

    var body: some View {
        let lista = opciones
        let seleccion = elegido
        VStack(alignment: .leading, spacing: 8) {
            DivisorDeEscaner()
            Text("Registrar movimiento")
                .font(NxType.titleSmall)
                .foregroundStyle(NxColors.fg)
                .accessibilityAddTraits(.isHeader)

            // Entrada, salida u otro: el segmentado único de la app (igual ancho, uno elegido).
            NxSegmented(
                options: ["Entrada", "Salida", "Otro"],
                selectedIndex: esOtro ? 2 : (esSalida ? 1 : 0),
                onSelect: { indice in
                    if indice == 2 && esOtro { return }
                    movimiento = indice == 0 ? .entrada : (indice == 1 ? .salida : .traspaso)
                    error = nil
                }
            )
            .disabled(guardando)
            if esOtro {
                ForEach(EscaneoReglas.otrosMovimientos) { opcion in
                    renglonDeRadio(opcion.etiqueta, detalle: opcion.explicacion, elegida: movimiento == opcion) {
                        movimiento = opcion
                        error = nil
                    }
                }
                .disabled(guardando)
            }

            Text(movimiento.sale ? "¿De qué almacén sale?" : "¿A qué almacén entra?")
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.muted)
            if lista.isEmpty {
                Text(movimiento.sale
                     ? "No hay existencia de este producto en ningún almacén."
                     : "No se pudieron leer los almacenes de la empresa.")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            ForEach(lista) { opcion in
                renglonDeRadio(opcion.nombre, elegida: seleccion == opcion.id) { almacenId = opcion.id }
            }
            if movimiento == .traspaso && !lista.isEmpty { aDondeLlega }

            comoLoCuenta
            CampoDelineadoDeEscaneo(
                etiqueta: "Cantidad (\(unidad))",
                texto: $cantidadTexto,
                maxLargo: 12,
                teclado: .decimalPad
            )
            enPiezas
            camposDeEvidencia
            CampoDelineadoDeEscaneo(
                etiqueta: EscaneoReglas.etiquetaNota(movimiento, conActividad: actividad != nil),
                texto: $notas,
                maxLargo: 300,
                mayusculas: .sentences,
                autocorreccion: true,
                multilinea: true
            )

            if let error {
                TextoDeError(texto: error)
            }
            Button(guardando ? "Registrando…" : "Registrar \(movimiento.etiqueta.lowercased())") {
                Task { await registrar() }
            }
            .buttonStyle(botonLleno(alto: NxMetrics.primaryButtonHeight, llenaAncho: true))
            .disabled(guardando)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .task(id: esSalida) { await cargarReceptores() }
        .task(id: recibe?.id) { await cargarActividades() }
        .fullScreenCover(isPresented: $camara) {
            GeoPhotoCaptureView(
                title: "Lo que sale",
                confirmLabel: "Usar esta foto",
                // Se toma dentro del almacén, a veces sin GPS: la ubicación no bloquea la salida.
                requireLocation: false,
                onConfirm: { foto in
                    if fotos.count < EvidenciaSalidaReglas.maxFotos { fotos.append(foto) }
                    camara = false
                    return nil
                },
                onCancel: { camara = false }
            )
        }
    }

    @ViewBuilder
    private var comoLoCuenta: some View {
        if !r.esCaja, let productId = r.product?.id {
            PresentacionesDelMovimiento(
                productId: productId, porPieza: EscaneoReglas.unidad(r), elegida: $presentacion, habilitado: !guardando
            )
        }
    }

    @ViewBuilder
    private var enPiezas: some View {
        if let presentacion,
           let texto = LotesReglas.enPiezas(CodigoBarras.parseCantidad(cantidadTexto), piezas: presentacion.piezasPorUnidad) {
            Text(texto)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.muted)
        }
    }

    /// El otro lado del traspaso: cualquier almacén menos el de origen.
    @ViewBuilder
    private var aDondeLlega: some View {
        let lista = destinos
        Text("¿A qué almacén llega?")
            .font(NxType.labelMedium)
            .foregroundStyle(NxColors.muted)
        if lista.isEmpty {
            Text("No hay otro almacén a dónde pasarlo.")
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
        ForEach(lista) { opcion in
            renglonDeRadio(opcion.nombre, elegida: destino == opcion.id) { destinoId = opcion.id }
        }
    }

    private func renglonDeRadio(
        _ titulo: String, detalle: String? = nil, elegida: Bool, alElegir: @escaping () -> Void
    ) -> some View {
        Button(action: alElegir) {
            HStack(alignment: .center, spacing: 0) {
                RadioMaterial(seleccionado: elegida)
                VStack(alignment: .leading, spacing: 0) {
                    Text(titulo)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg)
                    if let detalle {
                        Text(detalle)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                    }
                }
                .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(elegida ? AccessibilityTraits.isSelected : [])
    }

    /// Lo que pide la evidencia: en salida, quién se lo lleva y la foto; siempre, las series.
    /// Va aparte del `body` para que el compilador no tenga que resolverlo todo de una vez.
    @ViewBuilder
    private var camposDeEvidencia: some View {
        if esSalida {
            quienSeLoLleva
            FotosDeEvidencia(
                titulo: "Foto de lo que sale",
                pista: "Lo que se lleva, antes de entregarlo.",
                fotos: fotos,
                maximo: EvidenciaSalidaReglas.maxFotos,
                habilitado: !guardando,
                onTomar: { camara = true },
                onQuitar: { quitada in fotos.removeAll { $0.id == quitada.id } }
            )
        }
        CampoDelineadoDeEscaneo(
            etiqueta: "Números de serie (opcional, uno por renglón)",
            texto: $seriesTexto,
            maxLargo: 4000,
            mayusculas: .characters,
            multilinea: true
        )
        let seriesLeidas = EvidenciaSalidaReglas.series(seriesTexto).count
        if seriesLeidas > 0 {
            Text(seriesLeidas == 1 ? "1 serie" : "\(seriesLeidas) series")
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.muted)
        }
    }

    /// Quién se lleva el material y, si tiene actividades abiertas, a cuál se carga.
    @ViewBuilder
    private var quienSeLoLleva: some View {
        Text("¿Quién se lo lleva?")
            .font(NxType.labelMedium)
            .foregroundStyle(NxColors.muted)
        if let errorReceptores {
            TextoDeError(texto: errorReceptores)
        }
        Menu {
            ForEach(receptores) { opcion in
                Button(opcion.nombre?.nilSiVacio ?? "Sin nombre") {
                    recibe = opcion
                    error = nil
                }
            }
        } label: {
            Text(recibe?.nombre?.nilSiVacio
                 ?? (receptores.isEmpty && errorReceptores == nil ? "Cargando personal…" : "Elige a la persona"))
                .lineLimit(2)
                .frame(maxWidth: .infinity)
        }
        .buttonStyle(HerrBotonContornoStyle(anchoCompleto: true))
        .disabled(guardando || receptores.isEmpty)
        if recibe != nil {
            if actividades.isEmpty {
                Text("No tiene actividades abiertas: escribe abajo para qué es.")
                    .font(NxType.labelMedium)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                Menu {
                    Button("Sin actividad") { actividad = nil }
                    ForEach(Array(actividades.enumerated()), id: \.offset) { _, opcion in
                        Button(EvidenciaSalidaReglas.textoActividad(opcion)) {
                            actividad = opcion
                            error = nil
                        }
                    }
                } label: {
                    Text(actividad.map { EvidenciaSalidaReglas.textoActividad($0) } ?? "¿Para qué actividad?")
                        .lineLimit(2)
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(HerrBotonContornoStyle(anchoCompleto: true))
                .disabled(guardando)
            }
        }
    }

    /// El personal se pide hasta que se elige «Salida», y una sola vez.
    @MainActor
    private func cargarReceptores() async {
        guard esSalida, receptores.isEmpty else { return }
        do {
            receptores = try await EscaneoRepository.shared.receptores()
            errorReceptores = nil
        } catch is CancellationError {
            return
        } catch {
            errorReceptores = EscaneoReglas.mensaje(
                error, accion: "registrar salidas de almacén", fallback: "No se pudo cargar al personal"
            )
        }
    }

    /// Las actividades abiertas de quien recibe; si no se pueden leer, queda el motivo escrito.
    @MainActor
    private func cargarActividades() async {
        actividad = nil
        guard let id = recibe?.id else {
            actividades = []
            return
        }
        actividades = (try? await EscaneoRepository.shared.actividadesDeReceptor(id)) ?? []
    }

    @MainActor
    private func mandar(_ pedido: MovimientoPorCodigoBody) async throws -> Int? {
        guard let caja = presentacion?.id, let productId = r.product?.id else {
            return try await EscaneoRepository.shared.movimientoPorCodigo(pedido)
        }
        return try await AlmacenExtrasRepository.shared.mover(MovimientoEnPresentacionBody(
            type: pedido.type,
            productId: productId,
            quantity: pedido.quantity,
            packagingId: caja,
            cantidadCapturada: pedido.quantity,
            fromWarehouseId: pedido.fromWarehouseId,
            toWarehouseId: pedido.toWarehouseId,
            notes: pedido.notes,
            activityId: pedido.activityId,
            series: pedido.series,
            recibidoPorId: pedido.recibidoPorId
        ))
    }

    private func registrar() async {
        let cantidadLeida = CodigoBarras.parseCantidad(cantidadTexto)
        let almacenElegido = elegido
        let disponible = r.existencias?.first(where: { $0.warehouseId == almacenElegido })?.disponible
        if let invalido = EscaneoReglas.errorMovimiento(
            cantidad: cantidadLeida,
            almacenId: almacenElegido,
            // En cajas no se compara: la existencia está en piezas.
            disponibleEnOrigen: captura.esCaja ? nil : disponible,
            movimiento: movimiento,
            destinoId: destino
        ) {
            error = invalido
            return
        }
        guard let cantidad = cantidadLeida, let almacen = almacenElegido else { return }
        let series = EvidenciaSalidaReglas.series(seriesTexto)
        let piezas = EvidenciaSalidaReglas.piezas(
            cantidad: cantidad, piezasPorCaja: captura.esCaja ? captura.packaging?.piezasPorUnidad : nil
        )
        let faltaEvidencia = EvidenciaSalidaReglas.errorSeries(series: series.count, piezas: piezas)
            ?? (esSalida
                ? EvidenciaSalidaReglas.errorSalida(
                    recibeId: recibe?.id, fotos: fotos.count, actividadId: actividad?.id, motivo: notas
                )
                : nil)
        if let faltaEvidencia {
            error = faltaEvidencia
            return
        }
        guardando = true
        onOcupado(true)
        error = nil
        defer {
            guardando = false
            onOcupado(false)
        }
        let nota = notas.trimmingCharacters(in: .whitespacesAndNewlines)
        do {
            let movimientoId = try await mandar(MovimientoPorCodigoBody(
                codigo: r.codigoBarras ?? r.product?.sku ?? "",
                type: movimiento.api,
                quantity: cantidad,
                fromWarehouseId: movimiento.sale ? almacen : nil,
                toWarehouseId: movimiento == .traspaso ? destino : (movimiento.entra ? almacen : nil),
                notes: nota.isEmpty ? nil : nota,
                activityId: esSalida ? actividad?.id : nil,
                series: series.isEmpty ? nil : series,
                recibidoPorId: esSalida ? recibe?.id : nil
            ))
            let aviso = EscaneoReglas.avisoMovimiento(
                movimiento, cantidad: cantidad, unidad: unidad, producto: r.product?.name
            )
            // Las fotos van sobre el movimiento ya hecho: si no suben, la salida queda registrada
            // y se dice que faltan (en la web salen marcadas «Sin foto»).
            var fotosSubidas = true
            if esSalida, !fotos.isEmpty {
                if let movimientoId {
                    do {
                        try await EscaneoRepository.shared.evidenciaDeMovimiento(id: movimientoId, fotos: fotos)
                    } catch {
                        fotosSubidas = false
                    }
                } else {
                    fotosSubidas = false
                }
            }
            onHecho(fotosSubidas ? aviso : EvidenciaSalidaReglas.avisoFotosPendientes(aviso))
        } catch {
            self.error = EscaneoReglas.mensaje(
                error, accion: "registrar movimientos de almacén", fallback: "No se pudo registrar el movimiento"
            )
        }
    }
}

/// «¿Cómo lo cuentas?»: por pieza o por caja, y el alta de una caja nueva. Si no se pueden leer, se cuenta por pieza.
private struct PresentacionesDelMovimiento: View {
    let productId: Int
    let porPieza: String
    @Binding var elegida: EmpaqueCodigo?
    let habilitado: Bool

    @State private var lista: [EmpaqueCodigo] = []
    @State private var nueva = false
    @State private var nombre = ""
    @State private var trae = ""
    @State private var guardando = false
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if !lista.isEmpty {
                Text("¿Cómo lo cuentas?")
                    .font(NxType.labelMedium)
                    .foregroundStyle(NxColors.muted)
                renglon(String(porPieza.prefix(1)).uppercased() + String(porPieza.dropFirst()), marcada: elegida == nil) { elegida = nil }
                ForEach(lista, id: \.self) { opcion in
                    renglon(LotesReglas.presentacion(opcion.nombre, piezas: opcion.piezasPorUnidad), marcada: elegida == opcion) {
                        elegida = opcion
                    }
                }
            }
            if nueva {
                formulario
            } else {
                NxTextButton(lista.isEmpty ? "Contar por caja o paquete" : "Agregar otra presentación") { nueva = true }
            }
        }
        .disabled(!habilitado || guardando)
        .task(id: productId) {
            lista = ((try? await AlmacenExtrasRepository.shared.presentaciones(productId: productId)) ?? []).filter { $0.id != nil }
        }
    }

    private func renglon(_ titulo: String, marcada: Bool, alElegir: @escaping () -> Void) -> some View {
        Button(action: alElegir) {
            HStack(alignment: .center, spacing: 0) {
                RadioMaterial(seleccionado: marcada)
                Text(titulo)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(marcada ? AccessibilityTraits.isSelected : [])
    }

    @ViewBuilder
    private var formulario: some View {
        CampoDelineadoDeEscaneo(
            etiqueta: "Presentación (caja, paquete, rollo…)", texto: $nombre, maxLargo: 60, mayusculas: .sentences
        )
        CampoDelineadoDeEscaneo(etiqueta: "¿Cuántas piezas trae?", texto: $trae, maxLargo: 9, teclado: .decimalPad)
        if let error { TextoDeError(texto: error) }
        NxSecondaryButton("Guardar presentación", loading: guardando, fullWidth: true) { Task { await guardar() } }
        NxTextButton("Cancelar") {
            nueva = false
            error = nil
        }
    }

    @MainActor
    private func guardar() async {
        let piezas = CodigoBarras.parseCantidad(trae)
        error = LotesReglas.faltaPresentacion(nombre: nombre, piezas: piezas)
        guard error == nil, let piezas, !guardando else { return }
        guardando = true
        defer { guardando = false }
        do {
            let creada = try await AlmacenExtrasRepository.shared.nuevaPresentacion(
                productId: productId, nombre: nombre.trimmingCharacters(in: .whitespacesAndNewlines), piezas: piezas
            )
            lista.append(creada)
            elegida = creada
            nueva = false
            nombre = ""
            trae = ""
        } catch {
            self.error = EscaneoReglas.mensaje(
                error, accion: "registrar presentaciones", fallback: "No se pudo guardar la presentación"
            )
        }
    }
}

// MARK: - Alta

/// Android `AltaPorCodigo`: el código no existe; «Dar de alta» abre el formulario con lo
/// que sepa el catálogo internacional (solo UPC/EAN de 12 a 14 dígitos).
struct AltaPorCodigoVista: View {
    let codigo: String
    let onCreado: () -> Void
    let onLigado: (String) -> Void
    let onCancelar: () -> Void

    @State private var ligando = false
    @State private var abierto = false
    @State private var consultando = false
    @State private var fuente: String?
    @State private var nombre = ""
    @State private var sku = ""
    @State private var marca = ""
    @State private var modelo = ""
    @State private var unidad = ""
    @State private var descripcion = ""
    @State private var imagenUrl: String?
    @State private var categoria: String?
    @State private var guardando = false
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if !abierto {
                Text(AlmacenEscaneoTexto.vacio(codigo))
                    .font(NxType.titleMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                // Una primaria y una secundaria con forma de botón, a 8 pt una de otra.
                VStack(spacing: 8) {
                    Button("Dar de alta") { abrir() }
                        .buttonStyle(botonLleno(alto: NxMetrics.primaryButtonHeight, llenaAncho: true))
                    Button("Ya existe: ligarle este código") { ligando = true }
                        .buttonStyle(HerrBotonContornoStyle(anchoCompleto: true))
                    NxTextButton("Cancelar") { onCancelar() }
                }
            } else {
                Text("No hay producto con el código «\(codigo)».")
                    .font(NxType.titleMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                formulario
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .sheet(isPresented: $ligando) {
            HojaLigarCodigo(
                codigo: codigo,
                onLigado: { nombre in ligando = false; onLigado(nombre) },
                onCerrar: { ligando = false }
            )
        }
    }

    @ViewBuilder
    private var formulario: some View {
        if consultando {
            Text("Buscando datos del código…")
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.muted)
        }
        if let fuente {
            Text(fuente)
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
        CampoDelineadoDeEscaneo(
            etiqueta: "Nombre del producto *",
            texto: $nombre,
            maxLargo: 255,
            mayusculas: .sentences,
            autocorreccion: true,
            multilinea: true
        )
        CampoDelineadoDeEscaneo(
            etiqueta: "Clave (opcional, se genera sola)",
            texto: $sku,
            maxLargo: 60,
            teclado: .asciiCapable
        )
        HStack(alignment: .top, spacing: 8) {
            CampoDelineadoDeEscaneo(etiqueta: "Marca", texto: $marca, maxLargo: 200, mayusculas: .words)
            CampoDelineadoDeEscaneo(etiqueta: "Modelo", texto: $modelo, maxLargo: 120)
        }
        CampoDelineadoDeEscaneo(etiqueta: "Unidad (pieza, metro, caja…)", texto: $unidad, maxLargo: 50)
        if let error {
            TextoDeError(texto: error)
        }
        VStack(spacing: 8) {
            Button(guardando ? "Guardando…" : "Crear producto") {
                Task { await crear() }
            }
            .buttonStyle(botonLleno(alto: NxMetrics.primaryButtonHeight, llenaAncho: true))
            .disabled(guardando)
            Button("Cancelar", action: onCancelar)
                .buttonStyle(HerrBotonContornoStyle(anchoCompleto: true))
                .disabled(guardando)
        }
    }

    private func abrir() {
        abierto = true
        guard CodigoBarras.esConsultableInternacional(codigo) else { return }
        Task { await consultarCatalogo() }
    }

    @MainActor
    private func consultarCatalogo() async {
        consultando = true
        defer { consultando = false }
        do {
            let r = try await EscaneoRepository.shared.consultaUpc(codigo)
            if r.encontrado == true, let p = r.producto {
                // Lo que la persona ya escribió no se pisa.
                if nombre.nilSiVacio == nil { nombre = p.nombre ?? "" }
                if marca.nilSiVacio == nil { marca = p.marca ?? "" }
                if modelo.nilSiVacio == nil { modelo = p.modelo ?? "" }
                if descripcion.nilSiVacio == nil { descripcion = p.descripcion ?? "" }
                imagenUrl = p.imagenUrl
                categoria = p.categoria
                fuente = AlmacenEscaneoTexto.avisoCatalogo
            } else {
                fuente = r.mensaje?.nilSiVacio
                    ?? "El catálogo internacional no conoce este código: escribe los datos."
            }
        } catch {
            // Sin catálogo se captura a mano; un 403 aquí anticipa el del alta.
            fuente = EscaneoReglas.codigoHttp(error) == 403
                ? EscaneoReglas.textoSinPermiso("dar de alta productos", servidor: EscaneoReglas.mensajeServidor(error))
                : "No se pudo consultar el catálogo internacional: escribe los datos."
        }
    }

    @MainActor
    private func crear() async {
        guard let nombreLimpio = nombre.nilSiVacio else {
            error = "Escribe el nombre del producto"
            return
        }
        guardando = true
        error = nil
        defer { guardando = false }
        do {
            try await EscaneoRepository.shared.altaPorCodigo(AltaPorCodigoBody(
                codigo: codigo,
                name: nombreLimpio,
                sku: sku.nilSiVacio,
                marca: marca.nilSiVacio,
                modelo: modelo.nilSiVacio,
                descripcion: descripcion.nilSiVacio,
                imagenUrl: imagenUrl,
                categoria: categoria,
                unidad: unidad.nilSiVacio
            ))
            onCreado()
        } catch {
            self.error = EscaneoReglas.mensaje(
                error, accion: "dar de alta productos", fallback: "No se pudo dar de alta el producto"
            )
        }
    }
}
