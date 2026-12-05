import SwiftUI

/// «Vehículos» del hub «Más» (Android `VehiculosScreen`): lo que traigo
/// asignado, mis solicitudes y la flota libre. La salida y el regreso se
/// registran con `ChecklistVehiculoView` (siete fotos con cámara en vivo,
/// kilometraje y gasolina); un vehículo libre del inventario también se puede
/// sacar directo con «Registrar salida».
///
/// Con el interruptor `vehiculos.captura_guiada` de la API prendido (apagado en producción), la salida y el regreso van
/// por `CapturaGuiadaView` (5 pasos, con video) y quien tiene `vehicles.review` ve la fila «Revisión»
/// (`RevisionVehiculosAcceso`); apagado, nada de eso aparece y todo sigue como arriba.
///
/// El CEO no pide vehículos: él ve `FlotillaDireccionView`. Quien lleva el inventario
/// (`vehicles.inventory`) además puede dar de alta unidades.
///
/// Va dentro del `NavigationStack` del shell: aquí no se crea otro.
struct VehiculosView: View {
    @ObservedObject private var session = SessionStore.shared
    @State private var datos = MisVehiculosResponse()
    @State private var cargando = true
    @State private var cargado = false
    @State private var error: String?
    /// Para «Solicitar»: la actividad a la que se carga el uso del vehículo.
    @State private var actividades: [MyActivityItem] = []
    @State private var checklist: ChecklistRequest?
    @State private var gasolina: GasolinaRequest?
    @State private var solicitar: VehiculoFlota?
    @State private var mensaje: String?
    @State private var dandoDeAlta = false
    /// El interruptor `vehiculos.captura_guiada` de la API (apagado en producción). Apagado, o sin saberlo todavía, todo
    /// sigue como siempre: el check list de siete fotos y ninguna pantalla nueva.
    @State private var capturaGuiadaActiva = false
    @State private var interruptorConsultado = false
    /// Daños que propuso la IA y esperan revisión (para la fila «Revisión»); `nil` = no se pudo leer.
    @State private var porRevisar: Int?

    /// El API ya manda solo los libres; el demo trae también uno en uso.
    private var disponibles: [VehiculoFlota] { datos.disponibles.filter(\.disponible) }

    private var vacio: Bool {
        datos.activa == nil && datos.solicitudes.isEmpty && disponibles.isEmpty
    }

    /// En demo, solo con `NEXARA_DEMO_CEO=1`: la persona ficticia sigue viendo las pantallas de campo.
    private var esDireccion: Bool {
        DemoMode.isActive ? DemoMode.inicioDireccion : CoreActivityRules.isCeoOrSuperAdmin(session.currentUser)
    }

    private var daDeAltaUnidades: Bool {
        FlotillaRules.daDeAltaUnidades(esDireccion: esDireccion, permisos: session.currentUser?.permissions ?? [])
    }

    /// La bandeja «Revisión» (daños de la IA e incidencias): solo con la captura guiada prendida y `vehicles.review`.
    private var muestraRevision: Bool {
        capturaGuiadaActiva && RevisionVehiculosRules.puedeRevisar(session.currentUser)
    }

    var body: some View {
        Group {
            if esDireccion {
                FlotillaDireccionView {
                    if muestraRevision {
                        RevisionVehiculosAcceso(porRevisar: porRevisar)
                    }
                    if let activa = datos.activa {
                        AsignacionActivaCard(
                            activa: activa,
                            onAccion: { abrirChecklist($0) },
                            onGasolina: { gasolina = $0 }
                        )
                    }
                }
            } else {
                paraQuienUsaVehiculos
            }
        }
        .task {
            await cargar()
            await cargarActividades()
        }
        // Aparte, para que una API lenta con el interruptor no atrase la lista.
        .task { await cargarInterruptor() }
        // Al volver de «Revisión» el recuento ya cambió.
        .onAppear { Task { await cargarPorRevisar() } }
        .avisoSnackbar($mensaje)
        // Las dos son `NxSheet` (la hoja única): el «Cancelar» lo pone la hoja y pregunta antes de tirar fotos.
        // Con la captura guiada prendida, salida y regreso van por sus 5 pasos; apagada, el check list de siempre.
        .sheet(item: $checklist) { req in
            if capturaGuiadaActiva {
                CapturaGuiadaView(
                    accion: req.accion,
                    vehiculo: req.vehiculo,
                    vehiculoId: req.vehiculoId,
                    odometroInicio: req.odometroInicio,
                    encabezadoRegreso: req.encabezadoRegreso,
                    actividades: actividades,
                    onDone: { alRegistrar(req) }
                )
            } else {
                ChecklistVehiculoView(
                    accion: req.accion,
                    vehiculo: req.vehiculo,
                    odometroInicio: req.odometroInicio,
                    encabezadoRegreso: req.encabezadoRegreso,
                    onDone: { alRegistrar(req) }
                )
            }
        }
        .sheet(item: $gasolina) { req in
            CargarGasolinaView(
                vehicleId: req.vehicleId,
                vehiculo: req.vehiculo,
                onDone: {
                    mensaje = "Carga guardada"
                    Task { await cargar() }
                }
            )
        }
        .sheet(item: $solicitar) { vehiculo in
            SolicitarVehiculoSheet(vehiculo: vehiculo, actividades: actividades) {
                mensaje = "Solicitud enviada"
                Task { await cargar() }
            }
        }
        .sheet(isPresented: $dandoDeAlta) {
            AltaDeUnidadSheet { nombre in
                mensaje = "Unidad dada de alta: \(nombre)"
                Task { await cargar() }
            }
        }
    }

    private var paraQuienUsaVehiculos: some View {
        ScrollView {
            // Entre secciones 24; entre tarjetas de una sección 12.
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                if muestraRevision {
                    RevisionVehiculosAcceso(porRevisar: porRevisar)
                }
                if cargando && !cargado {
                    NxSkeletonList(itemCount: 3, itemHeight: 96)
                }
                if let error {
                    if vacio {
                        NxErrorBlock(message: error, onRetry: { Task { await cargar() } })
                    } else {
                        NxRefreshErrorBanner(message: error, onRetry: { Task { await cargar() } })
                    }
                }
                if let activa = datos.activa {
                    AsignacionActivaCard(
                        activa: activa,
                        onAccion: { abrirChecklist($0) },
                        onGasolina: { gasolina = $0 }
                    )
                }
                if !datos.solicitudes.isEmpty {
                    VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                        NxSectionHeader(title: "Mis solicitudes · \(datos.solicitudes.count)")
                        ForEach(datos.solicitudes) { SolicitudVehiculoRow(solicitud: $0) }
                    }
                }
                if !disponibles.isEmpty {
                    VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                        NxSectionHeader(title: "Disponibles · \(disponibles.count)", subtitle: "«Registrar salida» la saca ahora; «Solicitar» la pide para otro día")
                        ForEach(disponibles) { vehiculo in
                            DisponibleVehiculoRow(
                                vehiculo: vehiculo,
                                estado: FlotillaRules.estadoDeUnidad(vehiculo, solicitudes: datos.solicitudes),
                                onSolicitar: { solicitar = vehiculo },
                                onSalida: {
                                    abrirChecklist(ChecklistRequest(
                                        accion: .salida(asignacion: vehiculo.id, inventario: true),
                                        vehiculo: vehiculo.titulo,
                                        odometroInicio: nil,
                                        vehiculoId: vehiculo.id
                                    ))
                                }
                            )
                        }
                    }
                }
                if !cargando && error == nil && vacio {
                    // Sin unidades, dar de alta la primera ES la acción de la pantalla (solo para quien puede).
                    let altaDeUnidad: (() -> Void)? = daDeAltaUnidades ? { dandoDeAlta = true } : nil
                    NxEmptyState(
                        title: "Sin vehículos",
                        subtitle: FlotillaRules.vacioSinVehiculos(daDeAlta: daDeAltaUnidades),
                        systemImage: "car",
                        actionLabel: daDeAltaUnidades ? "Dar de alta unidad" : nil,
                        accionPrimaria: true,
                        onAction: altaDeUnidad
                    )
                }
                // De contorno: el principal de esta pantalla es sacar o regresar la unidad.
                if daDeAltaUnidades && !vacio {
                    NxSecondaryButton("Dar de alta unidad", fullWidth: true) { dandoDeAlta = true }
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.listGap)
            .padding(.bottom, NxSpacing.screenH)
        }
        .nxScreenBackground()
        .refreshable {
            await cargar()
            await cargarInterruptor(forzar: true)
        }
    }

    /// Abre salida o regreso. Si todavía no se sabe si la captura guiada está prendida, se pregunta antes: abrir el
    /// check list viejo con el interruptor prendido haría que la API rechazara la salida.
    private func abrirChecklist(_ req: ChecklistRequest) {
        if interruptorConsultado {
            checklist = req
            return
        }
        Task { @MainActor in
            await cargarInterruptor()
            checklist = req
        }
    }

    /// La API aceptó la salida o el regreso (con cualquiera de las dos capturas).
    private func alRegistrar(_ req: ChecklistRequest) {
        mensaje = req.accion.esSalida ? "Salida registrada" : "Regreso registrado"
        Task { await cargar() }
    }

    /// Lee el interruptor `vehiculos.captura_guiada`. Sin respuesta cuenta como apagado: lo viejo nunca se rompe.
    @MainActor
    private func cargarInterruptor(forzar: Bool = false) async {
        capturaGuiadaActiva = await CapturaGuiadaInterruptor.shared.activa(forzar: forzar)
        interruptorConsultado = true
        await cargarPorRevisar()
    }

    /// El recuento de la fila «Revisión»: solo se pide si se va a enseñar.
    @MainActor
    private func cargarPorRevisar() async {
        guard muestraRevision else {
            porRevisar = nil
            return
        }
        porRevisar = (try? await CapturaGuiadaRepository.shared.danos(estatus: "PROPUESTO"))?.count
    }

    @MainActor
    private func cargar() async {
        cargando = true
        do {
            datos = try await VehiculosRepository.shared.misVehiculos()
            cargado = true
            error = nil
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo cargar Vehículos")
        }
        cargando = false
    }

    /// Se pide aparte: sin actividades se puede seguir viendo lo asignado.
    @MainActor
    private func cargarActividades() async {
        actividades = (try? await CoreRepository.shared.myActivities().open) ?? []
    }
}

/// Qué check list se abrió, para la hoja (Android `FlujoChecklist`).
private struct ChecklistRequest: Identifiable {
    let id = UUID()
    let accion: ChecklistVehiculoAccion
    let vehiculo: String
    /// Devolución: el km con el que salió; el final no puede ser menor.
    let odometroInicio: Int?
    /// Devolución: las líneas bajo «Regreso del vehículo».
    var encabezadoRegreso: [String]? = nil
    /// La unidad, para que la captura guiada pida su último kilometraje; `nil` si no se sabe.
    var vehiculoId: Int? = nil
}

/// Qué vehículo abrió «Cargar gasolina», para la hoja.
private struct GasolinaRequest: Identifiable {
    let id = UUID()
    let vehicleId: Int
    /// «Nissan Frontier · TXA-12-34».
    let vehiculo: String
}

// MARK: - Asignación activa

private struct AsignacionActivaCard: View {
    let activa: AsignacionActiva
    let onAccion: (ChecklistRequest) -> Void
    let onGasolina: (GasolinaRequest) -> Void

    private var nombre: String {
        let partes = [activa.vehiculo?.nombre ?? "", activa.vehiculo?.placas ?? ""]
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
        return partes.isEmpty ? "Vehículo asignado" : partes.joined(separator: " · ")
    }

    private var fechas: String? {
        FlotillaRules.rango(inicio: activa.inicio, fin: activa.fin)
    }

    private var salida: String? {
        FlotillaRules.resumenDeSalida(km: activa.odometroInicio, combustiblePct: activa.combustibleInicioPct)
    }

    /// La actividad a la que va la unidad (folio · título · proyecto), si el servidor la manda.
    private var destino: String? {
        FlotillaRules.destinoDeLaUnidad(activa.actividad)
    }

    /// El chip dice el estado real del vehículo («En uso»), no de dónde vino («Solicitud»).
    private var estado: FlotillaRules.EstadoMostrado {
        FlotillaRules.estadoDeAsignacion(requiereSalida: activa.requiereSalida, requiereDevolucion: activa.requiereDevolucion)
    }

    private var salidaRequest: ChecklistRequest {
        ChecklistRequest(
            accion: .salida(asignacion: activa.id, inventario: activa.esInventario),
            vehiculo: nombre,
            odometroInicio: nil,
            vehiculoId: activa.vehiculo?.id
        )
    }

    private var regresoRequest: ChecklistRequest {
        ChecklistRequest(
            accion: .devolucion(asignacion: activa.id, inventario: activa.esInventario),
            vehiculo: nombre,
            odometroInicio: activa.odometroInicio,
            encabezadoRegreso: GasolinaRules.encabezadoRegreso(
                nombre: activa.vehiculo?.nombre,
                placas: activa.vehiculo?.placas,
                actividad: activa.actividad?.titulo,
                proyecto: activa.actividad?.proyecto
            ),
            vehiculoId: activa.vehiculo?.id
        )
    }

    var body: some View {
        // Solo con el vehículo afuera, y sin id (una solicitud sin inventario) no hay ficha que abrir.
        let vehicleId = activa.vehiculo?.id ?? 0
        let puedeCargarGasolina = activa.requiereDevolucion && vehicleId > 0

        NxPanelShell(spacing: NxSpacing.xs) {
            HStack(alignment: .firstTextBaseline, spacing: NxSpacing.s) {
                Text(nombre)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                NxStatusChip(text: estado.texto, tone: nxTone(estado.tono))
            }
            // A qué actividad va la unidad: «Va a NEX-AN-5154 · Revisión de cámaras · Hotel Casa Azul».
            if let destino {
                Text(destino)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let fechas {
                Text(fechas)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
            if let salida {
                Text(salida)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
            if activa.requiereSalida || activa.requiereDevolucion {
                // UNA primaria (el único verde, `brand`) y las demás de contorno, a 8 pt una de otra
                // y de 44 pt o más de alto.
                VStack(spacing: 8) {
                    if activa.requiereSalida {
                        NxPrimaryButton(FlotillaRules.accionRegistrarSalida, fullWidth: true) { onAccion(salidaRequest) }
                    }
                    if activa.requiereDevolucion {
                        if activa.requiereSalida {
                            NxSecondaryButton(FlotillaRules.accionRegistrarRegreso, fullWidth: true) { onAccion(regresoRequest) }
                        } else {
                            NxPrimaryButton(FlotillaRules.accionRegistrarRegreso, fullWidth: true) { onAccion(regresoRequest) }
                        }
                    }
                    if puedeCargarGasolina {
                        NxSecondaryButton("Cargar gasolina", fullWidth: true) {
                            onGasolina(GasolinaRequest(vehicleId: vehicleId, vehiculo: nombre))
                        }
                    }
                }
                .padding(.top, NxSpacing.s)
            }
        }
    }
}

/// Del vocabulario de las reglas al tono de color de la pantalla.
private func nxTone(_ tono: FlotillaRules.Tono) -> NxTone {
    switch tono {
    case .exito: return .success
    case .aviso: return .warning
    case .info: return .info
    case .marca: return .brand
    case .neutro: return .neutral
    }
}

// MARK: - Filas

private struct SolicitudVehiculoRow: View {
    let solicitud: SolicitudResumen

    private var tono: NxTone {
        switch solicitud.estatusAprobacion.uppercased() {
        case "APROBADA", "APROBADO": return .success
        case "RECHAZADA", "RECHAZADO": return .danger
        default: return .warning
        }
    }

    private var titulo: String {
        let partes = [solicitud.nombreVehiculo ?? "", solicitud.placasVehiculo ?? ""]
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
        return partes.isEmpty ? "Solicitud" : partes.joined(separator: " · ")
    }

    private var fechas: String? {
        FlotillaRules.rango(inicio: solicitud.fechaInicioSolicitada, fin: solicitud.fechaFinSolicitada)
    }

    private var entrega: String? {
        let estatus = solicitud.entregaEstatus.trimmingCharacters(in: .whitespaces)
        guard !estatus.isEmpty else { return nil }
        return "Entrega: \(NxStatusText.label(estatus).lowercased())"
    }

    var body: some View {
        let estatus = solicitud.estatusAprobacion.trimmingCharacters(in: .whitespaces)
        NxListRow(
            title: titulo,
            subtitle: fechas,
            meta: entrega,
            chipText: estatus.isEmpty ? "Pendiente" : NxStatusText.label(estatus),
            chipTone: tono
        )
    }
}

/// Una unidad libre: su nombre y placas, kilometraje y gasolina, su estado y, debajo, las dos
/// acciones a 8 pt una de otra (44 pt o más de alto), AMBAS de contorno: la acción llena de la pantalla
/// es «Regreso» del vehículo que ya traigo; con varias unidades libres, ninguna lleva relleno.
private struct DisponibleVehiculoRow: View {
    let vehiculo: VehiculoFlota
    let estado: FlotillaRules.EstadoMostrado
    let onSolicitar: () -> Void
    let onSalida: () -> Void

    private var detalle: String? {
        FlotillaRules.resumenDeUnidad(km: vehiculo.odometroUltimo, combustiblePct: vehiculo.combustibleUltimoPct)
    }

    /// Con una solicitud MÍA ya pendiente de esta unidad, pedirla otra vez no tiene sentido.
    private var yaSolicitada: Bool { estado.texto == "Solicitud pendiente" }

    @ViewBuilder
    private var botones: some View {
        if !yaSolicitada {
            NxSecondaryButton("Solicitar", fullWidth: true, action: onSolicitar)
                .accessibilityLabel("Solicitar \(vehiculo.titulo)")
        }
        NxSecondaryButton(FlotillaRules.accionRegistrarSalida, fullWidth: true, action: onSalida)
            .accessibilityLabel("\(FlotillaRules.accionRegistrarSalida) de \(vehiculo.titulo)")
    }

    var body: some View {
        NxPanelShell(spacing: NxSpacing.xs) {
            HStack(alignment: .firstTextBaseline, spacing: NxSpacing.s) {
                Text(vehiculo.titulo)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                NxStatusChip(text: estado.texto, tone: nxTone(estado.tono))
            }
            if let detalle {
                Text(detalle)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
            // Con letra grande «Solicitar» y «Registrar salida» no caben lado a lado: una debajo de la otra.
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) { botones }
                VStack(spacing: 8) { botones }
            }
            .padding(.top, NxSpacing.s)
        }
    }
}

// MARK: - Dar de alta

/// `POST vehicles/inventory`: nombre, placas y notas. Queda disponible y sale en la flota.
private struct AltaDeUnidadSheet: View {
    /// Recibe el nombre con que quedó.
    var onDone: (String) -> Void

    @Environment(\.dismiss) private var dismiss

    @State private var nombre = ""
    @State private var placas = ""
    @State private var notas = ""
    @State private var enviando = false
    @State private var error: String?

    private var listo: Bool { nombre.nilSiVacio != nil }

    var body: some View {
        NxSheet(
            title: "Dar de alta unidad",
            actionLabel: enviando ? "Guardando…" : "Dar de alta",
            actionEnabled: listo && !enviando,
            actionLoading: enviando,
            disabledReason: "Escribe el nombre de la unidad: marca y modelo.",
            dismissDisabled: enviando,
            onCancel: { if !enviando { dismiss() } },
            onAction: { enviar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                CampoDelineado(etiqueta: "Nombre (marca y modelo)", texto: $nombre, habilitado: !enviando, maxLargo: 120)
                CampoDelineado(etiqueta: "Placas", texto: $placas, mayusculas: true, habilitado: !enviando, maxLargo: 20)
                CampoDelineado(
                    etiqueta: "Notas (opcional)",
                    texto: $notas,
                    multilinea: true,
                    minLineas: 2,
                    habilitado: !enviando,
                    maxLargo: 500
                )

                if let error {
                    Text(error)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    private func enviar() {
        guard listo, !enviando else { return }
        enviando = true
        error = nil
        let nombreLimpio = nombre.trimmingCharacters(in: .whitespacesAndNewlines)
        let placasCapturadas = placas
        let notasCapturadas = notas
        Task { @MainActor in
            do {
                try await VehiculosRepository.shared.darDeAltaUnidad(
                    nombre: nombreLimpio,
                    placas: placasCapturadas,
                    notas: notasCapturadas
                )
                enviando = false
                onDone(nombreLimpio)
                dismiss()
            } catch {
                enviando = false
                self.error = error.toUserMessage(fallback: "No se pudo dar de alta la unidad")
            }
        }
    }
}

// MARK: - Solicitar

/// `POST vehicles` (Android `SolicitarDialog`): actividad abierta, motivo y
/// fechas. La aprobación la hace un superior; el 400 del servidor trae en
/// español lo que falta y se enseña tal cual.
private struct SolicitarVehiculoSheet: View {
    let vehiculo: VehiculoFlota
    let actividades: [MyActivityItem]
    var onDone: () -> Void

    @Environment(\.dismiss) private var dismiss

    @State private var actividadId: Int?
    @State private var motivo = ""
    @State private var inicio = NxClock.now
    @State private var fin = NxClock.now.addingTimeInterval(4 * 3600)
    @State private var enviando = false
    @State private var error: String?

    private var listo: Bool { falta == nil }

    /// Por qué «Solicitar» está apagado, dicho en una frase.
    private var falta: String? {
        if actividadId == nil {
            return actividades.isEmpty
                ? "Necesitas una actividad abierta para pedir un vehículo."
                : "Elige la actividad para la que lo pides."
        }
        if motivo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return "Escribe para qué lo necesitas." }
        if fin < inicio { return "La hora de regreso no puede ser antes de la salida." }
        return nil
    }

    private func etiqueta(_ a: MyActivityItem) -> String {
        let texto = [a.anNumber ?? "", a.titulo ?? ""]
            .filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
            .joined(separator: " · ")
        return texto.isEmpty ? "Actividad \(a.id)" : texto
    }

    private var textoActividad: String {
        if let a = actividades.first(where: { $0.id == actividadId }) { return etiqueta(a) }
        return actividades.isEmpty ? "Sin actividades abiertas" : "Elegir"
    }

    var body: some View {
        NxSheet(
            title: "Solicitar vehículo",
            actionLabel: enviando ? "Enviando…" : "Solicitar",
            actionEnabled: listo && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { if !enviando { dismiss() } },
            onAction: { enviar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                Text(vehiculo.tituloRenglones)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)

                NxFormGroup(header: "¿Para qué actividad?") {
                    NxFormRow("Actividad", trailing: {
                        Menu {
                            ForEach(actividades) { a in
                                Button(etiqueta(a)) { actividadId = a.id }
                            }
                        } label: {
                            HStack(spacing: 4) {
                                Text(textoActividad)
                                    .font(NxType.bodyMedium)
                                    .foregroundStyle(actividades.isEmpty ? NxColors.muted : NxColors.brandText)
                                    .lineLimit(2)
                                    .multilineTextAlignment(.trailing)
                                Image(systemName: "chevron.up.chevron.down")
                                    .font(.system(size: 12, weight: .semibold))
                                    .foregroundStyle(NxColors.muted)
                                    .accessibilityHidden(true)
                            }
                            .frame(maxWidth: 220, minHeight: NxMetrics.minTap, alignment: .trailing)
                            .contentShape(Rectangle())
                        }
                        .disabled(enviando || actividades.isEmpty)
                    })
                }

                CampoDelineado(etiqueta: "Motivo", texto: $motivo, habilitado: !enviando, maxLargo: 300)

                // Hora de 24 h (el locale `es_ES` la da así) en los dos selectores.
                NxFormGroup(header: "¿Cuándo?") {
                    DatePicker("Desde", selection: $inicio)
                        .font(NxType.bodyMedium)
                        .tint(NxColors.brand)
                        .environment(\.locale, Locale(identifier: "es_ES"))
                        .padding(.horizontal, NxSpacing.screenH)
                        .frame(minHeight: 52)
                        .disabled(enviando)
                    NxInsetDivider()
                    DatePicker("Hasta", selection: $fin, in: inicio...)
                        .font(NxType.bodyMedium)
                        .tint(NxColors.brand)
                        .environment(\.locale, Locale(identifier: "es_ES"))
                        .padding(.horizontal, NxSpacing.screenH)
                        .frame(minHeight: 52)
                        .disabled(enviando)
                }

                if let error {
                    Text(error)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    private func enviar() {
        guard let actividadId, !enviando else { return }
        enviando = true
        error = nil
        Task { @MainActor in
            do {
                try await VehiculosRepository.shared.solicitar(
                    actividadId: actividadId,
                    vehicleId: vehiculo.id,
                    motivoUso: motivo.trimmingCharacters(in: .whitespacesAndNewlines),
                    fechaInicioSolicitada: inicio,
                    fechaFinSolicitada: fin
                )
                enviando = false
                onDone()
                dismiss()
            } catch {
                enviando = false
                self.error = error.toUserMessage(fallback: "No se pudo solicitar")
            }
        }
    }
}
