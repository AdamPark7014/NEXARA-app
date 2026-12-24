import SwiftUI

/// Lo que viene en camino y la recepción que se está mandando.
@MainActor
final class PorRecibirModelo: ObservableObject {
    @Published private(set) var puedeRecibir = false
    @Published private(set) var ordenes: [OrdenPorRecibir] = []
    @Published private(set) var almacenes: [AlmacenDestino] = []
    @Published private(set) var recibidas: [RecepcionReciente] = []
    @Published private(set) var enviando = false
    @Published var error: String?
    @Published var aviso: String?

    var visible: Bool { puedeRecibir && (!ordenes.isEmpty || !recibidas.isEmpty || aviso != nil) }

    /// Si falla (sin señal, un servidor anterior sin esta ruta), Almacén se ve como siempre: esto es un extra.
    func cargar() async {
        guard let r = try? await PorRecibirRepository.shared.listar() else { return }
        puedeRecibir = r.puedeRecibir == true
        ordenes = r.ordenes ?? []
        almacenes = r.almacenes ?? []
        recibidas = r.recibidas ?? []
    }

    /// `true` si quedó registrada.
    func recibir(_ o: OrdenPorRecibir, _ cuerpo: RecibirOrdenCuerpo) async -> Bool {
        guard !enviando else { return false }
        enviando = true
        error = nil
        defer { enviando = false }
        do {
            let r = try await PorRecibirRepository.shared.recibir(ordenId: o.id, cuerpo)
            let como = r.completa == true ? "completa" : "en parte"
            aviso = "\(r.orden ?? o.folio ?? "Orden") recibida \(como). Recepción \(r.folio ?? "")."
            await cargar()
            return true
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo registrar. Lo que escribiste sigue aquí.")
            await cargar()
            return false
        }
    }
}

/// El bloque de Almacén: lo que viene en camino y lo recibido hace poco. Solo se pinta a quien puede recibir.
struct PorRecibirBloque: View {
    @ObservedObject var modelo: PorRecibirModelo
    let onRecibido: () -> Void

    @State private var viendo = false

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            if let aviso = modelo.aviso {
                MoreAvisoDesactualizado(mensaje: aviso) { modelo.aviso = nil }
            }
            if !modelo.ordenes.isEmpty || !modelo.recibidas.isEmpty {
                NxFormGroup {
                    NxFila(
                        titulo: "Por recibir",
                        subtitulo: PorRecibirReglas.cuenta(modelo.ordenes),
                        chevron: true,
                        onClick: {
                            modelo.error = nil
                            viendo = true
                        }
                    )
                }
            }
        }
        .sheet(isPresented: $viendo) {
            HojaPorRecibir(modelo: modelo, onRecibido: onRecibido) { viendo = false }
        }
    }
}

/// Las órdenes; al tocar una se captura ahí mismo, sin apilar otra hoja encima.
private struct HojaPorRecibir: View {
    @ObservedObject var modelo: PorRecibirModelo
    let onRecibido: () -> Void
    let onCerrar: () -> Void

    @State private var orden: OrdenPorRecibir?
    @State private var recibida: RecepcionReciente?

    var body: some View {
        if let orden {
            CapturaDeRecepcion(orden: orden, modelo: modelo) { registrada in
                if registrada {
                    onRecibido()
                    onCerrar()
                } else {
                    self.orden = nil
                }
            }
        } else if let recibida {
            NxSheet(title: recibida.folio ?? "Recepción", cancelLabel: "Volver", size: .completa, onCancel: { self.recibida = nil }) {
                VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                    Text([recibida.orden, recibida.proveedor, recibida.quien.map { "la recibió \($0)" }].compactMap { $0 }.joined(separator: " · "))
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                    ForEach(Array(PorRecibirReglas.articulos(recibida).enumerated()), id: \.offset) { _, texto in
                        Text(texto)
                            .font(NxType.titleSmall)
                            .foregroundStyle(NxColors.fg)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    CorregirBoton(modulo: .recepcion, registro: String(recibida.id), alAbrir: true) {
                        Task { await modelo.cargar() }
                        onRecibido()
                        onCerrar()
                    }
                }
            }
        } else {
            NxSheet(title: "Por recibir", cancelLabel: "Cerrar", size: .completa, onCancel: onCerrar) {
                VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                    if !modelo.ordenes.isEmpty { enCamino }
                    if !modelo.recibidas.isEmpty { hacePoco }
                }
            }
        }
    }

    private var enCamino: some View {
        NxFormGroup {
            ForEach(modelo.ordenes) { o in
                if o.id != modelo.ordenes.first?.id { NxInsetDivider() }
                NxFila(
                    titulo: o.folio ?? "Orden",
                    subtitulo: renglon(o),
                    chevron: true,
                    onClick: {
                        modelo.error = nil
                        orden = o
                    }
                )
            }
        }
    }

    private var hacePoco: some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            Text("Recibido hace poco")
                .font(NxType.titleSmall)
                .foregroundStyle(NxColors.fg)
            NxFormGroup {
                ForEach(modelo.recibidas) { r in
                    if r.id != modelo.recibidas.first?.id { NxInsetDivider() }
                    NxFila(
                        titulo: r.folio ?? "Recepción",
                        subtitulo: [PorRecibirReglas.resumen(r), HerramientasReglas.fechaCorta(r.dia)].filter { !$0.isEmpty }.joined(separator: " · "),
                        chevron: true,
                        onClick: { recibida = r }
                    )
                }
            }
        }
    }

    private func renglon(_ o: OrdenPorRecibir) -> String {
        let dia = HerramientasReglas.fechaCorta(o.esperada)
        let cuando = dia.isEmpty ? nil : (o.atrasada == true ? "atrasada, era el \(dia)" : "para el \(dia)")
        return [PorRecibirReglas.resumen(o), cuando].compactMap { $0 }.joined(separator: " · ")
    }
}

private struct CapturaDeRecepcion: View {
    let orden: OrdenPorRecibir
    @ObservedObject var modelo: PorRecibirModelo
    /// `true` si se registró; `false` si se regresó a la lista.
    let onTerminar: (Bool) -> Void

    @State private var captura: [Int: String]
    @State private var almacenId: Int?
    @State private var nota = ""
    @State private var confirmando = false
    @State private var preguntaSalir = false
    private let inicial: [Int: String]

    init(orden: OrdenPorRecibir, modelo: PorRecibirModelo, onTerminar: @escaping (Bool) -> Void) {
        self.orden = orden
        self.modelo = modelo
        self.onTerminar = onTerminar
        let arranque = PorRecibirReglas.inicial(orden)
        inicial = arranque
        _captura = State(initialValue: arranque)
        _almacenId = State(initialValue: modelo.almacenes.first?.id)
    }

    private var porPerder: Bool { captura != inicial || !nota.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    private var almacen: String? { modelo.almacenes.first { $0.id == almacenId }?.nombre }

    var body: some View {
        NxSheet(
            title: orden.folio ?? "Recibir",
            cancelLabel: "Volver",
            actionLabel: "Registrar",
            actionEnabled: !modelo.enviando,
            actionLoading: modelo.enviando,
            size: .completa,
            dismissDisabled: modelo.enviando,
            swipeDisabled: porPerder,
            onCancel: { if porPerder { preguntaSalir = true } else { onTerminar(false) } },
            onAction: revisar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: modelo.error)
                if let proveedor = orden.proveedor {
                    Text(proveedor)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.muted)
                }
                ForEach(orden.partidas ?? []) { p in renglon(p) }
                if modelo.almacenes.count > 1 {
                    ElegirEnMenu(etiqueta: "¿A qué almacén entra?", valor: almacen, vacio: "Elige uno") {
                        ForEach(modelo.almacenes) { a in
                            Button(a.nombre ?? "Almacén") { almacenId = a.id }
                        }
                    }
                }
                CampoDelineado(
                    etiqueta: "Nota (opcional): remisión, algo dañado…",
                    texto: $nota,
                    multilinea: true,
                    minLineas: 2,
                    habilitado: !modelo.enviando,
                    maxLargo: 1000
                )
            }
        }
        .onChange(of: captura) { _, _ in modelo.error = nil }
        .alert("¿Registrar lo que llegó?", isPresented: $confirmando) {
            Button("Registrar") { Task { await registrar() } }
            Button("Volver", role: .cancel) {}
        } message: {
            Text("\(PorRecibirReglas.loQueFaltara(orden, captura)) Si te equivocas, la deshaces en «Recibido hace poco».")
        }
        .alert("¿Salir sin registrar?", isPresented: $preguntaSalir) {
            Button("Salir", role: .destructive) { onTerminar(false) }
            Button("Seguir", role: .cancel) {}
        } message: {
            Text("Se pierde lo que escribiste.")
        }
    }

    private func renglon(_ p: PartidaPorRecibir) -> some View {
        HStack(alignment: .center, spacing: NxSpacing.s) {
            VStack(alignment: .leading, spacing: NxSpacing.xxs) {
                Text(PorRecibirReglas.nombre(p))
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                Text(PorRecibirReglas.avance(p))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                if p.enCatalogo == false {
                    Text("No está en el catálogo: no suma existencias")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            CampoDelineado(
                etiqueta: "Llegó",
                texto: Binding(get: { captura[p.id] ?? "" }, set: { captura[p.id] = $0 }),
                teclado: .decimalPad,
                habilitado: !modelo.enviando,
                maxLargo: 12
            )
            .frame(width: 104)
        }
    }

    private func revisar() {
        if let problema = PorRecibirReglas.problema(orden, captura) {
            modelo.error = problema
        } else {
            confirmando = true
        }
    }

    private func registrar() async {
        let cuerpo = PorRecibirReglas.cuerpo(orden, captura, almacenId: almacenId, nota: nota)
        if await modelo.recibir(orden, cuerpo) { onTerminar(true) }
    }
}
