import SwiftUI

/// Definir o corregir lo que hay que llevar. Un solo campo: propone piezas libres del almacén y acepta lo escrito tal cual.
struct HojaHerramientas: View {
    let activityId: Int
    let actual: HerramientasChecklist
    let onGuardado: (HerramientasChecklist, String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var lista: [HerramientasEditorReglas.Renglon]
    @State private var kit: Bool
    @State private var texto = ""
    @State private var piezas: [PiezaDeInventario] = []
    @State private var error: String?
    @State private var guardando = false

    init(activityId: Int, actual: HerramientasChecklist, onGuardado: @escaping (HerramientasChecklist, String) -> Void) {
        self.activityId = activityId
        self.actual = actual
        self.onGuardado = onGuardado
        _lista = State(initialValue: HerramientasEditorReglas.desde(actual.items))
        _kit = State(initialValue: actual.usesPersonalKit == true)
    }

    private var escrito: String { texto.trimmingCharacters(in: .whitespacesAndNewlines) }

    private var cambio: Bool {
        lista != HerramientasEditorReglas.desde(actual.items) || kit != (actual.usesPersonalKit == true) || !escrito.isEmpty
    }

    var body: some View {
        NxSheet(
            title: "Herramientas a llevar",
            actionLabel: "Guardar",
            actionEnabled: cambio && !guardando,
            actionLoading: guardando,
            size: .completa,
            dismissDisabled: guardando,
            onCancel: { dismiss() },
            onAction: { Task { await guardar() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                nota("Quien la ejecuta las revisa antes de iniciar.")
                ErrorEnHoja(texto: error)
                CampoDelineado(
                    etiqueta: "Agregar herramienta", texto: $texto, habilitado: !guardando,
                    maxLargo: HerramientasEditorReglas.maxLargo
                )
                if escrito.isEmpty { atajos } else { propuestas }
                if !lista.isEmpty {
                    renglones
                } else if !actual.items.isEmpty {
                    nota("Si guardas sin herramientas, la actividad puede iniciar sin revisarlas.")
                }
                Toggle("El responsable lleva su kit personal", isOn: $kit)
                    .font(NxType.bodyLarge)
                    .tint(NxColors.brand)
                    .disabled(guardando)
            }
        }
        .task(id: texto) { await buscar() }
        .onChange(of: texto) { _, nuevo in if !nuevo.isEmpty { error = nil } }
    }

    private var atajos: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), alignment: .leading)], alignment: .leading, spacing: 4) {
            ForEach(HerramientasEditorReglas.atajos(lista), id: \.self) { a in
                NxTextButton(a) { agregar(HerramientasEditorReglas.escrita(a)) }
                    .disabled(guardando)
            }
        }
    }

    private var propuestas: some View {
        NxAgrupada(titulo: "Agregar") {
            filaDePropuesta("«\(escrito)»", "Tal como lo escribiste") { agregar(HerramientasEditorReglas.escrita(escrito)) }
            ForEach(piezas) { p in
                let renglon = HerramientasEditorReglas.dePieza(
                    id: p.id, nombre: p.toolName, modelo: p.model, serie: p.serialNumber
                )
                NxInsetDivider()
                filaDePropuesta(
                    renglon.descripcion, p.yaPedida ? "En almacén, pero alguien ya la pidió" : "Libre en almacén"
                ) { agregar(renglon) }
            }
        }
    }

    private func filaDePropuesta(_ titulo: String, _ detalle: String, _ alTocar: @escaping () -> Void) -> some View {
        Button(action: alTocar) {
            HStack(spacing: 12) {
                textos(titulo, detalle)
                Image(systemName: "plus").foregroundStyle(NxColors.brandText)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .frame(minHeight: 52)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(guardando)
        .accessibilityLabel("Agregar \(titulo), \(detalle)")
    }

    private var renglones: some View {
        NxAgrupada(titulo: "Hay que llevar") {
            ForEach(Array(lista.enumerated()), id: \.offset) { i, r in
                if i > 0 { NxInsetDivider() }
                HStack(spacing: 4) {
                    textos(r.descripcion, r.toolId == nil ? nil : "Pieza del almacén")
                    boton("minus", "Uno menos de \(r.descripcion)", r.cantidad > 1) { poner(i, -1) }
                    Text(HerramientasChecklistReglas.cantidadTexto(r.cantidad))
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                    boton("plus", "Uno más de \(r.descripcion)", true) { poner(i, 1) }
                    boton("trash", "Quitar \(r.descripcion)", true, NxColors.dangerText) {
                        if lista.indices.contains(i) { lista.remove(at: i) }
                    }
                }
                .padding(.leading, 16)
                .padding(.trailing, 4)
                .padding(.vertical, 6)
            }
        }
    }

    private func textos(_ titulo: String, _ detalle: String?) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(titulo)
                .font(NxType.bodyLarge)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
            if let detalle {
                Text(detalle)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
        }
        .multilineTextAlignment(.leading)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func boton(
        _ icono: String, _ descripcion: String, _ habilitado: Bool, _ tinta: Color = NxColors.fg2, _ alTocar: @escaping () -> Void
    ) -> some View {
        Button(action: alTocar) {
            Image(systemName: icono)
                .foregroundStyle(habilitado ? tinta : NxColors.muted)
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!habilitado || guardando)
        .accessibilityLabel(descripcion)
    }

    private func nota(_ texto: String) -> some View {
        Text(texto)
            .font(NxType.bodySmall)
            .foregroundStyle(NxColors.muted)
            .fixedSize(horizontal: false, vertical: true)
    }

    private func poner(_ i: Int, _ paso: Int) {
        guard lista.indices.contains(i) else { return }
        lista[i].cantidad = HerramientasEditorReglas.masOMenos(lista[i].cantidad, paso)
    }

    @discardableResult
    private func agregar(_ renglon: HerramientasEditorReglas.Renglon) -> Bool {
        error = HerramientasEditorReglas.impedimento(lista, renglon.descripcion)
        guard error == nil else { return false }
        lista = HerramientasEditorReglas.agregar(lista, renglon)
        texto = ""
        return true
    }

    /// El almacén solo propone: sin permiso o sin red, lo escrito se agrega igual.
    private func buscar() async {
        piezas = []
        guard escrito.count >= 2 else { return }
        try? await Task.sleep(nanoseconds: 300_000_000)
        if Task.isCancelled { return }
        let encontradas = (try? await HerramientasRepository.shared.buscarInventario(escrito)) ?? []
        if !Task.isCancelled { piezas = Array(encontradas.prefix(6)) }
    }

    private func guardar() async {
        guard !guardando else { return }
        // Lo que quedó escrito sin tocar «Agregar» también cuenta.
        if !escrito.isEmpty, !agregar(HerramientasEditorReglas.escrita(escrito)) { return }
        guardando = true
        error = nil
        do {
            let r = try await HerramientasDeActividadRepository.shared.definir(activityId, renglones: lista, kitPersonal: kit)
            guardando = false
            onGuardado(r.lista, HerramientasEditorReglas.aviso(r.lista.items.count, porNombre: r.porNombre))
            dismiss()
        } catch {
            guardando = false
            self.error = error.toUserMessage(fallback: "No se pudo guardar la lista de herramientas")
        }
    }
}
