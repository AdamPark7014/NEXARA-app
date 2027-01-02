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
/// El CEO no pide vehículos: él ve `FlotillaDireccionView`. Quien trae
/// `vehicles.create` (la gestora de vehículos y dirección) además da de alta unidades.
///
/// Va dentro del `NavigationStack` del shell: aquí no se crea otro.
struct VehiculosView: View {
    @ObservedObject private var session = SessionStore.shared
    @State private var datos = MisVehiculosResponse()
    @State private var cargando = true
    @State private var cargado = false
    /// Cuántas unidades se dieron de alta aquí.
    @State private var altas = 0
    @State private var error: String?
    @State private var checklist: ChecklistRequest?
    @State private var gasolina: GasolinaRequest?
    @State private var pidiendo: PedirVehiculo?
    /// Lo que se hace con la unidad que traigo (o con una solicitud ya aprobada).
    @State private var masTiempo: AsignacionActiva?
    @State private var reportando: AsignacionActiva?
    @State private var soltando: PorSoltar?
    @State private var todasLasAnteriores = false
    /// Quién trae cada unidad; solo se pide para quien tiene `vehicles.review`.
    @State private var prestamos: [FilaVehiculo] = []
    @State private var gestiona = false
    /// Registra servicios y papeles, y corrige unidades.
    @State private var inventario = false
    @State private var errorPrestamos: String?
    /// El préstamo que se ve de cerca: hoja en el iPhone, panel derecho en el iPad acostado.
    @State private var prestamoAbierto: FilaVehiculo?
    /// La salida o el regreso por abrir en cuanto cierre la hoja del préstamo.
    @State private var porAbrir: ChecklistRequest?
    @Environment(\.nxAnchoDePaneles) private var anchoDePaneles
    @State private var mensaje: String?
    @State private var dandoDeAlta = false
    @State private var asignando = false
    /// La solicitud mía que se quiere cancelar (pide confirmación y un motivo opcional en una hoja).
    @State private var cancelando: SolicitudResumen?
    /// La solicitud mía a la que se le mueve la hora.
    @State private var otraHora: SolicitudResumen?
    /// El interruptor `vehiculos.captura_guiada` de la API (apagado en producción). Apagado, o sin saberlo todavía, todo
    /// sigue como siempre: el check list de siete fotos y ninguna pantalla nueva.
    @State private var capturaGuiadaActiva = false
    @State private var interruptorConsultado = false
    /// Daños que propuso la IA y esperan revisión (para la fila «Revisión»); `nil` = no se pudo leer.
    @State private var porRevisar: Int?
    /// La unidad libre que se tocó: sus acciones («Registrar salida», «Solicitar») salen en una hoja de acciones (Ola 2).
    @State private var elegida: VehiculoFlota?
    /// Se quiso cargar gasolina sin traer unidad: se elige ahí mismo en cuál se sale.
    @State private var gasolinaSinSalida = false
    /// Préstamos que esta persona autoriza y ya salen arriba, en «Te toca decidir».
    @State private var porDecidir = 0
    /// Quien revisa recibe cuatro lecturas aparte; cada una avisa aquí cuando ya contestó (bien o mal) y la pantalla se pinta
    /// cuando están todas: pintadas conforme llegaban, las secciones se recorrían bajo el dedo.
    @State private var prestamosLeidos = false
    @State private var decisionesLeidas = false
    @State private var revisionLeida = false
    /// Tope de esa espera: con una lectura lenta la pantalla no se queda en gris.
    @State private var esperaVencida = false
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

    /// Lo que ya pidió alguien no está disponible: va aparte y no suma en la cuenta.
    private func apartada(_ v: VehiculoFlota) -> Bool {
        v.pedidaPorOtro || laPediste(v)
    }

    private func laPediste(_ v: VehiculoFlota) -> Bool {
        FlotillaRules.estadoDeUnidad(v, solicitudes: datos.solicitudes).texto == "Solicitud pendiente"
    }

    private func unidades(_ lista: [VehiculoFlota]) -> some View {
        ForEach(Array(lista.enumerated()), id: \.element.id) { indice, vehiculo in
            if indice > 0 { NxAgrupadaDivisor() }
            DisponibleVehiculoRow(
                vehiculo: vehiculo,
                estado: FlotillaRules.estadoDeUnidad(vehiculo, solicitudes: datos.solicitudes),
                onElegir: { elegida = vehiculo }
            )
            // En su renglón: en el iPad el menú sale junto a la unidad que se tocó, no arriba de la pantalla.
            .confirmationDialog(
                vehiculo.titulo,
                isPresented: Binding(get: { elegida?.id == vehiculo.id }, set: { if !$0 { elegida = nil } }),
                titleVisibility: .visible
            ) {
                opcionesDe(vehiculo)
            } message: {
                avisoDeQueYaTengo
            }
        }
    }

    /// Sacar otra teniendo una: se avisa, no se impide (lo mismo que al pedir).
    @ViewBuilder
    private var avisoDeQueYaTengo: some View {
        if let yaTengo = PrestamosReglas.yaTengo(datos.activa, solicitudes: datos.solicitudes) { Text(yaTengo) }
    }

    private func salir(en vehiculo: VehiculoFlota) {
        abrirChecklist(ChecklistRequest(
            accion: .salida(asignacion: vehiculo.id, inventario: true),
            vehiculo: vehiculo.titulo,
            odometroInicio: nil,
            vehiculoId: vehiculo.id
        ))
    }

    /// «Cargar gasolina» sin unidad afuera: la apartada para ti y las libres; sin ninguna, pedir una.
    @ViewBuilder
    private var enCualVas: some View {
        let libres = disponibles.filter { !apartada($0) }
        if let activa = datos.activa, activa.requiereSalida {
            Button(activa.vehiculo?.titulo ?? "El que tienes apartado") {
                abrirChecklist(ChecklistRequest(
                    accion: .salida(asignacion: activa.id, inventario: activa.esInventario),
                    vehiculo: activa.vehiculo?.titulo ?? "Vehículo",
                    odometroInicio: nil,
                    vehiculoId: activa.vehiculo?.id
                ))
            }
        }
        ForEach(libres) { unidad in
            Button(unidad.titulo) { salir(en: unidad) }
        }
        if libres.isEmpty, datos.activa == nil, !datos.flotilla.isEmpty {
            Button("Pedir vehículo") { pidiendo = PedirVehiculo(vehiculoId: nil) }
        }
        Button("Cancelar", role: .cancel) {}
    }

    @ViewBuilder
    private func opcionesDe(_ vehiculo: VehiculoFlota) -> some View {
        Button(FlotillaRules.accionRegistrarSalida) { salir(en: vehiculo) }
        if !laPediste(vehiculo) {
            Button("Pedir para otro día") { pidiendo = PedirVehiculo(vehiculoId: vehiculo.id) }
        }
        Button("Cancelar", role: .cancel) {}
    }

    private var vacio: Bool {
        datos.activa == nil && datos.solicitudes.isEmpty && disponibles.isEmpty && datos.flotilla.isEmpty
    }

    /// Cuántas veces se volvió a leer: la flotilla de dirección relee con ella.
    @State private var vueltas = 0

    /// En demo, solo con `NEXARA_DEMO_CEO=1`: la persona ficticia sigue viendo las pantallas de campo.
    private var esDireccion: Bool {
        DemoMode.isActive ? DemoMode.inicioDireccion : CoreActivityRules.isCeoOrSuperAdmin(session.currentUser)
    }

    private var daDeAltaUnidades: Bool {
        FlotillaRules.daDeAltaUnidades(esSuperAdmin: session.currentUser?.isSuperAdmin == true, permisos: session.currentUser?.permissions ?? [])
    }

    /// La bandeja «Revisión» (daños de la IA e incidencias): para quien tiene `vehicles.review`. Ahí caen también los
    /// reportes de cualquiera, así que no depende de la captura guiada (igual que Android).
    private var muestraRevision: Bool {
        RevisionVehiculosRules.puedeRevisar(session.currentUser)
    }

    /// Con daños por revisar, «Revisión» sube al principio; sin ellos va con lo de administrar.
    private var urge: Bool { (porRevisar ?? 0) > 0 }

    /// Ya se puede pintar todo (`VehiculosCargaReglas`). `conDecisiones`: la pantalla trae «Te toca decidir»; la de dirección no.
    private func pintaTodo(conDecisiones: Bool) -> Bool {
        VehiculosCargaReglas.pintaTodo(
            listaLeida: !cargando || cargado,
            revisa: muestraRevision,
            loDemasLeido: prestamosLeidos && revisionLeida && (!conDecisiones || decisionesLeidas),
            esperaVencida: esperaVencida
        )
    }

    private var pintaLista: Bool { pintaTodo(conDecisiones: true) }

    var body: some View {
        Group {
            if esDireccion {
                FlotillaDireccionView(vuelta: vueltas, esperando: !pintaTodo(conDecisiones: false)) {
                    // Sin daños por revisar no hay nada que hacer ahí: va después de lo que está afuera.
                    if muestraRevision && urge { RevisionVehiculosAcceso(porRevisar: porRevisar) }
                    if let activa = datos.activa { tarjeta(activa) }
                    prestados
                    administrar
                }
                // Una unidad nueva: la flotilla se vuelve a leer.
                .id(altas)
                .toolbar { ToolbarItem(placement: .topBarTrailing) { mas } }
                // A la derecha va la ficha de la unidad: aquí el préstamo sigue siendo hoja.
                .sheet(item: $prestamoAbierto, onDismiss: abrirPendiente, content: hojaDelPrestamo)
            } else {
                let primero = gestiona ? PrestamosReglas.prestados(prestamos).first : nil
                paraQuienUsaVehiculos
                    .nxAbrirPrimero(primero?.id) { _ in prestamoAbierto = primero }
                    .nxHojaODetalle(
                        item: $prestamoAbierto,
                        id: { $0.id },
                        activo: primero != nil,
                        vacio: "Elige un préstamo", "Aquí ves quién trae la unidad sin perder la lista.",
                        alCerrar: abrirPendiente,
                        hoja: hojaDelPrestamo
                    )
                    // El panel se queda abierto mientras la lista se relee: que enseñe lo de ahora.
                    .onChange(of: prestamos) { _, nuevos in
                        guard anchoDePaneles != nil, let id = prestamoAbierto?.id else { return }
                        prestamoAbierto = PrestamosReglas.prestados(nuevos).first { $0.id == id }
                    }
            }
        }
        .task {
            await cargar()
            cargarGasolinaDelAcceso()
            pedirDelAcceso()
        }
        // Aparte, para que una API lenta con el interruptor no atrase la lista.
        .task { await cargarInterruptor() }
        // Tope de la espera de `pintaTodo`.
        .task {
            guard !esperaVencida else { return }
            try? await Task.sleep(nanoseconds: VehiculosCargaReglas.esperaMaximaNs)
            if !Task.isCancelled { esperaVencida = true }
        }
        // Al volver de «Revisión» el recuento ya cambió.
        .onAppear { Task { await cargarPorRevisar() } }
        .avisoSnackbar($mensaje)
        .confirmationDialog(GasolinaRules.sinUnidadTitulo, isPresented: $gasolinaSinSalida, titleVisibility: .visible) {
            enCualVas
        } message: {
            Text(GasolinaRules.sinUnidad)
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
        .modifier(HojasDeLoMio(
            pidiendo: $pidiendo,
            masTiempo: $masTiempo,
            reportando: $reportando,
            soltando: $soltando,
            otraHora: $otraHora,
            pedibles: pedibles,
            yaTengo: PrestamosReglas.yaTengo(datos.activa, solicitudes: datos.solicitudes),
            onListo: { aviso in
                mensaje = aviso
                Task { await cargar() }
            }
        ))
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
        .sheet(isPresented: $asignando) {
            HojaAsignarVehiculo { aviso in
                mensaje = aviso
                Task { await cargar() }
            }
        }
        .sheet(isPresented: $dandoDeAlta) {
            AltaDeUnidadSheet { nombre in
                mensaje = "Unidad dada de alta: \(nombre)"
                altas += 1
                Task { await cargar() }
            }
        }
    }

    private func hojaDelPrestamo(_ v: FilaVehiculo) -> some View {
        HojaDelPrestamo(
            v: v,
            onChecklist: { req in
                porAbrir = req
                prestamoAbierto = nil
            },
            onListo: { aviso in
                prestamoAbierto = nil
                mensaje = aviso
                Task { await cargar() }
            }
        )
    }

    private func abrirPendiente() {
        guard let req = porAbrir else { return }
        porAbrir = nil
        abrirChecklist(req)
    }

    private var paraQuienUsaVehiculos: some View {
        ScrollView {
            // Entre secciones 24; dentro de cada grupo, filas con separador fino (lista agrupada, sin borde).
            NxPilaDeSecciones {
                if muestraRevision {
                    // Quien gestiona aprueba o rechaza aquí mismo: antes solo decía «Ya la pidieron», sin botones.
                    NxPilaDeSecciones {
                        TeTocaDecidirSuelta(
                            extras: [],
                            onOpenActivity: { _ in },
                            onOpenAprobaciones: nil,
                            solo: .vehiculos,
                            onDecidida: { Task { await cargar() } },
                            onCuantas: { porDecidir = $0 },
                            leida: $decisionesLeidas
                        )
                        if pintaLista, urge { RevisionVehiculosAcceso(porRevisar: porRevisar) }
                    }
                }
                if !pintaLista, error == nil {
                    NxEsqueletoAgrupada(filas: 3)
                }
                if let error {
                    if vacio {
                        NxErrorBlock(message: error, onRetry: { Task { await cargar() } })
                    } else {
                        NxRefreshErrorBanner(message: error, onRetry: { Task { await cargar() } })
                    }
                }
                // Todo junto o nada: lo de abajo se pinta cuando ya contestó lo que puede moverlo de lugar.
                if pintaLista {
                    if let activa = datos.activa { tarjeta(activa) }
                    prestados
                    pedir
                    if !pendientes.isEmpty {
                        NxAgrupada(titulo: "Lo que sigue") {
                            ForEach(Array(pendientes.enumerated()), id: \.element.id) { indice, solicitud in
                                if indice > 0 { NxAgrupadaDivisor() }
                                SolicitudVehiculoRow(
                                    solicitud: solicitud,
                                    onCancelar: PrestamosReglas.puedeCancelar(solicitud) ? { cancelando = solicitud } : nil,
                                    onSoltar: PrestamosReglas.seSuelta(solicitud) ? { soltando = PorSoltar(id: solicitud.id, nombre: solicitud.titulo) } : nil,
                                    onCambiarHora: PrestamosReglas.horaVencida(solicitud, ahora: NxClock.now) == nil ? nil : { otraHora = solicitud },
                                    // La que está en uso ya trae su botón arriba.
                                    onCorregido: enUso(solicitud) ? nil : { Task { await cargar() } }
                                )
                            }
                        }
                    }
                    if !disponibles.isEmpty {
                        let libres = disponibles.filter { !apartada($0) }.count
                        let libresVistas = disponiblesVisibles.filter { !apartada($0) }
                        // La que pediste tú ya está en «Lo que sigue», con su «Cancelar».
                        // Y quien las autoriza las tiene arriba, en «Te toca decidir»: cada unidad sale una vez. Revisar no es
                        // autorizar: a quien solo revisa no le llega la decisión, y la unidad desaparecía de la pantalla.
                        let pedidasVistas = muestraRevision && porDecidir > 0 ? [] : disponiblesVisibles.filter { apartada($0) && !laPediste($0) }
                        VStack(alignment: .leading, spacing: 8) {
                            NxTituloConLupa(
                                titulo: "Disponibles · \(libres)",
                                subtitulo: libres > 0 ? "Toca uno para sacarlo o pedirlo" : "Los que hay ya están pedidos",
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
                                if !libresVistas.isEmpty { NxAgrupada { unidades(libresVistas) } }
                            }
                        }
                        if !pedidasVistas.isEmpty {
                            NxAgrupada(titulo: "Pedidos, sin autorizar · \(pedidasVistas.count)") { unidades(pedidasVistas) }
                        }
                    }
                    if !noDisponibles.isEmpty {
                        NxAgrupada(titulo: "No disponibles · \(noDisponibles.count)") {
                            ForEach(Array(noDisponibles.enumerated()), id: \.element.id) { indice, unidad in
                                if indice > 0 { NxAgrupadaDivisor() }
                                NxFila(
                                    titulo: PrestamosReglas.nombre(unidad),
                                    subtitulo: PrestamosReglas.porQueNo(unidad, ahora: NxClock.now),
                                    chevron: true,
                                    onClick: { pidiendo = PedirVehiculo(vehiculoId: unidad.id) },
                                    leading: { MosaicoDeVehiculo() },
                                    trailing: { EmptyView() }
                                )
                                .accessibilityHint("Pedirlo para otro día")
                            }
                        }
                    }
                    // Lo de administrar va después de los vehículos: sin daños por revisar no hay nada urgente ahí.
                    administrar
                    if !anteriores.isEmpty {
                        let visibles = todasLasAnteriores ? anteriores : Array(anteriores.prefix(Self.anterioresALaVista))
                        NxAgrupada(titulo: "Anteriores") {
                            ForEach(Array(visibles.enumerated()), id: \.element.id) { indice, solicitud in
                                if indice > 0 { NxAgrupadaDivisor() }
                                SolicitudVehiculoRow(solicitud: solicitud)
                            }
                            if visibles.count < anteriores.count {
                                NxAgrupadaDivisor()
                                NxFila(titulo: "Ver \(anteriores.count - visibles.count) más", onClick: { todasLasAnteriores = true })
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
                            onAction: altaDeUnidad
                        )
                    }
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.listGap)
            .padding(.bottom, NxSpacing.screenH)
        }
        .nxScreenBackground()
        .toolbar { ToolbarItem(placement: .topBarTrailing) { mas } }
        .nxRecargable {
            await cargar()
            await cargarInterruptor(forzar: true)
        }
    }

    private static let anterioresALaVista = 4

    /// Lo que ofrece el «+»: asignar (quien gestiona), pedir y dar de alta. Dirección no pide; con la lista vacía de quien
    /// usa vehículos, el aviso ya ofrece el alta.
    private var opcionesDeMas: [OpcionDeMas] {
        var opciones: [OpcionDeMas] = []
        if gestiona, !PrestamosReglas.asignables(prestamos).isEmpty { opciones.append(OpcionDeMas(texto: "Asignar vehículo") { asignando = true }) }
        if !esDireccion, !datos.flotilla.isEmpty { opciones.append(OpcionDeMas(texto: "Pedir vehículo") { pidiendo = PedirVehiculo(vehiculoId: nil) }) }
        if daDeAltaUnidades, esDireccion || !vacio { opciones.append(OpcionDeMas(texto: "Dar de alta unidad") { dandoDeAlta = true }) }
        return opciones
    }

    /// El mismo «+» de los demás módulos (`nxAddButton`).
    private var signoDeMas: some View {
        Image(systemName: "plus")
            .font(.system(size: 17, weight: .semibold))
            .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
            .contentShape(Rectangle())
    }

    /// El «+» de la barra; con una sola opción la abre directo.
    @ViewBuilder
    private var mas: some View {
        let opciones = opcionesDeMas
        if opciones.count > 1 {
            Menu {
                ForEach(opciones) { o in Button(o.texto, action: o.abrir) }
            } label: {
                signoDeMas
            }
            .accessibilityLabel("Agregar")
        } else if let unica = opciones.first {
            Button(action: unica.abrir) { signoDeMas }
                .accessibilityLabel(unica.texto)
        }
    }

    private var pendientes: [SolicitudResumen] { PrestamosReglas.pendientes(datos.solicitudes, activa: datos.activa) }
    private var anteriores: [SolicitudResumen] { PrestamosReglas.anteriores(datos.solicitudes) }

    private var noDisponibles: [VehiculoPedible] {
        PrestamosReglas.noDisponibles(
            datos.flotilla,
            disponibles: disponibles.map(\.id),
            activa: datos.activa?.vehiculo?.id,
            yaArriba: gestiona ? Set(PrestamosReglas.prestados(prestamos).map(\.id)) : []
        )
    }

    /// Toda la flotilla; con una API vieja, solo lo libre.
    private var pedibles: [VehiculoPedible] {
        datos.flotilla.isEmpty
            ? disponibles.map { VehiculoPedible(id: $0.id, nombre: $0.nombre, placas: $0.placas, disponible: true) }
            : datos.flotilla
    }

    private func tarjeta(_ activa: AsignacionActiva) -> some View {
        AsignacionActivaCard(
            activa: activa,
            onAccion: { abrirChecklist($0) },
            onGasolina: { gasolina = $0 },
            onMasTiempo: { masTiempo = activa },
            onReportar: { reportando = activa },
            onSoltar: { soltando = PorSoltar(id: activa.id, nombre: activa.vehiculo?.titulo ?? "el vehículo") },
            onCorregido: { Task { await cargar() } }
        )
    }

    /// «Prestados»: solo para quien gestiona, y solo si hay algo que enseñar.
    @ViewBuilder
    private var prestados: some View {
        let hayAlgo = !PrestamosReglas.prestados(prestamos).isEmpty || !PrestamosReglas.asignables(prestamos).isEmpty
        if gestiona, hayAlgo || errorPrestamos != nil {
            PrestamosDeQuienGestiona(
                filas: prestamos,
                error: errorPrestamos,
                inventario: inventario,
                pedidas: Set(disponibles.filter { apartada($0) }.map(\.id)),
                conLibres: esDireccion || disponibles.isEmpty,
                onReintentar: { Task { await cargarPrestamos() } },
                onAsignar: { asignando = true },
                onAbrir: { prestamoAbierto = $0 }
            )
        }
    }

    /// Al final: no es un vehículo, es la administración de todos. «Revisión» va aquí mientras no urge.
    @ViewBuilder
    private var administrar: some View {
        if muestraRevision {
            AdministrarFlotilla(
                conRevision: !urge,
                porRevisar: porRevisar,
                filas: gestiona && inventario ? prestamos : [],
                onListo: { aviso in
                    mensaje = aviso
                    Task { await cargar() }
                }
            )
        }
    }

    @ViewBuilder
    private var pedir: some View {
        // Con algo que ver, «Pedir vehículo» es el «+» de la barra, como en Android.
        if !datos.flotilla.isEmpty, datos.activa == nil, disponibles.isEmpty {
            NxEmptyState(
                title: "No traes vehículo",
                subtitle: "Hoy no hay ninguno libre. Aparta uno con fecha y te avisamos cuando lo autoricen.",
                systemImage: "car",
                actionLabel: "Pedir vehículo",
                onAction: { pidiendo = PedirVehiculo(vehiculoId: nil) }
            )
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
        porRevisar = (try? await CapturaGuiadaRepository.shared.danos(estatus: "PROPUESTO"))?.count ?? porRevisar
        if !revisionLeida { revisionLeida = true }
    }

    @MainActor
    private func cargar() async {
        cargando = true
        // «Prestados» sale a la vez que la lista, no después: la pantalla espera a las dos para pintarse.
        let prestamosEnCamino = Task { await cargarPrestamos() }
        do {
            datos = try await VehiculosRepository.shared.misVehiculos()
            // La primera lectura coincide con la que la flotilla de dirección hace al abrir.
            if cargado { vueltas += 1 }
            cargado = true
            error = nil
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo cargar Vehículos")
        }
        cargando = false
        await prestamosEnCamino.value
    }

    /// «Cargar gasolina» de Inicio: directo a la carga; sin unidad afuera se dice qué falta.
    @MainActor
    private func cargarGasolinaDelAcceso() {
        guard GasolinaRules.cargarAlAbrir, error == nil else { return }
        GasolinaRules.cargarAlAbrir = false
        guard let activa = datos.activa, let req = GasolinaRequest(activa) else {
            gasolinaSinSalida = true
            return
        }
        gasolina = req
    }

    /// «Pedir vehículo» de Inicio: abre la hoja, no la lista.
    @MainActor
    private func pedirDelAcceso() {
        guard PrestamosReglas.pedirAlAbrir, error == nil else { return }
        PrestamosReglas.pedirAlAbrir = false
        if !datos.flotilla.isEmpty { pidiendo = PedirVehiculo(vehiculoId: nil) }
    }

    @MainActor
    private func cargarPrestamos() async {
        guard RevisionVehiculosRules.puedeRevisar(session.currentUser) else {
            gestiona = false
            return
        }
        do {
            let estatus = try await VehiculosRepository.shared.estatus()
            prestamos = estatus.vehiculos ?? []
            gestiona = estatus.acceso?.gestiona ?? true
            inventario = estatus.acceso?.inventario ?? false
            errorPrestamos = nil
        } catch {
            gestiona = true
            errorPrestamos = error.toUserMessage(fallback: "No se pudo cargar quién trae cada vehículo")
        }
        if !prestamosLeidos { prestamosLeidos = true }
    }

}

/// Qué check list se abrió, para la hoja (Android `FlujoChecklist`).
struct ChecklistRequest: Identifiable {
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

    /// Solo con el vehículo afuera, y sin id (una solicitud sin inventario) no hay ficha que abrir.
    init?(_ activa: AsignacionActiva) {
        guard activa.requiereDevolucion, let unidad = activa.vehiculo?.id, unidad > 0 else { return nil }
        vehicleId = unidad
        vehiculo = Self.nombre(activa)
        prestamoId = activa.esInventario ? nil : activa.id
    }

    static func nombre(_ activa: AsignacionActiva) -> String {
        let partes = [activa.vehiculo?.nombre ?? "", activa.vehiculo?.placas ?? ""]
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
        return partes.isEmpty ? "Vehículo asignado" : partes.joined(separator: " · ")
    }
}

/// Una entrada del «+».
private struct OpcionDeMas: Identifiable {
    let texto: String
    let abrir: () -> Void
    var id: String { texto }
}

/// «Pedir vehículo»: con la unidad ya elegida en la lista, o sin ella.
private struct PedirVehiculo: Identifiable {
    let id = UUID()
    let vehiculoId: Int?
}

/// El préstamo aprobado que ya no se va a ocupar.
private struct PorSoltar: Identifiable {
    let id: Int
    let nombre: String
}

/// Las hojas de quien pide y trae un vehículo.
private struct HojasDeLoMio: ViewModifier {
    @Binding var pidiendo: PedirVehiculo?
    @Binding var masTiempo: AsignacionActiva?
    @Binding var reportando: AsignacionActiva?
    @Binding var soltando: PorSoltar?
    @Binding var otraHora: SolicitudResumen?
    let pedibles: [VehiculoPedible]
    let yaTengo: String?
    let onListo: (String) -> Void

    func body(content: Content) -> some View {
        content
            .sheet(item: $pidiendo) { p in
                HojaPedirVehiculo(flotilla: pedibles, inicial: p.vehiculoId, yaTengo: yaTengo) {
                    onListo("Solicitud enviada. Te avisamos cuando contesten.")
                }
            }
            .sheet(item: $masTiempo) { a in
                HojaMasTiempo(
                    prestamoId: a.id,
                    nombre: a.vehiculo?.titulo ?? "El vehículo",
                    hasta: a.fin,
                    pedido: a.extension?.hasta,
                    gestiona: false,
                    onListo: onListo
                )
            }
            .sheet(item: $reportando) { a in
                HojaReportarVehiculo(vehiculoId: a.vehiculo?.id ?? 0, nombre: a.vehiculo?.titulo ?? "Vehículo") {
                    onListo("Reporte enviado. Quedó en Revisión.")
                }
            }
            .sheet(item: $otraHora) { HojaCambiarHora(solicitud: $0, onListo: onListo) }
            .sheet(item: $soltando) { p in
                HojaConNotaOpcional(
                    titulo: "Ya no lo ocupo",
                    texto: "\(p.nombre) queda libre para alguien más.",
                    accion: "Soltar vehículo",
                    fallo: "No se pudo soltar el vehículo",
                    onAccion: { try await VehiculosRepository.shared.liberar(prestamoId: p.id, nota: $0) },
                    onListo: { onListo("Listo, quedó libre.") }
                )
            }
    }
}

// MARK: - Asignación activa

private struct AsignacionActivaCard: View {
    let activa: AsignacionActiva
    let onAccion: (ChecklistRequest) -> Void
    let onGasolina: (GasolinaRequest) -> Void
    let onMasTiempo: () -> Void
    let onReportar: () -> Void
    let onSoltar: () -> Void
    let onCorregido: () -> Void

    private var esPrestamo: Bool { activa.id > 0 && !activa.esInventario }
    private var tarde: Bool { PrestamosReglas.vaTarde(activa, ahora: NxClock.now) }

    private var nombre: String { GasolinaRequest.nombre(activa) }

    private var fechas: String? {
        FlotillaRules.rango(inicio: activa.inicio, fin: activa.fin)
    }

    private var pidioMasTiempo: String? {
        guard let pedida = activa.extension else { return nil }
        let hasta = PrestamosReglas.instante(pedida.hasta).map { ", hasta \(PrestamosReglas.momento($0, ahora: NxClock.now))" } ?? ""
        return "Pediste más tiempo\(hasta). Te avisamos cuando contesten."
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
        FlotillaRules.estadoDeAsignacion(
            requiereSalida: activa.requiereSalida, requiereDevolucion: activa.requiereDevolucion,
            sinRecoger: FlotillaRules.sinRecoger(inicio: PrestamosReglas.instante(activa.inicio), ahora: NxClock.now)
        )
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
        let carga = GasolinaRequest(activa)

        NxProtagonista(spacing: NxSpacing.xs) {
            HStack(alignment: .center, spacing: NxSpacing.s) {
                MosaicoDeVehiculo()
                Text(nombre)
                    .font(NxFont.texto(20, weight: .bold, relativeTo: .title3))
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                NxStatusChip(text: tarde ? "Va tarde" : estado.texto, tone: tarde ? .danger : nxTone(estado.tono))
            }
            // Los datos van alineados con el nombre, no debajo del mosaico (paridad Android ronda 8).
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                // A qué actividad va la unidad: «Va a NEX-AN-5154 · Revisión de cámaras · Hotel Casa Azul».
                if let destino {
                    NxAbreFicha(ficha: activa.actividad.map { .actividad($0.id) }) { abre in
                        HStack(spacing: 8) {
                            Text(destino)
                                .font(NxV2Type.cuerpo)
                                .foregroundStyle(NxColors.fg)
                                .multilineTextAlignment(.leading)
                                .fixedSize(horizontal: false, vertical: true)
                                .frame(maxWidth: .infinity, alignment: .leading)
                            if abre {
                                Image(systemName: "chevron.right")
                                    .font(.system(size: 13, weight: .semibold))
                                    .foregroundStyle(NxColors.muted)
                                    .accessibilityHidden(true)
                            }
                        }
                        .frame(minHeight: abre ? 44 : nil)
                    }
                }
                if let quien = PrestamosReglas.quienLoAsigno(activa.asignadoPor, nota: activa.nota) {
                    Text(quien)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                // Fechas y kilometraje en UNA línea («4 dic, 08:56 → 14:41 · Salió con 48,210 km»).
                if !periodo.isEmpty {
                    Text(periodo)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if let pidioMasTiempo {
                    Text(pidioMasTiempo)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.warningText)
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
                    if let carga {
                        // Nivel 3 (solo texto): sale unas veces por viaje; el botón grande es registrar el regreso.
                        NxTextButton("Cargar gasolina") { onGasolina(carga) }
                        .frame(maxWidth: .infinity)
                    }
                }
                .padding(.top, NxSpacing.s)
            }
            if activa.requiereSalida {
                if esPrestamo { NxTextButton("Ya no lo ocupo", action: onSoltar).frame(maxWidth: .infinity) }
            } else {
                HStack(spacing: 8) {
                    if esPrestamo { NxTextButton(activa.extension == nil ? "Pedir más tiempo" : "Cambiar lo que pedí", action: onMasTiempo) }
                    if (activa.vehiculo?.id ?? 0) > 0 { NxTextButton("Reportar problema", action: onReportar) }
                }
                .frame(maxWidth: .infinity)
            }
            if esPrestamo, !activa.requiereSalida {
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
    /// La fila abre algo: lo dice con su flecha, igual que en Android.
    var conFlecha: Bool
    /// Lo que pide atención ya, en ámbar bajo los detalles. Se pone con `conAviso(_:)`; nil = nada.
    var aviso: String?
    let pie: Pie

    init(
        titulo: String,
        detalles: [String] = [],
        chipTexto: String? = nil,
        chipTono: NxTone = .neutral,
        conMosaico: Bool = false,
        combustiblePct: Int? = nil,
        lineasPorDetalle: Int? = nil,
        conFlecha: Bool = false,
        @ViewBuilder pie: () -> Pie
    ) {
        self.titulo = titulo
        self.detalles = detalles
        self.chipTexto = chipTexto
        self.chipTono = chipTono
        self.conMosaico = conMosaico
        self.combustiblePct = combustiblePct
        self.lineasPorDetalle = lineasPorDetalle
        self.conFlecha = conFlecha
        self.pie = pie()
    }

    func conAviso(_ texto: String?) -> Self {
        var copia = self
        copia.aviso = texto
        return copia
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: NxSpacing.m) {
              HStack(alignment: detalles.count > 1 ? .top : .center, spacing: NxSpacing.m) {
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
                    if let aviso, !aviso.isEmpty {
                        Text(aviso)
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.warningText)
                            .multilineTextAlignment(.leading)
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
              // La flecha va a media fila, como en los demás renglones, aunque el detalle traiga dos líneas.
              if conFlecha {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(NxColors.muted)
                        .accessibilityHidden(true)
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
        ModulosMosaico(tinta: ModulosRules.tintaDe(CoreExtraModule.vehiculos.rawValue), simbolo: "car", lado: 40, clave: CoreExtraModule.vehiculos.rawValue)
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
    /// «Ya no lo ocupo»: aprobada y sin salir.
    var onSoltar: (() -> Void)? = nil
    /// Ya pasó su hora: se mueve sin cancelar y pedir otra.
    var onCambiarHora: (() -> Void)? = nil
    var onCorregido: (() -> Void)? = nil

    private var estado: PrestamosReglas.Estado { PrestamosReglas.estado(solicitud) }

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

    private var lineaDeEstado: String {
        let partes: [String?] = [
            estado.texto,
            PrestamosReglas.horaVencida(solicitud, ahora: NxClock.now),
            PrestamosReglas.quienLoAsigno(solicitud.asignadoPor),
            solicitud.respuesta?.nilSiVacio.map { "«\($0)»" },
        ]
        return partes.compactMap { $0 }.joined(separator: " · ")
    }

    private var periodo: String {
        let texto = PrestamosReglas.periodo(solicitud.fechaInicioSolicitada, solicitud.fechaFinSolicitada, ahora: NxClock.now)
        return texto.prefix(1).uppercased() + texto.dropFirst()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(titulo)
                        .font(NxFont.fijo(size: 15, weight: .semibold))
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                    Text(periodo)
                        .font(NxFont.fijo(size: 13))
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(2)
                    // El estado con su color, quién se lo asignó y, si se rechazó o se canceló, por qué con sus palabras.
                    Text(lineaDeEstado)
                        .font(NxFont.fijo(size: 13, weight: .semibold))
                        .foregroundStyle(estado.tono.fg)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityElement(children: .combine)
                if let onCancelar {
                    VStack(alignment: .trailing, spacing: 0) {
                        if let onCambiarHora { NxBotonDeFila(titulo: "Cambiar hora", accion: onCambiarHora) }
                        NxBotonDeFila(titulo: "Cancelar", peligro: true, accion: onCancelar)
                            .accessibilityLabel("Cancelar solicitud")
                            .accessibilityIdentifier("vehiculo-cancelar-\(solicitud.id)")
                    }
                } else if let onSoltar {
                    NxBotonDeFila(titulo: "Ya no lo ocupo", accion: onSoltar)
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .frame(minHeight: 56)
            if let onCorregido, solicitud.id > 0, !solicitud.cancelada {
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
/// tocarla abre la hoja de acciones del sistema (`confirmationDialog` de `VehiculosView`) con «Registrar salida» y «Pedir para otro día».
private struct DisponibleVehiculoRow: View {
    let vehiculo: VehiculoFlota
    let estado: FlotillaRules.EstadoMostrado
    let onElegir: () -> Void

    private var detalle: String? {
        let datos = [
            vehiculo.nombre.isEmpty ? nil : vehiculo.placas,
            FlotillaRules.resumenDeUnidad(km: vehiculo.odometroUltimo, combustiblePct: vehiculo.combustibleUltimoPct),
        ].compactMap { $0 }.filter { !$0.isEmpty }
        return datos.isEmpty ? nil : datos.joined(separator: " · ")
    }

    private var pedida: String? {
        PrestamosReglas.pedidaPorOtro(
            vehiculo.pedidaPorOtro, desde: vehiculo.pedidaDesde, hasta: vehiculo.pedidaHasta, ahora: NxClock.now,
            quien: vehiculo.pedidaPor, firmada: vehiculo.pedidaFirmada
        )
    }

    /// Con una solicitud MÍA ya pendiente de esta unidad, pedirla otra vez no tiene sentido.
    private var yaSolicitada: Bool { estado.texto == "Solicitud pendiente" }

    private var gasolinaBaja: Bool {
        guard let pct = vehiculo.combustibleUltimoPct else { return false }
        return FlotillaRules.nivelDeCombustible(pct) == .bajo
    }

    private var chip: (texto: String, tono: NxTone)? {
        if yaSolicitada { return (estado.texto, nxTone(estado.tono)) }
        // Con quién y para cuándo ya escrito, la pastilla repetía lo mismo.
        if vehiculo.pedidaPorOtro, pedida == nil { return ("Ya lo pidieron", .warning) }
        if gasolinaBaja { return ("Gasolina baja", .danger) }
        return nil
    }

    var body: some View {
        Button(action: onElegir) {
            FilaDeVehiculo(
                titulo: vehiculo.nombre.isEmpty ? vehiculo.titulo : vehiculo.nombre,
                detalles: [detalle, pedida].compactMap { $0 },
                chipTexto: chip?.texto,
                chipTono: chip?.tono ?? .neutral,
                conMosaico: true,
                combustiblePct: nil,
                conFlecha: true
            ) { EmptyView() }
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(
            [vehiculo.titulo, detalle, pedida, chip?.texto].compactMap { $0 }.joined(separator: ", ")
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
                    Text(error).nxSeVe(error)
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
