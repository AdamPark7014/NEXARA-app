import SwiftUI
import PDFKit

/// La ficha de una cotización (dirección v2) — espejo de `CotizacionDetalleScreen.kt` y de la ficha de la web
/// (`DetalleCotizacion.tsx`), pensada para el pulgar.
///
/// De arriba abajo: la cabecera (cliente, folio, **el monto como protagonista**, el estado y «Vence en 2 días» si
/// urge), lo que se puede hacer con ella (marcarla como enviada; dirección la aprueba), un selector de tres vistas y
/// la vista elegida:
///  · **Etapas** (la de siempre al abrir): las etapas reales —Borrador, Enviada, Ganada, Proyecto, Facturada— con la
///    actual marcada y lo que falta para pasar a la siguiente; los datos para decidir (margen, descuento, anticipo,
///    forma de pago, entrega, vigencia) y el resto de lo que se sabe de ella, lo que se prometió (términos) y quién
///    respondió por ella.
///  · **Partidas**: en qué se va el dinero, con «cantidad × precio» debajo del concepto, el importe a la derecha y los
///    totales. El importe se calcula como en la web (cantidad × precio, menos descuento), no con `lineTotal`.
///  · **Historial**: lo último que pasó con ella, y la pantalla completa donde también se escriben notas.
///
/// El PDF se abre dentro de la app (visor de PDFKit con «Compartir»), nunca en el navegador. Si no hay nada que decidir,
/// el PDF final es el botón principal y va arriba; si hay, va al final y de contorno: UNO solo lleno por pantalla.
///
/// Un borrador listo se marca como enviada y, para dirección, una enviada se aprueba. Lo que el servidor no permitiría
/// en ese estado no se ofrece (`CotizacionesRules` y `CotizacionEtapasRules.botones`). Las reglas de la ficha viven en
/// `CotizacionEtapasRules` y las piezas en `CotizacionEtapasView`.
struct CotizacionDetalleView: View {
    let cotizacionId: Int
    /// Avisa a la lista cuando cambió el estado, para que no enseñe el de antes.
    var onCambio: () -> Void = {}

    @ObservedObject private var session = SessionStore.shared

    @State private var cotizacion: CotizacionDetalle?
    @State private var eligiendoMedio = false
    /// El medio elegido en la hoja «¿Cómo salió?» (nada elegido = acción apagada, con su motivo).
    @State private var medioElegido: CotizacionesRules.MedioEnvio?
    @State private var confirmandoAprobar = false
    @State private var actuando = false
    @State private var errorAccion: String?
    @State private var aviso: String?
    @State private var cargando = true
    @State private var error: String?
    @State private var avisoRefresco: String?
    @State private var descargandoPdf = false
    @State private var errorPdf: String?
    /// Cuál falló por última vez, para que «Reintentar» pida ESE PDF.
    @State private var ultimoPdfInterno = false
    @State private var pdfAbierto: CotizacionPdfAbierto?
    @State private var gruposCerrados: Set<String> = []
    @State private var terminosAbiertos = false
    @State private var arrancado = false
    /// La vista de la ficha: «Etapas» abre por omisión.
    @State private var vista: CotizacionEtapasRules.Vista = .etapas
    @State private var historial: FichaHistorialEstado = .cargando
    /// Sube cuando la cotización cambió, para que el historial se vuelva a pedir.
    @State private var historialVersion = 0

    /// La tinta del módulo de Cotizaciones (la misma del mosaico de «Módulos»).
    private var tinta: NxTinta {
        ModulosRules.tintaDe(CoreExtraModule.cotizaciones.rawValue)
    }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let aviso = avisoRefresco {
                    MoreAvisoDesactualizado(mensaje: aviso, onCerrar: { avisoRefresco = nil })
                }

                if cargando && cotizacion == nil {
                    FichaCotizacionEsqueleto()
                }

                // Error y vacío nunca coinciden: el error solo se pinta cuando no
                // hay detalle cargado.
                if let error, cotizacion == nil {
                    errorDeCarga(error)
                }

                if let cotizacion {
                    ficha(cotizacion)
                }

                MoreNotaDeAlcance(texto: CotizacionesRules.limite)
            }
            .padding(16)
        }
        .nxScreenBackground()
        .refreshable {
            await cargar(refresco: true)
            if vista == .historial { await cargarHistorial() }
        }
        .task {
            guard !arrancado else { return }
            arrancado = true
            await cargar(refresco: false)
        }
        // El historial se pide al abrir esa vista y otra vez si la cotización cambió; las otras dos no lo necesitan.
        .task(id: tareaDeHistorial) {
            guard vista == .historial else { return }
            await cargarHistorial()
        }
        .navigationDestination(item: $pdfAbierto) { pdf in
            PDFViewerScreen(title: pdf.titulo, data: pdf.data)
                .nxBrandNavBar(title: pdf.titulo, showsBell: false)
        }
        .avisoSnackbar($aviso)
        // Hoja única del sistema: «Cancelar» a la izquierda, la acción a la derecha (apagada hasta elegir, y
        // dice por qué) y la selección VISIBLE con paloma.
        .sheet(isPresented: $eligiendoMedio) {
            NxSheet(
                title: "¿Cómo salió?",
                actionLabel: "Marcar como enviada",
                actionEnabled: medioElegido != nil,
                disabledReason: "Elige cómo se la mandaste al cliente",
                onCancel: { eligiendoMedio = false },
                onAction: {
                    guard let medio = medioElegido else { return }
                    eligiendoMedio = false
                    marcarEnviada(medio)
                }
            ) {
                VStack(alignment: .leading, spacing: NxSpacing.m) {
                    Text("Con eso le damos seguimiento y te avisamos antes de que venza.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                    NxFormGroup {
                        NxChoiceList(
                            opciones: CotizacionesRules.MedioEnvio.allCases.map { NxOpcion(id: $0, titulo: $0.etiqueta) },
                            seleccion: medioElegido,
                            onSelect: { medioElegido = $0 }
                        )
                    }
                }
            }
        }
        .alert("¿Aprobar esta cotización?", isPresented: $confirmandoAprobar) {
            Button("Cancelar", role: .cancel) {}
            Button("Sí, aprobar") { aprobar() }
        } message: {
            Text("Queda como ganada y ya no se puede cambiar.")
        }
    }

    // MARK: Ficha

    /// Cabecera, lo que se puede hacer, el selector de vistas y la vista elegida. El PDF va arriba si es lo único que
    /// hay que hacer y al final si no.
    @ViewBuilder
    private func ficha(_ cotizacion: CotizacionDetalle) -> some View {
        let botones = CotizacionEtapasRules.botones(cotizacion, esDireccion: esDireccion)

        FichaCotizacionCabecera(cotizacion: cotizacion)

        acciones(cotizacion)

        if botones.pdfEsPrincipal {
            bloqueDePdf(pdfEsPrincipal: true)
        }

        NxSegmented(options: CotizacionEtapasRules.Vista.titulos, selectedIndex: vista.rawValue) { indice in
            guard let nueva = CotizacionEtapasRules.Vista(rawValue: indice), nueva != vista else { return }
            NxHaptics.tick()
            vista = nueva
        }

        contenido(cotizacion, botones: botones)

        if !botones.pdfEsPrincipal {
            bloqueDePdf(pdfEsPrincipal: false)
        }
    }

    @ViewBuilder
    private func contenido(
        _ cotizacion: CotizacionDetalle,
        botones: CotizacionEtapasRules.BotonesDeFlujo
    ) -> some View {
        switch vista {
        case .etapas:
            contenidoDeEtapas(cotizacion, botones: botones)
        case .partidas:
            FichaPartidasContenido(cotizacion: cotizacion, gruposCerrados: $gruposCerrados)
        case .historial:
            FichaHistorialContenido(
                cotizacionId: cotizacionId,
                folio: cotizacion.folio,
                estado: historial,
                onReintentar: { Task { await cargarHistorial() } }
            )
        }
    }

    /// Lo que falta para avanzar, la línea de etapas, los datos para decidir y el resto de la ficha. Con una acción a la
    /// vista (marcar como enviada, aprobar) el «siguiente paso» ya lo dice esa tarjeta: no se repite.
    @ViewBuilder
    private func contenidoDeEtapas(
        _ cotizacion: CotizacionDetalle,
        botones: CotizacionEtapasRules.BotonesDeFlujo
    ) -> some View {
        let hoy = CotizacionesRules.hoyEnMexico()
        let etapas = CotizacionEtapasRules.etapas(cotizacion, hoy: hoy)
        let paraDecidir = CotizacionEtapasRules.datosParaDecidir(cotizacion, hoy: hoy)
        let datos = CotizacionEtapasRules.datosDeLaCotizacion(cotizacion, hoy: hoy)

        if botones.accion == nil,
           let paso = CotizacionEtapasRules.siguientePaso(cotizacion, esDireccion: esDireccion, hoy: hoy) {
            FichaSiguientePaso(paso: paso)
        }

        if !etapas.isEmpty {
            FichaLineaDeEtapas(etapas: etapas, tinta: tinta)
        }

        if !paraDecidir.isEmpty {
            FichaGrupoDeDatos(titulo: "Para decidir", datos: paraDecidir)
        }

        if !datos.isEmpty {
            FichaGrupoDeDatos(titulo: "La cotización", datos: datos)
        }

        verElProyecto(cotizacion)

        terminos(cotizacion)

        ParticipantesDeCotizacion(cotizacion: cotizacion)
    }

    /// De la etapa «Proyecto» a su pantalla, solo si el rol abre Proyectos (si no, la API contestaría 403).
    @ViewBuilder
    private func verElProyecto(_ cotizacion: CotizacionDetalle) -> some View {
        if let proyecto = cotizacion.hilo?.proyecto,
           let id = proyecto.id,
           CoreNavigation.canOpenExtra(session.currentUser, .proyectos) {
            NavigationLink {
                ProyectoDetalleView(proyectoId: id)
                    .nxBrandNavBar(title: "Proyecto")
            } label: {
                NxAgrupada {
                    NxFila(
                        titulo: "Ver el proyecto",
                        subtitulo: CotizacionEtapasRules.limpio(proyecto.title),
                        chevron: true
                    )
                }
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("cotizacion-ver-proyecto")
        }
    }

    private func bloqueDePdf(pdfEsPrincipal: Bool) -> some View {
        BotonesDePdf(
            descargando: descargandoPdf,
            error: errorPdf,
            pdfEsPrincipal: pdfEsPrincipal,
            onAbrir: { Task { await bajarPdf(interno: false) } },
            onAbrirInterno: { Task { await bajarPdf(interno: true) } },
            onReintentar: {
                errorPdf = nil
                let interno = ultimoPdfInterno
                Task { await bajarPdf(interno: interno) }
            }
        )
    }

    /// La primera carga falló: error con «Reintentar» o, si es por falta de señal, «Sin conexión».
    @ViewBuilder
    private func errorDeCarga(_ mensaje: String) -> some View {
        if NxEstadoDeRed.esSinConexion(mensaje) {
            NxErrorState(
                title: "Sin conexión",
                message: mensaje,
                systemImage: "wifi.slash",
                retry: { Task { await cargar(refresco: false) } }
            )
        } else {
            NxErrorState(message: mensaje, retry: { Task { await cargar(refresco: false) } })
        }
    }

    // MARK: Acciones

    private var esDireccion: Bool {
        CoreOrg.esDireccion(email: session.currentUser?.email, roleKey: session.currentUser?.roleKey)
    }

    private func hayAccion(_ cotizacion: CotizacionDetalle) -> Bool {
        CotizacionEtapasRules.botones(cotizacion, esDireccion: esDireccion).accion != nil
    }

    /// Lo que se puede hacer con ella en este estado. Lo demás no se ofrece.
    @ViewBuilder
    private func acciones(_ cotizacion: CotizacionDetalle) -> some View {
        if hayAccion(cotizacion) {
            MoreTarjeta {
                if CotizacionesRules.puedeMarcarEnviada(cotizacion) {
                    Text("¿Ya la enviaste?")
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .accessibilityAddTraits(.isHeader)
                    if let faltas = CotizacionesRules.textoFaltas(cotizacion) {
                        Text(faltas)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    } else {
                        Text("Dinos cómo salió: con eso le damos seguimiento y te avisamos antes de que venza.")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                        NxPrimaryButton(actuando ? "Enviando…" : "Marcar como enviada", loading: actuando) {
                            errorAccion = nil
                            medioElegido = nil
                            eligiendoMedio = true
                        }
                    }
                } else {
                    Text("Ya salió: ¿la apruebas?")
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .accessibilityAddTraits(.isHeader)
                    NxPrimaryButton(actuando ? "Enviando…" : "Aprobar", loading: actuando) {
                        errorAccion = nil
                        confirmandoAprobar = true
                    }
                }
                if let errorAccion {
                    Text(errorAccion)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    private func marcarEnviada(_ medio: CotizacionesRules.MedioEnvio) {
        ejecutar(hecho: "Cotización marcada como enviada.", fallo: "No se pudo marcar como enviada") {
            try await CotizacionesRepository.shared.marcarEnviada(id: cotizacionId, medio: medio)
        }
    }

    private func aprobar() {
        ejecutar(hecho: "Cotización aprobada.", fallo: "No se pudo aprobar la cotización") {
            try await CotizacionesRepository.shared.aprobar(id: cotizacionId)
        }
    }

    /// Nada es optimista: el estado cambia cuando el servidor confirma y se relee.
    private func ejecutar(hecho: String, fallo: String, bloque: @escaping () async throws -> Void) {
        guard !actuando else { return }
        actuando = true
        errorAccion = nil
        Task { @MainActor in
            do {
                try await bloque()
                await cargar(refresco: true)
                actuando = false
                // Háptico de éxito al marcar como enviada o aprobar (dirección v2).
                NxHaptics.exito()
                aviso = hecho
                // El historial ya tiene un movimiento más: se vuelve a pedir si está a la vista.
                historialVersion += 1
                onCambio()
            } catch {
                actuando = false
                NxHaptics.rechazo()
                errorAccion = error.toUserMessage(fallback: fallo)
            }
        }
    }

    // MARK: Términos

    /// Términos y condiciones: cerrados, porque es texto largo que no se lee de pie.
    @ViewBuilder
    private func terminos(_ cotizacion: CotizacionDetalle) -> some View {
        let partes = (cotizacion.terminos?.partes ?? []).filter {
            !($0.texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        }
        if !partes.isEmpty {
            MoreTarjeta {
                Button {
                    terminosAbiertos.toggle()
                } label: {
                    HStack(alignment: .center, spacing: 8) {
                        VStack(alignment: .leading, spacing: 0) {
                            Text(Self.limpio(cotizacion.terminos?.titulo) ?? "Términos y condiciones")
                                .font(NxType.titleSmall)
                                .foregroundStyle(NxColors.fg)
                            Text("Lo que se le prometió al cliente · \(partes.count)")
                                .font(NxType.labelSmall)
                                .foregroundStyle(NxColors.muted)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        Image(systemName: terminosAbiertos ? "chevron.up" : "chevron.down")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(NxColors.muted)
                            .frame(width: 20, height: 20)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(terminosAbiertos ? "Cerrar los términos" : "Abrir los términos")

                if terminosAbiertos {
                    ForEach(Array(partes.enumerated()), id: \.offset) { _, parte in
                        VStack(alignment: .leading, spacing: 2) {
                            Text(Self.limpio(parte.titulo) ?? "Condición")
                                .font(.system(size: 12, weight: .semibold))
                                .foregroundStyle(NxColors.fg)
                            Text(parte.texto ?? "")
                                .font(NxType.bodySmall)
                                .foregroundStyle(NxColors.muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .padding(.bottom, 2)
                    }
                }
            }
        }
    }

    // MARK: Datos

    @MainActor
    private func cargar(refresco: Bool) async {
        if refresco {
            avisoRefresco = nil
        } else {
            cargando = true
            error = nil
            avisoRefresco = nil
        }
        do {
            let detalle = try await CotizacionesRepository.shared.detalle(id: cotizacionId)
            cotizacion = detalle
            cargando = false
            error = nil
            avisoRefresco = nil
        } catch {
            cargando = false
            if Task.isCancelled || error is CancellationError || (error as? URLError)?.code == .cancelled {
                if cotizacion == nil { arrancado = false }
                return
            }
            let mensaje = error.toUserMessage(fallback: "No se pudo abrir la cotización")
            if cotizacion != nil {
                avisoRefresco = mensaje
            } else {
                self.error = mensaje
            }
        }
    }

    /// Cambia cuando se abre otra vista o cuando la cotización cambió: `.task(id:)` vuelve a correr.
    private var tareaDeHistorial: String {
        "\(vista.rawValue)-\(historialVersion)"
    }

    private var historialYaListo: Bool {
        if case .listo = historial { return true }
        return false
    }

    /// El historial de la ficha: los últimos movimientos (`expediente/Cotizacion/:id`, el mismo de la web). Si ya había
    /// uno a la vista y la actualización falla, se queda el que se veía; si no, el error dice por qué y deja reintentar.
    @MainActor
    private func cargarHistorial() async {
        if !historialYaListo { historial = .cargando }
        do {
            let nuevo = try await ExpedienteRepository.shared.historial(
                tipo: "Cotizacion",
                registroId: cotizacionId,
                limite: 30
            )
            if Task.isCancelled { return }
            historial = .listo(nuevo)
        } catch {
            // La vista se cambió o se cerró a la mitad: no es un fallo, no se dice nada.
            if Task.isCancelled || error is CancellationError || (error as? URLError)?.code == .cancelled { return }
            if historialYaListo { return }
            historial = .fallo(HistorialReglas.fallo(de: error))
        }
    }

    /// Descarga el PDF con la sesión y lo abre en el visor de la app.
    ///
    /// Un fallo aquí no toca el detalle que está en pantalla: se avisa aparte,
    /// porque no poder bajar el PDF no invalida lo que se está leyendo.
    @MainActor
    private func bajarPdf(interno: Bool) async {
        guard !descargandoPdf else { return }
        descargandoPdf = true
        errorPdf = nil
        ultimoPdfInterno = interno
        let fallo = interno ? "No se pudo abrir el PDF interno" : "No se pudo abrir el PDF de la cotización"
        do {
            let bytes: Data
            if interno {
                bytes = try await CotizacionesRepository.shared.pdfInterno(id: cotizacionId)
            } else {
                bytes = try await CotizacionesRepository.shared.pdf(id: cotizacionId)
            }
            descargandoPdf = false
            // Lo que llegó tiene que ser un PDF de verdad: un visor en blanco no avisa de nada.
            guard !bytes.isEmpty, PDFDocument(data: bytes) != nil else {
                errorPdf = "\(fallo): el archivo que mandó el servidor no es un PDF."
                return
            }
            let nombre = CotizacionesRules.nombreArchivoPdf(id: cotizacionId, folio: cotizacion?.folio, interno: interno)
            let titulo = nombre.hasSuffix(".pdf") ? String(nombre.dropLast(4)) : nombre
            pdfAbierto = CotizacionPdfAbierto(titulo: titulo, data: bytes)
        } catch {
            descargandoPdf = false
            if Task.isCancelled || error is CancellationError || (error as? URLError)?.code == .cancelled { return }
            errorPdf = error.toUserMessage(fallback: fallo)
        }
    }

    fileprivate static func limpio(_ valor: String?) -> String? {
        guard let texto = valor?.trimmingCharacters(in: .whitespacesAndNewlines), !texto.isEmpty else { return nil }
        return texto
    }
}

/// Un PDF ya descargado, listo para el visor. Se compara por `id`: comparar los
/// bytes del documento en cada redibujo no tiene sentido.
struct CotizacionPdfAbierto: Identifiable, Hashable {
    let id = UUID()
    let titulo: String
    let data: Data

    static func == (a: CotizacionPdfAbierto, b: CotizacionPdfAbierto) -> Bool { a.id == b.id }
    func hash(into hasher: inout Hasher) { hasher.combine(id) }
}

// MARK: - PDF

/// El PDF de la propuesta. Mientras baja, los botones se bloquean y lo dicen; si falla,
/// el aviso va aparte y no toca el detalle. Si hay algo que decidir, el botón principal
/// es ese y el PDF se queda de contorno: UNO solo lleno por pantalla.
private struct BotonesDePdf: View {
    let descargando: Bool
    let error: String?
    let pdfEsPrincipal: Bool
    let onAbrir: () -> Void
    let onAbrirInterno: () -> Void
    let onReintentar: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if pdfEsPrincipal {
                NxPrimaryButton(
                    descargando ? "Bajando el PDF…" : "PDF final",
                    systemImage: descargando ? nil : "doc.richtext",
                    loading: descargando,
                    action: onAbrir
                )
            } else {
                NxSecondaryButton(
                    descargando ? "Bajando el PDF…" : "PDF final",
                    systemImage: descargando ? nil : "doc.richtext",
                    loading: descargando,
                    fullWidth: true,
                    action: onAbrir
                )
            }

            NxSecondaryButton("PDF interno (costo y margen)", enabled: !descargando, fullWidth: true, action: onAbrirInterno)

            if let error {
                NxErrorBlock(message: error, onRetry: onReintentar)
            }
        }
    }
}

// MARK: - Quién intervino

/// Quién respondió por esta cotización. El folio lleva las siglas de quienes
/// intervinieron, y esta lista es la que lo explica.
private struct ParticipantesDeCotizacion: View {
    let cotizacion: CotizacionDetalle

    var body: some View {
        let participantes = (cotizacion.participantes ?? []).filter {
            CotizacionDetalleView.limpio($0.nombre) != nil
        }
        if !participantes.isEmpty {
            MoreTarjeta {
                Text("Quién intervino")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .accessibilityAddTraits(.isHeader)
                ForEach(Array(participantes.enumerated()), id: \.offset) { _, persona in
                    HStack(alignment: .center, spacing: 8) {
                        VStack(alignment: .leading, spacing: 0) {
                            Text(persona.nombre ?? "")
                                .font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(NxColors.fg)
                            if let pie = pie(persona) {
                                Text(pie)
                                    .font(NxType.labelSmall)
                                    .foregroundStyle(NxColors.muted)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        NxStatusChip(
                            text: CotizacionDetalleView.limpio(persona.rolEtiqueta) ?? (persona.rol ?? ""),
                            tone: .neutral
                        )
                    }
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }

    private func pie(_ persona: CotizacionParticipante) -> String? {
        let partes = [
            CotizacionDetalleView.limpio(persona.puesto).map { AprobacionesRules.oracion($0) },
            CotizacionesRules.fechaCorta(persona.at),
        ]
            .compactMap { $0 }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }
}
