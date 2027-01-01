import SwiftUI

struct HojaPedirMaterial: View {
    /// Desde la ficha de un producto: ya va elegido.
    var pieza: PiezaElegible?
    let onListo: (String) -> Void

    var body: some View { FormularioMaterial(asigna: false, fija: nil, pieza: pieza, onListo: onListo) }
}

/// Queda apartado en el momento. Con `actividad` se abre desde ese trabajo y ya trae a su responsable.
struct HojaAsignarMaterial: View {
    var actividad: ActividadFija?
    let onListo: (String) -> Void

    var body: some View { FormularioMaterial(asigna: true, fija: actividad, onListo: onListo) }
}

/// Cuánto, con su unidad a la vista y, si algo no cuadra, por qué. Va debajo del nombre, alineado con él.
struct CampoCantidad: View {
    let unidad: String
    @Binding var valor: String
    let habilitado: Bool
    var problema: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 10) {
                CampoDelineado(
                    etiqueta: "Cantidad",
                    texto: $valor,
                    teclado: MaterialReglas.admiteFraccion(unidad) ? .decimalPad : .numberPad,
                    habilitado: habilitado,
                    maxLargo: 9
                )
                .frame(width: 132)
                Text(unidad).font(NxType.bodyMedium).foregroundStyle(NxColors.fg)
            }
            if let problema {
                Text(problema)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(.leading, NxSpacing.screenH + 52)
        .padding(.trailing, NxSpacing.screenH)
        .padding(.bottom, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Pedir material o asignarlo ya apartado, con el mismo formulario. Pedir más de lo que hay se puede, porque quien aprueba decide cuánto
/// surte; asignar no, porque se aparta en el momento. Web: `FormularioMaterial.tsx`; espejo Android: `FormularioMaterial.kt`.
private struct FormularioMaterial: View {
    typealias Reglas = MaterialReglas

    let onListo: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var t: Trabajo
    @State private var piezas: [PiezaElegible]
    @State private var cantidades: [Int: String] = [:]
    @State private var dia: String
    @State private var tocoDia = false
    @State private var nota = ""
    @State private var enviando = false
    @State private var error: String?

    private let asigna: Bool
    private let hoy: HerramientasReglas.Dia

    init(asigna: Bool, fija: ActividadFija?, pieza: PiezaElegible? = nil, onListo: @escaping (String) -> Void) {
        self.asigna = asigna
        self.onListo = onListo
        let hoy = HerramientasReglas.Dia.hoy()
        self.hoy = hoy
        _piezas = State(initialValue: pieza.map { [$0] } ?? [])
        _t = StateObject(wrappedValue: Trabajo(asigna: asigna, fija: fija))
        _dia = State(initialValue: HerramientasReglas.diaUtil(fija?.fecha, hoy: hoy).iso)
    }

    private func problema(_ p: PiezaElegible) -> String? {
        Reglas.problemaAlElegir(cantidades[p.id] ?? "", unidad: p.unidad, disponible: p.disponible, asigna: asigna)
    }

    private var falta: String? {
        if let quien = t.faltaQuien { return quien }
        if piezas.isEmpty { return "Elige el material." }
        for p in piezas {
            if let mal = problema(p) { return "\(p.nombre): \(mal.prefix(1).lowercased())\(mal.dropFirst())." }
        }
        if let vacia = piezas.first(where: { (cantidades[$0.id] ?? "").nilSiVacio == nil }) { return "Escribe cuánto de \(vacia.nombre)." }
        return t.falta
    }

    private var corta: PiezaElegible? {
        asigna ? nil : piezas.first { (Reglas.cantidad(cantidades[$0.id] ?? "", unidad: $0.unidad) ?? 0) > $0.disponible }
    }

    var body: some View {
        NxSheet(
            title: asigna ? "Asignar material" : "Pedir material",
            actionLabel: asigna ? "Asignar" : "Enviar solicitud",
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .completa,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: enviar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: error ?? t.quien?.error)
                if let quien = t.quien { CampoAQuien(q: quien, habilitado: !enviando) }
                ElegirPiezas(
                    tipo: .material,
                    elegidas: $piezas,
                    maximo: Reglas.maxRenglones,
                    habilitado: !enviando,
                    alAbrir: true,
                    buscar: buscar
                ) { p in
                    CampoCantidad(
                        unidad: p.unidad,
                        valor: Binding(get: { cantidades[p.id] ?? "" }, set: { cantidades[p.id] = $0 }),
                        habilitado: !enviando,
                        problema: problema(p)
                    )
                }
                if let corta {
                    Text("De \(corta.nombre) hay \(Reglas.conUnidad(corta.disponible, corta.unidad)). Puedes pedirlo; quien aprueba decide cuánto se surte.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                CamposTrabajo(t: t, habilitado: !enviando) { fecha in
                    if !tocoDia { dia = HerramientasReglas.diaUtil(fecha, hoy: hoy).iso }
                }
                NxFechaCampo(
                    label: "Para cuándo",
                    value: Binding(get: { dia }, set: { dia = $0; tocoDia = true }),
                    permitirLimpiar: false,
                    desde: NxHoraMexico.fecha(hoy.iso),
                    fondoEtiqueta: NxColors.elevada
                )
                .disabled(enviando)
                CampoDelineado(
                    etiqueta: "Nota (opcional)", texto: $nota, multilinea: true, minLineas: 2, habilitado: !enviando, maxLargo: 500
                )
            }
        }
        .task { await t.cargar() }
        .task(id: t.quien?.personaId) { await t.quien?.cargarActividades() }
    }

    private func buscar(_ consulta: String) async throws -> [PiezaElegible] {
        try await MaterialRepository.shared.buscar(consulta).map { a in
            let unidad = a.unidad?.nilSiVacio ?? "pz"
            let libre = a.disponible ?? 0
            return PiezaElegible(
                id: a.productId,
                nombre: a.nombre?.nilSiVacio ?? a.sku?.nilSiVacio ?? "Artículo \(a.productId)",
                detalle: libre > 0 ? "\(Reglas.conUnidad(libre, unidad)) libres" : "Sin existencia libre",
                foto: a.imagenUrl,
                bloqueo: asigna && libre <= 0 ? "Agotado" : nil,
                unidad: unidad,
                disponible: libre
            )
        }
    }

    private func enviar() {
        guard !enviando, falta == nil else { return }
        let destino = t.destino
        let pedido = PedidoMaterial(
            items: piezas.map { .init(productId: $0.id, cantidad: Reglas.cantidad(cantidades[$0.id] ?? "", unidad: $0.unidad) ?? 0) },
            usuarioId: t.quien?.personaId,
            actividadId: t.actividad?.id,
            destino: destino?.destino.rawValue,
            proyectoId: destino?.proyectoId,
            servicioClienteId: destino?.servicioClienteId,
            paraCuando: HerramientasReglas.fecha(dia).map(HerramientasReglas.fechaParaApi),
            nota: nota.nilSiVacio
        )
        let aviso = asigna
            ? "Material apartado para \(t.nombreDeQuien). Ya le avisamos."
            : HerramientasReglas.avisoPrestamoPedido
        enviando = true
        error = nil
        Task { @MainActor in
            do {
                if asigna {
                    try await MaterialRepository.shared.asignar(pedido)
                } else {
                    try await MaterialRepository.shared.pedir(pedido)
                }
                onListo(aviso)
                dismiss()
            } catch {
                self.error = error.toUserMessage(fallback: asigna ? "No se pudo asignar el material" : "No se pudo enviar la solicitud")
            }
            enviando = false
        }
    }
}
