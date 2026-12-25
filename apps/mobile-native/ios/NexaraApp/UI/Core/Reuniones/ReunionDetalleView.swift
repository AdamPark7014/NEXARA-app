import SwiftUI

/// Una reunión de cerca, igual que en la web y en Android (`ReunionDetalleScreen`): su minuta con los acuerdos por aprobar, o lo
/// que le falta para tenerla. Los botones salen de `acceso`, lo que el servidor de verdad le deja hacer a quien mira.
struct ReunionDetalleView: View {
    private enum Hoja: Identifiable {
        case completa, editarMinuta, misNotas, notasPorTramo, asistencia, invitados, cliente, resumen
        /// Uno guardado para corregirlo, o ninguno para registrar otro.
        case acuerdo(AcuerdoReunion?)
        /// Uno del borrador, por su lugar en la lista; sin lugar, uno nuevo.
        case propuesto(Int?, asunto: String?)
        case asignar(Int)

        var id: String {
            switch self {
            case .completa: return "completa"
            case .editarMinuta: return "editar-minuta"
            case .misNotas: return "mis-notas"
            case .notasPorTramo: return "notas-por-tramo"
            case .asistencia: return "asistencia"
            case .invitados: return "invitados"
            case .cliente: return "cliente"
            case .resumen: return "resumen"
            case .acuerdo(let a): return "acuerdo-\(a?.id ?? 0)"
            case .propuesto(let i, _): return "propuesto-\(i ?? -1)"
            case .asignar(let i): return "asignar-\(i)"
            }
        }
    }

    private enum Confirmar { case cancelar, reescribir, enviar, borrar }
    private enum PermisoMic { case libre, explicar, negado }

    /// Se acaba de crear para grabarla: el micrófono arranca solo.
    private let empezarAGrabar: Bool
    @StateObject private var modelo: ReunionDetalleModelo
    @StateObject private var personas = ReunionPersonasFuente()
    @ObservedObject private var local = GrabacionReunionActiva.shared
    @Environment(\.scenePhase) private var fase

    @State private var hoja: Hoja?
    @State private var confirmar: Confirmar?
    @State private var permiso = PermisoMic.libre
    @State private var arranco = false
    @State private var editando = false
    @State private var actividad: Int?
    @State private var asunto: String?
    @State private var correo = true
    /// La minuta de la que ya se leyó cómo salió su reparto.
    @State private var salioVisto: String?

    init(reunionId: Int, empezarAGrabar: Bool = false) {
        self.empezarAGrabar = empezarAGrabar
        _modelo = StateObject(wrappedValue: ReunionDetalleModelo(id: reunionId))
    }

    var body: some View {
        ScrollView {
            // No perezosa: son pocos bloques, de altos muy distintos, y «Escuchar» se callaba al bajar en la pantalla.
            VStack(alignment: .leading, spacing: 20) { contenido }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.top, 16)
                .padding(.bottom, 32)
        }
        .safeAreaInset(edge: .bottom, spacing: 0) { abajo }
        .nxScreenBackground()
        .nxRecargable { await modelo.refrescar() }
        .task { await modelo.cargar() }
        .onChange(of: modelo.grabacion) { _, g in arrancarSola(g) }
        // Si se fue a Ajustes a permitirlo y regresa, el aviso se quita solo.
        .onChange(of: fase) { _, f in
            if f == .active, permiso == .negado, GrabadoraReunion.permiso() == .concedido { permiso = .libre }
        }
        .sheet(item: $hoja) { presentada($0) }
        .sheet(isPresented: Binding(get: { modelo.transcripcion != nil }, set: { if !$0 { modelo.transcripcion = nil } })) {
            HojaTranscripcion(texto: modelo.transcripcion ?? "") { modelo.transcripcion = nil }
        }
        .alert(preguntaDe(confirmar).titulo, isPresented: Binding(get: { confirmar != nil }, set: { if !$0 { confirmar = nil } }), presenting: confirmar) { c in
            Button(preguntaDe(c).si, role: c == .enviar ? nil : .destructive) { hacer(c) }
            Button(c == .cancelar ? "No, dejarla" : "Mejor no", role: .cancel) {}
        } message: { c in
            Text(preguntaDe(c).texto)
        }
        .navigationDestination(isPresented: Binding(get: { modelo.pdf != nil }, set: { if !$0 { modelo.pdf = nil } })) {
            if let pdf = modelo.pdf { PDFViewerScreen(title: modelo.reunion?.titulo?.nilSiVacio ?? "Reunión", data: pdf) }
        }
        .navigationDestination(isPresented: $editando) {
            NuevaReunionView(editar: modelo.id) { _ in
                editando = false
                Task { await modelo.refrescar() }
            }
            .nxBrandNavBar(title: "Editar la reunión")
        }
        .navigationDestination(item: $actividad) { ActivityCoreDetailView(activityId: $0, initialTab: nil) }
        .nxAvisoCorto($modelo.mensaje)
    }

    // MARK: Lo que se ve

    @ViewBuilder
    private var contenido: some View {
        if let r = modelo.reunion, let c = modelo.contexto {
            CabezaDeReunion(r: r, c: c, minuta: modelo.minuta, duracionMin: PanelReunionRules.duracionMin(r, modelo.grabacion), onAccion: elegir)
            if permiso != .libre { tarjetaDePermiso }
            loQueSeDijo(r, c)
            comoSalio
            if aprueba(c) { porAprobar(r, c) } else { deSoloLeer(r, c) }
        } else if let error = modelo.error {
            NxErrorBlock(message: error, onRetry: { Task { await modelo.cargar() } })
        } else {
            NxSkeletonList(itemCount: 5, itemHeight: 72)
        }
    }

    private func aprueba(_ c: PanelReunionRules.Contexto) -> Bool { c.porAprobar && c.conduce && c.existe }
    private func repartiendo(_ c: PanelReunionRules.Contexto) -> Bool { c.repartiendo || modelo.quedan != nil }
    private var ocupado: Bool { modelo.ocupado != nil }

    /// Lo que se dijo, o en qué va.
    @ViewBuilder
    private func loQueSeDijo(_ r: ReunionDetalle, _ c: PanelReunionRules.Contexto) -> some View {
        let notas = r.notas?.trimmingCharacters(in: .whitespacesAndNewlines).nilSiVacio
        if modelo.hayPanel(local) { GrabacionPanel(modelo: modelo, local: local, acciones: deGrabar) }
        if let m = modelo.minuta {
            LoQueSeDijo(m: m, asunto: $asunto, bajando: modelo.ocupado == .pdf, onVerCompleta: { hoja = .completa }, onPdf: { a in Task { await modelo.verPdf(asunto: a) } })
        } else if let notas {
            NxAgrupada(titulo: "Minuta") {
                Text(notas)
                    .font(NxV2Type.cuerpo)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(NxSpacing.screenH)
            }
        } else if let texto = PanelReunionRules.textoParaLector(modelo.leer) {
            NotaDeReunion(texto: texto)
        }
        if let error = modelo.errorGrabacion {
            NxErrorBlock(message: error, onRetry: { Task { await modelo.reintentarMinuta() } }, solo: false)
        } else if modelo.buscandoMinuta, modelo.minuta == nil, notas == nil, !c.porVenir {
            NxSkeletonList(itemCount: 2, itemHeight: 56)
        }
    }

    @ViewBuilder
    private var comoSalio: some View {
        let g = modelo.grabacion
        let clave = g?.minutaAt ?? ""
        if salioVisto != clave, let a = PanelReunionRules.comoSalio(g?.reparto, aprobadaAt: PanelReunionRules.aprobadaAt(g, modelo.leer), ahora: NxClock.now) {
            AvisoConAccion(titulo: a.titulo, texto: a.texto, accion: "Entendido", tono: a.tono) { salioVisto = clave }
        }
    }

    /// Con la minuta por aprobar los acuerdos son los del borrador; después, los guardados.
    @ViewBuilder
    private func porAprobar(_ r: ReunionDetalle, _ c: PanelReunionRules.Contexto) -> some View {
        if !repartiendo(c) {
            AcuerdosPorAprobar(propuestas: modelo.propuestas, asunto: asunto, falta: modelo.falta?.indice, persona: persona, acciones: delBorrador)
            ComoSeReparte(correo: $correo)
            HStack(spacing: 8) {
                escuchar(r, delBorrador: true)
                NxSecondaryButton("Editar", systemImage: "pencil", enabled: !ocupado, fullWidth: true) { abrir(.editarMinuta) }
                    .accessibilityIdentifier("reunion-editar-minuta")
            }
        }
        if !(r.acuerdos ?? []).isEmpty { guardados(r, c) }
        datos(r, c)
    }

    @ViewBuilder
    private func deSoloLeer(_ r: ReunionDetalle, _ c: PanelReunionRules.Contexto) -> some View {
        let g = modelo.grabacion
        let momento = PanelReunionRules.momento(r, g, partesEnTelefono: modelo.partesEnTelefono)
        if c.porAprobar { NotaDeReunion(texto: "Es un borrador: falta que la apruebe quien conduce la reunión.") }
        let puedeRegistrar = c.conduce && r.estado != "CANCELADA" && !c.porVenir && !c.enVivo && momento != .escribiendo
        if !(r.acuerdos ?? []).isEmpty || puedeRegistrar { guardados(r, c) }
        if c.porVenir { datos(r, c) }
        if c.conduce, !modelo.hayPanel(local), !modelo.grabacionNegada, momento == .sinMinuta {
            // Con videollamada lo principal es entrar: ella sola se graba para su minuta.
            SinMinuta(puedeGrabar: g?.disponible != false, yaPaso: !c.porVenir, principal: r.videollamada != true, ocupado: ocupado, acciones: deGrabar)
        }
        if !c.porVenir { datos(r, c) }
        if modelo.minuta != nil, let aprobadaAt = PanelReunionRules.aprobadaAt(g, modelo.leer) {
            VStack(alignment: .leading, spacing: 12) {
                if let quien = PanelReunionRules.quienAprobo(g?.aprobadaPor ?? modelo.leer?.aprobadaPor, at: aprobadaAt) { NotaDeReunion(texto: quien) }
                HStack(spacing: 8) {
                    escuchar(r, delBorrador: false)
                    NxSecondaryButton("PDF", systemImage: "doc.richtext", loading: modelo.ocupado == .pdf, enabled: !ocupado, fullWidth: true) { Task { await modelo.verPdf() } }
                }
            }
        }
    }

    private func datos(_ r: ReunionDetalle, _ c: PanelReunionRules.Contexto) -> some View {
        DatosReunion(r: r, modelo: modelo, porVenir: c.porVenir, acciones: deLosDatos)
    }

    /// Los acuerdos ya guardados de la reunión.
    private func guardados(_ r: ReunionDetalle, _ c: PanelReunionRules.Contexto) -> some View {
        let registra = c.conduce && r.estado != "CANCELADA"
        let lista = r.acuerdos ?? []
        return VStack(alignment: .leading, spacing: 4) {
            NxAgrupada(titulo: "Acuerdos") {
                if lista.isEmpty {
                    Text("No quedó nada registrado de esta reunión.").font(NxType.bodyMedium).foregroundStyle(NxColors.muted).padding(NxSpacing.screenH)
                }
                ForEach(Array(lista.enumerated()), id: \.element.id) { i, a in
                    if i > 0 { NxAgrupadaDivisor() }
                    FilaAcuerdo(
                        a: a,
                        mueve: registra || (modelo.miId != nil && (a.responsableId ?? a.responsable?.id) == modelo.miId),
                        conduce: registra,
                        ocupado: modelo.moviendo == a.id,
                        bloqueado: ocupado,
                        onMover: { o in NxHaptics.tick(); Task { await modelo.mover(a, o) } },
                        onActividad: { NxHaptics.tick(); Task { await modelo.crearActividad(a) } },
                        onCorregir: { abrir(.acuerdo(a)) },
                        onAbrirActividad: { actividad = $0 }
                    )
                }
            }
            if registra {
                BotonDeTextoReunion(titulo: "Registrar", icono: "plus") { abrir(.acuerdo(nil)) }
                    .padding(.leading, 4)
                    .accessibilityIdentifier("reunion-registrar")
            }
        }
    }

    private func escuchar(_ r: ReunionDetalle, delBorrador: Bool) -> some View {
        BotonEscuchar(
            guion: {
                guard let m = modelo.minuta else { return "" }
                let acuerdos: [(que: String, quien: String?)] = delBorrador
                    ? modelo.propuestas.filter { $0.incluir && $0.tipo == "ACUERDO" }.map { ($0.descripcion, persona($0.responsableId)?.nombre) }
                    : (r.acuerdos ?? []).filter { $0.tipo == "ACUERDO" }.map { ($0.descripcion ?? "", $0.responsable?.nombre) }
                return PanelReunionRules.guionDeVoz(titulo: r.titulo?.nilSiVacio ?? "Reunión", m, acuerdos: acuerdos)
            },
            onSinVoz: { modelo.mensaje = "Este teléfono no tiene voz en español. Descárgala en Ajustes › Accesibilidad › Contenido leído." }
        )
    }

    /// Lo que se queda a la vista: el aviso de lo que falló y el botón de aprobar.
    private var abajo: some View {
        VStack(spacing: 0) {
            if let aviso = modelo.avisoError, hoja == nil {
                AvisoConAccion(texto: aviso, accion: "Cerrar", tono: .danger) { modelo.avisoError = nil }
                    .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.vertical, 8)
            }
            if let c = modelo.contexto, aprueba(c) {
                DockAprobar(
                    quedan: modelo.quedan ?? (c.repartiendo ? 0 : nil),
                    tardada: modelo.tardada,
                    falta: modelo.falta?.texto,
                    aprobando: modelo.ocupado == .aprobar || modelo.ocupado == .guardarAcuerdos,
                    deshaciendo: modelo.ocupado == .deshacer,
                    ocupado: ocupado,
                    guardarEnVezDeAprobar: modelo.servidorAnterior ? MinutaReglas.textoGuardar(modelo.propuestas) : nil,
                    onAprobar: aprobar,
                    onDeshacer: { NxHaptics.tick(); Task { await modelo.deshacerAprobacion() } }
                )
            }
        }
    }

    // MARK: Micrófono

    /// Se explica antes del aviso del sistema y, si se niega, se manda a Ajustes.
    private func grabar() {
        NxHaptics.tick()
        if DemoMode.isActive || GrabadoraReunion.permiso() == .concedido {
            permiso = .libre
            modelo.grabar()
        } else {
            permiso = GrabadoraReunion.permiso() == .negado ? .negado : .explicar
        }
    }

    private var tarjetaDePermiso: some View {
        PermisoMicrofonoTarjeta(
            negado: permiso == .negado,
            onPermitir: {
                guard permiso == .explicar else { return GrabadoraReunion.abrirAjustes() }
                Task {
                    let ok = await GrabadoraReunion.pedirPermiso()
                    permiso = ok ? .libre : .negado
                    if ok { modelo.grabar() }
                }
            },
            onAhoraNo: { permiso = .libre }
        )
    }

    private func arrancarSola(_ g: GrabacionEstado?) {
        guard empezarAGrabar, !arranco, modelo.conduce, let g else { return }
        arranco = true
        if g.disponible, !g.existe { grabar() }
    }

    // MARK: Lo que se toca

    private func abrir(_ h: Hoja) {
        modelo.avisoError = nil
        hoja = h
    }

    private func persona(_ id: Int?) -> PersonaBreve? { modelo.persona(id, equipo: personas.personas) }

    private var deGrabar: AccionesGrabacion {
        AccionesGrabacion(
            grabar: grabar,
            terminar: { NxHaptics.exito(); Task { await local.motor?.terminar() } },
            usarNotas: { abrir(.misNotas) }
        )
    }

    private var delBorrador: AccionesPorAprobar {
        AccionesPorAprobar(
            cambiar: modelo.cambiarPropuesta,
            asignar: { abrir(.asignar($0)) },
            corregir: { abrir(.propuesto($0, asunto: nil)) },
            agregar: { abrir(.propuesto(nil, asunto: $0)) }
        )
    }

    private var deLosDatos: AccionesDatos {
        AccionesDatos(
            pasarLista: { abrir(.asistencia) },
            invitados: { abrir(.invitados) },
            entrar: { LlamadasCentro.shared.entrarReunion(Int64(modelo.id)) },
            alternarVideollamada: { Task { await modelo.alternarVideollamada() } },
            copiar: { UIPasteboard.general.string = $0; modelo.mensaje = "Enlace copiado" },
            invitarCliente: { abrir(.cliente) },
            revisarResumen: { abrir(.resumen) },
            corregida: { Task { await modelo.refrescar() } }
        )
    }

    private func aprobar() {
        NxHaptics.tick()
        Task {
            if modelo.servidorAnterior { return await modelo.guardarPropuestas() }
            await modelo.aprobar(correo: correo)
            // Lo que falta se abre de una vez, para completarlo ahí mismo.
            guard let i = modelo.falta?.indice else { return }
            abrir(MinutaReglas.faltaResponsable(modelo.propuestas[i]) ? .asignar(i) : .propuesto(i, asunto: nil))
        }
    }

    private func elegir(_ a: PanelReunionRules.Accion) {
        switch a {
        case .pdf: Task { await modelo.verPdf() }
        case .editar: editando = true
        case .correo: confirmar = .enviar
        case .transcripcion: Task { await modelo.verTranscripcion() }
        case .notas: abrir(.notasPorTramo)
        case .reescribir:
            // Solo se pregunta si hay algo escrito a mano que se perdería.
            if MinutaReglas.pedirConfirmarRegenerar(modelo.grabacion?.minuta) { confirmar = .reescribir } else { hacer(.reescribir) }
        case .realizada: Task { await modelo.cerrarReunion() }
        case .cancelar: confirmar = .cancelar
        case .borrar: confirmar = .borrar
        }
    }

    private func hacer(_ c: Confirmar) {
        Task {
            switch c {
            case .cancelar: await modelo.cancelarReunion()
            case .reescribir: await modelo.regenerar()
            case .enviar: await modelo.enviarMinuta()
            case .borrar: await modelo.borrarGrabacion()
            }
        }
    }

    private func preguntaDe(_ c: Confirmar?) -> (titulo: String, texto: String, si: String) {
        switch c {
        case .enviar: return ("Mandar la minuta por correo", "Les llega el PDF a quienes estuvieron en la reunión.", "Mandar")
        case .reescribir:
            return ("Volver a escribir la minuta", "NEXARA la escribe de nuevo y se pierden las correcciones que se hicieron a mano.", "Volver a escribir")
        case .cancelar:
            let n = modelo.reunion?.asistentes?.count ?? 0
            let aviso = n > 0 ? "Les llega el aviso a \(ReunionesAccionesRules.personas(n)). " : ""
            return ("Cancelar la reunión", "\(aviso)No se puede volver a programar: se convoca otra.", "Cancelar la reunión")
        case .borrar:
            return ("Borrar la grabación", "Se borran la grabación, su transcripción, las notas y la minuta. Los acuerdos ya guardados se quedan.", "Borrar para siempre")
        case nil: return ("", "", "")
        }
    }

    // MARK: Hojas

    /// Al salirse sin guardar, el error de la hoja se va con ella.
    private func cerrar() {
        modelo.avisoError = nil
        hoja = nil
    }

    @ViewBuilder
    private func presentada(_ h: Hoja) -> some View {
        switch h {
        case .completa: completa
        case .editarMinuta:
            if let m = modelo.grabacion?.minuta { HojaEditarMinuta(minuta: m, modelo: modelo, onCerrar: cerrar) }
        case .misNotas: HojaMisNotas(modelo: modelo, onCerrar: cerrar)
        case .notasPorTramo: HojaNotasPorTramo(notas: modelo.notas, onCerrar: cerrar)
        case .asistencia:
            if let r = modelo.reunion { HojaAsistencia(reunion: r, modelo: modelo, personas: personas, onCerrar: cerrar) }
        case .invitados: HojaInvitados(actuales: modelo.reunion?.invitadosExternos ?? [], modelo: modelo, onCerrar: cerrar)
        case .cliente:
            HojaInvitarCliente(reunionId: modelo.id, clientes: modelo.clientes, onCancelar: cerrar) { v in
                cerrar()
                Task { await modelo.quedoInvitado(v) }
            }
        case .resumen:
            if let resumen = modelo.resumen {
                HojaResumenCliente(resumen: resumen, onCancelar: cerrar) { v in
                    cerrar()
                    modelo.quedoMandado(v)
                }
            }
        case .acuerdo(let a): HojaAcuerdo(acuerdo: a, modelo: modelo, personas: personas, onCerrar: cerrar)
        case .propuesto(let i, let asunto): propuesto(i, asunto)
        case .asignar(let i):
            if modelo.propuestas.indices.contains(i) {
                HojaResponsable(p: modelo.propuestas[i], personas: personas, onCerrar: cerrar) { id in
                    modelo.cambiarPropuesta(i) { $0.responsableId = id }
                    cerrar()
                }
            }
        }
    }

    @ViewBuilder
    private var completa: some View {
        if let m = modelo.minuta {
            HojaMinutaCompleta(
                titulo: modelo.reunion?.titulo?.nilSiVacio ?? "Minuta",
                m: m,
                bajando: modelo.ocupado == .pdf,
                onCerrar: cerrar,
                onPdf: { a in
                    Task {
                        await modelo.verPdf(asunto: a)
                        // El PDF se abre en la pantalla de abajo; si falló, ahí se dice por qué.
                        hoja = nil
                    }
                },
                onEditar: modelo.contexto?.puedeTocar == true && modelo.grabacion?.minuta != nil ? { hoja = .editarMinuta } : nil
            )
        }
    }

    private func propuesto(_ i: Int?, _ asunto: String?) -> some View {
        let actual = i.flatMap { modelo.propuestas.indices.contains($0) ? modelo.propuestas[$0] : nil }
        let siguiente = (modelo.propuestas.map(\.id).max() ?? -1) + 1
        return HojaAcuerdoPropuesto(
            inicial: actual ?? MinutaReglas.acuerdoAMano(id: siguiente, asunto: asunto),
            nuevo: actual == nil,
            personas: personas,
            persona: persona,
            onCerrar: cerrar,
            onQuitar: {
                if let i { modelo.cambiarPropuesta(i) { $0.incluir = false } }
                cerrar()
            },
            onListo: { p in
                if let i, actual != nil { modelo.cambiarPropuesta(i) { $0 = p } } else { modelo.agregarPropuesta(p) }
                cerrar()
            }
        )
    }
}

/// Qué es, en qué va y lo que se le puede hacer.
private struct CabezaDeReunion: View {
    let r: ReunionDetalle
    let c: PanelReunionRules.Contexto
    let minuta: MinutaIA?
    let duracionMin: Int?
    let onAccion: (PanelReunionRules.Accion) -> Void

    private var conHoja: Bool { minuta != nil || r.notas?.nilSiVacio != nil }
    /// De una llamada sin minuta no hay hoja que bajar ni nada que editar.
    private var acciones: [PanelReunionRules.Accion] { r.medio == "LLAMADA" && !conHoja ? [] : PanelReunionRules.acciones(c) }
    private var queEs: String {
        if minuta != nil { return c.porAprobar ? "Borrador de NEXARA" : "Minuta" }
        return r.medio == "LLAMADA" ? "Llamada" : "Reunión"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                if minuta != nil { PresenciaAsistente(talla: 28, quieta: true) } else { SelloReunion(medio: r.medio, lado: 28) }
                Text(queEs).font(NxType.labelLarge).foregroundStyle(NxColors.muted).frame(maxWidth: .infinity, alignment: .leading)
                ChipDeReunion(insignia: PanelReunionRules.insignia(c))
                if !acciones.isEmpty { menu }
            }
            VStack(alignment: .leading, spacing: 4) {
                Text(ReunionesRules.titulo(tipo: r.tipo, titulo: r.titulo))
                    .font(NxType.headlineSmall)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                Text(PanelReunionRules.linea(dia: c.dia, hora: r.horaInicio, hoy: c.hoy, duracionMin: duracionMin, medio: r.medio, fuente: minuta.map { $0.fuente ?? "" }))
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            CarasReunion(personas: (r.asistentes ?? []).compactMap(\.user))
        }
    }

    private var menu: some View {
        Menu {
            ForEach(acciones, id: \.self) { a in
                Button(role: a.peligro ? .destructive : nil) { onAccion(a) } label: {
                    Label(PanelReunionRules.etiqueta(a, conMinuta: conHoja), systemImage: Self.icono(a))
                }
            }
        } label: {
            IconoDeMenuReunion()
        }
        .accessibilityLabel("Más de esta reunión")
        .accessibilityIdentifier("reunion-menu")
    }

    private static func icono(_ a: PanelReunionRules.Accion) -> String {
        switch a {
        case .pdf: return "doc.richtext"
        case .editar: return "pencil"
        case .correo: return "envelope"
        case .transcripcion: return "text.alignleft"
        case .notas: return "square.stack.3d.up"
        case .reescribir: return "arrow.counterclockwise"
        case .realizada: return "checkmark.circle"
        case .cancelar: return "nosign"
        case .borrar: return "trash"
        }
    }
}
