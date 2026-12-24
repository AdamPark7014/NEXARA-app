import SwiftUI

/// Los lotes, con lo que caduca antes arriba. Quien opera el almacén registra uno nuevo. Espejo de `LotesYAlmacenes.kt`.
struct HojaLotes: View {
    let registra: Bool
    let onCerrar: () -> Void

    @State private var lotes: [LoteDeAlmacen]?
    @State private var error: String?
    @State private var nuevo = false

    var body: some View {
        NxSheet(title: "Lotes y caducidad", cancelLabel: "Cerrar", size: .completa, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if registra {
                    NxSecondaryButton("Nuevo lote", fullWidth: true) { nuevo = true }
                }
                if let error { NxErrorBlock(message: error, onRetry: { Task { await cargar() } }) }
                if let lotes {
                    lista(LotesReglas.ordenados(lotes))
                } else if error == nil {
                    NxSkeletonList(itemCount: 4, itemHeight: 56)
                }
            }
        }
        .task { await cargar() }
        .sheet(isPresented: $nuevo) {
            HojaNuevoLote(onCerrar: { nuevo = false }) {
                nuevo = false
                Task { await cargar() }
            }
        }
    }

    @ViewBuilder
    private func lista(_ filas: [LoteDeAlmacen]) -> some View {
        let hoy = NxFormat.apiDay(NxClock.now)
        if filas.isEmpty {
            Text("Todavía no hay lotes. Sirven para saber qué material caduca y cuándo.")
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        } else {
            NxFormGroup(header: LotesReglas.resumen(filas, hoy: hoy)) {
                ForEach(filas) { lote in
                    if lote.id != filas.first?.id { NxInsetDivider() }
                    renglon(lote, LotesReglas.caducidad(lote.expirationDate, hoy: hoy))
                }
            }
        }
    }

    private func renglon(_ lote: LoteDeAlmacen, _ caducidad: LotesReglas.Caducidad) -> some View {
        let nombre = lote.product?.name?.nilSiVacio ?? lote.product?.sku?.nilSiVacio ?? "Producto sin nombre"
        let detalle = LotesReglas.detalle(lote)
        let tinta = caducidad.vencido ? NxColors.dangerText : (caducidad.urgente ? NxColors.warningText : NxColors.muted)
        return VStack(alignment: .leading, spacing: NxSpacing.xxs) {
            Text(nombre)
                .font(NxType.bodyLarge)
                .foregroundStyle(NxColors.fg)
            if !detalle.isEmpty {
                Text(detalle)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
            Text(caducidad.texto)
                .font(NxType.bodySmall)
                .foregroundStyle(tinta)
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, NxSpacing.m)
        .padding(.vertical, NxSpacing.s)
        .accessibilityElement(children: .combine)
    }

    @MainActor
    private func cargar() async {
        error = nil
        do {
            lotes = try await AlmacenExtrasRepository.shared.lotes()
        } catch {
            guard !Task.isCancelled else { return }
            self.error = error.toUserMessage(fallback: "No se pudieron cargar los lotes")
        }
    }
}

private struct HojaNuevoLote: View {
    let onCerrar: () -> Void
    let onGuardado: () -> Void

    @State private var producto: Int?
    @State private var nombre = ""
    @State private var numero = ""
    @State private var fabricado = ""
    @State private var caduca = ""
    @State private var notas = ""
    @State private var error: String?
    @State private var guardando = false
    @State private var eligiendo = false
    @State private var preguntaSalir = false

    private var sucio: Bool { producto != nil || ![numero, fabricado, caduca, notas].allSatisfy(\.isEmpty) }

    var body: some View {
        NxSheet(
            title: "Nuevo lote",
            actionLabel: "Guardar",
            actionEnabled: sucio && !guardando,
            actionLoading: guardando,
            size: .alta,
            dismissDisabled: guardando,
            swipeDisabled: sucio,
            onCancel: { if sucio { preguntaSalir = true } else { onCerrar() } },
            onAction: { Task { await guardar() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: error)
                NxFormGroup {
                    NxFila(titulo: producto == nil ? "Elegir el producto" : nombre, chevron: true, onClick: { eligiendo = true })
                }
                CampoDelineado(etiqueta: "Número de lote", texto: $numero, maxLargo: 60)
                NxFechaCampo(label: "Fabricación (opcional)", value: $fabricado, fondoEtiqueta: NxColors.elevada)
                NxFechaCampo(label: "Caducidad (opcional)", value: $caduca, fondoEtiqueta: NxColors.elevada)
                CampoDelineado(etiqueta: "Notas (opcional)", texto: $notas, maxLargo: 300)
            }
            .disabled(guardando)
        }
        .onChange(of: [numero, fabricado, caduca]) { _, _ in error = nil }
        .sheet(isPresented: $eligiendo) {
            HojaElegirProducto(onCerrar: { eligiendo = false }) { id, elegido in
                eligiendo = false
                producto = id
                nombre = elegido
                error = nil
            }
        }
        .alert("¿Salir sin guardar?", isPresented: $preguntaSalir) {
            Button("Salir", role: .destructive) { onCerrar() }
            Button("Seguir", role: .cancel) {}
        } message: {
            Text("Se pierde lo que escribiste.")
        }
    }

    @MainActor
    private func guardar() async {
        guard !guardando else { return }
        error = LotesReglas.falta(numero: numero, producto: producto, fabricado: fabricado, caduca: caduca)
        guard error == nil, let producto else { return }
        guardando = true
        defer { guardando = false }
        let nota = notas.trimmingCharacters(in: .whitespacesAndNewlines)
        do {
            try await AlmacenExtrasRepository.shared.nuevoLote(LoteCuerpo(
                lotNumber: numero.trimmingCharacters(in: .whitespacesAndNewlines),
                productId: producto,
                expirationDate: caduca.isEmpty ? nil : caduca,
                manufacturingDate: fabricado.isEmpty ? nil : fabricado,
                notes: nota.isEmpty ? nil : nota
            ))
            onGuardado()
        } catch {
            self.error = LotesReglas.mensaje(error, choque: "Ya hay un lote con ese número", fallo: "No se pudo registrar el lote")
        }
    }
}

/// Los almacenes de la empresa: se da de alta uno o se corrige tocándolo.
struct HojaAlmacenes: View {
    let onCambio: () -> Void
    let onCerrar: () -> Void

    private struct Abierto: Identifiable {
        let id = UUID()
        let almacen: AlmacenFicha
    }

    @State private var almacenes: [AlmacenFicha]?
    @State private var error: String?
    @State private var abierto: Abierto?

    var body: some View {
        NxSheet(title: "Almacenes", cancelLabel: "Cerrar", size: .alta, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxSecondaryButton("Nuevo almacén", fullWidth: true) { abierto = Abierto(almacen: AlmacenFicha()) }
                if let error { NxErrorBlock(message: error, onRetry: { Task { await cargar() } }) }
                if let almacenes {
                    lista(almacenes)
                } else if error == nil {
                    NxSkeletonList(itemCount: 3, itemHeight: 56)
                }
            }
        }
        .task { await cargar() }
        .sheet(item: $abierto) { a in
            HojaAlmacen(antes: a.almacen, onCerrar: { abierto = nil }) {
                abierto = nil
                onCambio()
                Task { await cargar() }
            }
        }
    }

    @ViewBuilder
    private func lista(_ filas: [AlmacenFicha]) -> some View {
        if filas.isEmpty {
            Text("Todavía no hay almacenes. Da de alta el primero para registrar entradas.")
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        } else {
            NxFormGroup {
                ForEach(Array(filas.enumerated()), id: \.offset) { indice, almacen in
                    if indice > 0 { NxInsetDivider() }
                    NxFila(
                        titulo: almacen.name?.nilSiVacio ?? almacen.code?.nilSiVacio ?? "Almacén sin nombre",
                        subtitulo: LotesReglas.detalle(almacen).nilSiVacio,
                        chevron: true,
                        onClick: { abierto = Abierto(almacen: almacen) }
                    )
                }
            }
        }
    }

    @MainActor
    private func cargar() async {
        error = nil
        do {
            almacenes = try await AlmacenExtrasRepository.shared.almacenes()
        } catch {
            guard !Task.isCancelled else { return }
            self.error = error.toUserMessage(fallback: "No se pudieron cargar los almacenes")
        }
    }
}

private struct HojaAlmacen: View {
    let id: Int?
    let antes: AlmacenCuerpo
    let onCerrar: () -> Void
    let onGuardado: () -> Void

    @State private var nombre: String
    @State private var codigo: String
    @State private var ciudad: String
    @State private var direccion: String
    @State private var error: String?
    @State private var guardando = false
    @State private var preguntaSalir = false

    init(antes: AlmacenFicha, onCerrar: @escaping () -> Void, onGuardado: @escaping () -> Void) {
        let cuerpo = LotesReglas.cuerpo(antes)
        id = antes.id
        self.antes = cuerpo
        self.onCerrar = onCerrar
        self.onGuardado = onGuardado
        _nombre = State(initialValue: cuerpo.name)
        _codigo = State(initialValue: cuerpo.code)
        _ciudad = State(initialValue: cuerpo.city)
        _direccion = State(initialValue: cuerpo.address)
    }

    private var ahora: AlmacenCuerpo {
        LotesReglas.cuerpo(AlmacenFicha(code: codigo, name: nombre, address: direccion, city: ciudad))
    }

    private var sucio: Bool { ahora != antes }

    var body: some View {
        NxSheet(
            title: id == nil ? "Nuevo almacén" : "Corregir almacén",
            actionLabel: "Guardar",
            actionEnabled: sucio && !ahora.name.isEmpty && !guardando,
            actionLoading: guardando,
            size: .alta,
            dismissDisabled: guardando,
            swipeDisabled: sucio,
            onCancel: { if sucio { preguntaSalir = true } else { onCerrar() } },
            onAction: { Task { await guardar() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: error)
                CampoDelineado(etiqueta: "Nombre", texto: $nombre, maxLargo: 200)
                CampoDelineado(
                    etiqueta: "Código (opcional)",
                    texto: $codigo,
                    ayuda: "Si lo dejas vacío, se arma con el nombre.",
                    mayusculas: true,
                    maxLargo: 20
                )
                CampoDelineado(etiqueta: "Ciudad (opcional)", texto: $ciudad, maxLargo: 120)
                CampoDelineado(etiqueta: "Dirección (opcional)", texto: $direccion, maxLargo: 300)
            }
            .disabled(guardando)
        }
        .onChange(of: ahora) { _, _ in error = nil }
        .alert("¿Salir sin guardar?", isPresented: $preguntaSalir) {
            Button("Salir", role: .destructive) { onCerrar() }
            Button("Seguir", role: .cancel) {}
        } message: {
            Text("Se pierde lo que escribiste.")
        }
    }

    @MainActor
    private func guardar() async {
        guard !guardando else { return }
        guardando = true
        error = nil
        defer { guardando = false }
        do {
            try await AlmacenExtrasRepository.shared.guardarAlmacen(id, ahora)
            onGuardado()
        } catch {
            self.error = LotesReglas.mensaje(
                error, choque: "Ya hay un almacén con ese código: escribe otro", fallo: "No se pudo guardar el almacén"
            )
        }
    }
}
