import SwiftUI

/// Operativo en el iPhone (reestructura 14-12) — Android `OperativoScreen`. Lo que no es de un proyecto ni de un servicio: área
/// Operativo (Tareas) y área Comercial (Clientes, Ventas y Prospectos), lo vencido arriba. Aquí mismo se crean ventas y tareas,
/// y se dan de alta, corrigen y archivan clientes finales, como en la web.
struct OperativoView: View {
    private enum Destino: Hashable { case proyecto(Int), actividad(Int), cotizacion(Int), documentos }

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
                contenido
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.screenH)
        }
        .nxScreenBackground()
        .refreshable { await modelo.cargar() }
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
        Picker("Área", selection: Binding(
            get: { area },
            set: { nueva in
                if nueva != area, let primera = nueva.vistas.first { modelo.cambiar(a: primera) }
            }
        )) {
            ForEach(OperativoRules.Area.allCases, id: \.self) { Text($0.rawValue).tag($0) }
        }
        .pickerStyle(.segmented)
        .accessibilityIdentifier("operativo-area")
        if area.vistas.count > 1 {
            FilaDePastillasDeConsulta(pastillas: area.vistas.map(pastilla), alBorde: true)
        }
        if vista == .clientes && (!buscar.isEmpty || (modelo.clientes?.count ?? 0) > 8) {
            NxSearchField(text: $buscar, placeholder: "Cliente, contacto, teléfono o RFC")
        }
        alta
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

    @ViewBuilder
    private var alta: some View {
        switch vista {
        case .tareas:
            NxSecondaryButton("Nueva tarea", systemImage: "plus", fullWidth: true) { modelo.nueva(comercial: false) }
                .accessibilityIdentifier("operativo-nueva-tarea")
            abiertasOTerminadas
        case .comercial:
            NxSecondaryButton("Nueva venta", systemImage: "plus", fullWidth: true) { modelo.nueva(comercial: true) }
            abiertasOTerminadas
        case .clientes:
            NxSecondaryButton("Nuevo cliente final", systemImage: "plus", fullWidth: true) { modelo.altaDeCliente() }
            NxSegmented(options: ["Vigentes", "Archivados"], selectedIndex: modelo.archivados ? 1 : 0, onSelect: { modelo.ver(archivados: $0 == 1) })
        case .prospectos:
            EmptyView()
        }
    }

    private var abiertasOTerminadas: some View {
        NxSegmented(options: ["Abiertas", "Terminadas"], selectedIndex: modelo.terminadas ? 1 : 0, onSelect: { modelo.ver(terminadas: $0 == 1) })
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
            NxFormGroup(footer: "\(l.count) \(l.count == 1 ? "cliente" : "clientes")") {
                ForEach(Array(l.enumerated()), id: \.element.id) { i, c in
                    if i > 0 { NxInsetDivider() }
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
                systemImage: "person.2"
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
                systemImage: CoreExtraModule.operativo.systemImage
            )
        } else {
            MoreCabecera(titulo: modelo.terminadas ? "Terminadas" : "Abiertas", trailing: "\(l.count)")
            ForEach(l) { a in
                Button { destino = .actividad(a.id) } label: { TarjetaActividad(actividad: a, hoy: modelo.hoy) }
                    .buttonStyle(NxPressableStyle())
            }
        }
    }
}

private struct TarjetaActividad: View {
    let actividad: OperativoActividad
    let hoy: String

    var body: some View {
        let marca = OperativoRules.marcaDeVenta(abierta: actividad.abierta, estatus: actividad.estatus, entrega: actividad.entrega, hoy: hoy)
        let sub = OperativoRules.subtitulo(actividad)
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            HStack(alignment: .top, spacing: NxSpacing.s) {
                Text(actividad.titulo?.nilSiVacio ?? "Sin título")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .multilineTextAlignment(.leading)
                    .lineLimit(2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if let marca {
                    NxStatusChip(text: marca.texto, tone: marca.tono).fixedSize()
                }
            }
            if !sub.isEmpty {
                Text(sub).font(NxType.bodySmall).foregroundStyle(NxColors.muted).multilineTextAlignment(.leading).lineLimit(2)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCard(padding: NxSpacing.screenH)
    }
}
