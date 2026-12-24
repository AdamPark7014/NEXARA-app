import SwiftUI

private typealias Reglas = PlanosCotizacionRules

/// Los planos y anexos que salen en el PDF, «Agregar un paquete», los términos, lo que hoy cuesta distinto y «Asignar folio» a un borrador viejo. Android:
/// `PlanosCotizacion.kt`. Lo que cambia algo solo sale en un borrador; ver los anexos se puede siempre.
struct PlanosYPaquetes: View {
    let cotizacionId: Int
    let cotizacion: CotizacionDetalle
    /// Se guardó algo: el aviso, y la ficha se vuelve a leer.
    let onHecho: (String) -> Void

    private enum Hoja: Identifiable {
        case agregar, paquete, terminos
        case plano(PlanoCotizacion)

        var id: String {
            switch self {
            case .agregar: return "agregar"
            case .paquete: return "paquete"
            case .terminos: return "terminos"
            case .plano(let p): return "plano-\(p.url ?? "")"
            }
        }
    }

    @State private var hoja: Hoja?
    /// Es un aviso: si no llega, no se enseña nada (como la web).
    @State private var costos: [Double] = []
    /// Se abre al cerrarse la hoja: dos presentaciones a la vez no caben.
    @State private var porAbrir: PlanoCotizacion?
    @StateObject private var envio = EnvioPersonal()
    @StateObject private var visor = ChatAttachmentViewer()

    var body: some View {
        let editable = Reglas.editable(cotizacion)
        let planos = Reglas.lista(cotizacion.planos)
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            if cotizacion.necesitaRefolio == true { refolio }
            if let a = TerminosCotizacionRules.avisoDeCostos(costos) { avisoDeCostos(a.titulo, a.detalle) }
            if editable || !planos.isEmpty { anexos(planos, editable: editable) }
            if editable { paqueteYTerminos }
            if let e = envio.error { ErrorEnHoja(texto: e) }
        }
        .task(id: cotizacion.updatedAt) {
            if let c = try? await CotizacionesRepository.shared.costosDeHoy(id: cotizacionId) { costos = c }
        }
        .modifier(ChatAttachmentPresenter(viewer: visor, uploading: false))
        .sheet(item: $hoja, onDismiss: {
            guard let p = porAbrir else { return }
            porAbrir = nil
            abrir(p)
        }) { h in
            switch h {
            case .agregar:
                HojaAgregarPlano(cotizacionId: cotizacionId, yaHay: planos.count, onCerrar: { hoja = nil }) { cerrar(con: Reglas.avisoSubido) }
            case .paquete:
                HojaPaquete(cotizacionId: cotizacionId, cotizacion: cotizacion, onCerrar: { hoja = nil }) { cerrar(con: Reglas.avisoPaquete) }
            case .terminos:
                HojaTerminos(cotizacionId: cotizacionId, cotizacion: cotizacion, onCerrar: { hoja = nil }) {
                    cerrar(con: TerminosCotizacionRules.avisoGuardado)
                }
            case .plano(let p):
                HojaDePlano(
                    cotizacionId: cotizacionId,
                    plano: p,
                    propios: Reglas.propios(cotizacion.planos),
                    onAbrir: {
                        porAbrir = p
                        hoja = nil
                    },
                    onCerrar: { hoja = nil },
                    onHecha: { aviso in cerrar(con: aviso) }
                )
            }
        }
    }

    private func cerrar(con aviso: String) {
        hoja = nil
        onHecho(aviso)
    }

    private func abrir(_ p: PlanoCotizacion) {
        visor.open(url: p.url ?? "", name: Reglas.nombreDeArchivo(p))
    }

    private var refolio: some View {
        NxAgrupada {
            NxFila(titulo: "Asignar folio", subtitulo: Reglas.textoRefolio(cotizacion.folio), onClick: {
                envio.enviar("No se pudo asignar el folio") {
                    try await CotizacionesRepository.shared.refoliar(id: cotizacionId)
                    onHecho(Reglas.avisoFolio)
                }
            }) {
                NuevaCotizacionMosaico(clave: CoreExtraModule.cotizaciones.rawValue, simbolo: "number")
            } trailing: { EmptyView() }
            .disabled(envio.ocupado)
            .accessibilityIdentifier("cotizacion-refoliar")
        }
    }

    private func anexos(_ planos: [PlanoCotizacion], editable: Bool) -> some View {
        NxAgrupada(titulo: "Planos y anexos") {
            ForEach(Array(planos.enumerated()), id: \.offset) { i, p in
                if i > 0 { NxAgrupadaDivisor() }
                NxFila(titulo: Reglas.titulo(p), subtitulo: Reglas.detalle(p), chevron: true, onClick: {
                    if editable && Reglas.esPropio(p) { hoja = .plano(p) } else { abrir(p) }
                }) {
                    NuevaCotizacionMosaico(clave: CoreExtraModule.cotizaciones.rawValue, simbolo: Reglas.esPdf(p) ? "doc.richtext" : "photo")
                } trailing: { EmptyView() }
            }
            if editable {
                if !planos.isEmpty { NxAgrupadaDivisor() }
                NxFila(
                    titulo: "Agregar un plano o anexo",
                    subtitulo: "Foto, imagen o PDF. Sale en el PDF de la propuesta",
                    onClick: { hoja = .agregar }
                ) {
                    NuevaCotizacionMosaico(clave: CoreExtraModule.cotizaciones.rawValue, simbolo: "plus")
                } trailing: { EmptyView() }
                .accessibilityIdentifier("cotizacion-agregar-plano")
            }
        }
    }

    private func avisoDeCostos(_ titulo: String, _ detalle: String) -> some View {
        NxAgrupada {
            NxFila(titulo: titulo, subtitulo: detalle) {
                NuevaCotizacionMosaico(clave: CoreExtraModule.cotizaciones.rawValue, simbolo: "chart.line.uptrend.xyaxis")
            } trailing: { EmptyView() }
        }
    }

    private var paqueteYTerminos: some View {
        NxAgrupada {
            if Reglas.admitePaquetes(cotizacion) {
                NxFila(
                    titulo: "Agregar un paquete",
                    subtitulo: "Partidas ya armadas, como «Cámara bala instalada»",
                    onClick: { hoja = .paquete }
                ) {
                    NuevaCotizacionMosaico(clave: CoreExtraModule.cotizaciones.rawValue, simbolo: "shippingbox")
                } trailing: { EmptyView() }
                .accessibilityIdentifier("cotizacion-agregar-paquete")
                NxAgrupadaDivisor()
            }
            NxFila(
                titulo: "Editar los términos",
                subtitulo: "Forma de pago, alcance, entrega, garantía y vigencia",
                onClick: { hoja = .terminos }
            ) {
                NuevaCotizacionMosaico(clave: CoreExtraModule.cotizaciones.rawValue, simbolo: "doc.plaintext")
            } trailing: { EmptyView() }
            .accessibilityIdentifier("cotizacion-terminos")
        }
    }
}

private struct HojaAgregarPlano: View {
    let cotizacionId: Int
    let yaHay: Int
    let onCerrar: () -> Void
    let onHecha: () -> Void

    @StateObject private var envio = EnvioPersonal()
    @State private var archivo: ComprobanteAdjunto?
    @State private var nombre = ""

    var body: some View {
        NxSheet(
            title: "Agregar un plano o anexo",
            actionLabel: "Agregar",
            actionEnabled: archivo != nil && !envio.ocupado,
            actionLoading: envio.ocupado,
            disabledReason: archivo == nil ? "Elige el archivo" : nil,
            dismissDisabled: envio.ocupado,
            onCancel: onCerrar,
            onAction: {
                guard let archivo else { return }
                envio.enviar("No se pudo subir el archivo") {
                    try await CotizacionesRepository.shared.subirPlano(
                        id: cotizacionId,
                        archivo: archivo,
                        nombre: Reglas.nombreAlSubir(nombre, archivo: archivo.nombre, yaHay: yaHay)
                    )
                    onHecha()
                }
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                CampoDeArchivo(titulo: "Archivo", pista: "Hasta 10 MB", archivo: $archivo, habilitado: !envio.ocupado, quitar: "Quitar el archivo")
                CampoDelineado(etiqueta: "Nombre en el PDF (opcional)", texto: $nombre, habilitado: !envio.ocupado, maxLargo: Reglas.maxNombre)
                if let e = envio.error { ErrorEnHoja(texto: e) }
            }
        }
    }
}

/// Un anexo propio: verlo, cambiarle el nombre, moverlo un lugar o quitarlo.
private struct HojaDePlano: View {
    let cotizacionId: Int
    let plano: PlanoCotizacion
    let propios: [PlanoCotizacion]
    let onAbrir: () -> Void
    let onCerrar: () -> Void
    let onHecha: (String) -> Void

    @StateObject private var envio = EnvioPersonal()
    @State private var nombre: String
    @State private var quitando = false

    init(
        cotizacionId: Int,
        plano: PlanoCotizacion,
        propios: [PlanoCotizacion],
        onAbrir: @escaping () -> Void,
        onCerrar: @escaping () -> Void,
        onHecha: @escaping (String) -> Void
    ) {
        self.cotizacionId = cotizacionId
        self.plano = plano
        self.propios = propios
        self.onAbrir = onAbrir
        self.onCerrar = onCerrar
        self.onHecha = onHecha
        _nombre = State(initialValue: PlanosCotizacionRules.titulo(plano))
    }

    private var url: String { plano.url ?? "" }

    var body: some View {
        let lugar = propios.firstIndex { $0.url == plano.url } ?? 0
        let sinNombre = Reglas.limpio(nombre).isEmpty
        NxSheet(
            title: "Plano o anexo",
            actionLabel: "Guardar",
            actionEnabled: !sinNombre && !envio.ocupado,
            actionLoading: envio.ocupado,
            disabledReason: sinNombre ? "Ponle nombre" : nil,
            dismissDisabled: envio.ocupado,
            onCancel: onCerrar,
            onAction: { guardar(0) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                NxSecondaryButton("Ver el archivo", systemImage: "eye", enabled: !envio.ocupado, fullWidth: true) { onAbrir() }
                CampoDelineado(etiqueta: "Nombre en el PDF", texto: $nombre, habilitado: !envio.ocupado, maxLargo: Reglas.maxNombre)
                if lugar > 0 {
                    NxSecondaryButton("Mover antes", systemImage: "arrow.up", enabled: !envio.ocupado, fullWidth: true) { guardar(-1) }
                }
                if lugar < propios.count - 1 {
                    NxSecondaryButton("Mover después", systemImage: "arrow.down", enabled: !envio.ocupado, fullWidth: true) { guardar(1) }
                }
                NxSecondaryButton("Quitar de la propuesta", systemImage: "trash", enabled: !envio.ocupado, fullWidth: true, tint: NxColors.dangerText) {
                    quitando = true
                }
                if let e = envio.error { ErrorEnHoja(texto: e) }
            }
        }
        .alert("¿Quitar este anexo?", isPresented: $quitando) {
            Button("Quitar", role: .destructive) {
                envio.enviar("No se pudo quitar el anexo") {
                    try await CotizacionesRepository.shared.quitarPlano(id: cotizacionId, url: url)
                    onHecha(Reglas.avisoQuitado)
                }
            }
            Button("Volver", role: .cancel) {}
        } message: {
            Text("Deja de salir en el PDF. Para volver a ponerlo hay que subirlo otra vez.")
        }
    }

    private func guardar(_ pasos: Int) {
        guard let lista = Reglas.ordenados(propios, url: url, nombre: nombre, pasos: pasos) else { return onCerrar() }
        envio.enviar("No se pudo guardar el anexo") {
            try await CotizacionesRepository.shared.ordenarPlanos(id: cotizacionId, planos: lista)
            onHecha(Reglas.avisoOrden)
        }
    }
}

private struct HojaPaquete: View {
    let cotizacionId: Int
    let cotizacion: CotizacionDetalle
    let onCerrar: () -> Void
    let onHecha: () -> Void

    @StateObject private var envio = EnvioPersonal()
    @State private var paquetes: [PaqueteCotizacion]?
    @State private var error: String?
    @State private var elegido: PaqueteCotizacion?
    @State private var cantidad = "1"

    var body: some View {
        let n = Reglas.cantidad(cantidad)
        NxSheet(
            title: "Agregar un paquete",
            actionLabel: "Agregar",
            actionEnabled: elegido != nil && n != nil && !envio.ocupado,
            actionLoading: envio.ocupado,
            disabledReason: elegido == nil ? "Elige un paquete" : (n == nil ? "Escribe cuántos" : nil),
            dismissDisabled: envio.ocupado,
            onCancel: onCerrar,
            onAction: {
                guard let clave = elegido?.clave, let n else { return }
                envio.enviar("No se pudo agregar el paquete") {
                    try await CotizacionesRepository.shared.agregarPaquete(id: cotizacionId, clave: clave, cantidad: n)
                    onHecha()
                }
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                if let error {
                    NxErrorBlock(message: error, onRetry: { Task { await cargar() } })
                } else if let elegido {
                    detalle(elegido)
                } else if let paquetes {
                    if paquetes.isEmpty {
                        Text("Todavía no hay paquetes armados.").font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                    } else {
                        lista(paquetes)
                    }
                } else {
                    NxSkeletonList(itemCount: 3, itemHeight: 72)
                }
                if let e = envio.error { ErrorEnHoja(texto: e) }
            }
        }
        .task { await cargar() }
    }

    private func lista(_ paquetes: [PaqueteCotizacion]) -> some View {
        NxAgrupada {
            ForEach(Array(paquetes.enumerated()), id: \.offset) { i, p in
                if i > 0 { NxAgrupadaDivisor() }
                NxFila(titulo: p.titulo ?? "", subtitulo: p.descripcion, chevron: true, onClick: { elegido = p }) {
                    EmptyView()
                } trailing: { EmptyView() }
            }
        }
    }

    @ViewBuilder
    private func detalle(_ p: PaqueteCotizacion) -> some View {
        let partidas = (p.partidas ?? []).compactMap(\.name)
        let repetido = Reglas.yaTiene((cotizacion.items ?? []).map(\.paqueteClave), p.clave)
        VStack(alignment: .leading, spacing: 4) {
            Text(p.titulo ?? "").font(NxType.titleMedium).foregroundStyle(NxColors.fg)
            Text(partidas.isEmpty ? (p.descripcion ?? "") : partidas.joined(separator: "\n"))
                .font(NxType.bodySmall).foregroundStyle(NxColors.fg2)
                .fixedSize(horizontal: false, vertical: true)
        }
        NxTextButton("Elegir otro") { elegido = nil }
        CampoDelineado(etiqueta: "Cuántos", texto: $cantidad, teclado: .numberPad, habilitado: !envio.ocupado, maxLargo: 4)
        Text(repetido
            ? "Ya está en esta cotización: sus partidas se cambian por esta cantidad y se pierden los precios que hayas ajustado."
            : "Los precios son de referencia. Ajústalos con «Editar».")
            .font(NxType.bodySmall).foregroundStyle(NxColors.muted)
            .fixedSize(horizontal: false, vertical: true)
    }

    private func cargar() async {
        error = nil
        do {
            paquetes = try await CotizacionesRepository.shared.paquetes().filter { !($0.clave ?? "").isEmpty }
        } catch {
            if Task.isCancelled || error is CancellationError { return }
            self.error = error.toUserMessage(fallback: "No se pudieron cargar los paquetes")
        }
    }
}
