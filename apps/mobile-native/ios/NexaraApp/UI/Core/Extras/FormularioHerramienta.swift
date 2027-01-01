import SwiftUI

/// Pedir prestada una herramienta y esperar respuesta.
struct HojaPedirHerramienta: View {
    /// Desde el inventario ya viene elegida.
    var pieza: PiezaDeInventario?
    let onListo: (String) -> Void

    var body: some View { FormularioHerramienta(asigna: false, fija: nil, pieza: pieza, onListo: onListo) }
}

/// Asignarla sin que la pidan: queda aprobada y apartada, con su código. Con `actividad` se abre desde ese trabajo y ya trae a su responsable.
struct HojaAsignarHerramienta: View {
    var actividad: ActividadFija?
    let onListo: (String) -> Void

    var body: some View { FormularioHerramienta(asigna: true, fija: actividad, onListo: onListo) }
}

/// Un solo formulario para los dos caminos (Adam, 25-12-2026): asignar agrega «A quién» y deja llevar varias con un solo código.
/// Web: `FormularioHerramienta.tsx`; espejo Android: `FormularioHerramienta.kt`.
private struct FormularioHerramienta: View {
    typealias Reglas = HerramientasReglas

    let onListo: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var t: Trabajo
    @State private var piezas: [PiezaElegible] = []
    /// `AAAA-MM-DD`.
    @State private var sale: String
    @State private var regresa: String
    @State private var tocoFechas = false
    @State private var motivo = ""
    @State private var enviando = false
    @State private var error: String?

    private let asigna: Bool
    private let hoy: HerramientasReglas.Dia

    init(asigna: Bool, fija: ActividadFija?, pieza: PiezaDeInventario? = nil, onListo: @escaping (String) -> Void) {
        self.asigna = asigna
        self.onListo = onListo
        let hoy = Reglas.Dia.hoy()
        self.hoy = hoy
        let dia = Reglas.diaUtil(fija?.fecha, hoy: hoy).iso
        _t = StateObject(wrappedValue: Trabajo(asigna: asigna, fija: fija))
        _piezas = State(initialValue: pieza.map { [Self.elegible($0)] } ?? [])
        _sale = State(initialValue: dia)
        _regresa = State(initialValue: dia)
    }

    private var pideMotivo: Bool { Reglas.pideMotivo(asigna: asigna, conActividad: t.actividad != nil) }

    private var falta: String? {
        if let quien = t.faltaQuien { return quien }
        if piezas.isEmpty { return "Elige la herramienta." }
        return t.falta ?? Reglas.faltaDeUso(sale: Reglas.fecha(sale), regreso: Reglas.fecha(regresa), pideMotivo: pideMotivo, motivo: motivo)
    }

    var body: some View {
        NxSheet(
            title: asigna ? "Asignar herramienta" : "Pedir herramienta",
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
                    tipo: .herramienta,
                    elegidas: $piezas,
                    maximo: asigna ? Reglas.maxAlAsignar : 1,
                    habilitado: !enviando,
                    buscar: buscar
                )
                CamposTrabajo(t: t, habilitado: !enviando, onActividad: proponerFechas)
                NxFechaCampo(
                    label: asigna ? "La recoge" : "La recojo",
                    value: Binding(get: { sale }, set: cambiarSalida),
                    permitirLimpiar: false,
                    desde: NxHoraMexico.fecha(hoy.iso),
                    fondoEtiqueta: NxColors.elevada
                )
                .disabled(enviando)
                NxFechaCampo(
                    label: asigna ? "La devuelve" : "La devuelvo",
                    value: Binding(get: { regresa }, set: { regresa = $0; tocoFechas = true }),
                    permitirLimpiar: false,
                    desde: NxHoraMexico.fecha(sale),
                    fondoEtiqueta: NxColors.elevada
                )
                .disabled(enviando)
                CampoDelineado(
                    etiqueta: pideMotivo ? "Qué vas a hacer con ella" : "Nota (opcional)",
                    texto: $motivo,
                    multilinea: true,
                    minLineas: 2,
                    habilitado: !enviando,
                    maxLargo: 500
                )
            }
        }
        .task { await t.cargar() }
        .task(id: t.quien?.personaId) { await t.quien?.cargarActividades() }
    }

    /// El día de la actividad propone las fechas, mientras nadie las haya tocado.
    private func proponerFechas(_ fecha: String?) {
        guard !tocoFechas else { return }
        sale = Reglas.diaUtil(fecha, hoy: hoy).iso
        regresa = sale
    }

    private func cambiarSalida(_ dia: String) {
        tocoFechas = true
        sale = dia
        if regresa < dia { regresa = dia }
    }

    private func buscar(_ consulta: String) async throws -> [PiezaElegible] {
        try await HerramientasRepository.shared.buscarInventario(consulta).map { Self.elegible($0) }
    }

    private static func elegible(_ p: PiezaDeInventario) -> PiezaElegible {
        PiezaElegible(
            id: p.id,
            nombre: Reglas.tituloPieza(p),
            detalle: Reglas.renglonesPieza(p).joined(separator: " · ").nilSiVacio,
            foto: p.panoramicPhotoUrl,
            bloqueo: Reglas.bloqueoDe(p)
        )
    }

    private func enviar() {
        guard !enviando, falta == nil, let primera = piezas.first,
              let desde = Reglas.fecha(sale), let hasta = Reglas.fecha(regresa) else { return }
        let miId = SessionStore.shared.currentUser.flatMap { Int($0.id) }
        guard let usuarioId = asigna ? t.quien?.personaId : miId else {
            error = "No se pudo leer tu usuario. Cierra sesión y vuelve a entrar."
            return
        }
        let aviso = asigna
            ? Reglas.avisoAsignada(piezas: piezas.count, primera: primera.nombre, persona: t.nombreDeQuien)
            : Reglas.avisoPrestamoPedido
        let ids = piezas.map(\.id)
        let actividadId = t.actividad?.id
        let destino = t.destino
        enviando = true
        error = nil
        Task { @MainActor in
            do {
                if asigna {
                    try await HerramientasRepository.shared.asignar(
                        usuarioId: usuarioId, piezas: ids, desde: desde, hasta: hasta, nota: motivo, actividadId: actividadId, destino: destino
                    )
                } else {
                    try await HerramientasRepository.shared.pedirPrestamo(
                        usuarioId: usuarioId, inventarioId: primera.id, motivo: motivo, desde: desde, hasta: hasta,
                        actividadId: actividadId, proposito: destino
                    )
                }
                onListo(aviso)
                dismiss()
            } catch {
                self.error = error.toUserMessage(fallback: asigna ? "No se pudo asignar la herramienta" : "No se pudo enviar la solicitud")
            }
            enviando = false
        }
    }
}
