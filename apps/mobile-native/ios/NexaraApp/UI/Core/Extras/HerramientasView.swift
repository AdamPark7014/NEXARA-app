import SwiftUI

/// La pestaña que pide un aviso o un enlace (`?tab=`). La pantalla la toma y la apaga.
final class PestanaDeHerramientas: ObservableObject {
    static let shared = PestanaDeHerramientas()
    @Published var pedida: HerramientasReglas.Vista?

    private init() {}
}

/// Herramientas (`/erp/almacen/herramientas`) en iPhone — paridad con
/// `HerramientasScreen.kt` de Android.
///
/// Cada quien ve lo suyo (Adam, 04-11-2026: quien lleva el inventario da de alta todo en el
/// sistema, y la gente solo solicita préstamos). `HerramientasReglas`
/// lo decide igual que el servidor:
/// - **Dirección**: sin escáner ni kit. Préstamos de toda la empresa e inventario con
///   quién trae cada pieza. Asigna herramienta; no la entrega ni la recibe.
/// - **Quien administra (almacén)**: escáner arriba y cinco pestañas: «Préstamos» (con lo que espera
///   aprobación hasta arriba, entregar y recibir), «Inventario» con «Nueva herramienta», «Kits» de cada persona, y su propio
///   «Mi kit» y «Mis préstamos».
/// - **Personal**: sin escáner. «Mi kit» con «Reportar daño», «Mis préstamos» y el botón
///   principal «Pedir herramienta».
/// - **Todos**: «Material», lo que se pide o se asigna del almacén (`SeccionMaterial`).
///
/// Las vistas son pestañas con subrayado (cabecera fija); los chips solo filtran dentro de una vista.
/// La cuenta de préstamos sale de UNA sola lista (`vm.estado.empresa`) para dirección y para quien
/// administra: no hay dos números para lo mismo.
///
/// Error y vacío nunca salen juntos: mientras la primera carga esté fallando se ve el
/// bloque de error y nada más, porque un «no tienes herramientas» sobre una lista que
/// no se pudo leer es mentira. Las cuentas viven en `HerramientasReglas`.
///
/// El título de la barra («Herramientas») lo pone quien abre la pantalla (el hub
/// «Más» o el shell), con `.nxBrandNavBar`.
struct HerramientasView: View {
    /// Abierta desde Almacén › «Material para el personal»: solo el material, sin las pestañas de herramienta.
    var soloMaterial = false

    @StateObject private var vm = HerramientasViewModel()
    @StateObject private var material = MaterialViewModel()

    /// La hoja abierta: pedir, dar de alta, reportar, revisar, entregar, recibir o pedir más plazo.
    @State private var hoja: HojaDeHerramientas?
    /// La herramienta por confirmar en «Borrar para siempre» (solo nivel alto).
    @State private var piezaPorBorrar: PiezaDeInventario?
    @State private var materialPorCancelar: SolicitudMaterial?

    private var vistaSeleccionada: Binding<HerramientasReglas.Vista> {
        Binding(get: { vm.vista }, set: { vm.cambiarVista($0) })
    }

    private var pestanas: [NxUnderlineTab<HerramientasReglas.Vista>] {
        HerramientasReglas.vistas(vm.perfil).map { NxUnderlineTab(id: $0, title: $0.etiqueta) }
    }

    /// Qué se puede asignar lo dice la API, y con ella el botón de «Préstamos» y el de «Material».
    private var principal: HerramientasReglas.BotonPrincipal? {
        guard vm.vista == .material ? material.vista != nil : vm.estado.cargado else { return nil }
        return HerramientasReglas.botonPrincipal(
            vm.perfil,
            vista: vm.vista,
            asigna: material.puede?.herramienta == true,
            asignaMaterial: material.opera,
            loMio: material.vista == .mio
        )
    }

    var body: some View {
        pantalla
            // Cancelar no se deshace: se pregunta, diciendo qué pasa con lo apartado.
            .alert(
                materialPorCancelar?.estatus == MaterialReglas.Estatus.apartado.rawValue ? "¿Cancelar la entrega?" : "¿Cancelar la solicitud?",
                isPresented: Binding(get: { materialPorCancelar != nil }, set: { if !$0 { materialPorCancelar = nil } }),
                presenting: materialPorCancelar
            ) { x in
                Button("Sí, cancelar", role: .destructive) {
                    materialPorCancelar = nil
                    Task { if let aviso = await material.cancelar(x) { vm.avisar(aviso) } }
                }
                Button("No", role: .cancel) { materialPorCancelar = nil }
            } message: { x in
                Text(MaterialReglas.estatus(x) == .apartado
                    ? "Lo apartado para \(MaterialReglas.persona(x)) queda libre y se le avisa."
                    : "Si todavía lo necesitas, tendrás que pedirlo otra vez.")
            }
    }

    private var pantalla: some View {
        Group {
            ScrollView {
                VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                    // El material se lee aparte: que fallen los préstamos no lo tapa, ni al revés.
                    if vm.vista == .material {
                        seccionMaterial
                    } else {
                        herramientas
                    }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.top, NxSpacing.listGap)
                .padding(.bottom, NxSpacing.screenH)
            }
            .nxRecargable { if vm.vista == .material { await material.refrescar() } else { await vm.refrescar() } }
        }
        // Ola 1 (19-12-2026): cabecera fija = solo las pestañas, FIJAS bajo la barra (no apiladas sobre el scroll) para que el
        // título grande se encoja; lo demás se desplaza con la lista. La búsqueda es la del sistema, bajo el título.
        .nxEncabezadoFijo {
            if !soloMaterial { NxUnderlineTabs(tabs: pestanas, selection: vistaSeleccionada) }
        }
        .nxScreenBackground()
        // Crear: botón «+» en la barra superior, nunca uno flotante que tape la última fila.
        .nxAddButton(
            principal?.etiqueta ?? "",
            visible: principal != nil,
            action: { abrirBotonPrincipal() }
        )
        .overlay(alignment: .bottom) {
            // Aviso pasajero al pie (Android `NxSnackbarHost`).
            ZStack {
                if let mensaje = vm.mensaje {
                    HerrSnackbar(texto: mensaje, onCerrar: { vm.cerrarMensaje() })
                        .padding(.horizontal, NxSpacing.screenH)
                        .padding(.bottom, NxSpacing.screenH)
                        .transition(.move(edge: .bottom).combined(with: .opacity))
                }
            }
            .animation(.easeOut(duration: 0.2), value: vm.mensaje)
        }
        .sheet(item: $hoja, onDismiss: { vm.limpiarAccionError() }) { cual in
            contenidoDeHoja(cual)
        }
        .task {
            if soloMaterial { vm.cambiarVista(.material) }
            await vm.arrancar()
        }
        .task { await material.arrancar() }
        .onReceive(PestanaDeHerramientas.shared.$pedida.receive(on: RunLoop.main)) { pedida in
            guard let pedida else { return }
            PestanaDeHerramientas.shared.pedida = nil
            if HerramientasReglas.vistas(vm.perfil).contains(pedida) { vm.cambiarVista(pedida) }
            if pedida == .material { Task { await material.refrescar() } }
        }
        .task {
            // «Pedir herramienta» o «Pedir material» desde Inicio. Dirección administra, no pide: el servidor se lo rechaza.
            let material = HerramientasReglas.materialAlAbrir
            guard material || HerramientasReglas.pedirAlAbrir else { return }
            HerramientasReglas.pedirAlAbrir = false
            HerramientasReglas.materialAlAbrir = false
            if material { vm.cambiarVista(.material) }
            guard HerramientasReglas.puedePedir(vm.perfil) else { return }
            // Deja terminar la entrada del módulo antes de subir la hoja.
            try? await Task.sleep(nanoseconds: 450_000_000)
            hoja = material ? .pedirMaterial : .pedir
        }
        .alert(
            "¿Borrar para siempre?",
            isPresented: Binding(get: { piezaPorBorrar != nil }, set: { if !$0 { piezaPorBorrar = nil } }),
            presenting: piezaPorBorrar
        ) { pieza in
            Button("Borrar", role: .destructive) {
                piezaPorBorrar = nil
                Task { await vm.borrar(pieza) }
            }
            Button("Cancelar", role: .cancel) { piezaPorBorrar = nil }
        } message: { pieza in
            Text("«\(HerramientasReglas.tituloPieza(pieza))» desaparece del inventario y de los kits. Los préstamos viejos se quedan sin herramienta. No se puede deshacer.")
        }
    }

    /// Préstamos, inventario y kits: una sola lectura para todas sus pestañas.
    @ViewBuilder
    private var herramientas: some View {
        if HerramientasReglas.muestraEscaner(vm.perfil) {
            EscanerDeHerramientas(onMovimiento: { Task { await vm.refrescar() } })
        }

        if let aviso = vm.estado.avisoRefresco {
            MoreAvisoDesactualizado(mensaje: aviso, onCerrar: { vm.descartarAviso() })
        }

        if vm.estado.cargando && !vm.estado.cargado {
            NxSkeletonList(itemCount: 5, itemHeight: 104)
        }

        if vm.soloError {
            NxErrorBlock(message: vm.estado.error, onRetry: { Task { await vm.reintentar() } })
        } else if vm.estado.cargado {
            // Una parte caída (normalmente un 403 en lo que el rol no tiene): se
            // dice arriba, pero no tapa lo que sí llegó.
            if let parcial = vm.estado.avisoParcial {
                NxAlertBanner(
                    alert: NxAlert(
                        id: "herramientas-parcial",
                        title: parcial,
                        subtitle: "Lo demás de esta pantalla sí se pudo leer.",
                        tone: .warning
                    ),
                    actionLabel: "Reintentar",
                    onAction: { Task { await vm.refrescar() } }
                )
            }

            switch vm.vista {
            case .porAprobar, .prestamosEmpresa:
                seccionEmpresa
            case .inventario:
                seccionInventario
            case .kits:
                SeccionKits(
                    kits: vm.estado.kitsEmpresa,
                    leidos: vm.estado.kitsLeidos,
                    consulta: $vm.consulta,
                    hoy: vm.hoy,
                    onAbrir: { abrir(.piezaDeKit($0.id)) }
                )
            case .kit:
                seccionKit
            case .prestamos:
                seccionPrestamos
            case .material:
                EmptyView()
            }
        }
    }

    private func abrirBotonPrincipal() {
        vm.limpiarAccionError()
        switch principal {
        case .pedirPrestamo: hoja = .pedir
        case .asignar: hoja = .asignar
        case .nuevaHerramienta: hoja = .nueva
        case .agregarAlKit: hoja = .asignarKit
        case .pedirMaterial: hoja = .pedirMaterial
        case .asignarMaterial: hoja = .asignarMaterial
        case nil: break
        }
    }

    // MARK: «Material»

    private var seccionMaterial: some View {
        SeccionMaterial(
            vm: material,
            pide: HerramientasReglas.puedePedir(vm.perfil),
            onPedir: { hoja = .pedirMaterial },
            onAsignar: { hoja = .asignarMaterial },
            onAccion: { accion, x in
                if let paso = MaterialReglas.paso(accion) {
                    hoja = .material(paso, x)
                } else if accion == .rechazar {
                    hoja = .rechazarMaterial(x)
                } else {
                    materialPorCancelar = x
                }
            }
        )
    }

    private func materialListo(_ aviso: String) {
        vm.avisar(aviso)
        Task { await material.refrescar() }
    }

    // MARK: «Préstamos» de toda la empresa

    /// Lo que espera la firma de quien administra, hasta arriba de «Préstamos»: solo con el filtro
    /// «Abiertos» y sin búsqueda, para no estorbar cuando se mira otra cosa.
    @ViewBuilder
    private var bloquePorAprobar: some View {
        let pendientes = vm.pendientes
        let renovaciones = vm.renovacionesPendientes
        let buscando = !vm.consulta.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        if vm.perfil == .administra, vm.filtroEmpresa == .abiertos, !buscando,
           !(pendientes.isEmpty && renovaciones.isEmpty) {
            let composicion = HerramientasReglas.composicionPorAprobar(
                prestamos: pendientes.count, prorrogas: renovaciones.count
            )
            let orden = pendientes.count + renovaciones.count > 1 ? " Primero el que lleva más tiempo esperando." : ""
            MoreCabecera(
                titulo: "Por aprobar",
                subtitulo: "\(composicion).\(orden)",
                trailing: "\(pendientes.count + renovaciones.count)"
            )
            NxAgrupadaLista(pendientes, enParejas: true) { prestamo in
                let detalles = vm.estado.resumen?.porAprobar?.first { $0.id == prestamo.id }
                TarjetaPorAprobar(
                    prestamo: prestamo,
                    para: SeguimientoHerramientas.paraQue(detalles?.para),
                    estorbo: detalles?.estorbo,
                    esMio: SeguimientoHerramientas.esMio(prestamo, miId: vm.miId),
                    opera: vm.opera,
                    enviando: vm.estado.enviando,
                    onRevisar: { abrir(.revisar(prestamo)) },
                    onOtraFecha: { abrir(.otraFecha(prestamo)) }
                )
            }
            NxAgrupadaLista(renovaciones, enParejas: true) { renovacion in
                TarjetaRenovacion(
                    renovacion: renovacion,
                    esMio: renovacion.toolRequest.map { SeguimientoHerramientas.esMio($0, miId: vm.miId) } ?? false,
                    opera: vm.opera,
                    enviando: vm.estado.enviando,
                    onRevisar: { abrir(.revisarRenovacion(renovacion)) }
                )
            }
        }
    }

    @ViewBuilder
    private var seccionEmpresa: some View {
        let prestamos = vm.empresaVisibles
        let total = vm.estado.empresa.count
        let consulta = vm.consulta
        let porAprobarArriba = vm.perfil == .administra && vm.filtroEmpresa == .abiertos
            && consulta.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && !(vm.pendientes.isEmpty && vm.renovacionesPendientes.isEmpty)

        bloquePorAprobar

        // Solo si algo se pasó de fecha: «1 abierto» sin nada debajo (lo abierto estaba en «Por aprobar») confundía.
        if let resumen = vm.resumenEmpresa, vm.estado.empresa.contains(where: { HerramientasReglas.estaVencido($0, hoy: vm.hoy) }) {
            Text(resumen)
                .font(NxFont.fijo(size: 13, weight: .semibold))
                .foregroundStyle(NxColors.dangerText)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 4)
        }

        NxEncabezadoDeModulo(
            pastillas: HerramientasReglas.FiltroEmpresa.allCases.map { opcion in
                PastillaDeConsulta(etiqueta: opcion.etiqueta, seleccionada: opcion == vm.filtroEmpresa, onClick: { vm.cambiarFiltroEmpresa(opcion) })
            },
            consulta: total > 6 ? $vm.consulta : nil,
            placeholder: "Herramienta, serie o persona",
            comoMenu: true
        )

        if prestamos.isEmpty {
            if !consulta.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                NxEmptyState(
                    title: "Sin coincidencias",
                    subtitle: "Ningún préstamo coincide con «\(consulta)».",
                    systemImage: "magnifyingglass",
                    actionLabel: "Limpiar búsqueda",
                    onAction: { vm.consulta = "" }
                )
            } else if total == 0 {
                NxEmptyState(
                    title: "Todavía no hay préstamos",
                    subtitle: vacioEmpresa,
                    systemImage: "wrench.and.screwdriver"
                )
            } else if !porAprobarArriba {
                NxEmptyState(
                    title: "Nada en «\(vm.filtroEmpresa.etiqueta.lowercased())»",
                    subtitle: vm.filtroEmpresa == .vencidos
                        ? "Ningún préstamo está pasado de fecha. Al día."
                        : "Ahora mismo nadie trae una herramienta prestada.",
                    systemImage: "wrench.and.screwdriver",
                    actionLabel: "Ver el historial",
                    onAction: { vm.cambiarFiltroEmpresa(.historial) }
                )
            }
        } else {
            NxAgrupadaLista(prestamos, enParejas: true) { prestamo in
                let tarde = vm.estado.resumen?.tarde?.first { $0.id == prestamo.id }
                let puedeAvisar = vm.opera && SeguimientoHerramientas.puedeAvisar(prestamo, miId: vm.miId, hoy: vm.hoy)
                let puedeMover = vm.opera && SeguimientoHerramientas.puedeMoverFecha(prestamo, miId: vm.miId)
                TarjetaPrestamoEmpresa(
                    prestamo: prestamo,
                    hoy: vm.hoy,
                    // Dirección solo consulta: entregar y recibir son de la ventanilla.
                    accion: vm.opera ? HerramientasReglas.accionDePrestamo(prestamo) : nil,
                    para: SeguimientoHerramientas.paraQue(tarde?.para),
                    esMio: vm.opera && HerramientasReglas.estaAbierto(prestamo) && SeguimientoHerramientas.esMio(prestamo, miId: vm.miId),
                    avisado: SeguimientoHerramientas.yaSeLeAviso(tarde?.avisadoEl, ahora: vm.ahora),
                    enviando: vm.estado.enviando,
                    onAccion: { accion in
                        switch accion {
                        case .entregar: abrir(.entregar(prestamo))
                        case .recibir: abrir(.recibir(prestamo))
                        case .nuevoCodigo: Task { await vm.generarOtroCodigo(prestamo) }
                        }
                    },
                    onAvisar: puedeAvisar ? { Task { await vm.avisarle(prestamo) } } : nil,
                    onOtraFecha: puedeMover ? { abrir(.otraFecha(prestamo)) } : nil,
                    onCorregido: vm.opera ? { Task { await vm.refrescar() } } : nil
                )
            }
        }
    }

    private var vacioEmpresa: String {
        vm.perfil == .administra
            ? "Cuando alguien pida una herramienta te llega aquí, en «Por aprobar». Aprobada, aquí la entregas y la recibes."
            : "Cuando alguien del equipo pida una herramienta y se la aprueben, aquí ves quién la trae y para cuándo."
    }

    // MARK: «Inventario»

    @ViewBuilder
    private var seccionInventario: some View {
        let piezas = vm.inventarioVisible
        let consulta = vm.consulta

        if vm.estado.inventario.count > 6 {
            NxEncabezadoDeModulo(consulta: $vm.consulta, placeholder: "Nombre, modelo, serie o código")
        }

        if piezas.isEmpty {
            if !consulta.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                NxEmptyState(
                    title: "Sin coincidencias",
                    subtitle: "Ninguna herramienta coincide con «\(consulta)».",
                    systemImage: "magnifyingglass",
                    actionLabel: "Limpiar búsqueda",
                    onAction: { vm.consulta = "" }
                )
            } else {
                NxEmptyState(
                    title: "Todavía no hay herramientas",
                    subtitle: vm.perfil == .administra
                        ? "Da de alta la primera con el botón «+»: nombre, modelo, serie y dos fotos."
                        : "Almacén las da de alta. En cuanto estén, aquí ves cada pieza y quién la trae.",
                    systemImage: "wrench.and.screwdriver"
                )
            }
        } else {
            MoreCabecera(
                titulo: piezas.count == 1 ? "1 herramienta" : "\(piezas.count) herramientas",
                subtitulo: "Cada pieza y quién la trae"
            )
            NxAgrupadaLista(piezas, enParejas: true) { pieza in
                let quien = HerramientasReglas.quienLaTrae(
                    pieza,
                    prestamos: vm.estado.empresa,
                    kits: vm.estado.kitsEmpresa,
                    hoy: vm.hoy
                )
                let sePide = HerramientasReglas.sePuedePedir(pieza, quien: quien, perfil: vm.perfil)
                TarjetaInventario(
                    pieza: pieza,
                    quien: quien,
                    onBorrar: vm.puedeBorrar ? { piezaPorBorrar = pieza } : nil,
                    onEditar: vm.opera ? { abrir(.editar(pieza)) } : nil,
                    onPedir: sePide ? { abrir(.pedirPieza(pieza)) } : nil
                )
            }
        }
    }

    // MARK: «Mi kit»

    /// Lo que traigo asignado. El vacío no es un fallo —la mayoría del personal
    /// administrativo no tiene kit—, así que se ofrece la otra mitad de la pantalla.
    @ViewBuilder
    private var seccionKit: some View {
        let kit = vm.kitVisible
        if let resumen = HerramientasReglas.resumenKit(vm.estado.kit, hoy: vm.hoy) {
            // Un solo aviso arriba (ámbar: pide atención, no es una alarma); cada tarjeta dice cuál es.
            NxAlertBanner(alert: NxAlert(
                id: "kit-atencion",
                title: "Tu kit necesita atención",
                subtitle: "\(resumen). Almacén revisa cada daño reportado y decide qué sigue.",
                tone: .warning
            ))
        }

        if kit.isEmpty, !vm.estado.kitLeido {
            EmptyView()
        } else if kit.isEmpty {
            let titulo = "No traes herramienta asignada"
            let texto = "Tu kit está vacío: nadie te ha asignado una herramienta de forma "
                + "permanente. Si necesitas una para un trabajo, pídela prestada."
            if vm.estado.prestamos.isEmpty {
                // Dirección administra, no pide para sí.
                let puedePedir = HerramientasReglas.puedePedir(vm.perfil)
                let accionPedir: (() -> Void)? = puedePedir ? { hoja = .pedir } : nil
                NxEmptyState(
                    title: titulo,
                    subtitle: texto,
                    systemImage: "wrench.and.screwdriver",
                    actionLabel: puedePedir ? HerramientasReglas.BotonPrincipal.pedirPrestamo.etiqueta : nil,
                    onAction: accionPedir
                )
            } else {
                NxEmptyState(
                    title: titulo,
                    subtitle: texto,
                    systemImage: "wrench.and.screwdriver",
                    actionLabel: "Ver mis préstamos",
                    onAction: { vm.cambiarVista(.prestamos) }
                )
            }
        } else {
            MoreCabecera(
                titulo: kit.count == 1 ? "1 herramienta asignada" : "\(kit.count) herramientas asignadas"
            )
            NxAgrupadaLista(kit, enParejas: true) { asignacion in
                TarjetaKit(
                    asignacion: asignacion,
                    hoy: vm.hoy,
                    onReportar: { abrir(.reportar(asignacion)) }
                )
            }
        }
    }

    // MARK: «Mis préstamos»

    /// Lo que pedí y todavía debo. Abre en «Abiertos» porque la pregunta de campo es
    /// «¿qué tengo que devolver?»; el historial completo está a un filtro.
    @ViewBuilder
    private var seccionPrestamos: some View {
        let prestamos = vm.prestamosVisibles
        let total = vm.estado.prestamos.count
        let consulta = vm.consulta

        // Solo si algo se pasó de fecha: la cuenta sola repetía el filtro y la lista de abajo.
        if let resumen = HerramientasReglas.resumenPrestamos(vm.estado.prestamos, hoy: vm.hoy),
           vm.estado.prestamos.contains(where: { HerramientasReglas.estaVencido($0, hoy: vm.hoy) }) {
            Text(resumen)
                .font(NxFont.fijo(size: 13, weight: .semibold))
                .foregroundStyle(NxColors.dangerText)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 4)
        }

        NxEncabezadoDeModulo(
            pastillas: HerramientasReglas.FiltroPrestamo.allCases.map { opcion in
                PastillaDeConsulta(etiqueta: opcion.etiqueta, seleccionada: opcion == vm.filtro, onClick: { vm.cambiarFiltro(opcion) })
            },
            consulta: total > 6 ? $vm.consulta : nil,
            placeholder: "Herramienta, modelo o serie",
            comoMenu: true
        )

        if prestamos.isEmpty {
            if !consulta.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                NxEmptyState(
                    title: "Sin coincidencias",
                    subtitle: "Ninguna herramienta tuya coincide con «\(consulta)».",
                    systemImage: "magnifyingglass",
                    actionLabel: "Limpiar búsqueda",
                    onAction: { vm.consulta = "" }
                )
            } else if vm.filtro == .abiertos && total > 0 {
                NxEmptyState(
                    title: "No debes ninguna",
                    subtitle: "No tienes préstamos abiertos: todo lo que pediste ya se cerró.",
                    systemImage: "wrench.and.screwdriver",
                    actionLabel: "Ver el historial",
                    onAction: { vm.cambiarFiltro(.todos) }
                )
            } else {
                // Sin préstamos, pedir uno ES la acción de la pantalla: botón primario único
                // (y solo para quien puede pedir; dirección no pide).
                let puedePedir = principal == .pedirPrestamo
                let accionPedir: (() -> Void)? = puedePedir ? { abrirBotonPrincipal() } : nil
                NxEmptyState(
                    title: "Todavía no pides herramienta prestada",
                    subtitle: "Pide una, busca la herramienta y di hasta cuándo la ocupas. "
                        + "Aquí verás si te la aprueban, su fecha de devolución y su código para recogerla.",
                    systemImage: "wrench.and.screwdriver",
                    actionLabel: puedePedir ? HerramientasReglas.BotonPrincipal.pedirPrestamo.etiqueta : nil,
                    onAction: accionPedir
                )
            }
        } else {
            NxAgrupadaLista(prestamos, enParejas: true) { prestamo in
                TarjetaPrestamo(
                    prestamo: prestamo,
                    hoy: vm.hoy,
                    ahora: vm.ahora,
                    onRenovar: { abrir(.renovar(prestamo)) },
                    onComprobar: { abrir(.comprobar(prestamo)) },
                    onCancelar: { Task { await vm.cancelar(prestamo) } },
                    onCorregido: { Task { await vm.refrescar() } }
                )
            }
        }
    }

    // MARK: Hojas

    private func abrir(_ cual: HojaDeHerramientas) {
        vm.limpiarAccionError()
        hoja = cual
    }

    /// Los renglones que ayudan a decidir un préstamo por aprobar.
    private func datosDeRevision(_ prestamo: PrestamoHerramienta) -> [String] {
        var datos: [String] = []
        let renglones = HerramientasReglas.renglonesPrestamo(prestamo)
        if !renglones.isEmpty { datos.append(renglones.joined(separator: " · ")) }
        let devolver = HerramientasReglas.fechaCorta(prestamo.expectedReturnDate, hoy: vm.hoy)
        if !devolver.isEmpty { datos.append("La regresaría el \(devolver)") }
        return datos
    }

    private func hojaPedir(_ pieza: PiezaDeInventario?) -> some View {
        HojaPedirHerramienta(pieza: pieza, onListo: { aviso in
            // Donde se ve lo que se acaba de pedir, igual que en Android.
            vm.cambiarVista(.prestamos)
            vm.alCrear(aviso)
        })
    }

    @ViewBuilder
    private func contenidoDeHoja(_ cual: HojaDeHerramientas) -> some View {
        switch cual {
        case .pedir:
            hojaPedir(nil)
        case .pedirPieza(let pieza):
            hojaPedir(pieza)
        case .asignar:
            HojaAsignarHerramienta(onListo: { vm.alCrear($0) })
        case .comprobar(let prestamo):
            HojaComprobarUso(prestamo: prestamo, onListo: { vm.alCrear($0) })
        case .pedirMaterial:
            HojaPedirMaterial(onListo: materialListo)
        case .asignarMaterial:
            HojaAsignarMaterial(onListo: materialListo)
        case .material(let paso, let x):
            HojaDePasoDeMaterial(paso: paso, x: x, onListo: materialListo)
        case .rechazarMaterial(let x):
            HojaRechazarMaterial(x: x, onListo: materialListo)
        case .nueva:
            NuevaHerramientaView(onCreada: { nombre in vm.alCrear("Herramienta dada de alta: \(nombre).") })
        case .asignarKit:
            HojaAsignarKit(vm: vm, onCerrar: { hoja = nil })
        case .piezaDeKit(let id):
            HojaPiezaDeKit(vm: vm, asignacionId: id, onIr: { abrir($0) }, onCerrar: { hoja = nil })
        case .revisarKit(let asignacion):
            HojaRevisarKit(vm: vm, asignacion: asignacion, onCerrar: { hoja = nil })
        case .resolverDanio(let asignacion, let evento):
            HojaResolverDanio(vm: vm, asignacion: asignacion, evento: evento, onCerrar: { hoja = nil })
        case .editar(let pieza):
            HojaEditarHerramienta(
                vm: vm,
                pieza: pieza,
                onReemplazar: { abrir(.reemplazar(pieza)) },
                onCerrar: { hoja = nil }
            )
        case .reemplazar(let pieza):
            NuevaHerramientaView(
                reemplaza: pieza,
                onCreada: { _ in vm.alCrear("Reemplazo registrado: la anterior quedó dada de baja.") }
            )
        case .reportar(let asignacion):
            HojaDeHerramientaConMotivo(
                vm: vm,
                sobretitulo: "Reportar daño",
                titulo: HerramientasReglas.tituloPieza(asignacion),
                explicacion: "Almacén lo revisa y decide si se repara o se cambia.",
                etiqueta: "¿Qué le pasó?",
                confirmar: "Reportar",
                onCerrar: { hoja = nil },
                onConfirmar: { texto in
                    Task { if await vm.reportarDanio(asignacion, descripcion: texto) { hoja = nil } }
                }
            )
        case .revisar(let prestamo):
            HojaRevisarSolicitud(
                titulo: "Revisar préstamo",
                pieza: HerramientasReglas.tituloPrestamo(prestamo),
                persona: HerramientasReglas.nombreDe(prestamo),
                datos: datosDeRevision(prestamo),
                motivo: prestamo.reason?.nilSiVacio,
                enviando: vm.estado.enviando,
                error: vm.estado.accionError,
                onCerrar: { hoja = nil },
                onAprobar: {
                    Task { if await vm.aprobarDesdeHoja(prestamo) { hoja = nil } }
                },
                onRechazar: { texto in
                    Task { if await vm.rechazar(prestamo, motivo: texto) { hoja = nil } }
                }
            )
        case .revisarRenovacion(let renovacion):
            HojaRevisarSolicitud(
                titulo: "Revisar prórroga",
                pieza: HerramientasReglas.tituloRenovacion(renovacion),
                persona: HerramientasReglas.nombreDe(renovacion),
                datos: datosDeRenovacion(renovacion),
                motivo: renovacion.renewalReason?.nilSiVacio,
                enviando: vm.estado.enviando,
                error: vm.estado.accionError,
                onCerrar: { hoja = nil },
                onAprobar: {
                    Task { if await vm.aprobarRenovacionDesdeHoja(renovacion) { hoja = nil } }
                },
                onRechazar: { texto in
                    Task { if await vm.rechazarRenovacion(renovacion, motivo: texto) { hoja = nil } }
                }
            )
        case .entregar(let prestamo):
            HojaEntregarHerramienta(vm: vm, prestamo: prestamo, onCerrar: { hoja = nil })
        case .recibir(let prestamo):
            HojaRecibirHerramienta(vm: vm, prestamo: prestamo, onCerrar: { hoja = nil })
        case .otraFecha(let prestamo):
            HojaOtraFecha(vm: vm, prestamo: prestamo, onCerrar: { hoja = nil })
        case .renovar(let prestamo):
            DialogoRenovarContenedor(vm: vm, prestamo: prestamo, onCerrar: { hoja = nil })
        }
    }

    private func datosDeRenovacion(_ renovacion: RenovacionHerramienta) -> [String] {
        let antes = HerramientasReglas.fechaCorta(renovacion.previousReturnDate, hoy: vm.hoy)
        let despues = HerramientasReglas.fechaCorta(renovacion.newReturnDate, hoy: vm.hoy)
        if despues.isEmpty { return [] }
        return [antes.isEmpty ? "Pide hasta el \(despues)" : "Del \(antes) al \(despues)"]
    }
}

/// Une la hoja de «Pedir más plazo» con el estado vivo del VM (enviando, error) mientras está abierta.
private struct DialogoRenovarContenedor: View {
    @ObservedObject var vm: HerramientasViewModel
    let prestamo: PrestamoHerramienta
    let onCerrar: () -> Void

    var body: some View {
        DialogoRenovar(
            prestamo: prestamo,
            hoy: vm.hoy,
            enviando: vm.estado.enviando,
            error: vm.estado.accionError,
            onCerrar: { if !vm.estado.enviando { onCerrar() } },
            onConfirmar: { fecha, motivo in
                Task {
                    if await vm.renovar(prestamo, fecha: fecha, motivo: motivo) { onCerrar() }
                }
            }
        )
        .id(prestamo.id)
    }
}
