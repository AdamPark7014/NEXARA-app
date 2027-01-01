import SwiftUI

/// Pedir un vehículo: cuál, para qué y cuándo. Se puede apartar para mañana uno que hoy anda afuera. Siempre va ligado a una
/// actividad (Adam, 28-12-2026); si no existe, se solicita desde el mismo buscador. Espejo: `FormularioVehiculo.kt`.
struct HojaPedirVehiculo: View {
    let flotilla: [VehiculoPedible]
    /// La unidad que ya se eligió en la lista.
    let inicial: Int?
    /// «Ya traes: Versa.»
    var yaTengo: String?
    let onListo: () -> Void

    var body: some View {
        FormularioVehiculo(
            titulo: "Pedir vehículo",
            accion: "Enviar solicitud",
            fallo: "No se pudo enviar la solicitud",
            asigna: false,
            quien: ParaQuien(),
            flotilla: flotilla,
            inicial: inicial,
            yaTengo: yaTengo,
            onEnviar: { d in
                try await VehiculosRepository.shared.solicitar(
                    destino: nil,
                    vehicleId: d.vehiculo.id,
                    motivoUso: d.nota,
                    fechaInicioSolicitada: d.desde,
                    fechaFinSolicitada: d.hasta,
                    actividadId: d.actividadId
                )
            },
            onListo: { _ in onListo() }
        )
    }
}

/// Asignar un vehículo sin que lo pidan (Adam, 25-12-2026): el mismo formulario de pedir, con «A quién». Sale aprobado y apartado; la
/// persona registra la salida y el regreso con sus fotos. Con `actividad` se abre desde ese trabajo y ya trae a su responsable.
struct HojaAsignarVehiculo: View {
    var actividad: ActividadFija?
    let onListo: (String) -> Void

    var body: some View {
        FormularioVehiculo(
            titulo: "Asignar vehículo",
            accion: "Asignar",
            fallo: "No se pudo asignar el vehículo",
            asigna: true,
            quien: ParaQuien(fija: actividad),
            flotilla: nil,
            inicial: nil,
            onEnviar: { d in
                try await VehiculosRepository.shared.asignar(
                    vehicleId: d.vehiculo.id,
                    usuarioId: d.persona?.id ?? 0,
                    actividadId: d.actividadId,
                    destino: nil,
                    desde: d.desde,
                    hasta: d.hasta,
                    nota: d.nota
                )
            },
            onListo: { d in
                let nombre = d.persona.map(AsignarReglas.nombre) ?? "esa persona"
                onListo("\(PrestamosReglas.nombre(d.vehiculo)) queda apartado para \(nombre). Ya le avisamos.")
            }
        )
    }
}

private struct DatosDeVehiculo {
    let vehiculo: VehiculoPedible
    let persona: PersonaParaAsignar?
    /// De ella sale a qué se carga el viaje.
    let actividadId: Int
    let desde: Date
    let hasta: Date
    let nota: String
}

/// Un solo formulario para los dos caminos; «A quién» solo sale al asignar. Web: `FormularioVehiculo.tsx`.
private struct FormularioVehiculo: View {
    typealias Reglas = PrestamosReglas

    let titulo: String
    let accion: String
    let fallo: String
    let asigna: Bool
    let yaTengo: String?
    let onEnviar: (DatosDeVehiculo) async throws -> Void
    let onListo: (DatosDeVehiculo) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var quien: ParaQuien
    /// `nil` mientras carga.
    @State private var flotilla: [VehiculoPedible]?
    /// Quién trae cada unidad, para avisar si la persona ya trae otra.
    @State private var filas: [FilaVehiculo] = []
    @State private var vehiculoId: Int?
    @State private var elegida: [ActividadAsignable] = []
    @State private var sale: Date
    @State private var regresa: Date
    @State private var tocoFechas = false
    @State private var nota = ""
    @State private var enviando = false
    @State private var error: String?

    init(
        titulo: String,
        accion: String,
        fallo: String,
        asigna: Bool,
        quien: @autoclosure @escaping () -> ParaQuien,
        flotilla: [VehiculoPedible]?,
        inicial: Int?,
        yaTengo: String? = nil,
        onEnviar: @escaping (DatosDeVehiculo) async throws -> Void,
        onListo: @escaping (DatosDeVehiculo) -> Void
    ) {
        self.titulo = titulo
        self.accion = accion
        self.fallo = fallo
        self.asigna = asigna
        self.yaTengo = yaTengo
        self.onEnviar = onEnviar
        self.onListo = onListo
        _quien = StateObject(wrappedValue: quien())
        _flotilla = State(initialValue: flotilla.map(Reglas.ordenar))
        _vehiculoId = State(initialValue: inicial)
        let fechas = Reglas.fechasSugeridas(fechaDeActividad: nil, ahora: NxClock.now)
        _sale = State(initialValue: fechas.sale)
        _regresa = State(initialValue: fechas.regresa)
    }

    private var vehiculo: VehiculoPedible? { flotilla?.first { $0.id == vehiculoId } }
    private var actividad: ActividadAsignable? { quien.fija.map(AsignarReglas.asignable) ?? elegida.first }

    private var falta: String? {
        if asigna, quien.persona == nil { return "Elige a la persona." }
        if let flotilla, flotilla.isEmpty { return "Aún no hay vehículos dados de alta." }
        if vehiculo == nil { return "Elige el vehículo." }
        if actividad == nil { return "Elige la actividad." }
        return Reglas.fallaDePeriodo(sale: sale, regresa: regresa, ahora: NxClock.now)
    }

    var body: some View {
        NxSheet(
            title: titulo,
            actionLabel: accion,
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .completa,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: enviar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: error)
                if let yaTengo {
                    Text(yaTengo)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.warningText)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if asigna { aQuien }
                ElegirEnMenu(
                    etiqueta: "Vehículo",
                    valor: vehiculo.map { Reglas.opcion($0, ahora: NxClock.now) },
                    vacio: flotilla == nil && error == nil ? "Cargando…" : "Elige el vehículo"
                ) {
                    ForEach(flotilla ?? []) { v in Button(Reglas.opcion(v, ahora: NxClock.now)) { vehiculoId = v.id } }
                }
                campoActividad
                NxFechaHoraCampo(label: "Sale", fecha: tocando($sale), fondoEtiqueta: NxColors.elevada).disabled(enviando)
                NxFechaHoraCampo(label: "Regresa", fecha: tocando($regresa), fondoEtiqueta: NxColors.elevada).disabled(enviando)
                if let aviso = Reglas.aviso(vehiculo, sale: sale, ahora: NxClock.now, asigna: asigna, regresa: regresa) {
                    Text(aviso)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.warningText)
                        .fixedSize(horizontal: false, vertical: true)
                }
                // La salida del choque a un toque: sale cuando queda libre y se conserva cuánto dura el viaje.
                if let libre = Reglas.libreDesde(vehiculo, sale: sale, ahora: NxClock.now, regresa: regresa) {
                    NxBotonDeFila(titulo: "Salir \(Reglas.momento(libre, ahora: NxClock.now))", habilitado: !enviando, accion: {
                        let dura = regresa > sale ? regresa.timeIntervalSince(sale) : 4 * 3600
                        sale = libre
                        regresa = libre.addingTimeInterval(dura)
                        tocoFechas = true
                    })
                }
                CampoDelineado(etiqueta: "Nota (opcional)", texto: $nota, habilitado: !enviando, maxLargo: Reglas.maxNota)
            }
        }
        .task {
            guard asigna else { return }
            moverFechas(quien.fija?.fecha)
            await quien.cargar()
        }
        .task { await cargarFlotilla() }
        .onChange(of: elegida.first?.id) { moverFechas(elegida.first?.fecha) }
    }

    @ViewBuilder
    private var aQuien: some View {
        CampoAQuien(q: quien, habilitado: !enviando)
        if let persona = quien.persona, let otra = Reglas.yaTrae(filas, vehiculoId: vehiculoId, personaId: persona.id) {
            NotaDeVentas(texto: "\(AsignarReglas.nombre(persona)) ya trae \(otra).")
        }
    }

    @ViewBuilder
    private var campoActividad: some View {
        if let fija = quien.fija {
            CampoActividad(actividades: nil, elegida: AsignarReglas.asignable(fija), habilitado: false, fija: true) { _ in }
        } else {
            CampoActividadDelGasto(elegidas: $elegida, habilitado: !enviando, proponer: !asigna)
        }
    }

    /// La fecha que la persona movió ya no la cambia la actividad.
    private func tocando(_ fecha: Binding<Date>) -> Binding<Date> {
        Binding(
            get: { fecha.wrappedValue },
            set: { nueva in
                fecha.wrappedValue = nueva
                tocoFechas = true
            }
        )
    }

    /// Una actividad de otro día mueve la salida y el regreso a ese día, mientras nadie los haya tocado.
    private func moverFechas(_ fecha: String?) {
        guard !tocoFechas else { return }
        let fechas = Reglas.fechasSugeridas(fechaDeActividad: fecha, ahora: NxClock.now)
        sale = fechas.sale
        regresa = fechas.regresa
    }

    @MainActor
    private func cargarFlotilla() async {
        guard flotilla == nil else { return }
        do {
            let vehiculos = try await VehiculosRepository.shared.estatus().vehiculos ?? []
            filas = vehiculos
            flotilla = Reglas.ordenar(Reglas.asignables(vehiculos))
        } catch {
            if !Task.isCancelled { self.error = error.toUserMessage(fallback: "No se pudieron cargar los vehículos") }
        }
    }

    private func enviar() {
        guard !enviando, falta == nil, let vehiculo, let actividad else { return }
        let datos = DatosDeVehiculo(
            vehiculo: vehiculo,
            persona: asigna ? quien.persona : nil,
            actividadId: actividad.id,
            desde: sale,
            hasta: regresa,
            nota: nota
        )
        enviando = true
        error = nil
        Task { @MainActor in
            do {
                try await onEnviar(datos)
                onListo(datos)
                dismiss()
            } catch {
                self.error = error.toUserMessage(fallback: fallo)
            }
            enviando = false
        }
    }
}
