import SwiftUI

/// Los pedidos de compra de quien mira y el que está mandando.
@MainActor
final class PedirCompraModelo: ObservableObject {
    /// Lo último que dijo el servidor para esta cuenta: sin esto, los accesos rápidos cambiaban de lugar bajo el dedo.
    @Published private(set) var puedePedir = UserDefaults.standard.bool(forKey: PedirCompraModelo.clave)
    @Published private(set) var pedidos: [PedidoCompra] = []
    @Published private(set) var enviando = false
    @Published var error: String?
    @Published var aviso: String?

    /// Si falla (sin señal, un servidor anterior sin esta ruta), Almacén se ve como siempre: esto es un extra.
    func cargar() async {
        guard let r = try? await PedidosCompraRepository.shared.mios() else { return }
        let puede = r.puedePedir == true
        if puede != puedePedir { puedePedir = puede }
        UserDefaults.standard.set(puede, forKey: Self.clave)
        pedidos = r.pedidos ?? []
    }

    private static var clave: String { "nexara_puede_pedir_compra_\(SessionStore.shared.currentUser?.id ?? "")" }

    /// `true` si se mandó.
    func pedir(_ f: PedirCompraReglas.Formulario) async -> Bool {
        if let falta = PedirCompraReglas.falta(f) {
            error = falta
            return false
        }
        return await enviar(fallo: "No se pudo mandar el pedido. Lo que escribiste sigue aquí.") {
            let p = try await PedidosCompraRepository.shared.pedir(PedirCompraReglas.cuerpo(f))
            return "\(p.folio ?? "Pedido") enviado. Te avisamos cuando lo decidan."
        }
    }

    func cancelar(_ p: PedidoCompra) async {
        _ = await enviar(fallo: "No se pudo cancelar el pedido") {
            try await PedidosCompraRepository.shared.cancelar(id: p.id)
            return "Pedido cancelado."
        }
    }

    private func enviar(fallo: String, _ accion: () async throws -> String) async -> Bool {
        guard !enviando else { return false }
        enviando = true
        error = nil
        defer { enviando = false }
        do {
            aviso = try await accion()
            await cargar()
            return true
        } catch {
            self.error = error.toUserMessage(fallback: fallo)
            await cargar()
            return false
        }
    }
}

/// Los renglones de Almacén para pedir una compra y ver en qué van las propias. Solo se pintan a quien puede pedir.
struct PedirCompraFilas: View {
    private enum Hoja: Int, Identifiable {
        case pedir, mios
        var id: Int { rawValue }
    }

    @ObservedObject var modelo: PedirCompraModelo
    @State private var hoja: Hoja?

    var body: some View {
        VStack(spacing: 0) {
            NxFila(titulo: "Pedir compra", subtitulo: "Te avisamos cuando se apruebe", chevron: true, onClick: { abrir(.pedir) })
            if !modelo.pedidos.isEmpty {
                NxInsetDivider()
                NxFila(
                    titulo: "Mis pedidos",
                    subtitulo: PedirCompraReglas.resumen(modelo.pedidos),
                    chevron: true,
                    onClick: { abrir(.mios) }
                )
            }
        }
        .sheet(item: $hoja) { cual in
            switch cual {
            case .pedir: HojaPedirCompra(modelo: modelo) { hoja = nil }
            case .mios: HojaMisPedidos(modelo: modelo) { hoja = nil }
            }
        }
    }

    private func abrir(_ cual: Hoja) {
        modelo.error = nil
        hoja = cual
    }
}

struct HojaPedirCompra: View {
    @ObservedObject var modelo: PedirCompraModelo
    let onCerrar: () -> Void
    /// Ya lleno cuando se abre desde lo que está bajo el mínimo.
    private let inicial: PedirCompraReglas.Formulario

    @State private var f: PedirCompraReglas.Formulario
    @State private var preguntaSalir = false

    private var porPerder: Bool { f.sucio && f != inicial }

    init(modelo: PedirCompraModelo, inicial: PedirCompraReglas.Formulario = .init(), onCerrar: @escaping () -> Void) {
        self.modelo = modelo
        self.onCerrar = onCerrar
        self.inicial = inicial
        _f = State(initialValue: inicial)
    }

    var body: some View {
        NxSheet(
            title: "Pedir compra",
            actionLabel: "Mandar pedido",
            actionEnabled: !modelo.enviando && PedirCompraReglas.falta(f) == nil,
            actionLoading: modelo.enviando,
            disabledReason: PedirCompraReglas.falta(f),
            size: .completa,
            dismissDisabled: modelo.enviando,
            swipeDisabled: porPerder,
            onCancel: { if porPerder { preguntaSalir = true } else { onCerrar() } },
            onAction: { Task { if await modelo.pedir(f) { onCerrar() } } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: modelo.error)
                CampoDelineado(etiqueta: "¿Para qué es?", texto: $f.para, habilitado: !modelo.enviando, maxLargo: 200)
                ForEach($f.renglones) { $renglon in
                    HStack(alignment: .center, spacing: NxSpacing.s) {
                        CampoDelineado(
                            etiqueta: "Cant.",
                            texto: $renglon.cantidad,
                            teclado: .decimalPad,
                            habilitado: !modelo.enviando,
                            maxLargo: 9
                        )
                        .frame(width: 88)
                        CampoDelineado(etiqueta: "Material", texto: $renglon.material, habilitado: !modelo.enviando, maxLargo: 300)
                        if f.renglones.count > 1 {
                            let clave = renglon.clave
                            Button { f.quitarRenglon(clave) } label: {
                                Image(systemName: "xmark")
                                    .foregroundStyle(NxColors.muted)
                                    .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                                    .contentShape(Rectangle())
                            }
                            .accessibilityLabel("Quitar material")
                            .disabled(modelo.enviando)
                        }
                    }
                }
                if f.renglones.count < PedirCompraReglas.maxRenglones {
                    NxTextButton("Otro material") { f.agregarRenglon() }
                }
                NxFechaCampo(label: "¿Para cuándo? (opcional)", value: $f.paraCuando, fondoEtiqueta: NxColors.elevada)
                NxFormGroup {
                    NxFormRow("Es urgente", trailing: {
                        Toggle("Es urgente", isOn: $f.urgente)
                            .labelsHidden()
                            .tint(NxColors.brand)
                            .disabled(modelo.enviando)
                    })
                }
                CampoDelineado(
                    etiqueta: "Algo más que deban saber (opcional)",
                    texto: $f.detalle,
                    multilinea: true,
                    minLineas: 2,
                    habilitado: !modelo.enviando,
                    maxLargo: 1000
                )
            }
        }
        .onChange(of: f) { _, _ in modelo.error = nil }
        .alert("¿Salir sin mandar?", isPresented: $preguntaSalir) {
            Button("Salir", role: .destructive) { onCerrar() }
            Button("Seguir", role: .cancel) {}
        } message: {
            Text("Se pierde lo que escribiste.")
        }
    }
}

private struct HojaMisPedidos: View {
    @ObservedObject var modelo: PedirCompraModelo
    let onCerrar: () -> Void

    @State private var porCancelar: PedidoCompra?

    var body: some View {
        NxSheet(title: "Mis pedidos", cancelLabel: "Cerrar", size: .completa, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: modelo.error)
                ForEach(modelo.pedidos) { p in
                    FichaDePedido(pedido: p, ocupado: modelo.enviando) { porCancelar = p }
                }
            }
        }
        .alert(
            "¿Cancelar este pedido?",
            isPresented: Binding(get: { porCancelar != nil }, set: { if !$0 { porCancelar = nil } }),
            presenting: porCancelar
        ) { p in
            Button("Cancelar pedido", role: .destructive) { Task { await modelo.cancelar(p) } }
            Button("Volver", role: .cancel) {}
        } message: { p in
            Text("«\(p.titulo ?? "")»: ya nadie lo va a aprobar ni a comprar.")
        }
    }
}

private struct FichaDePedido: View {
    let pedido: PedidoCompra
    let ocupado: Bool
    let onCancelar: () -> Void

    private var tono: NxTone {
        switch PedirCompraReglas.tono(pedido.estado) {
        case .espera: return .warning
        case .bien: return .success
        case .mal: return .danger
        case .neutro: return .neutral
        }
    }

    private var folioYDia: String {
        [pedido.folio, NxFormat.parseISO(pedido.pedidoAt).map { NxFormat.day($0) }].compactMap { $0 }.joined(separator: " · ")
    }

    private var cuando: String {
        let dia = HerramientasReglas.fechaCorta(pedido.paraCuando)
        return [pedido.urgente == true ? "Urgente" : nil, dia.isEmpty ? nil : "Para el \(dia)"].compactMap { $0 }.joined(separator: " · ")
    }

    var body: some View {
        MoreTarjeta {
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                Text(pedido.titulo ?? "")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                Text(folioYDia)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                Text(PedirCompraReglas.materiales(pedido))
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                if !cuando.isEmpty {
                    Text(cuando)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
                NxStatusChip(text: pedido.estadoTexto ?? "Por aprobar", tone: tono)
                if let nota = pedido.motivoRechazo ?? pedido.decidio, !nota.isEmpty {
                    Text(nota)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
                if pedido.puedeCancelar == true {
                    NxTextButton("Cancelar pedido", tint: NxColors.dangerText, action: onCancelar)
                        .disabled(ocupado)
                }
            }
        }
    }
}
