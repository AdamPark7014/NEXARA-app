import SwiftUI

/// La ficha de un producto: cuánto hay, qué se puede hacer con él y desde cuándo avisa. Antes tocar un producto abría «Mínimo de
/// stock», que casi nunca es a lo que se entra: el botón lleno es «Registrar movimiento» y cambia a «Guardar mínimo» al editarlo.
/// Si el servidor dice que no, se lee aquí y lo escrito se queda.
struct HojaMinimo: View {
    let nivel: StockNivel
    /// Nombre, tipo y empaque: solo para quien corrige artículos.
    let corrige: Bool
    /// `false`: quien mira no opera el almacén; lee la ficha completa, sin nada que editar.
    let opera: Bool
    /// Quien no opera el almacén, lo pide desde aquí, ya elegido.
    let pide: Bool
    let onGuardado: (String) -> Void
    let onCerrar: () -> Void

    @State private var corrigiendo = false
    @State private var moviendo = false
    @State private var pidiendo = false
    @State private var apartando = false
    @State private var texto: String
    @State private var guardando = false
    @State private var error: String?
    /// Para quién está apartado. Se lee aparte: sin señal, la ficha se ve igual.
    @State private var apartados: [ApartadoDeAlmacen] = []

    init(nivel: StockNivel, corrige: Bool = false, opera: Bool = true, pide: Bool = false, onGuardado: @escaping (String) -> Void, onCerrar: @escaping () -> Void) {
        self.nivel = nivel
        self.corrige = corrige
        self.opera = opera
        self.pide = pide && !opera && (nivel.product?.id ?? 0) > 0
        self.onGuardado = onGuardado
        self.onCerrar = onCerrar
        _texto = State(initialValue: MinimoReglas.inicial(nivel.puntoDeReorden))
    }

    private var puedeCorregir: Bool { corrige && (nivel.product?.id ?? 0) > 0 }
    private var conClave: Bool { opera && nivel.product?.sku.nilSiVacio != nil }
    private var conAcciones: Bool { conClave || puedeCorregir }
    private var etiquetaDelMinimo: String {
        let unidad = AlmacenReglas.unidad(nivel.product?.unitName, nil)
        return unidad.isEmpty ? "Avisar cuando queden" : "Avisar cuando queden (\(unidad))"
    }

    var body: some View {
        let minimo = MinimoReglas.leer(texto)
        let cambiado = texto.trimmingCharacters(in: .whitespaces) != MinimoReglas.inicial(nivel.puntoDeReorden)
        let registra = nivel.product?.sku.nilSiVacio != nil && !cambiado
        let cuentas = AlmacenReglas.cuentas(nivel)
        NxSheet(
            title: nivel.titulo,
            cancelLabel: cambiado ? "Cancelar" : "Cerrar",
            actionLabel: etiquetaDeAccion(registra: registra),
            actionEnabled: pide || registra || (cambiado && minimo != nil && !guardando),
            actionLoading: guardando,
            disabledReason: cambiado && minimo == nil ? "Escribe una cantidad de cero o más" : nil,
            dismissDisabled: guardando,
            onCancel: onCerrar,
            onAction: accion(registra: registra)
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(AlmacenReglas.existencia(nivel))
                        .font(NxFont.fijo(size: 28, weight: .bold))
                        .monospacedDigit()
                        .foregroundStyle(nivel.agotado ? NxColors.dangerText : NxColors.fg)
                    Text([nivel.product?.sku.nilSiVacio, nivel.warehouse?.name.nilSiVacio ?? nivel.warehouse?.code.nilSiVacio].compactMap { $0 }.joined(separator: " · "))
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.muted)
                }
                if !cuentas.isEmpty {
                    NxFormGroup {
                        ForEach(cuentas, id: \.nombre) { cuenta in
                            NxFormRow(cuenta.nombre) {
                                Text(cuenta.valor).font(NxType.titleSmall).monospacedDigit().foregroundStyle(NxColors.fg)
                            }
                        }
                    }
                }
                if !apartados.isEmpty { ApartadosDeLaFicha(lista: apartados) }
                if conAcciones {
                    NxFormGroup {
                        if conClave {
                            NxFormRow("Apartar material o liberarlo", onClick: { apartando = true }) { NxChevronMaqueta() }
                        }
                        if puedeCorregir {
                            NxFormRow("Corregir nombre, tipo o empaque", onClick: { corrigiendo = true }) { NxChevronMaqueta() }
                        }
                    }
                    .disabled(guardando)
                }
                if opera {
                    CampoDelineado(
                        etiqueta: etiquetaDelMinimo,
                        texto: $texto,
                        ayuda: "Con esa cantidad o menos, el producto sale como «Bajo mínimo». Con 0 no avisa.",
                        teclado: .decimalPad,
                        habilitado: !guardando,
                        maxLargo: 9
                    )
                }
                if let error { ErrorEnHoja(texto: error) }
                if let productId = nivel.product?.id, productId > 0 { UltimosMovimientos(productId: productId) }
            }
        }
        .sheet(isPresented: $pidiendo) {
            HojaPedirMaterial(pieza: paraPedir) { aviso in
                pidiendo = false
                onGuardado(aviso)
            }
        }
        .sheet(isPresented: $corrigiendo) { HojaArticulo(productId: nivel.product?.id, onGuardado: onGuardado) }
        .sheet(isPresented: $apartando) {
            HojaApartar(
                nivel: nivel,
                onHecho: { aviso in
                    apartando = false
                    onGuardado(aviso)
                },
                onCerrar: { apartando = false }
            )
        }
        .sheet(isPresented: $moviendo) {
            HojaMovimiento(
                clave: nivel.product?.sku.nilSiVacio ?? "",
                onHecho: { aviso in
                    moviendo = false
                    onGuardado(aviso)
                },
                onCerrar: { moviendo = false }
            )
        }
        .task(id: nivel.reservado) { await cargarApartados() }
    }

    @MainActor
    private func cargarApartados() async {
        guard let productId = nivel.product?.id, productId > 0, (nivel.reservado ?? 0) > 0 else {
            apartados = []
            return
        }
        guard let leidos = try? await EscaneoRepository.shared.apartados(productId: productId) else { return }
        apartados = ApartadoReglas.deEsteAlmacen(leidos, almacenId: nivel.warehouse?.id)
    }

    private func etiquetaDeAccion(registra: Bool) -> String? {
        if pide { return "Pedir este material" }
        guard opera else { return nil }
        return registra ? "Registrar movimiento" : "Guardar mínimo"
    }

    private func accion(registra: Bool) -> (() -> Void)? {
        if pide { return { pidiendo = true } }
        guard opera else { return nil }
        return {
            if registra { moviendo = true } else { Task { await guardar() } }
        }
    }

    private var paraPedir: PiezaElegible? {
        guard let producto = nivel.product, producto.id > 0 else { return nil }
        let unidad: String = producto.unitName?.nilSiVacio ?? "pz"
        let libre: Double = max(0, (nivel.cantidad ?? 0) - (nivel.reservado ?? 0))
        return PiezaElegible(
            id: producto.id,
            nombre: nivel.titulo,
            detalle: libre > 0 ? "\(MaterialReglas.conUnidad(libre, unidad)) libres" : "Sin existencia libre",
            unidad: unidad,
            disponible: libre
        )
    }

    @MainActor
    private func guardar() async {
        guard let minimo = MinimoReglas.leer(texto), !guardando else { return }
        guardando = true
        error = nil
        defer { guardando = false }
        do {
            try await CoreExtrasRepository.shared.cambiarMinimo(nivelId: nivel.id, minimo: minimo)
            onGuardado(MinimoReglas.aviso(nivel.titulo, minimo))
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo actualizar el mínimo de stock")
        }
    }
}

/// Para qué está apartado y quién lo apartó: la cuenta «Apartado 80» sola no decía de quién era.
private struct ApartadosDeLaFicha: View {
    let lista: [ApartadoDeAlmacen]

    var body: some View {
        NxFormGroup(header: "Apartado para") {
            ForEach(Array(lista.enumerated()), id: \.offset) { indice, apartado in
                if indice > 0 { NxInsetDivider() }
                renglon(apartado)
            }
        }
    }

    private func renglon(_ a: ApartadoDeAlmacen) -> some View {
        let detalle: String? = ApartadoReglas.quienYHasta(a, vence: a.expiresAt.map { FlotillaRules.fechaCorta($0) })
        return HStack(alignment: .center, spacing: NxSpacing.s) {
            VStack(alignment: .leading, spacing: 2) {
                Text(ApartadoReglas.paraQue(a))
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                if let detalle {
                    Text(detalle)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Text(AlmacenReglas.cantidad(a.cantidad))
                .font(NxType.titleSmall)
                .monospacedDigit()
                .foregroundStyle(NxColors.fg)
        }
        .padding(.horizontal, NxSpacing.m)
        .padding(.vertical, NxSpacing.xs)
        .frame(minHeight: 44)
        .accessibilityElement(children: .combine)
    }
}

/// Qué entró y qué salió de este producto. Sin señal o sin movimientos lo dice en un renglón: la ficha se lee igual.
private struct UltimosMovimientos: View {
    let productId: Int

    @State private var lista: [MovimientoDeAlmacen]?
    @State private var fallo = false

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            Text("Últimos movimientos")
                .font(NxType.titleSmall)
                .foregroundStyle(NxColors.fg)
                .accessibilityAddTraits(.isHeader)
            if fallo {
                nota("No se pudieron leer.")
            } else if let lista {
                if lista.isEmpty {
                    nota("Sin movimientos registrados.")
                } else {
                    NxFormGroup {
                        ForEach(Array(lista.prefix(8).enumerated()), id: \.element.id) { indice, m in
                            if indice > 0 { NxInsetDivider() }
                            renglon(m)
                        }
                    }
                }
            } else {
                NxSkeletonBlock(height: 56)
            }
        }
        .task(id: productId) {
            do {
                lista = try await CoreExtrasRepository.shared.movimientosAlmacen(productId: productId)
            } catch is CancellationError {
                return
            } catch {
                fallo = true
            }
        }
    }

    private func nota(_ texto: String) -> some View {
        Text(texto).font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
    }

    /// La salida que se cargó a una actividad lleva a ella.
    private func renglon(_ m: MovimientoDeAlmacen) -> some View {
        let detalle = [AlmacenReglas.quienLoHizo(m), AlmacenReglas.cuando(iso: m.createdAt), AlmacenReglas.rutaMovimiento(m)]
            .compactMap { $0 }
            .joined(separator: " · ")
        return NxAbreFicha(ficha: m.activity?.id.map { .actividad($0) }, enHoja: true) { abre in
            HStack(spacing: NxSpacing.s) {
                VStack(alignment: .leading, spacing: 2) {
                    Text([AlmacenReglas.etiquetaMovimiento(m.type), AlmacenReglas.cantidad(m.cantidad)].compactMap { $0 }.joined(separator: " · "))
                        .font(NxType.bodyLarge)
                        .foregroundStyle(NxColors.fg)
                    Text(detalle)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .multilineTextAlignment(.leading)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if abre { NxChevronMaqueta() }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .frame(minHeight: 44)
            .accessibilityElement(children: .combine)
        }
    }
}

/// El código es de un producto que ya existe: se busca y se le liga. Desde ahí el lector lo reconoce.
struct HojaLigarCodigo: View {
    let codigo: String
    let onLigado: (String) -> Void
    let onCerrar: () -> Void

    @State private var consulta = ""
    @State private var encontrados: [ProductoCodigo]?
    @State private var buscando = false
    @State private var ligando = false
    @State private var porReemplazar: ProductoCodigo?
    @State private var error: String?

    var body: some View {
        NxSheet(
            title: "Ligar el código",
            size: .alta,
            dismissDisabled: ligando,
            onCancel: onCerrar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text("Elige de qué producto es el código \(codigo). Desde ahí el lector lo reconoce.")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                NxSearchField(text: $consulta, placeholder: "Buscar por nombre o clave")
                if let error { ErrorEnHoja(texto: error) }
                if let producto = porReemplazar {
                    NxPrimaryButton("Reemplazar el código") { Task { await ligar(producto, reemplazar: true) } }
                }
                if let estado = textoDeEstado {
                    Text(estado)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
                if !lista.isEmpty {
                    NxFormGroup {
                        ForEach(Array(lista.enumerated()), id: \.offset) { indice, producto in
                            if indice > 0 { NxInsetDivider() }
                            NxFila(
                                titulo: nombre(producto),
                                subtitulo: producto.sku?.nilSiVacio,
                                onClick: { Task { await ligar(producto) } }
                            )
                            .disabled(ligando)
                        }
                    }
                }
            }
        }
        .task(id: consulta) { await buscar() }
    }

    private var lista: [ProductoCodigo] { (encontrados ?? []).filter { $0.id != nil } }

    private var textoDeEstado: String? {
        if ligando { return "Ligando…" }
        if buscando { return "Buscando…" }
        if encontrados != nil, lista.isEmpty {
            return "Ningún producto coincide con «\(consulta.trimmingCharacters(in: .whitespaces))»."
        }
        return nil
    }

    private func nombre(_ p: ProductoCodigo) -> String { p.name?.nilSiVacio ?? p.sku?.nilSiVacio ?? "Producto sin nombre" }

    @MainActor
    private func buscar() async {
        let q = consulta.trimmingCharacters(in: .whitespacesAndNewlines)
        encontrados = nil
        buscando = false
        porReemplazar = nil
        guard q.count >= 2 else { return }
        try? await Task.sleep(nanoseconds: 300_000_000)
        guard !Task.isCancelled else { return }
        buscando = true
        error = nil
        do {
            let productos = try await EscaneoRepository.shared.buscarProductos(q)
            guard !Task.isCancelled else { return }
            encontrados = productos
        } catch {
            guard !Task.isCancelled else { return }
            self.error = error.toUserMessage(fallback: "No se pudo buscar el producto")
        }
        buscando = false
    }

    @MainActor
    private func ligar(_ producto: ProductoCodigo, reemplazar: Bool = false) async {
        guard let id = producto.id, !ligando else { return }
        ligando = true
        error = nil
        porReemplazar = nil
        defer { ligando = false }
        do {
            try await EscaneoRepository.shared.ligarCodigo(productId: id, codigo: codigo, reemplazar: reemplazar)
            onLigado(nombre(producto))
        } catch {
            let mensaje = error.toUserMessage(fallback: "No se pudo ligar el código al producto")
            self.error = mensaje
            if case ApiError.http(409, _) = error, MinimoReglas.pideReemplazo(409, mensaje) { porReemplazar = producto }
        }
    }
}
