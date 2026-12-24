import SwiftUI

/// Aparta material para un trabajo sin sacarlo, y enseña lo que ya está apartado para poder liberarlo.
/// Espejo de `ApartarMaterial.kt` en Android.
struct HojaApartar: View {
    let nivel: StockNivel
    let onHecho: (String) -> Void
    let onCerrar: () -> Void

    @State private var opciones: [ApartadoReglas.Opcion]?
    @State private var apartados: [ApartadoDeAlmacen] = []
    @State private var falloDeCarga: String?
    @State private var almacenId: Int?
    @State private var cantidadTexto = ""
    @State private var motivo = ""
    @State private var vence = ""
    @State private var error: String?
    @State private var ocupado = false
    @State private var porLiberar: ApartadoDeAlmacen?

    private var almacen: ApartadoReglas.Opcion? {
        let lista = opciones ?? []
        if let elegido = lista.first(where: { $0.id == almacenId }) { return elegido }
        return lista.count == 1 ? lista.first : nil
    }

    private var hayDeDonde: Bool { !(opciones ?? []).isEmpty }

    var body: some View {
        NxSheet(
            title: "Apartar material",
            actionLabel: "Apartar",
            actionEnabled: hayDeDonde && !ocupado,
            actionLoading: ocupado,
            size: .alta,
            dismissDisabled: ocupado,
            onCancel: onCerrar,
            onAction: { Task { await apartar() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text(nivel.titulo)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                Text("Se queda en el almacén, pero nadie más puede contar con él.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                if !apartados.isEmpty { yaApartado }
                formulario
                if let error { ErrorEnHoja(texto: error) }
            }
        }
        .task { if opciones == nil { await cargar() } }
        .alert(
            "¿Liberar lo apartado?",
            isPresented: Binding(get: { porLiberar != nil }, set: { if !$0 { porLiberar = nil } }),
            presenting: porLiberar
        ) { apartado in
            Button("Liberar") { Task { await liberar(apartado) } }
            Button("Cancelar", role: .cancel) { porLiberar = nil }
        } message: { apartado in
            Text("Se regresan \(ApartadoReglas.titulo(apartado)) de «\(nivel.titulo)» a lo disponible.")
        }
    }

    private var yaApartado: some View {
        NxFormGroup(header: "Ya apartado") {
            ForEach(Array(apartados.enumerated()), id: \.offset) { indice, apartado in
                if indice > 0 { NxInsetDivider() }
                HStack(alignment: .center, spacing: NxSpacing.s) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(ApartadoReglas.titulo(apartado))
                            .font(NxType.bodyMedium)
                            .foregroundStyle(NxColors.fg)
                        Text(ApartadoReglas.detalle(
                            apartado, vence: apartado.expiresAt.map { FlotillaRules.fechaCorta($0) }
                        ))
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    NxTextButton("Liberar") { porLiberar = apartado }
                        .disabled(ocupado)
                }
                .padding(.horizontal, NxSpacing.m)
                .padding(.vertical, NxSpacing.xs)
            }
        }
    }

    @ViewBuilder
    private var formulario: some View {
        if let opciones {
            if opciones.isEmpty {
                Text("No queda nada sin apartar de este artículo.")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
            } else {
                Text("¿De qué almacén?")
                    .font(NxType.labelMedium)
                    .foregroundStyle(NxColors.muted)
                NxFormGroup {
                    NxChoiceList(
                        opciones: opciones.map {
                            NxOpcion(
                                id: $0.id, titulo: $0.nombre,
                                detalle: "\(CoreExtrasFormato.numero($0.disponible)) sin apartar"
                            )
                        },
                        seleccion: almacen?.id,
                        habilitado: !ocupado,
                        onSelect: { almacenId = $0 }
                    )
                }
                CampoDelineado(
                    etiqueta: "Cantidad", texto: $cantidadTexto, teclado: .decimalPad, habilitado: !ocupado, maxLargo: 12
                )
                CampoDelineado(
                    etiqueta: "¿Para qué? Cotización, proyecto o cliente", texto: $motivo, habilitado: !ocupado, maxLargo: 300
                )
                NxFechaCampo(label: "Vence (opcional)", value: $vence)
            }
        } else if let falloDeCarga {
            NxErrorBlock(message: falloDeCarga, onRetry: { Task { await cargar() } })
        } else {
            NxSkeletonList(itemCount: 3, itemHeight: 56)
        }
    }

    @MainActor
    private func cargar() async {
        falloDeCarga = nil
        do {
            apartados = try await EscaneoRepository.shared.apartados(productId: nivel.product?.id ?? 0)
            let producto = try await EscaneoRepository.shared.productoPorCodigo(nivel.product?.sku ?? "")
            opciones = ApartadoReglas.opciones(producto.existencias)
        } catch is CancellationError {
            return
        } catch {
            falloDeCarga = error.toUserMessage(fallback: "No se pudo abrir el artículo")
        }
    }

    @MainActor
    private func apartar() async {
        guard !ocupado else { return }
        let cantidad = CodigoBarras.parseCantidad(cantidadTexto)
        if let invalido = ApartadoReglas.error(cantidad: cantidad, almacen: almacen, motivo: motivo) {
            error = invalido
            return
        }
        guard let cantidad, let almacen, let productId = nivel.product?.id else { return }
        ocupado = true
        error = nil
        defer { ocupado = false }
        do {
            try await EscaneoRepository.shared.apartar(ApartarBody(
                productId: productId,
                warehouseId: almacen.id,
                quantity: cantidad,
                reason: motivo.trimmingCharacters(in: .whitespacesAndNewlines),
                expiresAt: vence.isEmpty ? nil : vence
            ))
            onHecho("Apartado: \(CoreExtrasFormato.numero(cantidad)) de \(nivel.titulo).")
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo apartar el material")
        }
    }

    @MainActor
    private func liberar(_ apartado: ApartadoDeAlmacen) async {
        porLiberar = nil
        guard !ocupado else { return }
        ocupado = true
        error = nil
        defer { ocupado = false }
        do {
            try await EscaneoRepository.shared.liberarApartado(id: apartado.id)
            onHecho("Liberado: \(ApartadoReglas.titulo(apartado)), de \(nivel.titulo).")
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo liberar lo apartado")
        }
    }
}
