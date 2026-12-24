import SwiftUI

/// Operativo en el iPhone (reestructura 14-12) — Android `OperativoScreen`. Lo de la oficina que no es de un proyecto
/// ni de un servicio: área Operativo (Tareas) y área Comercial (Clientes y Ventas), lo vencido arriba y «Nueva tarea» en dos toques. Dar de alta
/// clientes y actividades comerciales se queda en la web; aquí se consulta y se llama.
struct OperativoView: View {
    @State private var vista: OperativoRules.Vista = .tareas
    @State private var resumen: OperativoResumen?
    @State private var tareas: [OperativoActividad]?
    @State private var comercial: [OperativoActividad]?
    @State private var clientes: [ClienteFinalFila]?
    @State private var prospectos: ProspectosVenta?
    @State private var cargando = false
    @State private var error: String?
    @State private var aviso: String?
    @State private var listo: String?
    @State private var proyecto: Int?
    @State private var buscar = ""
    @State private var nueva = false
    @State private var clienteAbierto: ClienteFinalFila?
    private let hoy = OperativoRules.hoyMexico()

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                Picker("Área", selection: Binding(
                    get: { OperativoRules.area(de: vista) },
                    set: { nueva in
                        guard nueva != OperativoRules.area(de: vista), let primera = nueva.vistas.first else { return }
                        vista = primera
                        Task { await cargarSiFalta() }
                    }
                )) {
                    ForEach(OperativoRules.Area.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)
                .accessibilityIdentifier("operativo-area")
                if OperativoRules.area(de: vista).vistas.count > 1 {
                FilaDePastillasDeConsulta(
                    pastillas: OperativoRules.area(de: vista).vistas.map { v in
                        let n: Int? = switch v {
                        case .tareas: resumen?.tareasAbiertas
                        case .comercial: resumen?.comercialAbiertas
                        case .clientes: resumen?.clientesFinales
                        case .prospectos: resumen?.prospectos
                        }
                        return PastillaDeConsulta(
                            etiqueta: v.rawValue,
                            conteo: (n ?? 0) > 0 ? n : nil,
                            seleccionada: v == vista,
                            onClick: { vista = v; Task { await cargarSiFalta() } }
                        )
                    },
                    alBorde: true
                )
                }
                if vista == .tareas {
                    NxSecondaryButton("Nueva tarea", systemImage: "plus", fullWidth: true) { nueva = true }
                        .accessibilityIdentifier("operativo-nueva-tarea")
                }
                if vista == .clientes && (clientes?.count ?? 0) > 8 {
                    NxSearchField(text: $buscar, placeholder: "Buscar cliente o teléfono")
                }
                if let aviso {
                    MoreAvisoDesactualizado(mensaje: aviso) { self.aviso = nil }
                }
                contenido
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.screenH)
        }
        .nxScreenBackground()
        .refreshable { await cargar() }
        .avisoSnackbar($listo)
        .navigationDestination(item: $proyecto) { id in
            ProyectoDetalleView(proyectoId: id).nxBrandNavBar(title: "Proyecto")
        }
        .task {
            // La tarjeta Comercial u Operativo del Inicio pide su área; se toma una sola vez.
            if let area = OperativoRules.areaPedida {
                OperativoRules.areaPedida = nil
                if OperativoRules.area(de: vista) != area, let primera = area.vistas.first {
                    vista = primera
                    await cargarSiFalta()
                    return
                }
            }
            if tareas == nil { await cargar() }
        }
        .sheet(isPresented: $nueva) {
            NuevaTareaSheet(hoy: hoy) { aviso = nil; tareas = nil; Task { await cargar() } }
        }
        .sheet(item: $clienteAbierto) { c in
            ClienteFinalSheet(fila: c)
        }
    }

    @ViewBuilder private var contenido: some View {
        if !cargado, let error {
            NxErrorState(message: error, retry: { Task { await cargar() } })
        } else if !cargado {
            NxSkeletonList(itemCount: 5, itemHeight: 72)
        } else if vista == .prospectos {
            if let prospectos {
                ProspectosOperativoView(datos: prospectos) { texto, abierto in
                    listo = texto
                    proyecto = abierto
                    Task { await cargar() }
                }
            }
        } else if vista == .clientes {
            let l = OperativoRules.filtrar(clientes ?? [], buscar)
            if l.isEmpty {
                NxEmptyState(
                    title: buscar.isEmpty ? "Sin clientes finales" : "Nadie se llama así",
                    subtitle: buscar.isEmpty ? "Se dan de alta en la web, en Operativo." : "",
                    systemImage: "person.2"
                )
            } else {
                MoreCabecera(titulo: "Clientes", trailing: "\(l.count)")
                ForEach(l) { c in
                    Button { clienteAbierto = c } label: { TarjetaCliente(cliente: c) }
                        .buttonStyle(NxPressableStyle())
                }
            }
        } else {
            let l = OperativoRules.ordenar(actividadesDeLaVista ?? [])
            if l.isEmpty {
                NxEmptyState(
                    title: vista == .tareas ? "Sin tareas abiertas" : "Sin ventas abiertas",
                    subtitle: vista == .tareas ? "Apunta aquí lo de la oficina que no es de un proyecto." : "",
                    systemImage: CoreExtraModule.operativo.systemImage
                )
            } else {
                MoreCabecera(titulo: "Abiertas", trailing: "\(l.count)")
                ForEach(l) { a in TarjetaActividad(actividad: a, hoy: hoy) }
            }
        }
    }

    private var actividadesDeLaVista: [OperativoActividad]? {
        switch vista {
        case .tareas: return tareas
        case .comercial: return comercial
        case .clientes, .prospectos: return nil
        }
    }

    /// ¿Ya hay algo que enseñar en la vista de ahora?
    private var cargado: Bool { cargado(vista) }

    private func cargado(_ v: OperativoRules.Vista) -> Bool {
        switch v {
        case .tareas: return tareas != nil
        case .comercial: return comercial != nil
        case .clientes: return clientes != nil
        case .prospectos: return prospectos != nil
        }
    }

    private func cargarSiFalta() async {
        if !cargado { error = nil; await cargar() }
    }

    private func cargar() async {
        guard !cargando else { return }
        cargando = true
        defer { cargando = false }
        let v = vista
        if let r = try? await OperativoRepository.shared.resumen() { resumen = r }
        do {
            switch v {
            case .tareas: tareas = try await OperativoRepository.shared.actividades(tipo: "tarea")
            case .comercial: comercial = try await OperativoRepository.shared.actividades(tipo: "comercial")
            case .clientes: clientes = try await OperativoRepository.shared.clientes()
            case .prospectos: prospectos = try await VentasRepository.shared.prospectosDeOperativo()
            }
            error = nil
        } catch {
            let mensaje = error.toUserMessage(fallback: "No se pudo cargar Operativo")
            if cargado(v) { aviso = mensaje } else { self.error = mensaje }
        }
    }
}

private struct TarjetaActividad: View {
    let actividad: OperativoActividad
    let hoy: String

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            HStack(alignment: .top, spacing: NxSpacing.s) {
                Text(actividad.titulo?.nilSiVacio ?? "Sin título")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if let e = OperativoRules.entrega(actividad.entrega, hoy: hoy) {
                    NxStatusChip(text: e.texto, tone: e.tono).fixedSize()
                }
            }
            let sub = OperativoRules.subtitulo(actividad)
            if !sub.isEmpty {
                Text(sub).font(NxType.bodySmall).foregroundStyle(NxColors.muted).lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCard(padding: NxSpacing.screenH)
    }
}

private struct TarjetaCliente: View {
    let cliente: ClienteFinalFila

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            Text(cliente.nombre?.nilSiVacio ?? "Sin nombre")
                .font(NxType.titleSmall)
                .foregroundStyle(NxColors.fg)
                .lineLimit(1)
            let pie = [cliente.contacto?.nilSiVacio, OperativoRules.conteo(ventas: cliente.ventas, cotizaciones: cliente.cotizaciones)]
                .compactMap { $0 }.joined(separator: " · ")
            if !pie.isEmpty {
                Text(pie).font(NxType.bodySmall).foregroundStyle(NxColors.muted).lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCard(padding: NxSpacing.screenH)
    }
}

/// «Nueva tarea»: qué hay que hacer y para cuándo. Un toque a la vez.
private struct NuevaTareaSheet: View {
    let hoy: String
    var alCrear: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var titulo = ""
    @State private var cuando: OperativoRules.Cuando = .hoy
    @State private var enviando = false
    @State private var error: String?
    @FocusState private var enfocado: Bool

    var body: some View {
        NxSheet(
            title: "Nueva tarea",
            actionLabel: "Crear",
            actionEnabled: !enviando && OperativoRules.faltaTarea(titulo) == nil,
            actionLoading: enviando,
            disabledReason: enviando ? nil : OperativoRules.faltaTarea(titulo),
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: crear
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                TextField("¿Qué hay que hacer?", text: $titulo, axis: .vertical)
                    .lineLimit(1...3)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .tint(NxColors.brand)
                    .focused($enfocado)
                    .padding(12)
                    .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous)
                            .strokeBorder(NxColors.borderStrong, lineWidth: 1)
                    )
                    .onChange(of: titulo) { _, v in if v.count > 200 { titulo = String(v.prefix(200)) } }
                Picker("Para cuándo", selection: $cuando) {
                    ForEach(OperativoRules.Cuando.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)
                if let error {
                    Text(error).font(NxType.bodySmall).foregroundStyle(NxColors.dangerText)
                }
            }
        }
        .onAppear { enfocado = true }
    }

    private func crear() {
        guard !enviando, OperativoRules.faltaTarea(titulo) == nil else { return }
        enviando = true
        error = nil
        Task {
            do {
                try await OperativoRepository.shared.nuevaTarea(titulo: titulo, fecha: OperativoRules.fecha(cuando, hoy: hoy))
                enviando = false
                alCrear()
                dismiss()
            } catch {
                enviando = false
                self.error = error.toUserMessage(fallback: "No se pudo crear la tarea")
            }
        }
    }
}

/// Un cliente final: llamar o escribir de un toque, sus datos y lo abierto con él.
private struct ClienteFinalSheet: View {
    let fila: ClienteFinalFila

    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @State private var cliente: ClienteFinal?
    @State private var error: String?

    var body: some View {
        NxSheet(title: fila.nombre?.nilSiVacio ?? "Cliente", cancelLabel: "Cerrar", size: .alta, onCancel: { dismiss() }) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                if let c = cliente {
                    detalle(c)
                } else if let error {
                    NxErrorState(message: error, retry: { Task { await cargar() } })
                } else {
                    NxSkeletonList(itemCount: 3, itemHeight: 64)
                }
            }
        }
        .task { if cliente == nil { await cargar() } }
    }

    @ViewBuilder private func detalle(_ c: ClienteFinal) -> some View {
        if let tel = OperativoRules.marcar(c.telefono), let url = URL(string: tel) {
            NxPrimaryButton("Llamar", systemImage: "phone") { openURL(url) }
        }
        if let wa = OperativoRules.whatsapp(c.telefono), let url = URL(string: wa) {
            NxSecondaryButton("WhatsApp", systemImage: "message", fullWidth: true) { openURL(url) }
        }
        let pares: [(String, String?)] = [("Contacto", c.contacto), ("Teléfono", c.telefono), ("Correo", c.correo), ("Dirección", c.direccion)]
        let datos: [(String, String)] = pares.compactMap { par in
            guard let valor = par.1?.nilSiVacio else { return nil }
            return (par.0, valor)
        }
        if !datos.isEmpty {
            NxAgrupada(titulo: "Datos") {
                ForEach(Array(datos.enumerated()), id: \.offset) { i, d in
                    if i > 0 { NxAgrupadaDivisor() }
                    NxFila(titulo: d.1, subtitulo: d.0)
                }
            }
        }
        let abiertas = (c.actividades ?? []).filter { $0.abierta == true }
        if !abiertas.isEmpty {
            NxAgrupada(titulo: "Actividades abiertas") {
                ForEach(Array(abiertas.enumerated()), id: \.element.id) { i, a in
                    if i > 0 { NxAgrupadaDivisor() }
                    NxFila(titulo: a.titulo?.nilSiVacio ?? "Actividad", subtitulo: a.anNumber)
                }
            }
        }
        let cots = Array((c.cotizaciones ?? []).prefix(10))
        if !cots.isEmpty {
            NxAgrupada(titulo: "Cotizaciones") {
                ForEach(Array(cots.enumerated()), id: \.element.id) { i, q in
                    if i > 0 { NxAgrupadaDivisor() }
                    NxFila(
                        titulo: q.projectName?.nilSiVacio ?? q.quoteNumber ?? "Cotización",
                        subtitulo: [q.quoteNumber, q.total.map(OperativoRules.pesos)].compactMap { $0 }.joined(separator: " · ")
                    )
                }
            }
        }
    }

    private func cargar() async {
        do {
            cliente = try await OperativoRepository.shared.cliente(fila.id)
            error = nil
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo abrir el cliente")
        }
    }
}
