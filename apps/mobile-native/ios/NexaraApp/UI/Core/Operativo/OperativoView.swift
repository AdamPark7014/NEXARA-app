import SwiftUI

/// Operativo en el iPhone (reestructura 14-12) — Android `OperativoScreen`. Lo que no es de un proyecto ni de un servicio: área
/// Operativo (Tareas) y área Comercial (Clientes, Ventas y Prospectos), lo vencido arriba. Aquí mismo se crean ventas y tareas,
/// y se dan de alta, corrigen y archivan clientes finales, como en la web.
struct OperativoView: View {
    private enum Destino: Hashable { case proyecto(Int), actividad(Int), cotizacion(Int), documentos, cotizaciones }

    @ObservedObject private var session = SessionStore.shared
    @StateObject private var modelo = OperativoModelo()
    @State private var destino: Destino?
    @State private var buscar = ""

    private var vista: OperativoRules.Vista { modelo.vista }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                filtros
                if let aviso = modelo.aviso {
                    MoreAvisoDesactualizado(mensaje: aviso) { modelo.aviso = nil }
                }
                cuales
                contenido
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.screenH)
        }
        .nxScreenBackground()
        // Comercial y Operativo son dos áreas con su propio cuadro en Módulos: cada una con su título y sin selector.
        .preference(key: NxTituloDeAreaKey.self, value: OperativoRules.area(de: vista) == .comercial ? "Comercial" : nil)
        .nxAddButton(alta, visible: vista != .prospectos) {
            switch vista {
            case .tareas: modelo.nueva(comercial: false)
            case .comercial: modelo.nueva(comercial: true)
            case .clientes: modelo.altaDeCliente()
            case .prospectos: break
            }
        }
        .nxRecargable { await modelo.cargar() }
        .avisoSnackbar($modelo.listo)
        .navigationDestination(item: $destino) { d in pantalla(d) }
        .task { await modelo.arrancar() }
        .sheet(item: $modelo.hoja) { h in hoja(h) }
    }

    @ViewBuilder
    private func pantalla(_ d: Destino) -> some View {
        switch d {
        case .proyecto(let id): ProyectoDetalleView(proyectoId: id).nxBrandNavBar(title: "Proyecto")
        case .actividad(let id): ActivityCoreDetailView(activityId: id).nxBrandNavBar()
        case .cotizacion(let id): CotizacionDetalleView(cotizacionId: id).nxBrandNavBar(title: "Cotización")
        case .cotizaciones: CotizacionesView(sala: .operativo).nxBrandNavBar(title: "Cotizaciones", modulo: CoreExtraModule.operativo.rawValue)
        case .documentos: DocumentosView().nxBrandNavBar(title: "Documentos")
        }
    }

    @ViewBuilder
    private func hoja(_ h: HojaOperativo) -> some View {
        switch h {
        case .ficha(let id):
            ClienteFinalHoja(
                modelo: modelo,
                id: id,
                onActividad: { ir(a: .actividad($0)) },
                onCotizacion: abre(.cotizaciones) ? { ir(a: .cotizacion($0)) } : nil,
                onDocumentos: abre(.documentos) ? { ir(a: .documentos) } : nil
            )
        case .cliente(let c, let paraVenta): DatosDeClienteHoja(modelo: modelo, cliente: c, paraVenta: paraVenta)
        case .nueva: NuevaOperativaHoja(modelo: modelo)
        }
    }

    private func abre(_ modulo: CoreExtraModule) -> Bool {
        CoreNavigation.extraModules(for: session.currentUser).contains(modulo)
    }

    private func ir(a d: Destino) {
        modelo.soltarHoja()
        destino = d
    }

    // MARK: Filtros

    @ViewBuilder
    private var filtros: some View {
        let area = OperativoRules.area(de: vista)
        if area.vistas.count > 1 {
            FilaDePastillasDeConsulta(pastillas: area.vistas.map(pastilla) + deCotizaciones, alBorde: true)
        }
        if vista == .clientes && (!buscar.isEmpty || (modelo.clientes?.count ?? 0) > 8) {
            NxSearchField(text: $buscar, placeholder: "Cliente, contacto, teléfono o RFC")
        }
    }

    /// Las cotizaciones de Comercial, junto a sus ventas y clientes.
    private var deCotizaciones: [PastillaDeConsulta] {
        guard OperativoRules.area(de: vista) == .comercial, abre(.cotizaciones) else { return [] }
        return [PastillaDeConsulta(etiqueta: "Cotizaciones", seleccionada: false) { destino = .cotizaciones }]
    }

    private func pastilla(_ v: OperativoRules.Vista) -> PastillaDeConsulta {
        let n: Int
        switch v {
        case .tareas: n = modelo.resumen?.tareasAbiertas ?? 0
        case .comercial: n = modelo.resumen?.comercialAbiertas ?? 0
        case .clientes: n = modelo.resumen?.clientesFinales ?? 0
        case .prospectos: n = modelo.resumen?.prospectos ?? 0
        }
        return PastillaDeConsulta(etiqueta: v.rawValue, conteo: n > 0 ? n : nil, seleccionada: v == vista, onClick: { modelo.cambiar(a: v) })
    }

    private var alta: String {
        switch vista {
        case .tareas: return "Nueva tarea"
        case .comercial: return "Nueva venta"
        case .clientes, .prospectos: return "Nuevo cliente final"
        }
    }

    /// Lo archivado o terminado se pide con la acción del encabezado, no con otra fila de filtros.
    @ViewBuilder
    private var cuales: some View {
        if vista == .clientes, buscar.isEmpty {
            NxSeccionMaqueta(
                modelo.archivados ? "Archivados" : "Vigentes",
                accion: modelo.archivados ? "Ver vigentes" : "Ver archivados",
                onAccion: { modelo.ver(archivados: !modelo.archivados) }
            ) { EmptyView() }
        } else if vista == .tareas || vista == .comercial {
            NxSeccionMaqueta(
                modelo.terminadas ? "Terminadas" : "Abiertas",
                accion: modelo.terminadas ? "Ver abiertas" : "Ver terminadas",
                onAccion: { modelo.ver(terminadas: !modelo.terminadas) }
            ) { EmptyView() }
        }
    }

    // MARK: Listas

    @ViewBuilder
    private var contenido: some View {
        if !modelo.cargado(vista) {
            if let error = modelo.error {
                NxErrorState(message: error, retry: { Task { await modelo.cargar() } })
            } else {
                NxSkeletonList(itemCount: 5, itemHeight: 72)
            }
        } else if vista == .prospectos {
            if let prospectos = modelo.prospectos {
                ProspectosOperativoView(datos: prospectos) { texto, abierto in
                    modelo.trasMandar(texto)
                    if let abierto { destino = .proyecto(abierto) }
                }
            }
        } else if vista == .clientes {
            listaDeClientes
        } else {
            listaDeActividades
        }
    }

    @ViewBuilder
    private var listaDeClientes: some View {
        let l = OperativoRules.filtrar(modelo.clientes ?? [], buscar)
        if l.isEmpty {
            sinClientes
        } else {
            NxAgrupada(pie: "\(l.count) \(l.count == 1 ? "cliente" : "clientes")", vidrio: true) {
                ForEach(Array(l.enumerated()), id: \.element.id) { i, c in
                    if i > 0 { NxAgrupadaDivisor() }
                    fila(c)
                }
            }
        }
    }

    private func fila(_ c: ClienteFinalFila) -> some View {
        let cuantas = OperativoRules.conteo(ventas: c.ventas, cotizaciones: c.cotizaciones) ?? ""
        return NxFila(
            titulo: c.nombre?.nilSiVacio ?? "Sin nombre",
            subtitulo: OperativoRules.detalle(c),
            onClick: { modelo.abrirCliente(c.id) },
            leading: { NxAvatar(nombre: c.nombre ?? "", url: nil, size: 40) },
            trailing: {
                Text(cuantas.replacingOccurrences(of: " · ", with: "\n"))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .multilineTextAlignment(.trailing)
            }
        )
    }

    @ViewBuilder
    private var sinClientes: some View {
        let buscando = !buscar.trimmingCharacters(in: .whitespaces).isEmpty
        if buscando {
            NxEmptyState(
                title: "Nadie con esa búsqueda",
                subtitle: modelo.archivados ? "Tampoco está entre los archivados con ese dato." : "Prueba con otro dato o busca entre los archivados.",
                systemImage: "person.2"
            )
            if !modelo.archivados {
                NxSecondaryButton("Buscar en archivados", fullWidth: true) { modelo.ver(archivados: true) }
            }
        } else {
            NxEmptyState(
                title: modelo.archivados ? "Sin clientes archivados" : "Sin clientes finales",
                subtitle: modelo.archivados
                    ? "Los que archives quedan aquí con sus ventas y se pueden reactivar."
                    : "Quien te compra algo suelto, sin proyecto ni póliza de servicio.",
                systemImage: "person.2",
                actionLabel: modelo.archivados ? nil : "Dar de alta un cliente",
                onAction: modelo.archivados ? nil : { modelo.altaDeCliente() }
            )
        }
    }

    @ViewBuilder
    private var listaDeActividades: some View {
        let todas = (vista == .tareas ? modelo.tareas : modelo.comercial) ?? []
        // Las terminadas ya vienen de la más nueva a la más vieja.
        let l = modelo.terminadas ? todas : OperativoRules.ordenar(todas)
        if l.isEmpty {
            NxEmptyState(
                title: "Sin \(vista == .tareas ? "tareas" : "ventas") \(modelo.terminadas ? "terminadas" : "abiertas")",
                subtitle: modelo.terminadas
                    ? ""
                    : vista == .tareas
                        ? "Apunta aquí lo de la oficina que no es de un proyecto."
                        : "Una venta suelta a un cliente final, aunque sea una computadora.",
                systemImage: CoreExtraModule.operativo.systemImage,
                actionLabel: modelo.terminadas ? nil : vista == .tareas ? "Apuntar una tarea" : "Registrar una venta",
                onAction: modelo.terminadas ? nil : { modelo.nueva(comercial: vista == .comercial) }
            )
        } else {
            NxAgrupada(vidrio: true) {
                ForEach(Array(l.enumerated()), id: \.element.id) { i, a in
                    if i > 0 { NxAgrupadaDivisor() }
                    filaDeActividad(a)
                }
            }
        }
    }

    private func filaDeActividad(_ a: OperativoActividad) -> some View {
        let marca = OperativoRules.marcaDeVenta(abierta: a.abierta, estatus: a.estatus, entrega: a.entrega, hoy: modelo.hoy)
        let sub = OperativoRules.subtitulo(a)
        return NxFila(
            titulo: a.titulo?.nilSiVacio ?? "Sin título",
            subtitulo: sub.isEmpty ? nil : sub,
            chevron: marca == nil,
            onClick: { destino = .actividad(a.id) },
            leading: { NxIconoTintado(clave: vista == .comercial ? "comercial" : "operativo") },
            trailing: {
                if let marca { NxStatusChip(text: marca.texto, tone: marca.tono).fixedSize() }
            }
        )
    }
}
