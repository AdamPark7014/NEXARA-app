import SwiftUI
import PDFKit

/// La ficha de una cotización (dirección v2) — espejo de `CotizacionDetalleScreen.kt` y de la ficha de la web
/// (`DetalleCotizacion.tsx`), pensada para el pulgar.
///
/// De arriba abajo: la cabecera (cliente, folio, **el monto como protagonista**, el estado y «Vence en 2 días» si
/// urge), lo que se puede hacer con ella (marcarla como enviada; dirección dice «La ganamos» o «La perdimos»), un
/// selector de tres vistas y la vista elegida:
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
/// Un borrador listo se marca como enviada y, para dirección, una enviada se cierra: «La ganamos» (con cómo aceptó el
/// cliente; crea su proyecto, como la web) o «La perdimos» (con el motivo). «Aprobar» es del módulo Aprobaciones y aquí
/// no existe. Lo que el servidor no permitiría en ese estado no se ofrece (`CotizacionesRules` y
/// `CotizacionEtapasRules.botones`). Las reglas de la ficha viven en `CotizacionEtapasRules` y las piezas en
/// `CotizacionEtapasView`.
struct CotizacionDetalleView: View {
    let cotizacionId: Int
    /// Avisa a la lista cuando cambió el estado, para que no enseñe el de antes.
    var onCambio: () -> Void = {}

    @ObservedObject private var session = SessionStore.shared
    @Environment(\.dynamicTypeSize) private var tamanoDeLetra
    @Environment(\.horizontalSizeClass) private var clase

    @State private var cotizacion: CotizacionDetalle?
    /// La hoja abierta (SwiftUI presenta bien una sola por pantalla).
    @State private var hoja: HojaDeCotizacion?
    /// El medio elegido en la hoja «¿Cómo salió?» (nada elegido = acción apagada, con su motivo).
    @State private var medioElegido: CotizacionesRules.MedioEnvio?
    /// Reestructura 8.2: para qué es (proyecto, cliente de servicio o cliente final), elegido en «¿Cómo salió?».
    @State private var destinoEnvio: DestinoGasto?
    @State private var ligaEnvio: OpcionDestino?
    @State private var sinForaneoEnvio = false
    @State private var opcionesEnvio: OpcionesDestino?
    /// Cómo aceptó el cliente, en la hoja «La ganamos».
    @State private var medioAceptado: CotizacionesRules.MedioAceptacion?
    /// Por qué se perdió, en la hoja «La perdimos».
    @State private var motivoElegido: String?
    /// «Pasar a un compañero»: a quién puede ir (`nil` = todavía no se leyó), a quién se elige y la nota.
    @State private var companeros: [CotizacionCompanero]?
    @State private var errorCompaneros: String?
    @State private var companeroElegido: Int?
    @State private var notaTraspaso = ""
    /// «Pedirle apoyo a alguien»: a quién se le puede dejar una actividad, a quién se elige y qué se necesita.
    @State private var asignables: [AsistentePersona]?
    @State private var errorAsignables: String?
    @State private var apoyoElegido: Int?
    @State private var notaApoyo = ""
    /// «Descartar»: el motivo escrito (la API pide al menos 5 letras).
    @State private var motivoDescarte = ""
    @State private var confirmandoRetomar = false
    @State private var confirmandoProyecto = false
    /// «Editar» abre la pantalla de «Nueva cotización» con lo guardado.
    @State private var editando = false
    /// «Enviar por correo»: para, copias y mensaje.
    @State private var correoPara = ""
    @State private var correoCopias = ""
    @State private var correoMensaje = ""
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
            }
            .padding(16)
        }
        .nxScreenBackground()
        // El total y la acción principal, FIJOS abajo (Ola 2, 19-12-2026): ya no hay que bajar para encontrar el botón
        // ni subir para ver cuánto es.
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if let cotizacion {
                dock(cotizacion)
            }
        }
        .nxRecargable {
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
        .toolbar { menuDePdf }
        .avisoSnackbar($aviso)
        // Hoja única del sistema: «Cancelar» a la izquierda, la acción a la derecha (apagada hasta elegir, y
        // dice por qué) y la selección VISIBLE con paloma.
        .sheet(item: $hoja) { abierta in
            contenidoDeHoja(abierta)
        }
        .alert("¿Retomar como borrador?", isPresented: $confirmandoRetomar) {
            Button("Cancelar", role: .cancel) {}
            Button("Retomar") { retomar() }
        } message: {
            Text("La versión que vio el cliente queda guardada y la cotización vuelve a ser borrador, para editarla y volver a mandarla.")
        }
        .alert("¿Crear el proyecto?", isPresented: $confirmandoProyecto) {
            Button("Cancelar", role: .cancel) {}
            Button("Crear proyecto") { crearProyecto() }
        } message: {
            Text("Se crea con las partidas como alcance, y de él sale la factura.")
        }
        .fullScreenCover(isPresented: $editando) {
            NuevaCotizacionView(
                editarId: cotizacionId,
                onCreada: { _ in
                    editando = false
                    aviso = "Cambios guardados."
                    historialVersion += 1
                    onCambio()
                    Task { await cargar(refresco: true) }
                },
                onSalir: { editando = false }
            )
        }
    }

    // MARK: Hojas

    @ViewBuilder
    private func contenidoDeHoja(_ abierta: HojaDeCotizacion) -> some View {
        switch abierta {
        case .comoSalio:
            hojaComoSalio
        case .correo:
            hojaCorreo
        case .comoAcepto:
            hojaComoAcepto
        case .porQueSePerdio:
            hojaPorQueSePerdio
        case .pasarACompanero:
            hojaPasarACompanero
        case .pedirApoyo:
            hojaPedirApoyo
        case .descartar:
            hojaDescartar
        }
    }

    /// 8.2: con la regla prendida y sin destino, «¿Cómo salió?» también pide para qué es.
    private var pideDestino: Bool { cotizacion?.faltaDestino == true }

    private var faltaEnvio: String? {
        if medioElegido == nil { return "Elige cómo se la mandaste al cliente" }
        if pideDestino { return DestinoGastoRules.faltaCotizacion(destinoEnvio, ligaId: ligaEnvio?.id) }
        return nil
    }

    /// Una lista que no llegó se vuelve a pedir; las que ya están no.
    @MainActor
    private func leerOpcionesEnvio() async {
        if let opcionesEnvio, opcionesEnvio.noCargaron.isEmpty { return }
        opcionesEnvio = await CotizacionesRepository.shared.opcionesDestino()
    }

    private var hojaComoSalio: some View {
        NxSheet(
            title: "¿Cómo salió?",
            actionLabel: "Marcar como enviada",
            actionEnabled: faltaEnvio == nil,
            disabledReason: faltaEnvio,
            onCancel: { hoja = nil },
            onAction: {
                guard let medio = medioElegido else { return }
                let destino = pideDestino ? destinoEnvio : nil
                let liga = ligaEnvio?.id
                hoja = nil
                marcarEnviada(medio, destino: destino, ligaId: liga)
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                if pideDestino {
                    SeccionDestinoGasto(
                        destino: $destinoEnvio,
                        eleccion: $ligaEnvio,
                        foraneo: $sinForaneoEnvio,
                        opciones: opcionesEnvio,
                        habilitado: true,
                        conForaneo: false,
                        titulo: "¿Para qué es?",
                        operativoConClienteFinal: true,
                        clientePropio: [cotizacion?.clientCompany, cotizacion?.clientName].compactMap { $0 }
                    ) { Task { await leerOpcionesEnvio() } }
                    .task { await leerOpcionesEnvio() }
                }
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

    /// «Enviar por correo», como en la web: el PDF va adjunto y el cliente recibe el enlace para firmarla o rechazarla.
    private var hojaCorreo: some View {
        let falta = EditarCotizacionRules.problemaDeCorreo(para: correoPara, copias: correoCopias)
            ?? (pideDestino ? DestinoGastoRules.faltaCotizacion(destinoEnvio, ligaId: ligaEnvio?.id) : nil)
        return NxSheet(
            title: "Enviar por correo",
            actionLabel: "Enviar",
            actionEnabled: falta == nil,
            disabledReason: falta,
            size: .alta,
            onCancel: { hoja = nil },
            onAction: {
                let destino = pideDestino ? destinoEnvio : nil
                let liga = ligaEnvio?.id
                hoja = nil
                enviarPorCorreo(destino: destino, ligaId: liga)
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                if pideDestino {
                    SeccionDestinoGasto(
                        destino: $destinoEnvio,
                        eleccion: $ligaEnvio,
                        foraneo: $sinForaneoEnvio,
                        opciones: opcionesEnvio,
                        habilitado: true,
                        conForaneo: false,
                        titulo: "¿Para qué es?",
                        operativoConClienteFinal: true,
                        clientePropio: [cotizacion?.clientCompany, cotizacion?.clientName].compactMap { $0 }
                    ) { Task { await leerOpcionesEnvio() } }
                    .task { await leerOpcionesEnvio() }
                }
                CampoDelineado(etiqueta: "Para", texto: $correoPara, teclado: .emailAddress, maxLargo: 200)
                CampoDelineado(etiqueta: "Con copia (opcional)", texto: $correoCopias, ayuda: "Separa varios correos con coma.", teclado: .emailAddress, maxLargo: 1_000)
                CampoDelineado(etiqueta: "Mensaje", texto: $correoMensaje, multilinea: true, minLineas: 5, maxLargo: 4_000)
                Text("Va el PDF y un enlace para firmarla o rechazarla. Al enviarla queda bloqueada; si la cambias después, sale como una revisión nueva.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func abrirCorreo(_ cotizacion: CotizacionDetalle) {
        errorAccion = nil
        destinoEnvio = DestinoGastoRules.sugerido(segmento: cotizacion.segmento, seccion: cotizacion.seccion)
        ligaEnvio = nil
        // Tras un envío fallido se conserva lo escrito; si no, se propone el del cliente.
        if correoPara.isEmpty { correoPara = cotizacion.clientEmail ?? cotizacion.sentToEmail ?? "" }
        if correoMensaje.isEmpty { correoMensaje = EditarCotizacionRules.mensajeInicial(cotizacion) }
        hoja = .correo
    }

    private func enviarPorCorreo(destino: DestinoGasto?, ligaId: Int?) {
        let id = cotizacionId
        let cuerpo = EditarCotizacionRules.cuerpoCorreo(para: correoPara, copias: correoCopias, mensaje: correoMensaje)
        ejecutar(hecho: EditarCotizacionRules.avisoCorreo, fallo: "No se pudo enviar el correo") {
            if let destino, let ligaId {
                try await CotizacionesRepository.shared.mandar(id: id, destino: destino, ligaId: ligaId)
            }
            try await CotizacionesRepository.shared.enviarPorCorreo(id: id, cuerpo: cuerpo)
            return nil
        }
    }

    /// «La ganamos»: como la web, dice cómo aceptó el cliente y deja el proyecto creado. Confirmar es la acción de la
    /// barra (apagada hasta elegir, y dice por qué).
    private var hojaComoAcepto: some View {
        NxSheet(
            title: "La ganamos",
            actionLabel: "Confirmar",
            actionEnabled: medioAceptado != nil,
            disabledReason: "Elige cómo aceptó el cliente",
            onCancel: { hoja = nil },
            onAction: {
                guard let medio = medioAceptado else { return }
                hoja = nil
                ganar(medio)
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text("Queda ganada y se crea su proyecto con las partidas como alcance. Una cotización ganada ya no se cambia.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                NxFormGroup(header: "¿Cómo aceptó el cliente?") {
                    NxChoiceList(
                        opciones: CotizacionesRules.MedioAceptacion.allCases.map { NxOpcion(id: $0, titulo: $0.etiqueta) },
                        seleccion: medioAceptado,
                        onSelect: { medioAceptado = $0 }
                    )
                }
            }
        }
    }

    /// «La perdimos»: el motivo de un toque. Saber por qué se pierde es lo que ayuda a la siguiente.
    private var hojaPorQueSePerdio: some View {
        NxSheet(
            title: "La perdimos",
            actionLabel: "Marcar como perdida",
            actionEnabled: motivoElegido != nil,
            disabledReason: "Elige por qué se perdió",
            onCancel: { hoja = nil },
            onAction: {
                guard let motivo = motivoElegido else { return }
                hoja = nil
                perder(motivo)
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text("Queda como perdida, con su motivo. Se puede retomar después con una versión nueva.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                NxFormGroup(header: "¿Por qué?") {
                    NxChoiceList(
                        opciones: CotizacionesRules.motivosDePerdida.map { NxOpcion(id: $0, titulo: $0) },
                        seleccion: motivoElegido,
                        onSelect: { motivoElegido = $0 }
                    )
                }
            }
        }
    }

    /// «Pasar a un compañero»: la cotización sigue siendo de quien la hizo, solo le toca a otra persona. Elegir a quién es
    /// lo único obligatorio; la nota va en el aviso que le llega.
    private var hojaPasarACompanero: some View {
        let lista = companeros ?? []
        let falta = CotizacionAccionesRules.faltaParaPasar(elegido: companeroElegido, hayCompaneros: !lista.isEmpty)
        return NxSheet(
            title: "Pasar a un compañero",
            actionLabel: actuando ? "Pasando…" : "Pasar",
            actionEnabled: falta == nil && !actuando,
            actionLoading: actuando,
            disabledReason: companeros == nil ? "Cargando a quién se la puedes pasar…" : falta,
            size: .alta,
            dismissDisabled: actuando,
            onCancel: { hoja = nil },
            onAction: {
                guard let destino = companeroElegido else { return }
                hoja = nil
                pasar(a: destino)
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text("Solo salen quienes pueden cotizar. La cotización sigue siendo de quien la hizo: el folio no cambia.")
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                if companeros == nil && errorCompaneros == nil {
                    ProgressView()
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, NxSpacing.m)
                } else if let errorCompaneros {
                    Text(errorCompaneros).nxSeVe(errorCompaneros)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                } else if lista.isEmpty {
                    Text("No hay nadie más que pueda cotizar ahora mismo.")
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                } else {
                    NxFormGroup(header: "¿A quién?") {
                        NxChoiceList(
                            opciones: lista.map { NxOpcion(id: $0.id, titulo: CotizacionAccionesRules.lineaDeCompanero($0)) },
                            seleccion: companeroElegido,
                            habilitado: !actuando,
                            onSelect: { elegido in
                                NxHaptics.tick()
                                companeroElegido = elegido
                            }
                        )
                    }
                }
                CampoDelineado(
                    etiqueta: "Nota (opcional)",
                    texto: $notaTraspaso,
                    ayuda: "Va en el aviso que le llega. Por ejemplo: falta el precio del NVR.",
                    multilinea: true,
                    minLineas: 2,
                    habilitado: !actuando,
                    maxLargo: CotizacionAccionesRules.notaMaxima
                )
            }
        }
    }

    /// «Pedirle apoyo solo en esta cotización»: para quien no tiene Cotizaciones. Le llega como actividad. Si el servidor
    /// dice que no, la hoja se queda abierta con lo escrito.
    private var hojaPedirApoyo: some View {
        NxSheet(
            title: "Pedir apoyo",
            actionLabel: "Pedir apoyo",
            actionEnabled: apoyoElegido != nil && !actuando,
            actionLoading: actuando,
            disabledReason: asignables == nil ? "Cargando a tu gente…" : "Elige a alguien",
            size: .alta,
            dismissDisabled: actuando,
            onCancel: { hoja = nil; errorAccion = nil },
            onAction: {
                guard let persona = apoyoElegido else { return }
                pedirApoyo(a: persona)
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text("Le llega como actividad. Trabaja partidas y precios de esta cotización, sin ver costo ni margen, hasta que la termine.")
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                if let errorAccion {
                    Text(errorAccion).nxSeVe(errorAccion)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
                CampoDelineado(
                    etiqueta: "Qué necesitas",
                    texto: $notaApoyo,
                    multilinea: true,
                    minLineas: 2,
                    habilitado: !actuando,
                    maxLargo: CotizacionAccionesRules.notaDeApoyoMaxima
                )
                if let errorAsignables {
                    NxErrorBlock(message: errorAsignables, onRetry: { Task { await cargarAsignables() } })
                } else if let lista = asignables {
                    if lista.isEmpty {
                        Text("No hay nadie a quien le puedas asignar.")
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.muted)
                    } else {
                        NxFormGroup(header: "A quién") {
                            NxChoiceList(
                                opciones: lista.map { NxOpcion(id: $0.id, titulo: $0.nombre) },
                                seleccion: apoyoElegido,
                                habilitado: !actuando,
                                onSelect: { elegido in
                                    NxHaptics.tick()
                                    apoyoElegido = elegido
                                }
                            )
                        }
                    }
                } else {
                    ProgressView()
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, NxSpacing.m)
                }
            }
        }
    }

    @MainActor
    private func cargarAsignables() async {
        errorAsignables = nil
        do {
            asignables = try await AsistenteIaRepository.shared.personas()
        } catch {
            asignables = nil
            errorAsignables = error.toUserMessage(fallback: "No se pudo traer a tu gente")
        }
    }

    /// «Descartar»: un borrador que no va a salir. El motivo queda en el historial y le llega a su cadena de mando.
    private var hojaDescartar: some View {
        let falta = CotizacionAccionesRules.faltaParaDescartar(motivo: motivoDescarte)
        return NxSheet(
            title: "Descartar la cotización",
            actionLabel: actuando ? "Descartando…" : "Descartar",
            actionEnabled: falta == nil && !actuando,
            actionLoading: actuando,
            disabledReason: falta,
            dismissDisabled: actuando,
            onCancel: { hoja = nil },
            onAction: {
                hoja = nil
                descartar()
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text("Queda descartada y ya no sale al cliente. Se puede retomar después como borrador.")
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                CampoDelineado(
                    etiqueta: "Motivo",
                    texto: $motivoDescarte,
                    ayuda: "Queda en el historial y le llega a su cadena de mando. Por ejemplo: el cliente eligió otro proveedor.",
                    multilinea: true,
                    minLineas: 2,
                    habilitado: !actuando,
                    maxLargo: 300
                )
            }
        }
    }

    // MARK: Ficha

    /// Cabecera, lo que se puede hacer, el selector de vistas y la vista elegida. El PDF va arriba si es lo único que
    /// hay que hacer y al final si no.
    @ViewBuilder
    private func ficha(_ cotizacion: CotizacionDetalle) -> some View {
        let botones = CotizacionEtapasRules.botones(cotizacion)

        FichaCotizacionCabecera(cotizacion: cotizacion, conMonto: false)

        if let errorPdf {
            // El PDF se pidió (desde el dock o desde el menú de la barra) y falló: el aviso con «Reintentar» queda a la vista.
            NxErrorBlock(message: errorPdf, onRetry: {
                self.errorPdf = nil
                let interno = ultimoPdfInterno
                Task { await bajarPdf(interno: interno) }
            }, solo: false)
        }

        // Secciones de la ficha con pestañas subrayadas, igual que el detalle de una actividad (revisión estricta
        // 07-12: el segmentado queda solo para cambiar de periodo o de vista de una lista).
        NxUnderlineTabs(
            tabs: CotizacionEtapasRules.Vista.allCases.map { NxUnderlineTab(id: $0, title: $0.titulo) },
            selection: Binding(
                get: { vista },
                set: { nueva in
                    guard nueva != vista else { return }
                    NxHaptics.tick()
                    vista = nueva
                }
            )
        )

        contenido(cotizacion, botones: botones)
    }

    /// Capataz 13-12: los dos PDF ya no van como dos botones grandes al pie; están en el menú «PDF» de la barra.
    /// Si no hay nada que decidir, el PDF final sigue siendo el botón principal de arriba.
    @ToolbarContentBuilder
    private var menuDePdf: some ToolbarContent {
        ToolbarItem(placement: .topBarTrailing) {
            if cotizacion != nil {
                Menu {
                    Button { Task { await bajarPdf(interno: false) } } label: {
                        Label("PDF final", systemImage: "doc.richtext")
                    }
                    if cotizacion?.margenReservado != true {
                        Button { Task { await bajarPdf(interno: true) } } label: {
                            Label("PDF interno (costo y margen)", systemImage: "lock.doc")
                        }
                    }
                } label: {
                    if descargandoPdf {
                        ProgressView()
                    } else {
                        Text("PDF")
                            .font(NxFont.fijo(size: 17, weight: .semibold))
                            .foregroundStyle(NxColors.brandText)
                    }
                }
                .disabled(descargandoPdf)
                .accessibilityLabel("PDF de la cotización")
                .accessibilityIdentifier("cotizacion-menu-pdf")
            }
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
           let paso = CotizacionEtapasRules.siguientePaso(cotizacion, hoy: hoy) {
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

        // Hablar con el cliente sin salir de la ficha: solo lo que su teléfono, correo o dirección permiten.
        if ContactoRules.hayAcciones(ContactoDatos(cotizacion: cotizacion)) {
            ContactoBarra(datos: ContactoDatos(cotizacion: cotizacion), titulo: "Contactar al cliente")
        }

        verElProyecto(cotizacion)
        verClienteYFactura(cotizacion)

        terminos(cotizacion)

        ParticipantesDeCotizacion(cotizacion: cotizacion)

        PlanosYPaquetes(cotizacionId: cotizacionId, cotizacion: cotizacion) { hecho in
            aviso = hecho
            historialVersion += 1
            onCambio()
            Task { await cargar(refresco: true) }
        }

        seccion(cotizacion)

        otrasAcciones(cotizacion)

        PlantillaYVersiones(cotizacionId: cotizacionId, cambio: cotizacion.updatedAt) { aviso = $0 }
    }

    /// De qué sección es, y cambiarla ahí mismo. La que ya vive en un proyecto es de Proyectos y solo se lee. Una API vieja no la manda.
    @ViewBuilder
    private func seccion(_ cotizacion: CotizacionDetalle) -> some View {
        if let valor = cotizacion.seccion {
            let area = CotizacionesRules.Area.de(valor)
            if cotizacion.hilo?.proyecto != nil {
                NxAgrupada { NxFila(titulo: "Sección", subtitulo: area.etiqueta, chevron: false) }
            } else {
                Menu {
                    ForEach(CotizacionesRules.Area.elegibles) { a in
                        Button {
                            if a != area { cambiarSeccion(a) }
                        } label: {
                            if a == area { Label(a.etiqueta, systemImage: "checkmark") } else { Text(a.etiqueta) }
                        }
                    }
                } label: {
                    NxAgrupada { NxFila(titulo: "Sección", subtitulo: area.etiqueta, chevron: true) }
                }
                .buttonStyle(.plain)
                .disabled(actuando)
                .accessibilityIdentifier("cotizacion-seccion")
            }
        }
    }

    private func cambiarSeccion(_ area: CotizacionesRules.Area) {
        ejecutar(hecho: CotizacionesRules.avisoDeArea(area), fallo: "No se pudo cambiar la sección") {
            try await CotizacionesRepository.shared.cambiarArea(id: cotizacionId, area: area)
            return nil
        }
    }

    /// Lo que la web ofrece en el seguimiento y el teléfono no tenía: pasarla a un compañero, marcarla como revisada,
    /// retomarla o descartarla. Una lista agrupada al pie de «Etapas»: lo que se hace a diario (marcar como enviada, «La
    /// ganamos») va arriba, y esto es el resto.
    @ViewBuilder
    private func otrasAcciones(_ cotizacion: CotizacionDetalle) -> some View {
        let lista = CotizacionAccionesRules.acciones(cotizacion, puedeAsignar: puedeAsignar)
        if !lista.isEmpty {
            NxAgrupada(titulo: "Otras acciones") {
                ForEach(Array(lista.enumerated()), id: \.element.id) { indice, accion in
                    if indice > 0 { NxAgrupadaDivisor() }
                    // Sin subtítulo: «Pasar a un compañero» o «Descartar» se entienden solos (capataz 13-12).
                    NxFila(
                        titulo: accion.titulo,
                        subtitulo: nil,
                        tituloColor: accion.esDestructiva ? NxColors.dangerText : NxColors.fg,
                        chevron: false,
                        onClick: { abrir(accion) },
                        leading: {
                            Image(systemName: accion.icono)
                                .font(.system(size: 20, weight: .regular))
                                .foregroundStyle(accion.esDestructiva ? NxColors.dangerText : NxColors.brandText)
                                .frame(width: 28)
                                .accessibilityHidden(true)
                        },
                        trailing: { EmptyView() }
                    )
                    .disabled(actuando)
                    .accessibilityIdentifier("cotizacion-accion-\(accion.rawValue)")
                }
            }
        }
    }

    private var puedeAsignar: Bool {
        guard let u = session.currentUser else { return false }
        return CotizacionAccionesRules.puedeAsignar(superAdmin: u.isSuperAdmin, permisos: u.permissions, rol: u.roleKey)
    }

    private func abrir(_ accion: CotizacionAccionesRules.Accion) {
        NxHaptics.tick()
        errorAccion = nil
        switch accion {
        case .revisar:
            marcarRevisada()
        case .pasar:
            companeroElegido = nil
            notaTraspaso = ""
            hoja = .pasarACompanero
            Task { await cargarCompaneros() }
        case .apoyo:
            apoyoElegido = nil
            notaApoyo = ""
            hoja = .pedirApoyo
            Task { await cargarAsignables() }
        case .crearProyecto:
            confirmandoProyecto = true
        case .retomar:
            confirmandoRetomar = true
        case .descartar:
            motivoDescarte = ""
            hoja = .descartar
        }
    }

    /// A quién se la puedes pasar. Se pide al abrir la hoja; si falla, la hoja lo dice y se puede cerrar y volver a abrir.
    @MainActor
    private func cargarCompaneros() async {
        errorCompaneros = nil
        do {
            companeros = try await CotizacionesRepository.shared.companeros()
        } catch {
            companeros = nil
            errorCompaneros = error.toUserMessage(fallback: "No se pudo leer a quién se la puedes pasar")
        }
    }

    /// A quién se le cotiza y con qué se cobró, cada uno a un toque de su ficha.
    @ViewBuilder
    private func verClienteYFactura(_ cotizacion: CotizacionDetalle) -> some View {
        if let id = cotizacion.salesClientId, NxFicha.clienteComercial(id).seAbre {
            NxAbreFicha(ficha: .clienteComercial(id)) { _ in
                NxAgrupada {
                    NxFila(
                        titulo: "Ver el cliente",
                        subtitulo: CotizacionEtapasRules.limpio(cotizacion.clientCompany) ?? CotizacionEtapasRules.limpio(cotizacion.clientName),
                        chevron: true
                    )
                }
            }
        }
        if let factura = cotizacion.hilo?.factura, let id = factura.id, NxFicha.factura(id).seAbre {
            NxAbreFicha(ficha: .factura(id)) { _ in
                NxAgrupada { NxFila(titulo: "Ver la factura", subtitulo: CotizacionEtapasRules.limpio(factura.folio), chevron: true) }
            }
        }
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

    private func hayAccion(_ cotizacion: CotizacionDetalle) -> Bool {
        CotizacionEtapasRules.botones(cotizacion).accion != nil
    }

    /// El dock fijo de abajo: el total (con los centavos chicos) y su nota, y debajo LA acción de este estado, una sola llena.
    /// Altura estable entre las tres vistas de la ficha (Etapas, Partidas e Historial).
    @ViewBuilder
    private func dock(_ cotizacion: CotizacionDetalle) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            totalDelDock(cotizacion)
            acciones(cotizacion)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.top, 12)
        .padding(.bottom, 8)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background { NxLosaInferior() }
    }

    /// «$51,063.20» (22 negrita, centavos a 13) y a su lado «MXN · IVA incluido ($7,043.20)»; con letra de accesibilidad,
    /// una debajo de la otra.
    @ViewBuilder
    private func totalDelDock(_ cotizacion: CotizacionDetalle) -> some View {
        let nota = CotizacionEtapasRules.notaDelMonto(cotizacion)
        let total = totalTexto(cotizacion)
        Group {
            if tamanoDeLetra.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 2) {
                    total
                    Text(nota)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            } else {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    total
                        .layoutPriority(1)
                    Spacer(minLength: 0)
                    Text(nota)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private func totalTexto(_ cotizacion: CotizacionDetalle) -> some View {
        if let centavos = CotizacionEtapasRules.totalCentavos(cotizacion) {
            let partes = CotizacionesRules.partesDeImporte(centavos)
            let enteros = Text(partes.entero).font(NxType.cifra).foregroundStyle(NxColors.fg)
            let centimos = Text(partes.decimales).font(NxFont.texto(13, weight: .semibold, relativeTo: .footnote)).foregroundStyle(NxColors.muted)
            let junto = enteros + centimos
            junto
                .monospacedDigit()
                .lineLimit(1)
                .minimumScaleFactor(0.6)
        } else {
            Text("—")
                .font(NxType.cifra)
                .foregroundStyle(NxColors.muted)
        }
    }

    /// La acción de este estado, una sola llena: marcar como enviada, «La ganamos» (con «La perdimos» al lado) o, si no hay
    /// nada que decidir, el PDF final. Lo demás no se ofrece.
    @ViewBuilder
    private func acciones(_ cotizacion: CotizacionDetalle) -> some View {
        // En iPad caben en un renglón, como Android: en dos, el pie tapaba «Para decidir».
        let fila = clase == .regular
            ? AnyLayout(HStackLayout(alignment: .bottom, spacing: 8))
            : AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
        VStack(alignment: .leading, spacing: 8) {
            fila {
                principal(cotizacion)
                segundaFila(cotizacion)
            }
            if let errorAccion {
                Text(errorAccion).nxSeVe(errorAccion)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func principal(_ cotizacion: CotizacionDetalle) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if hayAccion(cotizacion) {
                // Capataz 13-12: sin título ni párrafo de relleno; el botón dice qué hacer. Una sola acción llena.
                if CotizacionesRules.puedeMarcarEnviada(cotizacion) {
                    if let faltas = CotizacionesRules.textoFaltas(cotizacion) {
                        Text(faltas)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.warningText)
                            .fixedSize(horizontal: false, vertical: true)
                    } else if aprobacion(cotizacion) != .libre {
                        porQueAprobacion(cotizacion)
                        if aprobacion(cotizacion) == .pedir {
                            NxPrimaryButton(actuando ? "Pidiendo…" : "Pedir aprobación", loading: actuando) { pedirAprobacion() }
                                .accessibilityIdentifier("cotizacion-pedir-aprobacion")
                        } else {
                            NxPrimaryButton("La tiene dirección", enabled: false) {}
                        }
                    } else {
                        porQueAprobacion(cotizacion)
                        NxPrimaryButton(actuando ? "Enviando…" : "Enviar por correo", loading: actuando) {
                            abrirCorreo(cotizacion)
                        }
                        .accessibilityIdentifier("cotizacion-enviar-correo")
                    }
                } else {
                    HStack(spacing: 8) {
                        NxPrimaryButton(actuando ? "Guardando…" : "La ganamos", loading: actuando) {
                            errorAccion = nil
                            medioAceptado = nil
                            hoja = .comoAcepto
                        }
                        .accessibilityIdentifier("cotizacion-la-ganamos")
                        if CotizacionEtapasRules.botones(cotizacion).puedePerder {
                            NxSecondaryButton("La perdimos", enabled: !actuando, fullWidth: true, tint: NxColors.dangerText) {
                                errorAccion = nil
                                motivoElegido = nil
                                hoja = .porQueSePerdio
                            }
                            .accessibilityIdentifier("cotizacion-la-perdimos")
                        }
                    }
                }
            } else {
                // Nada que decidir: el PDF final es la acción (el interno vive en el menú «PDF» de la barra).
                NxPrimaryButton(
                    descargandoPdf ? "Bajando el PDF…" : "PDF final",
                    systemImage: descargandoPdf ? nil : "doc.richtext",
                    loading: descargandoPdf
                ) {
                    Task { await bajarPdf(interno: false) }
                }
                .accessibilityIdentifier("cotizacion-pdf-final")
            }
        }
    }

    private func borradorListo(_ cotizacion: CotizacionDetalle) -> Bool {
        CotizacionesRules.puedeMarcarEnviada(cotizacion) && CotizacionesRules.faltasParaEnviar(cotizacion).isEmpty
    }

    private func aprobacion(_ cotizacion: CotizacionDetalle) -> CotizacionAprobacionRules.Paso {
        CotizacionAprobacionRules.paso(borradorListo: borradorListo(cotizacion), cotizacion.autorizacion)
    }

    @ViewBuilder
    private func porQueAprobacion(_ cotizacion: CotizacionDetalle) -> some View {
        if let texto = CotizacionAprobacionRules.porQue(
            borradorListo: borradorListo(cotizacion),
            cotizacion.autorizacion,
            margenMinimo: cotizacion.margen?.minimo
        ) {
            Text(texto)
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    /// Bajo la acción principal: «Ya la envié» (salió por fuera) o «Reenviar por correo», y «Editar».
    @ViewBuilder
    private func segundaFila(_ cotizacion: CotizacionDetalle) -> some View {
        let porCorreo = EditarCotizacionRules.puedeIrPorCorreo(cotizacion) && aprobacion(cotizacion) == .libre
        let editable = EditarCotizacionRules.puede(cotizacion)
        let ancho: CGFloat? = clase == .regular ? nil : .infinity
        if porCorreo || editable {
            HStack(spacing: 8) {
                if porCorreo {
                    if CotizacionesRules.puedeMarcarEnviada(cotizacion) {
                        NxTextButton("Ya la envié") {
                            errorAccion = nil
                            medioElegido = nil
                            destinoEnvio = DestinoGastoRules.sugerido(segmento: cotizacion.segmento, seccion: cotizacion.seccion)
                            ligaEnvio = nil
                            hoja = .comoSalio
                        }
                        .frame(maxWidth: ancho)
                        .accessibilityIdentifier("cotizacion-marcar-enviada")
                    } else {
                        NxTextButton("Reenviar por correo") { abrirCorreo(cotizacion) }
                            .frame(maxWidth: ancho)
                    }
                }
                if editable {
                    NxTextButton("Editar") { errorAccion = nil; editando = true }
                        .frame(maxWidth: ancho)
                        .accessibilityIdentifier("cotizacion-editar")
                }
            }
            .disabled(actuando)
        }
    }

    private func marcarEnviada(_ medio: CotizacionesRules.MedioEnvio, destino: DestinoGasto? = nil, ligaId: Int? = nil) {
        let id = cotizacionId
        ejecutar(hecho: "Cotización marcada como enviada.", fallo: "No se pudo marcar como enviada") {
            // 8.2: primero se dice para qué es; luego sale al cliente.
            if let destino, let ligaId {
                try await CotizacionesRepository.shared.mandar(id: id, destino: destino, ligaId: ligaId)
            }
            try await CotizacionesRepository.shared.marcarEnviada(id: id, medio: medio)
            return nil
        }
    }

    /// «La ganamos»: `POST cotizaciones/:id/ganar`. El aviso sale de lo que contestó la API (si el proyecto no se pudo
    /// crear, dice por qué; la cotización ya quedó ganada).
    private func ganar(_ medio: CotizacionesRules.MedioAceptacion) {
        ejecutar(hecho: "Cotización ganada.", fallo: "No se pudo marcar como ganada") {
            let resultado = try await CotizacionesRepository.shared.ganar(id: cotizacionId, via: medio)
            return CotizacionesRules.avisoDeGanada(errorProyecto: resultado.errorProyecto)
        }
    }

    /// «La perdimos»: `POST cotizaciones/:id/rechazar` con el motivo elegido.
    private func perder(_ motivo: String) {
        ejecutar(hecho: CotizacionesRules.avisoDePerdida, fallo: "No se pudo marcar como perdida") {
            try await CotizacionesRepository.shared.perder(id: cotizacionId, motivo: motivo)
            return nil
        }
    }

    /// «Marcar como revisada»: `POST cotizaciones/:id/revisar`, sin cambiar el estado.
    private func marcarRevisada() {
        ejecutar(hecho: CotizacionAccionesRules.avisoRevisada, fallo: "No se pudo marcar como revisada") {
            try await CotizacionesRepository.shared.marcarRevisada(id: cotizacionId)
            return nil
        }
    }

    /// «Pasar a un compañero»: `POST cotizaciones/:id/asignar`; a esa persona le llega el aviso.
    private func pasar(a destinatarioId: Int) {
        let nota = notaTraspaso
        ejecutar(hecho: CotizacionAccionesRules.avisoPasada, fallo: "No se pudo pasar la cotización") {
            try await CotizacionesRepository.shared.pasarACompanero(id: cotizacionId, destinatarioId: destinatarioId, nota: nota)
            return nil
        }
    }

    /// La ganada que se quedó sin proyecto: el mismo `ganar`, que si ya existe lo devuelve en vez de duplicarlo.
    private func crearProyecto() {
        ejecutar(hecho: "Se creó su proyecto.", fallo: "No se pudo crear el proyecto") {
            let resultado = try await CotizacionesRepository.shared.ganar(id: cotizacionId)
            return CotizacionAccionesRules.avisoDeProyecto(resultado.errorProyecto)
        }
    }

    private func pedirAprobacion() {
        ejecutar(hecho: "Se la pedimos a dirección. Te avisamos cuando conteste.", fallo: "No se pudo pedir la aprobación") {
            CotizacionAprobacionRules.aviso(try await CotizacionesRepository.shared.pedirAprobacion(id: cotizacionId))
        }
    }

    private func pedirApoyo(a userId: Int) {
        let nota = notaApoyo
        ejecutar(hecho: CotizacionAccionesRules.avisoApoyo, fallo: "No se pudo pedir el apoyo") {
            try await CotizacionesRepository.shared.pedirApoyo(id: cotizacionId, userId: userId, nota: nota)
            hoja = nil
            return nil
        }
    }

    /// «Retomar como borrador»: `PUT cotizaciones/:id { status: "BORRADOR" }` (perdida o vencida).
    private func retomar() {
        ejecutar(hecho: CotizacionAccionesRules.avisoRetomada, fallo: "No se pudo retomar la cotización") {
            try await CotizacionesRepository.shared.retomarComoBorrador(id: cotizacionId)
            return nil
        }
    }

    /// «Descartar»: el mismo `rechazar` de «La perdimos», con el motivo escrito.
    private func descartar() {
        let motivo = motivoDescarte
        ejecutar(hecho: CotizacionAccionesRules.avisoDescartada, fallo: "No se pudo descartar la cotización") {
            try await CotizacionesRepository.shared.perder(id: cotizacionId, motivo: motivo)
            return nil
        }
    }

    /// Nada es optimista: el estado cambia cuando el servidor confirma y se relee. `bloque` devuelve el aviso que
    /// contestó el servidor (o `nil` para el de siempre, `hecho`); si falla, se enseña el mensaje de la API.
    private func ejecutar(hecho: String, fallo: String, bloque: @escaping () async throws -> String?) {
        guard !actuando else { return }
        actuando = true
        errorAccion = nil
        Task { @MainActor in
            do {
                let avisoDelServidor = try await bloque()
                await cargar(refresco: true)
                actuando = false
                // Háptico de éxito al marcar como enviada, ganada o perdida (dirección v2).
                NxHaptics.exito()
                aviso = avisoDelServidor ?? hecho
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
                                .font(NxFont.fijo(size: 12, weight: .semibold))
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

/// Las hojas de la ficha (SwiftUI presenta bien una sola a la vez).
private enum HojaDeCotizacion: String, Identifiable {
    case comoSalio
    case correo
    case comoAcepto
    case porQueSePerdio
    case pasarACompanero
    case pedirApoyo
    case descartar

    var id: String { rawValue }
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
                                .font(NxFont.fijo(size: 13, weight: .semibold))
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
