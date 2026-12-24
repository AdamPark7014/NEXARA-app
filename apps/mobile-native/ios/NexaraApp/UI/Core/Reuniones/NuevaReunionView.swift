import SwiftUI

/// Lo que se captura al convocar o al editar una reunión, y guardarlo. Gemelo de `NuevaReunionViewModel`.
@MainActor
final class NuevaReunionModelo: ObservableObject {
    /// La que se está cambiando; sin ella es una nueva.
    let editarId: Int?

    @Published var b: ReunionesAccionesRules.Borrador
    @Published var invitados: [ReunionesAccionesRules.InvitadoEditable] = []
    @Published private(set) var reunion: ReunionDetalle?
    @Published private(set) var errorReunion: String?
    /// Las videollamadas están encendidas en la empresa.
    @Published private(set) var hayVideo = false
    @Published private(set) var guardando = false
    /// Ya se tocó «Convocar»: desde ahí los campos mal puestos se marcan en rojo.
    @Published private(set) var intentado = false
    @Published private(set) var error: String?
    /// Quedó guardada, pero algo de lo extra no (los invitados de fuera o la videollamada).
    @Published var avisoAlGuardar: String?
    private(set) var guardadaId: Int?

    /// Lo que había al abrir: sirve para saber si hay algo que perder.
    private var base: ReunionesAccionesRules.Borrador
    private let repo = ReunionesRepository.shared

    init(editar: Int?) {
        editarId = editar
        let nuevo = ReunionesAccionesRules.borradorNuevo()
        base = nuevo
        b = nuevo
    }

    var editando: Bool { editarId != nil }
    var porVenir: Bool { !editando || reunion?.estado == "PROGRAMADA" }
    /// Se puede elegir «En persona» o «Videollamada».
    var cambiaMedio: Bool { hayVideo && porVenir && (!editando || reunion?.acceso?.videollamada == true) }
    var hayCambios: Bool { guardadaId == nil && (b != base || invitados.contains { !$0.vacio }) }
    /// Lo que se guarda de verdad: sin poder cambiar el medio, no se exige su hora.
    var aGuardar: ReunionesAccionesRules.Borrador {
        var x = b
        x.video = cambiaMedio && b.video
        x.invitados = ReunionesAccionesRules.invitadosParaEnviar(invitados)
        return x
    }

    func arrancar() async {
        async let video = LlamadasRepository.shared.activo()
        if editando, reunion == nil { await cargarReunion() }
        hayVideo = await video
    }

    /// Se pide al servidor (no a lo guardado en el teléfono): se corrige lo que hay ahora.
    func cargarReunion() async {
        guard let editarId else { return }
        errorReunion = nil
        do {
            let r = try await repo.reunion(id: editarId)
            base = ReunionesAccionesRules.borrador(de: r)
            b = base
            reunion = r
        } catch {
            if !Task.isCancelled { errorReunion = error.toUserMessage(fallback: "No se pudo abrir la reunión") }
        }
    }

    /// Cambiar a qué es: lo que ya se eligió de otro destino se olvida.
    func elegirDestino(_ clave: String) {
        guard b.destino != clave else { return }
        (b.destino, b.destinoId) = (clave, nil)
    }

    /// Regresa si quedó. Lo que falle después de guardarla se avisa, no la deshace.
    func guardar() async -> Bool {
        guard !guardando, guardadaId == nil else { return false } // el doble toque no crea dos reuniones
        intentado = true
        let final = aGuardar
        let malInvitado = editando ? nil : invitados.lazy.filter { !$0.vacio }.compactMap(ReunionesAccionesRules.errorDeInvitado).first
        error = ReunionesAccionesRules.motivoSinGuardar(final, esNueva: !editando) ?? malInvitado
        guard error == nil else { return false }
        guardando = true
        defer { guardando = false }
        do {
            let id = try await editando ? cambiarLaQueHay(final) : repo.crear(ReunionesAccionesRules.cuerpoNueva(final))
            var avisos: [String] = []
            if !editando, !final.invitados.isEmpty {
                do {
                    try await repo.guardarInvitados(reunionId: id, final.invitados)
                } catch {
                    avisos.append("No se guardaron los invitados de fuera: \(error.toUserMessage(fallback: "agrégalos desde la reunión"))")
                }
            }
            if cambiaMedio, final.video != (reunion?.videollamada == true) {
                do {
                    _ = try await repo.videollamada(reunionId: id, activa: final.video)
                } catch {
                    avisos.append(error.toUserMessage(fallback: "La reunión quedó, pero no se pudo hacer videollamada."))
                }
            }
            guardadaId = id
            avisoAlGuardar = avisos.isEmpty ? nil : avisos.joined(separator: "\n\n")
            NxHaptics.exito()
            return true
        } catch {
            self.error = error.toUserMessage(fallback: editando ? "No se pudo guardar la reunión" : "No se pudo convocar la reunión")
            NxHaptics.rechazo()
            return false
        }
    }

    private func cambiarLaQueHay(_ final: ReunionesAccionesRules.Borrador) async throws -> Int {
        guard let r = reunion else { throw CoreError.message("No se pudo abrir la reunión") }
        try await repo.cambiar(reunionId: r.id, ReunionesAccionesRules.cuerpoEdicion(final, porVenir: porVenir))
        if let lista = ReunionesAccionesRules.nuevaLista(r, elegidos: final.convocados, porVenir: porVenir) {
            try await repo.pasarLista(reunionId: r.id, lista, avisar: porVenir && final.avisar)
        }
        return r.id
    }
}

/// «Nueva reunión» y «Editar la reunión», igual que en la web y en Android: por dónde es, tipo, título, día y hora, de qué es y
/// quiénes. Nada se manda hasta tocar «Convocar» o «Guardar»; el servidor valida de verdad y su mensaje se enseña tal cual.
struct NuevaReunionView: View {
    let onAbrir: (Int) -> Void

    @StateObject private var modelo: NuevaReunionModelo
    @StateObject private var personas = ReunionPersonasFuente()
    @StateObject private var opciones = ReunionOpcionesFuente()
    @Environment(\.dismiss) private var salir

    @State private var eligiendoPersonas = false
    @State private var eligiendoDestino = false
    @State private var confirmaSalir = false

    init(editar: Int? = nil, onAbrir: @escaping (Int) -> Void) {
        self.onAbrir = onAbrir
        _modelo = StateObject(wrappedValue: NuevaReunionModelo(editar: editar))
    }

    private var b: ReunionesAccionesRules.Borrador { modelo.b }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                if !modelo.editando || modelo.reunion != nil {
                    formulario
                } else if let error = modelo.errorReunion {
                    NxErrorBlock(message: error, onRetry: { Task { await modelo.cargarReunion() } })
                } else {
                    NxSkeletonList(itemCount: 5, itemHeight: 64)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, 8)
            .padding(.bottom, 24)
        }
        .scrollDismissesKeyboard(.interactively)
        .safeAreaInset(edge: .bottom, spacing: 0) { if !modelo.editando || modelo.reunion != nil { dock } }
        .nxScreenBackground()
        // Con algo capturado, salir pregunta antes de tirarlo.
        .navigationBarBackButtonHidden(modelo.hayCambios)
        .toolbar {
            if modelo.hayCambios {
                ToolbarItem(placement: .topBarLeading) { Button("Cancelar") { confirmaSalir = true }.disabled(modelo.guardando) }
            }
        }
        .task { await modelo.arrancar() }
        .task { await personas.cargar() }
        .task { await opciones.cargar() }
        .sheet(isPresented: $eligiendoPersonas) {
            HojaPersonas(
                titulo: modelo.porVenir ? "¿Quién va?" : "¿Quién estuvo?", fuente: personas, elegidas: b.convocados,
                onCerrar: { eligiendoPersonas = false },
                onConfirmar: { ids in
                    modelo.b.convocados = ids
                    eligiendoPersonas = false
                }
            )
        }
        .sheet(isPresented: $eligiendoDestino) {
            HojaDestino(destino: b.destino, elegido: b.destinoId, fuente: opciones, onCerrar: { eligiendoDestino = false }) { id in
                modelo.b.destinoId = id
                eligiendoDestino = false
            }
        }
        .alert(modelo.editando ? "¿Salir sin guardar?" : "¿Salir sin convocar la reunión?", isPresented: $confirmaSalir) {
            Button("Salir", role: .destructive) { salir() }
            Button("Seguir editando", role: .cancel) {}
        } message: {
            Text("Se pierde lo que cambiaste.")
        }
        .alert(modelo.editando ? "Reunión guardada" : "Reunión convocada", isPresented: Binding(get: { modelo.avisoAlGuardar != nil }, set: { _ in })) {
            Button("Ver la reunión") {
                modelo.avisoAlGuardar = nil
                if let id = modelo.guardadaId { onAbrir(id) }
            }
        } message: {
            Text(modelo.avisoAlGuardar ?? "")
        }
    }

    private var dock: some View {
        NxPrimaryButton(modelo.editando ? "Guardar" : "Convocar", loading: modelo.guardando, enabled: !modelo.guardando) {
            NxHaptics.tick()
            Task {
                guard await modelo.guardar(), modelo.avisoAlGuardar == nil, let id = modelo.guardadaId else { return }
                onAbrir(id)
            }
        }
        .accessibilityIdentifier("reunion-guardar")
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 12)
        .background(NxColors.card)
        .overlay(alignment: .top) { Rectangle().fill(NxColors.border).frame(height: 0.5) }
    }

    // MARK: Los campos

    @ViewBuilder
    private var formulario: some View {
        if modelo.cambiaMedio {
            NxSegmented(options: ["En persona", "Videollamada"], selectedIndex: b.video ? 1 : 0) { i in
                NxHaptics.tick()
                modelo.b.video = i == 1
            }
        }
        if !modelo.editando { tipo }
        VStack(alignment: .leading, spacing: 4) {
            NxOutlinedCampo(label: modelo.editando ? "Título" : "Título (opcional)", text: $modelo.b.titulo, fondoEtiqueta: NxColors.surface)
            if modelo.intentado, modelo.editando, b.titulo.nilSiVacio == nil { rojo("Ponle un título.") }
        }
        cuando
        deQueEs
        quienes
        // En una que ya existe, los de fuera se cambian en sus datos.
        if !modelo.editando { deFuera }
        VStack(alignment: .leading, spacing: 4) {
            NxOutlinedCampo(label: "Agenda (opcional)", text: $modelo.b.agenda, multiline: true, minLines: 3, fondoEtiqueta: NxColors.surface)
            if !modelo.editando { chico("Si la dejas vacía, se pone la del tipo de reunión.") }
        }
        if modelo.porVenir {
            NxAgrupada {
                InterruptorDeReunion(
                    "Avisarles en su teléfono",
                    detalle: modelo.editando ? "Si cambia el día o la hora, y a quien se sume." : "Les llega con el día y la hora.",
                    encendido: b.avisar
                ) { modelo.b.avisar = $0 }
            }
        }
        if let error = modelo.error { ErrorDeHoja(texto: error).accessibilityIdentifier("reunion-error") }
    }

    private var tipo: some View {
        NxAgrupada(titulo: "Tipo de reunión") {
            ForEach(Array(ReunionesAccionesRules.tipos.enumerated()), id: \.element.clave) { i, t in
                if i > 0 { NxAgrupadaDivisor() }
                FilaElegible(titulo: t.nombre, detalle: t.detalle, elegida: b.tipo == t.clave) { modelo.b.tipo = t.clave }
            }
        }
    }

    private var cuando: some View {
        VStack(alignment: .leading, spacing: 6) {
            NxAgrupada(titulo: "Cuándo") {
                renglon("Día") {
                    DatePicker("Día", selection: dia, displayedComponents: .date).labelsHidden()
                }
                NxAgrupadaDivisor()
                renglon("Hora") {
                    if b.hora.isEmpty {
                        NxTextButton("Poner hora") { modelo.b.hora = ReunionesAccionesRules.horaPorOmision }
                    } else {
                        DatePicker("Hora", selection: hora, displayedComponents: .hourAndMinute).labelsHidden()
                    }
                }
            }
            .tint(NxColors.brand)
            .environment(\.timeZone, NxHoraMexico.zona)
            .environment(\.locale, Locale(identifier: "es_MX"))
            if modelo.intentado, modelo.aGuardar.video, b.hora.isEmpty {
                rojo(ReunionesAccionesRules.faltaHoraDeVideo)
            } else if modelo.aGuardar.video {
                chico("A esa hora les suena a todos en su app.")
            }
            if !modelo.editando, ReunionesAccionesRules.esDeDiaPasado(b.fecha) {
                chico("Ese día ya pasó. Se puede convocar igual, por ejemplo para anotar una junta de ayer.", NxColors.warningText)
            } else if !modelo.editando, ReunionesAccionesRules.esDeHoraPasada(b.fecha, b.hora) {
                chico("Esa hora ya pasó. Cámbiala si la junta todavía no empieza.", NxColors.warningText)
            }
        }
    }

    private var dia: Binding<Date> {
        Binding(get: { NxHoraMexico.fecha(b.fecha) ?? NxClock.now }, set: { modelo.b.fecha = NxHoraMexico.dia($0) })
    }

    private var hora: Binding<Date> {
        Binding(get: { ReunionesAccionesRules.fecha(hora: b.hora) }, set: { modelo.b.hora = ReunionesAccionesRules.hora(de: $0) })
    }

    @ViewBuilder
    private var deQueEs: some View {
        VStack(alignment: .leading, spacing: 8) {
            NxAgrupada(titulo: "¿De qué es?", pie: "Interna es una junta del equipo. Si es de un proyecto o de un cliente, se liga para que su minuta y acuerdos salgan ahí.") {
                ForEach(Array(ReunionesAccionesRules.destinos.enumerated()), id: \.element.clave) { i, d in
                    if i > 0 { NxAgrupadaDivisor() }
                    FilaElegible(titulo: d.nombre, elegida: b.destino == d.clave) { modelo.elegirDestino(d.clave) }
                }
            }
            if b.destino != "INTERNA" {
                NxAgrupada {
                    NxFila(titulo: nombreDelDestino ?? "Elegir \(ReunionesAccionesRules.etiquetaDeLista(b.destino).lowercased())", onClick: { eligiendoDestino = true })
                }
                .accessibilityIdentifier("reunion-elegir-destino")
                if modelo.intentado, !ReunionesAccionesRules.deQueEsCompleto(destino: b.destino, id: b.destinoId) { rojo("Elige a cuál.") }
            }
        }
    }

    private var nombreDelDestino: String? {
        guard let id = b.destinoId else { return nil }
        if let o = opciones.opciones.flatMap({ ReunionesAccionesRules.opciones($0, destino: b.destino).first { $0.id == id } }) { return o.nombre }
        return modelo.reunion?.deQueEs?.id == id ? ReunionesRules.deQueEs(modelo.reunion?.deQueEs) : nil
    }

    private var quienes: some View {
        let n = b.convocados.count
        return NxAgrupada(titulo: modelo.porVenir ? "Convocados" : "Estuvieron") {
            NxFila(titulo: n == 0 ? "Elegir personas" : ReunionesAccionesRules.personas(n), subtitulo: nombres, onClick: { eligiendoPersonas = true })
        }
        .accessibilityIdentifier("reunion-convocados")
    }

    private var nombres: String? {
        let yaEstaban = modelo.reunion?.asistentes ?? []
        let lista = b.convocados.sorted().compactMap { id in
            personas.personas.first { $0.id == id }?.nombre ?? yaEstaban.first { $0.userId == id }?.user?.nombre
        }
        if lista.isEmpty { return nil }
        return lista.count <= 3 ? lista.joined(separator: ", ") : "\(lista.prefix(2).joined(separator: ", ")) y \(lista.count - 2) más"
    }

    private var deFuera: some View {
        VStack(alignment: .leading, spacing: 8) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Invitados de fuera").font(NxV2Type.seccion).foregroundStyle(NxColors.fg).accessibilityAddTraits(.isHeader)
                chico("Alguien de otra empresa. No necesita cuenta.")
            }
            InvitadosEditor(lista: $modelo.invitados, mostrarErrores: modelo.intentado)
        }
    }

    private func renglon<C: View>(_ titulo: String, @ViewBuilder _ fin: () -> C) -> some View {
        HStack(spacing: 12) {
            Text(titulo).font(NxV2Type.cuerpo).foregroundStyle(NxColors.fg).frame(maxWidth: .infinity, alignment: .leading)
            fin()
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 6)
        .frame(minHeight: 52)
    }

    private func chico(_ texto: String, _ color: Color = NxColors.muted) -> some View {
        Text(texto).font(NxType.bodySmall).foregroundStyle(color).fixedSize(horizontal: false, vertical: true)
    }

    private func rojo(_ texto: String) -> some View { chico(texto, NxColors.dangerText) }
}

/// Un renglón que se elige de una lista corta: la palomita dice cuál.
private struct FilaElegible: View {
    let titulo: String
    var detalle: String?
    let elegida: Bool
    let onElegir: () -> Void

    var body: some View {
        Button {
            NxHaptics.tick()
            onElegir()
        } label: {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(titulo).font(NxV2Type.cuerpo).foregroundStyle(NxColors.fg)
                    if let detalle { Text(detalle).font(NxV2Type.secundario).foregroundStyle(NxColors.muted) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if elegida {
                    Image(systemName: "checkmark").font(.system(size: 17, weight: .semibold)).foregroundStyle(NxColors.brand).accessibilityHidden(true)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 8)
            .frame(minHeight: 52)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityAddTraits(elegida ? .isSelected : [])
    }
}

/// Los proyectos o clientes para «¿De qué es?», con buscador.
private struct HojaDestino: View {
    let destino: String
    let elegido: Int?
    @ObservedObject var fuente: ReunionOpcionesFuente
    let onCerrar: () -> Void
    let onElegir: (Int) -> Void

    @State private var consulta = ""

    var body: some View {
        let todas = fuente.opciones.map { ReunionesAccionesRules.opciones($0, destino: destino) } ?? []
        let q = ReunionesAccionesRules.normalizar(consulta)
        let lista = q.isEmpty ? todas : todas.filter { ReunionesAccionesRules.normalizar($0.nombre).contains(q) }
        NxSheet(title: "Elegir \(ReunionesAccionesRules.etiquetaDeLista(destino).lowercased())", size: .completa, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: 12) {
                NxSearchField(text: $consulta, placeholder: "Buscar")
                if fuente.opciones == nil, let fallo = fuente.fallo {
                    NxErrorBlock(message: fallo, onRetry: { Task { await fuente.cargar() } })
                } else if fuente.opciones == nil {
                    NxSkeletonList(itemCount: 6, itemHeight: 44)
                } else if lista.isEmpty {
                    Text(q.isEmpty ? "No hay nada que elegir aquí todavía." : "Nada se llama así.").font(NxType.bodyMedium).foregroundStyle(NxColors.muted).padding(.vertical, 16)
                } else {
                    LazyVStack(spacing: 0) {
                        ForEach(lista) { o in FilaElegible(titulo: o.nombre, detalle: o.detalle, elegida: o.id == elegido) { onElegir(o.id) } }
                    }
                }
            }
        }
        .task { await fuente.cargar() }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("hoja-destino")
    }
}
