import SwiftUI

/// Ventas (`/erp/ventas`) — espejo de `VentasScreen.kt`: lo que toca hoy, los prospectos de quien vende y su embudo. Cada quien
/// ve lo suyo y lo que nadie ha tomado; coordinación y dirección, además, al equipo. Todo se hace desde la ficha de cada uno.
struct VentasView: View {
    @StateObject private var modelo = VentasModelo()
    /// Las cotizaciones de Comercial (Adam, 30-12-2026: cada sala, las suyas).
    @State private var verCotizaciones = false

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                if modelo.seccion == .prospectos || !deQuien.isEmpty || cifras.contains(where: { !NxCifraCompacta.vacia($0.valor) }) {
                    VStack(alignment: .leading, spacing: 4) {
                        NxEncabezadoDeModulo(
                            cifras: cifras,
                            consulta: modelo.seccion == .prospectos ? $modelo.buscar : nil,
                            placeholder: "Nombre, empresa, correo o teléfono"
                        )
                        // Bajo las pestañas, de quién y en qué estado son dos menús: nunca una segunda fila de chips.
                        HStack(spacing: 16) {
                            NxFiltroEnMenu(pastillas: deQuien)
                            NxFiltroEnMenu(pastillas: estados)
                        }
                    }
                }
                if modelo.cargado, let error = modelo.error {
                    MoreAvisoDesactualizado(mensaje: error, onCerrar: reintentar)
                }
                tocaHoy
                lista
            }
            .padding(NxSpacing.screenH)
        }
        .nxRecargable { await modelo.cargar() }
        .nxScreenBackground()
        .nxEncabezadoFijo {
            NxSegmented(
                options: VentasReglas.Seccion.allCases.map { $0.rawValue },
                selectedIndex: VentasReglas.Seccion.allCases.firstIndex(of: modelo.seccion) ?? 0,
                onSelect: { modelo.cambiar(seccion: VentasReglas.Seccion.allCases[$0]) }
            )
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, 4)
            .padding(.bottom, NxSpacing.xs)
        }
        .nxAddButton("Nuevo prospecto") { modelo.hoja = .nuevo }
        .toolbar {
            if CoreNavigation.canOpenExtra(SessionStore.shared.currentUser, .cotizaciones) {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { verCotizaciones = true } label: { Image(systemName: "doc.text") }
                        .accessibilityLabel("Cotizaciones de Comercial")
                        .accessibilityIdentifier("ventas-cotizaciones")
                }
            }
        }
        .navigationDestination(isPresented: $verCotizaciones) {
            CotizacionesView(sala: .operativo).nxBrandNavBar(title: "Cotizaciones", modulo: CoreExtraModule.operativo.rawValue)
        }
        .avisoSnackbar($modelo.aviso, abajo: NxSpacing.screenH)
        .task { await modelo.cargar() }
        .task(id: modelo.buscar) {
            // Espera a que dejes de teclear: no un viaje al servidor por letra.
            guard modelo.prospectos != nil else { return }
            try? await Task.sleep(nanoseconds: 300_000_000)
            if !Task.isCancelled { await modelo.cargarLista() }
        }
        .sheet(item: $modelo.hoja) { hoja in contenido(de: hoja) }
        .navigationDestination(item: $modelo.proyecto) { id in
            ProyectoDetalleView(proyectoId: id).nxBrandNavBar(title: "Proyecto")
        }
    }

    private func reintentar() { Task { await modelo.cargar() } }

    @ViewBuilder
    private func contenido(de hoja: HojaVentas) -> some View {
        switch hoja {
        case .nuevo: NuevoProspectoView(modelo: modelo)
        case .prospecto(let p): FichaDeProspectoView(modelo: modelo, p: p)
        case .oportunidad(let o, let etapa): FichaDeOportunidadView(modelo: modelo, o: o, etapa: etapa)
        case .seguimiento(let s): SeguimientoHechoView(modelo: modelo, s: s)
        }
    }

    private var deQuien: [PastillaDeConsulta] {
        let vistas = VentasReglas.vistas(modelo.seccion, veEquipo: modelo.veEquipo)
        var lista: [PastillaDeConsulta] = []
        if vistas.count > 1 {
            lista = vistas.map { v in
                PastillaDeConsulta(etiqueta: v.etiqueta, seleccionada: v == modelo.vistaActual, onClick: { modelo.cambiar(vista: v) })
            }
        }
        return lista
    }

    /// Las cifras van una sola vez, en la tira de arriba; las que están en cero no se pintan.
    private var cifras: [NxCifraCompacta] {
        guard let r = modelo.resumen else { return [] }
        return [
            NxCifraCompacta(id: "mios", valor: "\(r.prospectosMios ?? 0)", etiqueta: "Mis prospectos", onTap: { modelo.verProspectos(.mios) }),
            NxCifraCompacta(id: "sin", valor: "\(r.prospectosSinDueno ?? 0)", etiqueta: "Sin dueño", onTap: { modelo.verProspectos(.sinDueno) }),
            NxCifraCompacta(id: "opo", valor: "\(r.oportunidades ?? 0)", etiqueta: "Oportunidades", onTap: { modelo.cambiar(seccion: .embudo) }),
            NxCifraCompacta(id: "juego", valor: VentasReglas.pesos(r.valorAbierto), etiqueta: "En juego", onTap: { modelo.cambiar(seccion: .embudo) }),
        ]
    }

    private var estados: [PastillaDeConsulta] {
        guard modelo.seccion == .prospectos else { return [] }
        return VentasReglas.Estado.allCases.map { e in
            PastillaDeConsulta(etiqueta: e.etiqueta, seleccionada: e == modelo.estado, onClick: { modelo.cambiar(estado: e) })
        }
    }

    /// A quién llamar, escribir o visitar hoy, con lo atrasado primero.
    @ViewBuilder
    private var tocaHoy: some View {
        if !modelo.pendientes.isEmpty {
            NxFormGroup(header: "Hoy toca dar seguimiento") {
                ForEach(Array(modelo.pendientes.enumerated()), id: \.element.id) { i, s in
                    if i > 0 { NxInsetDivider() }
                    let ajeno = s.mio == true ? nil : VentasReglas.limpio(s.lleva?.nombre).map { "Lo lleva \($0)" }
                    NxFila(
                        titulo: s.quien ?? "Sin nombre",
                        subtitulo: [VentasReglas.limpio(s.nota) ?? VentasReglas.limpio(s.de), ajeno].compactMap { $0 }.joined(separator: " · "),
                        onClick: { modelo.hoja = .seguimiento(s) },
                        trailing: {
                            if let vence = VentasReglas.textoVence(s.cuando, ahora: NxClock.now) {
                                NxStatusChip(text: vence.texto, tone: vence.tono).fixedSize()
                            }
                        }
                    )
                }
            }
        }
    }

    @ViewBuilder
    private var lista: some View {
        if !modelo.cargado {
            if let error = modelo.error {
                NxErrorBlock(message: error, onRetry: reintentar)
            } else {
                NxSkeletonList(itemCount: 5, itemHeight: 64)
            }
        } else if modelo.seccion == .embudo {
            embudo
        } else {
            prospectos
        }
    }

    private var vacio: some View {
        let v = VentasReglas.vacio(
            modelo.seccion, estado: modelo.estado, vista: modelo.vistaActual,
            buscando: VentasReglas.limpio(modelo.buscar) != nil
        )
        // El alta es solo un «+» arriba: vacía, la pantalla la ofrece con su nombre.
        let alta = modelo.seccion == .prospectos && modelo.estado == .abiertos && VentasReglas.limpio(modelo.buscar) == nil
        return NxEmptyState(
            title: v.titulo, subtitle: v.texto, systemImage: "chart.line.uptrend.xyaxis",
            actionLabel: alta ? "Nuevo prospecto" : nil,
            onAction: alta ? { modelo.hoja = .nuevo } : nil
        )
    }

    @ViewBuilder
    private var prospectos: some View {
        let filas = modelo.prospectos?.filas ?? []
        if filas.isEmpty {
            vacio
        } else {
            NxFormGroup {
                ForEach(Array(filas.enumerated()), id: \.element.id) { i, p in
                    if i > 0 { NxInsetDivider() }
                    NxFila(
                        titulo: VentasReglas.quienEs(p),
                        subtitulo: VentasReglas.detalle(p),
                        onClick: { modelo.hoja = .prospecto(p) },
                        trailing: { ChipDeSeguimiento(s: p.seguimiento, hoy: modelo.hoy, estado: p.estado) }
                    )
                }
            }
        }
    }

    @ViewBuilder
    private var embudo: some View {
        let abierto = modelo.embudo?.abierto
        if (abierto?.cuantas ?? 0) == 0 {
            vacio
        } else {
            NxFormGroup(footer: "El esperado cuenta cada oportunidad según la etapa en la que va.") {
                NxFila(
                    titulo: "\(VentasReglas.pesos(abierto?.total)) en juego",
                    subtitulo: "\(VentasReglas.oportunidades(abierto?.cuantas ?? 0)) · \(VentasReglas.pesos(abierto?.esperado)) esperado"
                )
            }
            ForEach(Array((modelo.embudo?.columnas ?? []).enumerated()), id: \.offset) { _, c in columna(c) }
        }
        if let g = modelo.embudo?.ganadas, (g.cuantas ?? 0) > 0 {
            NxFormGroup(header: "Ganadas este mes") {
                NxFila(titulo: VentasReglas.pesos(g.total), subtitulo: g.cuantas == 1 ? "1 oportunidad" : "\(g.cuantas ?? 0) oportunidades")
            }
        }
    }

    /// Una etapa con lo que trae; las vacías no ocupan lugar.
    @ViewBuilder
    private func columna(_ c: ColumnaEmbudo) -> some View {
        let suyas = c.oportunidades ?? []
        if !suyas.isEmpty {
            NxFormGroup(header: "\(c.etiqueta ?? VentasReglas.etiquetaEtapa(c.etapa)) · \(VentasReglas.pesos(c.total))") {
                ForEach(Array(suyas.enumerated()), id: \.element.id) { i, o in
                    if i > 0 { NxInsetDivider() }
                    NxFila(
                        titulo: o.titulo ?? "",
                        subtitulo: [VentasReglas.limpio(o.quien), VentasReglas.textoCierre(o.cierre, hoy: modelo.hoy).texto]
                            .compactMap { $0 }.joined(separator: " · "),
                        onClick: { modelo.hoja = .oportunidad(o, etapa: c.etapa ?? "") },
                        trailing: {
                            VStack(alignment: .trailing, spacing: 4) {
                                Text(VentasReglas.pesos(o.valor)).font(NxType.titleSmall).foregroundStyle(NxColors.fg)
                                ChipDeSeguimiento(s: o.seguimiento, hoy: modelo.hoy)
                            }
                            .fixedSize()
                        }
                    )
                }
            }
        }
    }
}

/// «Llamar hoy», «Venció ayer»; sin seguimiento, el estado del prospecto.
struct ChipDeSeguimiento: View {
    let s: SeguimientoVenta?
    let hoy: String
    var estado: String?

    var body: some View {
        if let texto = VentasReglas.textoSeguimiento(s, hoy: hoy) {
            NxStatusChip(text: texto.texto, tone: texto.tono).fixedSize()
        } else if let estado {
            NxStatusChip(text: VentasReglas.etiquetaEstado(estado), tone: VentasReglas.tonoEstado(estado)).fixedSize()
        }
    }
}
