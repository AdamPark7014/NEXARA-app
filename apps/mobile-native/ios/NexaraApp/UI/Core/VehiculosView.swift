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
    /// La solicitud mía que se quiere cancelar (pide confirmación y un motivo opcional en una hoja).
    @State private var cancelando: SolicitudResumen?
    /// El interruptor `vehiculos.captura_guiada` de la API (apagado en producción). Apagado, o sin saberlo todavía, todo
    /// sigue como siempre: el check list de siete fotos y ninguna pantalla nueva.
    @State private var capturaGuiadaActiva = false
    @State private var interruptorConsultado = false
    /// Daños que propuso la IA y esperan revisión (para la fila «Revisión»); `nil` = no se pudo leer.
    @State private var porRevisar: Int?
    /// La unidad libre que se tocó: sus acciones («Registrar salida», «Solicitar») salen en una hoja de acciones (Ola 2).
    @State private var elegida: VehiculoFlota?
    /// Lo que se busca con la lupa del título (solo con una flota grande).
    @State private var consulta = ""

    /// El API ya manda solo los libres; el demo trae también uno en uso.
    private var disponibles: [VehiculoFlota] { datos.disponibles.filter(\.disponible) }

    /// Los libres que coinciden con lo buscado (nombre o placas); sin búsqueda, todos.
    private var disponiblesVisibles: [VehiculoFlota] {
        let texto = consulta.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !texto.isEmpty else { return disponibles }
        return disponibles.filter { $0.titulo.localizedCaseInsensitiveContains(texto) }
    }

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
                            onGasolina: { gasolina = $0 },
                            onCorregido: { Task { await cargar() } }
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
        // Tocar una unidad libre: sus dos acciones en la hoja de acciones del sistema (antes, dos botones por fila).
        .confirmationDialog(
            elegida?.titulo ?? "",
            isPresented: Binding(get: { elegida != nil }, set: { if !$0 { elegida = nil } }),
            titleVisibility: .visible,
            presenting: elegida
        ) { vehiculo in
            Button(FlotillaRules.accionRegistrarSalida) {
                abrirChecklist(ChecklistRequest(
                    accion: .salida(asignacion: vehiculo.id, inventario: true),
                    vehiculo: vehiculo.titulo,
                    odometroInicio: nil,
                    vehiculoId: vehiculo.id
                ))
            }
            if FlotillaRules.estadoDeUnidad(vehiculo, solicitudes: datos.solicitudes).texto != "Solicitud pendiente" {
                Button("Solicitar para otro día") { solicitar = vehiculo }
            }
            Button("Cancelar", role: .cancel) {}
        }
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
                prestamoId: req.prestamoId,
                onDone: {
                    mensaje = "Carga guardada"
                    Task { await cargar() }
                }
            )
        }
        .sheet(item: $solicitar) { vehiculo in
            SolicitarVehiculoSheet(vehiculo: vehiculo) {
                mensaje = "Solicitud enviada"
                Task { await cargar() }
            }
        }
        .sheet(item: $cancelando) { solicitud in
            HojaCancelarSolicitud(
                titulo: "Cancelar solicitud",
                resumen: SolicitudVehiculoRow.resumen(solicitud),
                onConfirmar: { motivo in
                    try await VehiculosRepository.shared.cancelarSolicitud(id: solicitud.id, motivo: motivo)
                },
                onListo: {
                    cancelando = nil
                    mensaje = "Solicitud cancelada"
                    Task { await cargar() }
                },
                onCerrar: { cancelando = nil }
            )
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
            // Entre secciones 24; dentro de cada grupo, filas con separador fino (lista agrupada, sin borde).
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                if muestraRevision {
                    RevisionVehiculosAcceso(porRevisar: porRevisar)
                }
                if cargando && !cargado {
                    NxEsqueletoAgrupada(filas: 3)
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
                        onGasolina: { gasolina = $0 },
                        onCorregido: { Task { await cargar() } }
                    )
                }
                if !datos.solicitudes.isEmpty {
                    NxAgrupada(titulo: "Mis solicitudes · \(datos.solicitudes.count)") {
                        ForEach(Array(datos.solicitudes.enumerated()), id: \.element.id) { indice, solicitud in
                            if indice > 0 { NxAgrupadaDivisor() }
                            SolicitudVehiculoRow(
                                solicitud: solicitud,
                                onCancelar: SolicitudPropiaRules.puedeCancelarVehiculo(solicitud) ? { cancelando = solicitud } : nil,
                                // La que está en uso ya trae su botón arriba.
                                onCorregido: enUso(solicitud) ? nil : { Task { await cargar() } }
                            )
                        }
                    }
                }
                if !disponibles.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        NxTituloConLupa(
                            titulo: "Disponibles · \(disponibles.count)",
                            subtitulo: "Toca una para sacarla o pedirla",
                            consulta: disponibles.count > 6 ? $consulta : nil,
                            placeholder: "Buscar por nombre o placas"
                        )
                        if disponiblesVisibles.isEmpty {
                            NxEmptyState(
                                title: "Sin coincidencias",
                                subtitle: "Prueba con otro nombre o con las placas.",
                                systemImage: "magnifyingglass",
                                actionLabel: "Limpiar búsqueda",
                                onAction: { consulta = "" }
                            )
                        } else {
                            NxAgrupada {
                                ForEach(Array(disponiblesVisibles.enumerated()), id: \.element.id) { indice, vehiculo in
                                    if indice > 0 { NxAgrupadaDivisor() }
                                    DisponibleVehiculoRow(
                                        vehiculo: vehiculo,
                                        estado: FlotillaRules.estadoDeUnidad(vehiculo, solicitudes: datos.solicitudes),
                                        onElegir: { elegida = vehiculo }
                                    )
                                }
                            }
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
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.listGap)
            .padding(.bottom, NxSpacing.screenH)
        }
        .nxScreenBackground()
        // Dar de alta una unidad es de quien lleva el inventario y no la acción de la pantalla: un «+» en la barra (con la
        // lista vacía, el aviso ya lo ofrece) y no un botón de contorno al pie.
        .nxAddButton("Dar de alta unidad", visible: daDeAltaUnidades && !vacio) { dandoDeAlta = true }
        .refreshable {
            await cargar()
            await cargarInterruptor(forzar: true)
        }
    }

    private func enUso(_ solicitud: SolicitudResumen) -> Bool {
        guard let activa = datos.activa else { return false }
        return !activa.esInventario && activa.id == solicitud.id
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
    /// El préstamo en uso (no inventario): la carga va a él con foto del ticket o de la bomba.
    var prestamoId: Int? = nil
}

// MARK: - Asignación activa

private struct AsignacionActivaCard: View {
    let activa: AsignacionActiva
    let onAccion: (ChecklistRequest) -> Void
    let onGasolina: (GasolinaRequest) -> Void
    let onCorregido: () -> Void

    private var nombre: String {
        let partes = [activa.vehiculo?.nombre ?? "", activa.vehiculo?.placas ?? ""]
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
        return partes.isEmpty ? "Vehículo asignado" : partes.joined(separator: " · ")
    }

    private var fechas: String? {
        FlotillaRules.rango(inicio: activa.inicio, fin: activa.fin)
    }

    /// El combustible ya no va en el texto: lo enseña el medidor (paridad Android ronda 7).
    private var salida: String? {
        FlotillaRules.resumenDeSalida(km: activa.odometroInicio, combustiblePct: nil)
    }

    /// «4 dic, 08:56 → 14:41 · Salió con 48,210 km»: fechas y kilometraje en una sola línea.
    private var periodo: String {
        [fechas, salida].compactMap { $0 }.joined(separator: " · ")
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

        NxProtagonista(spacing: NxSpacing.xs) {
            HStack(alignment: .center, spacing: NxSpacing.s) {
                MosaicoDeVehiculo()
                Text(nombre)
                    .font(Font.system(.title3, weight: .bold))
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                NxStatusChip(text: estado.texto, tone: nxTone(estado.tono))
            }
            // Los datos van alineados con el nombre, no debajo del mosaico (paridad Android ronda 8).
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                // A qué actividad va la unidad: «Va a NEX-AN-5154 · Revisión de cámaras · Hotel Casa Azul».
                if let destino {
                    Text(destino)
                        .font(NxV2Type.cuerpo)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                }
                // Fechas y kilometraje en UNA línea («4 dic, 08:56 → 14:41 · Salió con 48,210 km»).
                if !periodo.isEmpty {
                    Text(periodo)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if let pct = activa.combustibleInicioPct {
                    MedidorDeCombustible(pct: pct)
                        .padding(.top, 2)
                }
            }
            .padding(.leading, 40 + NxSpacing.s)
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
                        // Nivel 3 (solo texto): sale unas veces por viaje; el botón grande es registrar el regreso.
                        NxTextButton("Cargar gasolina") {
                            onGasolina(GasolinaRequest(
                                vehicleId: vehicleId,
                                vehiculo: nombre,
                                prestamoId: activa.esInventario ? nil : activa.id
                            ))
                        }
                        .frame(maxWidth: .infinity)
                    }
                }
                .padding(.top, NxSpacing.s)
            }
            if activa.id > 0, !activa.esInventario, !activa.requiereSalida {
                CorregirBoton(modulo: .vehiculo, registro: String(activa.id), onHecho: onCorregido)
                    .frame(maxWidth: .infinity)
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

/// Una fila de la lista agrupada de vehículos: nombre (17 seminegrita) y líneas de detalle (15 secundario) a la
/// izquierda, el chip de estado a la derecha y, si hace falta, un pie de acciones de texto. Mide 64 pt o más.
struct FilaDeVehiculo<Pie: View>: View {
    let titulo: String
    var detalles: [String]
    var chipTexto: String?
    var chipTono: NxTone
    /// El mosaico de Vehículos a la izquierda del nombre (paridad Android ronda 7).
    var conMosaico: Bool
    /// Medidor de combustible bajo los detalles; nil = no se sabe.
    var combustiblePct: Int?
    /// Tope de líneas de CADA renglón de detalle; nil = sin tope (como antes). Ronda 3 (19-12-2026): las solicitudes por
    /// aprobar lo ponen en 1 para que la fila no pase de cuatro líneas.
    var lineasPorDetalle: Int?
    let pie: Pie

    init(
        titulo: String,
        detalles: [String] = [],
        chipTexto: String? = nil,
        chipTono: NxTone = .neutral,
        conMosaico: Bool = false,
        combustiblePct: Int? = nil,
        lineasPorDetalle: Int? = nil,
        @ViewBuilder pie: () -> Pie
    ) {
        self.titulo = titulo
        self.detalles = detalles
        self.chipTexto = chipTexto
        self.chipTono = chipTono
        self.conMosaico = conMosaico
        self.combustiblePct = combustiblePct
        self.lineasPorDetalle = lineasPorDetalle
        self.pie = pie()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top, spacing: NxSpacing.m) {
                if conMosaico {
                    MosaicoDeVehiculo()
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text(titulo)
                        .font(NxV2Type.cuerpoFuerte)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                    ForEach(Array(detalles.enumerated()), id: \.offset) { _, linea in
                        Text(linea)
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.muted)
                            .multilineTextAlignment(.leading)
                            .lineLimit(lineasPorDetalle)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if let combustiblePct {
                        MedidorDeCombustible(pct: combustiblePct)
                            .padding(.top, 4)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if let chipTexto, !chipTexto.isEmpty {
                    NxStatusChip(text: chipTexto, tone: chipTono)
                        .fixedSize()
                }
            }
            pie
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.top, NxSpacing.s + 2)
        .padding(.bottom, NxSpacing.s + 2)
        .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
    }
}

/// El mosaico de 40 pt del módulo Vehículos (su misma tinta y glifo).
struct MosaicoDeVehiculo: View {
    var body: some View {
        ModulosMosaico(tinta: ModulosRules.tintaDe(CoreExtraModule.vehiculos.rawValue), simbolo: "car", lado: 40)
            .accessibilityHidden(true)
    }
}

/// Medidor de combustible de una línea (paridad Android ronda 7): bomba, barra de 8 pt redondeada sobre el borde y
/// el porcentaje en seminegrita. Rojo con 25 % o menos, ámbar hasta 50 %, verde arriba.
struct MedidorDeCombustible: View {
    let pct: Int

    private var color: Color {
        switch FlotillaRules.nivelDeCombustible(pct) {
        case .bajo: return NxColors.danger
        case .medio: return NxColors.warning
        case .bien: return NxColors.brand
        }
    }

    var body: some View {
        let fraccion = CGFloat(min(max(pct, 0), 100)) / 100
        HStack(spacing: 8) {
            Image(systemName: "fuelpump.fill")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(color)
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(NxColors.border)
                    Capsule().fill(color).frame(width: max(8, geo.size.width * fraccion))
                }
            }
            .frame(height: 8)
            Text(NxFormat.percent(pct))
                .font(NxV2Type.secundarioFuerte)
                .monospacedDigit()
                .foregroundStyle(NxColors.fg)
                .lineLimit(1)
                .fixedSize()
        }
        .frame(maxWidth: 260)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(FlotillaRules.etiquetaDeCombustible(pct))
    }
}

extension FilaDeVehiculo where Pie == EmptyView {
    init(titulo: String, detalles: [String] = [], chipTexto: String? = nil, chipTono: NxTone = .neutral) {
        self.init(titulo: titulo, detalles: detalles, chipTexto: chipTexto, chipTono: chipTono, pie: { EmptyView() })
    }
}

private struct SolicitudVehiculoRow: View {
    let solicitud: SolicitudResumen
    /// «Cancelar solicitud» (tanda 2, 20-12-2026): solo en las pendientes; `nil` no dibuja el botón.
    var onCancelar: (() -> Void)? = nil
    var onCorregido: (() -> Void)? = nil

    private var cancelada: Bool { solicitud.estatusAprobacion.uppercased().hasPrefix("CANCELAD") }

    private var tono: NxTone {
        switch solicitud.estatusAprobacion.uppercased() {
        case "APROBADA", "APROBADO": return .success
        case "RECHAZADA", "RECHAZADO": return .danger
        case "CANCELADA", "CANCELADO": return .neutral
        default: return .warning
        }
    }

    private var titulo: String { Self.titulo(solicitud) }

    private static func titulo(_ solicitud: SolicitudResumen) -> String {
        let partes = [solicitud.nombreVehiculo ?? "", solicitud.placasVehiculo ?? ""]
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
        return partes.isEmpty ? "Solicitud" : partes.joined(separator: " · ")
    }

    /// Qué se cancela, para la hoja de confirmación: la unidad y las fechas pedidas.
    static func resumen(_ solicitud: SolicitudResumen) -> String {
        let fechas = FlotillaRules.rango(inicio: solicitud.fechaInicioSolicitada, fin: solicitud.fechaFinSolicitada)
        return [titulo(solicitud), fechas].compactMap { $0 }.joined(separator: " · ")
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
        VStack(alignment: .leading, spacing: 0) {
            FilaDeVehiculo(
                titulo: titulo,
                detalles: [fechas, entrega].compactMap { $0 },
                chipTexto: estatus.isEmpty ? "Pendiente" : NxStatusText.label(estatus),
                chipTono: tono
            )
            .accessibilityElement(children: .combine)
            if let onCancelar {
                HStack(spacing: 8) {
                    Button("Cancelar solicitud", action: onCancelar)
                        .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.dangerText, border: NxColors.borderStrong))
                        .accessibilityIdentifier("vehiculo-cancelar-\(solicitud.id)")
                    Spacer(minLength: 0)
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.bottom, 12)
            }
            if let onCorregido, solicitud.id > 0, !cancelada {
                CorregirBoton(
                    modulo: .vehiculo,
                    registro: String(solicitud.id),
                    version: "\(solicitud.estatusAprobacion)-\(solicitud.entregaEstatus)",
                    onHecho: onCorregido
                )
                .frame(maxWidth: .infinity, alignment: .trailing)
                .padding(.horizontal, 4)
            }
        }
    }
}

/// Una unidad libre, en una fila compacta (Ola 2, 19-12-2026): mosaico, nombre y placas, «63,120 km · Combustible 50 %» y, solo
/// si dice algo que el grupo «Disponibles» no dice, un chip («Gasolina baja», «Solicitud pendiente»). Sin botones en la fila:
/// tocarla abre la hoja de acciones del sistema (`confirmationDialog` de `VehiculosView`) con «Registrar salida» y «Solicitar».
private struct DisponibleVehiculoRow: View {
    let vehiculo: VehiculoFlota
    let estado: FlotillaRules.EstadoMostrado
    let onElegir: () -> Void

    private var detalle: String? {
        FlotillaRules.resumenDeUnidad(km: vehiculo.odometroUltimo, combustiblePct: vehiculo.combustibleUltimoPct)
    }

    /// Con una solicitud MÍA ya pendiente de esta unidad, pedirla otra vez no tiene sentido.
    private var yaSolicitada: Bool { estado.texto == "Solicitud pendiente" }

    private var gasolinaBaja: Bool {
        guard let pct = vehiculo.combustibleUltimoPct else { return false }
        return FlotillaRules.nivelDeCombustible(pct) == .bajo
    }

    private var chip: (texto: String, tono: NxTone)? {
        if yaSolicitada { return (estado.texto, nxTone(estado.tono)) }
        if gasolinaBaja { return ("Gasolina baja", .danger) }
        return nil
    }

    var body: some View {
        Button(action: onElegir) {
            FilaDeVehiculo(
                titulo: vehiculo.titulo,
                detalles: [detalle].compactMap { $0 },
                chipTexto: chip?.texto,
                chipTono: chip?.tono ?? .neutral,
                conMosaico: true,
                combustiblePct: nil
            ) { EmptyView() }
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(
            [vehiculo.titulo, detalle, chip?.texto].compactMap { $0 }.joined(separator: ", ")
        )
        .accessibilityHint("Abre sus acciones: registrar salida o solicitar")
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

/// `POST vehicles` (Android `SolicitarDialog`): para qué es (proyecto, servicio u
/// operativo), motivo y fechas. La aprobación la hace un superior; el 400 del servidor trae en
/// español lo que falta y se enseña tal cual.
private struct SolicitarVehiculoSheet: View {
    let vehiculo: VehiculoFlota
    var onDone: () -> Void

    @Environment(\.dismiss) private var dismiss

    @State private var destino: DestinoGasto?
    @State private var eleccion: OpcionDestino?
    @State private var sinForaneo = false
    @State private var opciones: OpcionesDestino?
    @State private var motivo = ""
    @State private var inicio = NxClock.now
    @State private var fin = NxClock.now.addingTimeInterval(4 * 3600)
    @State private var enviando = false
    @State private var error: String?

    private var listo: Bool { falta == nil }

    /// Por qué «Solicitar» está apagado, dicho en una frase.
    private var falta: String? {
        if let f = DestinoGastoRules.falta(destino, proyectoId: eleccion?.id, clienteId: eleccion?.id), elegido == nil { return f }
        if motivo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return "Escribe para qué lo necesitas." }
        if fin < inicio { return "La hora de regreso no puede ser antes de la salida." }
        return nil
    }

    private var elegido: DestinoElegido? {
        DestinoGastoRules.elegido(
            destino,
            proyectoId: destino == .proyecto ? eleccion?.id : nil,
            clienteId: destino == .servicio ? eleccion?.id : nil,
            foraneo: false
        )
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

                SeccionDestinoGasto(
                    destino: $destino,
                    eleccion: $eleccion,
                    foraneo: $sinForaneo,
                    opciones: opciones,
                    habilitado: !enviando,
                    conForaneo: false
                )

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
        .task { if opciones == nil { opciones = await ViaticosRepository.shared.opcionesDestino() } }
    }

    private func enviar() {
        guard let elegido, !enviando else { return }
        enviando = true
        error = nil
        Task { @MainActor in
            do {
                try await VehiculosRepository.shared.solicitar(
                    destino: elegido,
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
