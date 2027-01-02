import SwiftUI

/// Nuevo artículo, o corregir uno (`productId`). Se lee del servidor al abrir para no pisar lo que otro cambió.
struct HojaArticulo: View {
    let productId: Int?
    let onGuardado: (String) -> Void
    /// Alta desde «Entrada»: con la clave nueva y su aviso se sigue directo a la primera entrada. Sin esto, `onGuardado`.
    var onDadoDeAlta: ((String, String) -> Void)? = nil

    @Environment(\.dismiss) private var dismiss
    @State private var antes: ArticuloReglas.Formulario?
    @State private var f = ArticuloReglas.Formulario()
    @State private var categorias: [String] = []
    @State private var errorDeCarga: String?
    @State private var error: String?
    @State private var guardando = false

    private var alta: Bool { productId == nil }

    var body: some View {
        NxSheet(
            title: alta ? "Nuevo artículo" : "Corregir artículo",
            actionLabel: alta ? "Dar de alta" : "Guardar",
            actionEnabled: antes != nil && f != antes && !guardando,
            actionLoading: guardando,
            size: .completa,
            dismissDisabled: guardando,
            onCancel: { dismiss() },
            onAction: { Task { await guardar() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if antes != nil {
                    campos
                } else if let errorDeCarga {
                    NxErrorBlock(message: errorDeCarga, onRetry: { Task { await cargar() } })
                } else {
                    NxSkeletonList(itemCount: 4, itemHeight: 56)
                }
            }
        }
        .task { await cargar() }
        // Solo para proponer: si no llegan, la categoría se escribe igual.
        .task { categorias = (try? await ArticulosRepository.shared.categorias()) ?? [] }
        .onChange(of: f) { _, _ in error = nil }
    }

    @ViewBuilder
    private var campos: some View {
        ErrorEnHoja(texto: error)
        CampoDelineado(etiqueta: "Nombre", texto: $f.nombre, habilitado: !guardando, maxLargo: 200)
        NxAgrupada(titulo: "Qué es") {
            NxChoiceList(
                opciones: ArticuloReglas.Tipo.allCases.map { NxOpcion(id: $0, titulo: $0.etiqueta, detalle: $0.ayuda) },
                seleccion: f.tipo, habilitado: !guardando, onSelect: { f.tipo = $0 }
            )
        }
        if alta { nota("Las herramientas se dan de alta en Herramientas, porque se prestan y regresan.") }
        if let tipo = f.tipo, let etiqueta = tipo.empaque {
            HStack(alignment: .center, spacing: NxSpacing.s) {
                CampoDelineado(etiqueta: etiqueta, texto: $f.empaque, habilitado: !guardando, maxLargo: 60)
                CampoDelineado(
                    etiqueta: tipo == .medida ? "Trae (metros)" : "Trae (piezas)", texto: $f.trae,
                    teclado: .decimalPad, habilitado: !guardando, maxLargo: 9
                )
            }
            nota(ArticuloReglas.previa(f) ?? "Opcional: \(tipo.ejemplos) y cuánto trae.")
        }
        CampoDelineado(etiqueta: "Categoría (opcional)", texto: $f.categoria, habilitado: !guardando, maxLargo: 80)
        ForEach(ArticuloReglas.sugerencias(categorias, escrito: f.categoria), id: \.self) { c in
            NxTextButton(c) { f.categoria = c }
                .disabled(guardando)
        }
        if alta {
            CampoDelineado(etiqueta: "Clave (opcional)", texto: $f.sku, habilitado: !guardando, maxLargo: 60)
            nota("Si la dejas vacía se genera sola. Después ya no se cambia.")
        } else if !f.sku.isEmpty {
            nota("Clave \(f.sku)")
        }
    }

    private func nota(_ texto: String) -> some View {
        Text(texto)
            .font(NxType.bodySmall)
            .foregroundStyle(NxColors.muted)
            .fixedSize(horizontal: false, vertical: true)
    }

    private func cargar() async {
        guard let productId else {
            if antes == nil { antes = ArticuloReglas.Formulario() }
            return
        }
        errorDeCarga = nil
        do {
            let leido = ArticuloReglas.desde(try await ArticulosRepository.shared.articulo(productId))
            f = leido
            antes = leido
        } catch is CancellationError {
            return
        } catch {
            errorDeCarga = error.toUserMessage(fallback: "No se pudo cargar el artículo")
        }
    }

    private func guardar() async {
        guard !guardando else { return }
        if let falta = ArticuloReglas.falta(f, antes: alta ? nil : antes) {
            error = falta
            return
        }
        guard let cuerpo = ArticuloReglas.cuerpo(f, alta: alta) else { return }
        guardando = true
        error = nil
        do {
            let r = try await ArticulosRepository.shared.guardar(id: productId, cuerpo)
            guardando = false
            let aviso = alta ? ArticuloReglas.avisoDeAlta(r) : "«\(r.name ?? "")» quedó corregido."
            if alta, let onDadoDeAlta, let clave = r.sku?.nilSiVacio {
                onDadoDeAlta(clave, aviso)
            } else {
                onGuardado(aviso)
            }
            dismiss()
        } catch {
            guardando = false
            self.error = error.toUserMessage(fallback: alta ? "No se pudo dar de alta el artículo" : "No se pudo guardar el artículo")
        }
    }
}
