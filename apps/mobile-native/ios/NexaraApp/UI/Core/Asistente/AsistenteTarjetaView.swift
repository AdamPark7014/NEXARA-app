import SwiftUI

// Las piezas de «Asignar con IA y por voz» (dirección v2, punto 4): la tarjeta editable de cada propuesta, los
// selectores (persona, cliente, tipo de tarea, cuándo), la onda en vivo y el micrófono de mantener-para-hablar.
// La hoja que las junta está en `AsignarConIaSheet.swift`; las reglas, en `AsistenteIaRules.swift`.

// MARK: - La onda en vivo

/// Barras con la altura de lo que capta el micrófono (0.06 a 1). Todas miden lo mismo de ancho.
struct AsistenteOnda: View {
    let niveles: [Double]

    var body: some View {
        GeometryReader { geo in
            HStack(alignment: .center, spacing: 3) {
                ForEach(Array(niveles.enumerated()), id: \.offset) { _, nivel in
                    Capsule()
                        .fill(NxColors.brand)
                        .frame(height: max(4, geo.size.height * CGFloat(min(max(nivel, 0.06), 1))))
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}

// MARK: - El micrófono

/// El micrófono de 88: mantener graba; soltar transcribe; deslizar arriba bloquea (manos libres); a la izquierda
/// cancela. Con VoiceOver (que no puede mantener) un doble toque empieza directamente en manos libres.
///
/// El botón se queda SIEMPRE en su sitio mientras se graba con el dedo puesto: si la grabación lo cambiara por otra
/// cosa, el gesto se cancelaría al instante y soltaría solo. Solo se va cuando ya no hace falta (manos libres,
/// transcribiendo, pensando).
struct AsistenteMicrofonoBoton: View {
    let grabando: Bool
    let onPresionar: () -> Void
    let onGesto: (AsistenteIaRules.GestoMicrofono) -> Void
    let onSoltar: () -> Void
    let onManosLibres: () -> Void

    @State private var iniciado = false
    @Environment(\.accessibilityReduceMotion) private var reducirMovimiento

    var body: some View {
        ZStack {
            Circle().fill(grabando ? NxColors.danger : NxColors.brandSoft)
            Circle().strokeBorder(grabando ? Color.clear : NxColors.brand, lineWidth: 2)
            Image(systemName: "mic.fill")
                .font(.system(size: 34, weight: .semibold))
                .foregroundStyle(grabando ? Color.white : NxColors.brandText)
        }
        .frame(width: 88, height: 88)
        .scaleEffect(grabando ? 1.12 : 1)
        .animation(reducirMovimiento ? nil : .easeOut(duration: 0.15), value: grabando)
        .frame(width: 104, height: 104)
        .contentShape(Circle())
        .gesture(arrastre)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Dictar el encargo")
        .accessibilityHint("Mantén pulsado para hablar y suelta para transcribir. Con VoiceOver, toca dos veces para grabar sin mantener.")
        .accessibilityAddTraits(.isButton)
        .accessibilityAction { onManosLibres() }
        .accessibilityIdentifier("asistente-microfono")
    }

    private var arrastre: some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { valor in
                if !iniciado {
                    iniciado = true
                    onPresionar()
                    return
                }
                onGesto(AsistenteIaRules.gesto(dx: Double(valor.translation.width), dy: Double(valor.translation.height)))
            }
            .onEnded { _ in
                guard iniciado else { return }
                iniciado = false
                onSoltar()
            }
    }
}

// MARK: - Selectores

/// Una opción de `AsistenteSelectorSheet`. El `id` 0 está reservado para «ninguna» (por ejemplo «Sin cliente»).
struct AsistenteOpcion: Identifiable, Equatable {
    let id: Int
    let titulo: String
    var detalle: String? = nil
}

/// Elegir de una lista con búsqueda: personas, clientes, tipos de tarea. `onElegir(nil)` = la opción vacía.
struct AsistenteSelectorSheet: View {
    let titulo: String
    let opciones: [AsistenteOpcion]
    var seleccionado: Int? = nil
    /// «Sin cliente»: una opción más arriba que deja el campo vacío.
    var opcionVacia: String? = nil
    /// Lo que se dice si la lista está vacía.
    var textoVacio: String = "No hay nada que elegir."
    let onElegir: (Int?) -> Void
    let onCancelar: () -> Void

    @State private var consulta = ""

    private var visibles: [AsistenteOpcion] {
        let buscado = AsistenteIaRules.normalizar(consulta)
        if buscado.isEmpty { return opciones }
        return opciones.filter { AsistenteIaRules.normalizar($0.titulo).contains(buscado) }
    }

    private var opcionesDeLista: [NxOpcion<Int>] {
        var lista: [NxOpcion<Int>] = []
        if let opcionVacia, consulta.isEmpty {
            lista.append(NxOpcion(id: 0, titulo: opcionVacia))
        }
        for opcion in visibles {
            lista.append(NxOpcion(id: opcion.id, titulo: opcion.titulo, detalle: opcion.detalle))
        }
        return lista
    }

    var body: some View {
        NxSheet(title: titulo, size: .completa, scrolls: false, onCancel: onCancelar) {
            VStack(spacing: 0) {
                if opciones.count > 8 { buscador }
                ScrollView {
                    contenido
                        .padding(NxSpacing.screenH)
                }
                .scrollDismissesKeyboard(.interactively)
            }
        }
    }

    private var buscador: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass")
                .foregroundStyle(NxColors.muted)
                .accessibilityHidden(true)
            TextField("Buscar", text: $consulta)
                .font(NxType.bodyLarge)
                .foregroundStyle(NxColors.fg)
                .tint(NxColors.brand)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
        }
        .padding(.horizontal, 12)
        .frame(minHeight: NxMetrics.minTap)
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous)
                .strokeBorder(NxColors.borderStrong, lineWidth: 1)
        )
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.top, 12)
    }

    @ViewBuilder
    private var contenido: some View {
        if opcionesDeLista.isEmpty {
            Text(opciones.isEmpty ? textoVacio : "Sin resultados para «\(consulta)».")
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.muted)
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
                .padding(.top, 32)
        } else {
            NxFormGroup {
                NxChoiceList(
                    opciones: opcionesDeLista,
                    seleccion: seleccionado ?? (opcionVacia != nil ? 0 : nil),
                    onSelect: { id in onElegir(id == 0 ? nil : id) }
                )
            }
        }
    }
}

/// «¿Cuándo?»: el día en un calendario y la hora en dos ruedas de 24 h (como toda la app). Todo en hora de México.
struct AsistenteCuandoSheet: View {
    let onListo: (String, String) -> Void
    let onCancelar: () -> Void

    @State private var fecha: Date
    @State private var horas: Int
    @State private var minutos: Int

    init(dia: String?, hora: String?, onListo: @escaping (String, String) -> Void, onCancelar: @escaping () -> Void) {
        self.onListo = onListo
        self.onCancelar = onCancelar
        let hoy = NxHoraMexico.fecha(NxHoraMexico.hoy()) ?? NxClock.now
        _fecha = State(initialValue: dia.flatMap { NxHoraMexico.fecha($0) } ?? hoy)
        let partes = (hora ?? CoreActivityRules.horaPorOmision).split(separator: ":").compactMap { Int($0) }
        let h = partes.count == 2 ? min(max(partes[0], 0), 23) : 10
        let m = partes.count == 2 ? min(max(partes[1], 0), 59) : 0
        _horas = State(initialValue: h)
        _minutos = State(initialValue: m)
    }

    var body: some View {
        NxSheet(
            title: "¿Cuándo?",
            actionLabel: "Listo",
            size: .alta,
            onCancel: onCancelar,
            onAction: {
                onListo(NxHoraMexico.dia(fecha), String(format: "%02d:%02d", horas, minutos))
            }
        ) {
            VStack(alignment: .leading, spacing: 16) {
                DatePicker("Día", selection: $fecha, displayedComponents: .date)
                    .datePickerStyle(.graphical)
                    .labelsHidden()
                    .tint(NxColors.brand)
                    .environment(\.timeZone, NxHoraMexico.zona)
                    .environment(\.locale, Locale(identifier: "es_MX"))
                Text("Hora de inicio")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg2)
                ruedas
            }
        }
    }

    private var ruedas: some View {
        HStack(spacing: 0) {
            Picker("Hora", selection: $horas) {
                ForEach(0..<24, id: \.self) { valor in
                    Text(String(format: "%02d", valor)).tag(valor)
                }
            }
            .pickerStyle(.wheel)
            .labelsHidden()
            .frame(maxWidth: .infinity)
            Text(":")
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
                .accessibilityHidden(true)
            Picker("Minutos", selection: $minutos) {
                ForEach(0..<60, id: \.self) { valor in
                    Text(String(format: "%02d", valor)).tag(valor)
                }
            }
            .pickerStyle(.wheel)
            .labelsHidden()
            .frame(maxWidth: .infinity)
        }
        .frame(height: 130)
        .clipped()
    }
}

// MARK: - La tarjeta de una propuesta

/// Una propuesta editable: persona, cliente, tipo, fecha, duración, complejidad y todos los campos de «Asignar
/// actividad». Los cambios van al modelo (`editar`), que los junta con lo que mandó la IA al crear.
struct AsistenteTarjeta: View {
    private enum Hoja: String, Identifiable {
        case persona, cliente, tarea, cuando

        var id: String { rawValue }
    }

    let propuesta: AsistentePropuesta
    let total: Int
    @ObservedObject var modelo: AsistenteIaModelo

    @State private var hojaAbierta: Hoja?

    init(propuesta: AsistentePropuesta, total: Int, modelo: AsistenteIaModelo) {
        self.propuesta = propuesta
        self.total = total
        self.modelo = modelo
    }

    // MARK: Lo que se calcula

    private var hoy: String { NxHoraMexico.hoy() }

    private var manana: String { AsistenteIaRules.diaSiguiente(hoy) ?? hoy }

    private var persona: AsistentePersona? { modelo.persona(id: propuesta.responsableId) }

    private var horaEfectiva: String? {
        AsistenteIaRules.horaEfectiva(propuesta, entrada: persona?.horaEntrada)
    }

    private var tipos: [CoreActivityKind] {
        var lista = modelo.tiposPermitidos(para: propuesta)
        if !lista.contains(propuesta.tipo) { lista.append(propuesta.tipo) }
        return lista
    }

    private var duraciones: [Int] {
        var lista = AsistenteIaRules.duracionesMin
        if let actual = propuesta.duracionMin, !lista.contains(actual) {
            lista.append(actual)
            lista.sort()
        }
        return lista
    }

    private var motivos: [String] { modelo.bloqueos(de: propuesta) }

    private var textoPara: String {
        if let nombre = propuesta.responsableNombre { return nombre }
        if let dicho = propuesta.textoResponsable { return "Dijiste «\(dicho)»: elegir…" }
        return "Elegir…"
    }

    private var textoCliente: String {
        if let nombre = propuesta.clienteNombre { return nombre }
        if let nuevo = propuesta.clienteNuevo { return "«\(nuevo)» no está registrado" }
        return propuesta.textoCliente ?? "Sin cliente"
    }

    private var textoCuando: String {
        var texto = AsistenteIaRules.textoCuando(dia: propuesta.dia, hora: horaEfectiva, hoy: hoy)
        if propuesta.dia != nil, let limite = propuesta.compromiso {
            texto += " · a más tardar \(limite)"
        }
        return texto
    }

    private var ayudantesTexto: String {
        propuesta.ayudantes.map { $0.nombre }.joined(separator: ", ")
    }

    private var avisos: [String] {
        var vistos = Set<String>()
        return propuesta.avisos.filter { vistos.insert($0).inserted }
    }

    private var bloqueada: Bool { propuesta.yaCreada || propuesta.creandose }

    private func ligar<T>(_ ruta: WritableKeyPath<AsistentePropuesta, T>) -> Binding<T> {
        Binding(
            get: { propuesta[keyPath: ruta] },
            set: { valor in
                modelo.editar(propuesta.indice) { $0[keyPath: ruta] = valor }
            }
        )
    }

    // MARK: Vista

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            encabezado
            NxOutlinedCampo(label: "Título", text: ligar(\.titulo), multiline: true, minLines: 1)
            tipoSeccion
            datosGrupo
            diaRapido
            tiempoSeccion
            ajustesSeccion
            notasSeccion
            pie
        }
        .disabled(bloqueada)
        .nxCard()
        .opacity(propuesta.yaCreada ? 0.8 : 1)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("asistente-propuesta-\(propuesta.indice + 1)")
        .sheet(item: $hojaAbierta) { cual in
            contenidoDeHoja(cual)
        }
    }

    @ViewBuilder
    private var encabezado: some View {
        if total > 1 {
            Text("Actividad \(propuesta.indice + 1) de \(total)")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
        }
    }

    private func etiqueta(_ texto: String) -> some View {
        Text(texto)
            .font(NxType.titleSmall)
            .foregroundStyle(NxColors.fg2)
            .accessibilityAddTraits(.isHeader)
    }

    private func filaDeChips<Contenido: View>(@ViewBuilder _ contenido: () -> Contenido) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) { contenido() }
        }
        // El último chip que no cabe se desvanece en el borde en vez de salir cortado a media palabra («1 h 3»).
        .mask(
            LinearGradient(
                stops: [
                    .init(color: .black, location: 0),
                    .init(color: .black, location: 0.9),
                    .init(color: .clear, location: 1),
                ],
                startPoint: .leading,
                endPoint: .trailing
            )
        )
    }

    private var tipoSeccion: some View {
        VStack(alignment: .leading, spacing: 8) {
            etiqueta("Tipo")
            filaDeChips {
                ForEach(tipos) { tipo in
                    NxFiltroChipM3(label: tipo.title, selected: tipo == propuesta.tipo) {
                        modelo.elegirTipo(propuesta.indice, tipo)
                    }
                }
            }
            if !propuesta.razon.isEmpty {
                Text(propuesta.razon)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if propuesta.tipo == .servicio {
                filaDeChips {
                    ForEach(AsistenteIaRules.tiposServicio, id: \.id) { servicio in
                        NxFiltroChipM3(label: servicio.etiqueta, selected: propuesta.subtipo == servicio.id) {
                            modelo.editar(propuesta.indice) { $0.subtipo = servicio.id }
                        }
                    }
                }
            }
        }
    }

    private var chevron: some View {
        Image(systemName: "chevron.right")
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(NxColors.muted)
            .accessibilityHidden(true)
    }

    /// Una fila del grupo de datos: la etiqueta chica arriba y el valor abajo.
    private func filaDato(_ titulo: String, valor: String, pendiente: Bool = false, accion: (() -> Void)?) -> some View {
        Button {
            accion?()
        } label: {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(titulo)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                    Text(valor)
                        .font(NxType.bodyLarge)
                        .foregroundStyle(pendiente ? NxTone.warning.fg : NxColors.fg)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if accion != nil { chevron }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(accion == nil)
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(titulo): \(valor)")
        .accessibilityHint(accion == nil ? "" : "Toca para cambiarlo")
    }

    /// Sin la lista de clientes de la API no hay de dónde elegir: la fila solo informa.
    private var accionDelCliente: (() -> Void)? {
        if modelo.clientes.isEmpty { return nil }
        return { hojaAbierta = .cliente }
    }

    private var datosGrupo: some View {
        NxFormGroup {
            if propuesta.tipo == .tarea {
                filaDato("Qué tarea", valor: propuesta.subtipo ?? "Elegir…", pendiente: propuesta.subtipo == nil) {
                    hojaAbierta = .tarea
                }
                NxInsetDivider()
            }
            filaDato("Para", valor: textoPara, pendiente: propuesta.responsableId == nil) {
                hojaAbierta = .persona
            }
            NxInsetDivider()
            filaDato("Cliente", valor: textoCliente, pendiente: propuesta.tipo == .servicio && propuesta.clienteId == nil, accion: accionDelCliente)
            if let proyecto = propuesta.proyectoNombre {
                NxInsetDivider()
                filaDato("Proyecto", valor: proyecto, accion: nil)
            }
            NxInsetDivider()
            filaDato("Cuándo", valor: textoCuando, pendiente: propuesta.dia == nil) {
                hojaAbierta = .cuando
            }
        }
    }

    private var diaRapido: some View {
        filaDeChips {
            NxFiltroChipM3(label: "Hoy", selected: propuesta.dia == hoy) {
                modelo.elegirDia(propuesta.indice, dia: hoy)
            }
            NxFiltroChipM3(label: "Mañana", selected: propuesta.dia == manana) {
                modelo.elegirDia(propuesta.indice, dia: manana)
            }
        }
    }

    private var tiempoSeccion: some View {
        VStack(alignment: .leading, spacing: 8) {
            etiqueta("Cuánto tiempo")
            filaDeChips {
                ForEach(duraciones, id: \.self) { minutos in
                    NxFiltroChipM3(label: AsistenteIaRules.textoDuracion(minutos), selected: propuesta.duracionMin == minutos) {
                        modelo.editar(propuesta.indice) { $0.duracionMin = minutos }
                    }
                }
            }
            if let detalle = propuesta.duracionDetalle {
                Text(detalle)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if AsistenteIaRules.pideMotivoDeTiempo(propuesta) {
                NxOutlinedCampo(label: "¿Por qué cambias el tiempo?", text: ligar(\.motivoCambioTiempo), multiline: true, minLines: 1)
            }
        }
    }

    private var ajustesSeccion: some View {
        VStack(alignment: .leading, spacing: 8) {
            etiqueta("Complejidad")
            filaDeChips {
                ForEach(CoreComplejidad.allCases) { nivel in
                    NxFiltroChipM3(label: nivel.label, selected: propuesta.complejidad == nivel) {
                        modelo.editar(propuesta.indice) { $0.complejidad = nivel }
                    }
                }
            }
            etiqueta("Prioridad")
            filaDeChips {
                ForEach(AsistenteIaRules.prioridades, id: \.self) { prioridad in
                    NxFiltroChipM3(label: prioridad, selected: propuesta.prioridad == prioridad) {
                        modelo.editar(propuesta.indice) { $0.prioridad = prioridad }
                    }
                }
            }
            if modelo.regla(de: propuesta).ofrecer {
                etiqueta("Encargo")
                filaDeChips {
                    ForEach(CoreAssignmentCharge.allCases) { encargo in
                        NxFiltroChipM3(label: encargo.title, selected: propuesta.encargo == encargo) {
                            modelo.editar(propuesta.indice) { $0.encargo = encargo }
                        }
                    }
                }
            }
        }
    }

    private var notasSeccion: some View {
        VStack(alignment: .leading, spacing: 8) {
            NxOutlinedCampo(label: "Indicaciones (opcional)", text: ligar(\.indicaciones), multiline: true, minLines: 2)
            if !propuesta.herramientas.isEmpty {
                Text("Lleva: \(propuesta.herramientas.joined(separator: ", "))")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if !propuesta.ayudantes.isEmpty {
                Text("Con: \(ayudantesTexto)")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            ForEach(avisos, id: \.self) { aviso in
                HStack(alignment: .top, spacing: 6) {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .font(.system(size: 12))
                        .foregroundStyle(NxTone.warning.fg)
                        .padding(.top, 2)
                        .accessibilityHidden(true)
                    Text(aviso)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxTone.warning.fg)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    // MARK: El pie: lo que impide crearla, o el resultado

    @ViewBuilder
    private var pie: some View {
        switch propuesta.creacion {
        case .creada:
            pieCreada
        case .enCola:
            NxStatusChip(text: "Guardada: se envía al volver la señal", tone: .warning)
        case .creando:
            HStack(spacing: 8) {
                ProgressView().controlSize(.small).tint(NxColors.brand)
                Text("Asignando…")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg2)
            }
            .accessibilityElement(children: .combine)
        case .pendiente, .fallo:
            pieEditable
        }
    }

    private var pieCreada: some View {
        VStack(alignment: .leading, spacing: 6) {
            NxStatusChip(text: "Asignada", tone: .success, systemImage: "checkmark")
            if let nota = propuesta.avisoPosterior {
                Text(nota)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxTone.warning.fg)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    @ViewBuilder
    private var pieEditable: some View {
        VStack(alignment: .leading, spacing: 8) {
            if case .fallo(let mensaje) = propuesta.creacion {
                Text(mensaje)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxTone.danger.fg)
                    .fixedSize(horizontal: false, vertical: true)
            }
            ForEach(motivos, id: \.self) { motivo in
                Text("• \(motivo)")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxTone.warning.fg)
                    .fixedSize(horizontal: false, vertical: true)
            }
            // Una sola propuesta: «Asignar» vive fijo abajo de la hoja. Con varias, cada tarjeta lleva el suyo.
            if total > 1 {
                NxSecondaryButton(botonDeTarjeta, enabled: motivos.isEmpty) {
                    modelo.crear(propuesta.indice)
                }
                .accessibilityIdentifier("asistente-asignar-\(propuesta.indice + 1)")
            }
        }
    }

    private var botonDeTarjeta: String {
        if case .fallo = propuesta.creacion { return "Reintentar" }
        return "Asignar esta"
    }

    // MARK: Selectores

    @ViewBuilder
    private func contenidoDeHoja(_ cual: Hoja) -> some View {
        switch cual {
        case .persona:
            AsistenteSelectorSheet(
                titulo: "¿A quién se la asignas?",
                opciones: modelo.personas
                    .sorted { $0.nombre.localizedCaseInsensitiveCompare($1.nombre) == .orderedAscending }
                    .map { AsistenteOpcion(id: $0.id, titulo: $0.nombre) },
                seleccionado: propuesta.responsableId,
                textoVacio: "No se pudo cargar a las personas. Revisa tu conexión.",
                onElegir: { id in
                    if let id, let elegida = modelo.persona(id: id) {
                        modelo.elegirPersona(propuesta.indice, elegida)
                    }
                    hojaAbierta = nil
                },
                onCancelar: { hojaAbierta = nil }
            )
        case .cliente:
            AsistenteSelectorSheet(
                titulo: "Cliente",
                opciones: modelo.clientes.map { AsistenteOpcion(id: $0.id, titulo: $0.nombre) },
                seleccionado: propuesta.clienteId,
                opcionVacia: "Sin cliente",
                onElegir: { id in
                    let elegido = modelo.clientes.first { $0.id == id }
                    modelo.elegirCliente(propuesta.indice, elegido)
                    hojaAbierta = nil
                },
                onCancelar: { hojaAbierta = nil }
            )
        case .tarea:
            AsistenteSelectorSheet(
                titulo: "¿Qué tarea es?",
                opciones: CoreTareaTipo.all.enumerated().map { AsistenteOpcion(id: $0.offset + 1, titulo: $0.element.label) },
                seleccionado: CoreTareaTipo.all.firstIndex { $0.label == propuesta.subtipo }.map { $0 + 1 },
                onElegir: { id in
                    if let id, CoreTareaTipo.all.indices.contains(id - 1) {
                        let etiqueta = CoreTareaTipo.all[id - 1].label
                        modelo.editar(propuesta.indice) { $0.subtipo = etiqueta }
                    }
                    hojaAbierta = nil
                },
                onCancelar: { hojaAbierta = nil }
            )
        case .cuando:
            AsistenteCuandoSheet(
                dia: propuesta.dia,
                hora: horaEfectiva ?? propuesta.hora,
                onListo: { dia, hora in
                    modelo.elegirCuando(propuesta.indice, dia: dia, hora: hora)
                    hojaAbierta = nil
                },
                onCancelar: { hojaAbierta = nil }
            )
        }
    }
}
