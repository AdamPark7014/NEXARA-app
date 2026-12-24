import SwiftUI

/// Lo que falta por pedir y los conteos físicos (Android `ConteoAlmacenViewModel`). Vive aparte de la carga de Almacén:
/// si falla, la pantalla se ve como siempre.
@MainActor
final class ConteoAlmacenModelo: ObservableObject {
    @Published private(set) var resumen: ResumenAlmacen?
    /// El conteo abierto en la hoja; sus renglones ya vienen ordenados y así se quedan mientras se cuenta.
    @Published private(set) var conteo: ConteoFisico?
    @Published private(set) var captura: [Int: String] = [:]
    @Published private(set) var cargando = false
    @Published private(set) var ocupado = false
    /// Lo que falló al abrir la hoja, con «Reintentar».
    @Published private(set) var errorAlAbrir: String?
    @Published var error: String?
    /// «Captura guardada», dentro de la hoja.
    @Published private(set) var guardado = false
    @Published var aviso: String?

    private let repo = AlmacenResumenRepository.shared

    var items: [RenglonConteo] { conteo?.items ?? [] }
    var sinGuardar: Bool { ResumenAlmacenReglas.sinGuardar(items, captura) }

    func cargar() async {
        guard let r = try? await repo.resumen() else { return }
        resumen = r
    }

    func abrir(_ id: Int) async {
        soltar()
        cargando = true
        defer { cargando = false }
        do {
            var c = try await repo.conteo(id: id)
            c.items = ResumenAlmacenReglas.ordenar(c.items ?? [])
            conteo = c
            captura = ResumenAlmacenReglas.capturaInicial(items)
        } catch {
            errorAlAbrir = error.toUserMessage(fallback: "No se pudo abrir el conteo")
        }
    }

    func soltar() {
        conteo = nil
        captura = [:]
        errorAlAbrir = nil
        error = nil
        guardado = false
    }

    func escribir(_ productId: Int, _ texto: String) {
        guard captura[productId] ?? "" != texto else { return }
        captura[productId] = texto
        error = nil
        guardado = false
    }

    func guardar() async {
        guard let id = idListo() else { return }
        let salio = await lanzar(fallo: "No se pudo guardar. Lo que contaste sigue aquí.") { try await self.guardarLoEscrito(id) }
        guardado = salio
    }

    /// Guarda lo escrito y ajusta las existencias. `true` si se cerró.
    func cerrar() async -> Bool {
        guard let id = idListo() else { return false }
        return await lanzar(fallo: "No se pudo cerrar el conteo. Lo que contaste sigue aquí.") {
            try await self.guardarLoEscrito(id)
            try await self.repo.cerrar(id: id)
            self.aviso = "Conteo cerrado: las diferencias ya se ajustaron en el stock"
        }
    }

    func cancelar() async -> Bool {
        guard let id = conteo?.id else { return false }
        return await lanzar(fallo: "No se pudo cancelar el conteo") {
            try await self.repo.cancelar(id: id)
            self.aviso = "Conteo cancelado"
        }
    }

    func programar(almacenId: Int, dia: String, notas: String) async -> Bool {
        await lanzar(fallo: "No se pudo programar el conteo") {
            let limpias = notas.trimmingCharacters(in: .whitespacesAndNewlines)
            try await self.repo.programar(almacenId: almacenId, dia: dia, notas: limpias.isEmpty ? nil : limpias)
            self.aviso = "Conteo programado"
        }
    }

    /// El conteo abierto, si lo escrito se puede guardar; si no, dice qué renglón revisar.
    private func idListo() -> Int? {
        if let malo = ResumenAlmacenReglas.capturaMala(items, captura) {
            error = malo
            return nil
        }
        return conteo?.id
    }

    private func guardarLoEscrito(_ id: Int) async throws {
        guard sinGuardar else { return }
        var nuevo = try await repo.capturar(id: id, items: ResumenAlmacenReglas.cuerpo(items, captura))
        // El orden no cambia al guardar: quien cuenta va siguiendo el anaquel.
        var orden: [Int: Int] = [:]
        for (i, item) in items.enumerated() { orden[item.id] = i }
        nuevo.items = (nuevo.items ?? []).sorted { (orden[$0.id] ?? .max) < (orden[$1.id] ?? .max) }
        conteo = nuevo
    }

    private func lanzar(fallo: String, _ trabajo: () async throws -> Void) async -> Bool {
        guard !ocupado else { return false }
        ocupado = true
        error = nil
        guardado = false
        defer { ocupado = false }
        do {
            try await trabajo()
            await cargar()
            return true
        } catch {
            self.error = error.toUserMessage(fallback: fallo)
            await cargar()
            return false
        }
    }
}

// MARK: - Bajo el mínimo

/// Lo que está bajo el mínimo: cuánto queda, si ya se pidió y, a quien puede pedir compras, «Pedir».
struct FaltantesDeAlmacen: View {
    let filas: [FaltanteAlmacen]
    let puedePedir: Bool
    let onPedir: ([FaltanteAlmacen]) -> Void

    var body: some View {
        let sinPedir = ResumenAlmacenReglas.sinPedir(filas)
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            MoreCabecera(
                titulo: AlmacenReglas.tituloLista(.bajoMinimo, total: filas.count),
                subtitulo: AlmacenReglas.subtituloLista(.bajoMinimo, agotados: filas.filter(ResumenAlmacenReglas.agotado).count)
            )
            if puedePedir && sinPedir.count > 1 {
                NxTextButton("Pedir los \(sinPedir.count) a Compras") { onPedir(sinPedir) }
            }
            NxAgrupadaLista(filas) { f in
                FilaFaltante(faltante: f, onPedir: puedePedir && f.pedido == nil ? { onPedir([f]) } : nil)
            }
        }
    }
}

private struct FilaFaltante: View {
    let faltante: FaltanteAlmacen
    let onPedir: (() -> Void)?

    var body: some View {
        let chip = ResumenAlmacenReglas.chip(faltante)
        let tono: NxTone = ResumenAlmacenReglas.agotado(faltante) ? .danger : .warning
        MoreTarjeta {
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                HStack(alignment: .firstTextBaseline, spacing: NxSpacing.s) {
                    Text(ResumenAlmacenReglas.titulo(faltante))
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    NxStatusChip(text: chip.texto, tone: chip.tono == .info ? .info : tono)
                }
                Text(ResumenAlmacenReglas.detalle(faltante))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                NxProgressBar(valor: ResumenAlmacenReglas.avance(faltante), tint: tono.solid)
                    .padding(.top, NxSpacing.xxs)
                if let onPedir { NxTextButton("Pedir", action: onPedir) }
            }
        }
        .accessibilityElement(children: onPedir == nil ? .combine : .contain)
    }
}

// MARK: - Conteo

/// El conteo que toca, o que hace falta uno. El botón solo a quien puede mover el inventario.
struct ConteoBloque: View {
    private enum Hoja: Identifiable {
        case contar(Int), programar

        var id: Int {
            switch self {
            case .contar(let id): return id
            case .programar: return -1
            }
        }
    }

    @ObservedObject var modelo: ConteoAlmacenModelo
    let resumen: ResumenAlmacen
    let aviso: ResumenAlmacenReglas.AvisoDeConteo
    let niveles: [StockNivel]
    let onAjustado: () -> Void

    @State private var hoja: Hoja?

    var body: some View {
        MoreTarjeta {
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                Text(aviso.titulo)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                Text(aviso.detalle)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                if resumen.puede?.mover == true {
                    NxTextButton(aviso.boton) {
                        modelo.error = nil
                        hoja = resumen.conteo?.toca.map { Hoja.contar($0.id) } ?? .programar
                    }
                }
            }
        }
        .sheet(item: $hoja) { cual in
            switch cual {
            case .contar(let id):
                HojaConteo(id: id, modelo: modelo, onAjustado: onAjustado) {
                    hoja = nil
                    modelo.soltar()
                }
            case .programar:
                HojaProgramarConteo(modelo: modelo, hoy: resumen.hoy ?? "", niveles: niveles) { hoja = nil }
            }
        }
    }
}

private struct HojaConteo: View {
    private enum Pregunta: String, Identifiable {
        case salir, cerrar, cancelar
        var id: String { rawValue }
    }

    /// Cuántos renglones se pintan de entrada: un almacén entero en una hoja se siente lento.
    private static let porTanda = 50

    let id: Int
    @ObservedObject var modelo: ConteoAlmacenModelo
    let onAjustado: () -> Void
    let onSalir: () -> Void

    @State private var consulta = ""
    @State private var tope = HojaConteo.porTanda
    @State private var pregunta: Pregunta?

    private var abierto: Bool { modelo.conteo != nil }

    private var filas: [RenglonConteo] {
        let q = consulta.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return modelo.items }
        return modelo.items.filter { r in
            [r.product?.name, r.product?.sku].compactMap { $0?.lowercased() }.contains { $0.contains(q) }
        }
    }

    var body: some View {
        NxSheet(
            title: modelo.conteo?.warehouse?.name.map { "Conteo · \($0)" } ?? "Conteo",
            cancelLabel: "Salir",
            actionLabel: abierto ? "Guardar" : nil,
            actionEnabled: modelo.sinGuardar && !modelo.ocupado,
            actionLoading: modelo.ocupado,
            size: .completa,
            dismissDisabled: modelo.ocupado,
            swipeDisabled: modelo.sinGuardar,
            onCancel: { if modelo.sinGuardar { pregunta = .salir } else { onSalir() } },
            onAction: { Task { await modelo.guardar() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: modelo.error)
                if modelo.guardado {
                    Text("Captura guardada")
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.brandText)
                }
                if modelo.cargando {
                    NxSkeletonList(itemCount: 6, itemHeight: 72)
                } else if let error = modelo.errorAlAbrir {
                    NxErrorBlock(message: error, onRetry: { Task { await modelo.abrir(id) } })
                } else if abierto {
                    contenido
                }
            }
        }
        .task { await modelo.abrir(id) }
        .alert(
            titulo(pregunta),
            isPresented: Binding(get: { pregunta != nil }, set: { if !$0 { pregunta = nil } }),
            presenting: pregunta
        ) { cual in
            Button(boton(cual), role: .destructive) { confirmar(cual) }
            Button("Volver", role: .cancel) {}
        } message: { cual in
            Text(explicacion(cual))
        }
    }

    @ViewBuilder
    private var contenido: some View {
        let visibles = filas
        Text(ResumenAlmacenReglas.progreso(modelo.items, modelo.captura))
            .font(NxType.bodySmall)
            .foregroundStyle(NxColors.muted)
        if modelo.items.count > 6 {
            NxSearchField(text: $consulta, placeholder: "Buscar por producto o SKU")
        }
        if visibles.isEmpty {
            Text("Ningún artículo coincide con «\(consulta)».")
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.muted)
        }
        ForEach(visibles.prefix(tope)) { r in
            FilaDeConteo(renglon: r, texto: texto(de: r.productId), habilitado: !modelo.ocupado)
        }
        if visibles.count > tope {
            NxTextButton("Mostrar más") { tope += Self.porTanda }
        }
        if !ResumenAlmacenReglas.cuerpo(modelo.items, modelo.captura).isEmpty {
            Button("Cerrar y ajustar") { pregunta = .cerrar }
                .buttonStyle(HerrBotonContornoStyle(anchoCompleto: true))
                .disabled(modelo.ocupado)
        }
        NxTextButton("Cancelar conteo", tint: NxColors.dangerText) { pregunta = .cancelar }
            .disabled(modelo.ocupado)
    }

    private func texto(de productId: Int) -> Binding<String> {
        Binding(get: { modelo.captura[productId] ?? "" }, set: { modelo.escribir(productId, $0) })
    }

    private func titulo(_ cual: Pregunta?) -> String {
        switch cual {
        case .cerrar: return "¿Cerrar el conteo?"
        case .cancelar: return "¿Cancelar el conteo?"
        default: return "¿Salir sin guardar?"
        }
    }

    private func explicacion(_ cual: Pregunta) -> String {
        switch cual {
        case .salir: return "Se pierde lo que contaste desde la última vez que guardaste."
        case .cerrar: return ResumenAlmacenReglas.avisoDeCierre(modelo.items, modelo.captura)
        case .cancelar: return "Lo capturado se descarta y el stock no cambia."
        }
    }

    private func boton(_ cual: Pregunta) -> String {
        switch cual {
        case .salir: return "Salir"
        case .cerrar: return "Cerrar y ajustar"
        case .cancelar: return "Cancelar conteo"
        }
    }

    private func confirmar(_ cual: Pregunta) {
        switch cual {
        case .salir:
            onSalir()
        case .cerrar:
            Task {
                if await modelo.cerrar() {
                    onSalir()
                    onAjustado()
                }
            }
        case .cancelar:
            Task { if await modelo.cancelar() { onSalir() } }
        }
    }
}

private struct FilaDeConteo: View {
    let renglon: RenglonConteo
    @Binding var texto: String
    let habilitado: Bool

    var body: some View {
        HStack(alignment: .center, spacing: NxSpacing.m) {
            VStack(alignment: .leading, spacing: NxSpacing.xxs) {
                Text(ResumenAlmacenReglas.nombre(renglon))
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                if let sku = renglon.product?.sku, !sku.isEmpty {
                    Text(sku)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
                Text(ResumenAlmacenReglas.comparacion(renglon, texto: texto))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            CampoDelineado(etiqueta: "Hay", texto: $texto, teclado: .decimalPad, habilitado: habilitado, maxLargo: 12)
                .frame(width: 112)
        }
    }
}

private struct HojaProgramarConteo: View {
    @ObservedObject var modelo: ConteoAlmacenModelo
    let niveles: [StockNivel]
    let onCerrar: () -> Void

    @State private var almacen: Int?
    @State private var dia: String
    @State private var notas = ""

    init(modelo: ConteoAlmacenModelo, hoy: String, niveles: [StockNivel], onCerrar: @escaping () -> Void) {
        self.modelo = modelo
        self.niveles = niveles
        self.onCerrar = onCerrar
        let unicos = Set(niveles.compactMap { $0.warehouse?.id })
        _almacen = State(initialValue: unicos.count == 1 ? unicos.first : nil)
        _dia = State(initialValue: hoy)
    }

    /// Solo los almacenes con existencias: en uno vacío no hay nada que contar.
    private var almacenes: [(valor: Int?, texto: String)] {
        var vistos = Set<Int>()
        return niveles.compactMap { nivel -> (valor: Int?, texto: String)? in
            guard let a = nivel.warehouse, vistos.insert(a.id).inserted else { return nil }
            return (valor: a.id, texto: a.name.isEmpty ? a.code : a.name)
        }
    }

    var body: some View {
        NxSheet(
            title: "Programar conteo",
            actionLabel: "Programar",
            actionEnabled: almacen != nil && !dia.isEmpty && !modelo.ocupado,
            actionLoading: modelo.ocupado,
            disabledReason: modelo.ocupado ? nil : (almacen == nil ? "Elige el almacén" : "Elige el día"),
            size: .alta,
            dismissDisabled: modelo.ocupado,
            onCancel: onCerrar,
            onAction: {
                guard let almacen else { return }
                Task { if await modelo.programar(almacenId: almacen, dia: dia, notas: notas) { onCerrar() } }
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: modelo.error)
                Text("Almacén")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                OpcionesEnChips(opciones: almacenes, elegida: almacen) { almacen = $0 }
                NxFechaCampo(label: "¿Qué día se cuenta?", value: $dia, permitirLimpiar: false, fondoEtiqueta: NxColors.elevada)
                CampoDelineado(
                    etiqueta: "Notas (opcional)",
                    texto: $notas,
                    multilinea: true,
                    minLineas: 2,
                    habilitado: !modelo.ocupado,
                    maxLargo: 500
                )
            }
        }
    }
}
