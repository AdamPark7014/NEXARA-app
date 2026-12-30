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
    /// Chico (48) junto a «Enviar» al contestar: el grande tapaba las propuestas.
    var chico = false
    let onPresionar: () -> Void
    let onGesto: (AsistenteIaRules.GestoMicrofono) -> Void
    let onSoltar: () -> Void
    let onManosLibres: () -> Void

    @State private var iniciado = false
    /// Vuelve a `false` también si el sistema corta el gesto (una llamada, la lista): ahí `onEnded` no llega.
    @GestureState private var presionando = false
    @Environment(\.accessibilityReduceMotion) private var reducirMovimiento

    var body: some View {
        ZStack {
            Circle().fill(grabando ? NxColors.danger : NxColors.brandSoft)
            Circle().strokeBorder(grabando ? Color.clear : NxColors.brand, lineWidth: 2)
            Image(systemName: "mic.fill")
                .font(.system(size: chico ? 20 : 38, weight: .semibold))
                .foregroundStyle(grabando ? Color.white : NxColors.brandText)
        }
        .frame(width: chico ? 48 : 96, height: chico ? 48 : 96)
        .scaleEffect(grabando ? 1.12 : 1)
        .animation(reducirMovimiento ? nil : .easeOut(duration: 0.15), value: grabando)
        .frame(width: chico ? 54 : 112, height: chico ? 54 : 112)
        .contentShape(Circle())
        .gesture(arrastre)
        .onChange(of: presionando) { _, sigue in
            if !sigue { soltar() }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(chico ? "Contestar con la voz" : "Dictar el encargo")
        .accessibilityHint("Mantén pulsado para hablar y suelta para transcribir. Con VoiceOver, toca dos veces para grabar sin mantener.")
        .accessibilityAddTraits(.isButton)
        .accessibilityAction { onManosLibres() }
        .accessibilityIdentifier("asistente-microfono")
    }

    private var arrastre: some Gesture {
        DragGesture(minimumDistance: 0)
            .updating($presionando) { _, estado, _ in estado = true }
            .onChanged { valor in
                if !iniciado {
                    iniciado = true
                    onPresionar()
                    return
                }
                onGesto(AsistenteIaRules.gesto(dx: Double(valor.translation.width), dy: Double(valor.translation.height)))
            }
            .onEnded { _ in soltar() }
    }

    private func soltar() {
        guard iniciado else { return }
        iniciado = false
        onSoltar()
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
    /// `nil`: el buscador sale solo con listas largas (más de 8).
    var conBusqueda: Bool? = nil
    /// «Otro…» con texto libre (20-12): lo que ya estaba escrito (`Otro: <texto>` sin el prefijo) y qué hacer con lo que
    /// se escriba. nil = la lista no ofrece «Otro…».
    var otroInicial: String = ""
    var onOtro: ((String) -> Void)? = nil
    var pistaOtro: String = "Otro…: escribe cuál es"
    var botonOtro: String = "Usar este"
    var maximoOtro: Int = OtroLibreRules.max
    let onElegir: (Int?) -> Void
    let onCancelar: () -> Void

    @State private var consulta = ""
    @State private var textoOtro = ""

    private var otroLimpio: String { textoOtro.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ") }
    private var otroValido: Bool { (OtroLibreRules.min...maximoOtro).contains(otroLimpio.count) }

    private var mostrarBuscador: Bool { conBusqueda ?? (opciones.count > 8) }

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
        // Con buscador la lista es larga y lleva teclado: toda la altura. Una lista corta abre a la mitad.
        NxSheet(title: titulo, size: mostrarBuscador ? .completa : .corta, scrolls: false, onCancel: onCancelar) {
            VStack(spacing: 0) {
                if mostrarBuscador { buscador }
                ScrollView {
                    VStack(spacing: 20) {
                        contenido
                        if onOtro != nil { campoOtro }
                    }
                    .padding(NxSpacing.screenH)
                }
                .scrollDismissesKeyboard(.interactively)
            }
        }
        .onAppear { if textoOtro.isEmpty { textoOtro = otroInicial } }
    }

    /// «¿No está en la lista?»: escribe cuál es (3 a 60 caracteres) y se guarda como `Otro: <texto>`.
    private var campoOtro: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("¿No está en la lista?")
                .font(NxType.titleSmall)
                .foregroundStyle(NxColors.fg2)
            TextField(pistaOtro, text: $textoOtro)
                .font(NxType.bodyLarge)
                .foregroundStyle(NxColors.fg)
                .tint(NxColors.brand)
                .textInputAutocapitalization(.sentences)
                .padding(.horizontal, 12)
                .frame(minHeight: NxMetrics.minTap)
                .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous)
                        .strokeBorder(NxColors.borderStrong, lineWidth: 1)
                )
                .accessibilityLabel(pistaOtro)
            if !textoOtro.isEmpty && !otroValido {
                Text(otroLimpio.count > maximoOtro
                     ? "Máximo \(maximoOtro) caracteres"
                     : "Escribe al menos \(OtroLibreRules.min) caracteres")
                    .font(NxType.bodySmall)
                    .foregroundStyle(CorePalette.red)
            }
            NxSecondaryButton(botonOtro, enabled: otroValido, fullWidth: true) {
                onOtro?(otroLimpio)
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

// MARK: - La tarjeta de una propuesta

/// Una propuesta editable: persona, cliente, tipo, fecha, duración, complejidad y todos los campos de «Asignar
/// actividad». Los cambios van al modelo (`editar`), que los junta con lo que mandó la IA al crear.
struct AsistenteTarjeta: View {
    private enum Hoja: String, Identifiable {
        case persona, cliente, proyecto, tipoDelArea, lugar, tarea, cuando, servicio, duracion, complejidad, prioridad, encargo

        var id: String { rawValue }
    }

    let propuesta: AsistentePropuesta
    /// Su lugar en la lista (desde 1). El `indice` de la propuesta es su identidad, no su posición.
    let numero: Int
    let total: Int
    @ObservedObject var modelo: AsistenteIaModelo

    @State private var hojaAbierta: Hoja?
    @State private var respuesta = ""
    @State private var cambiandoTipo = false

    init(propuesta: AsistentePropuesta, numero: Int, total: Int, modelo: AsistenteIaModelo) {
        self.propuesta = propuesta
        self.numero = numero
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

    private var caraDelResponsable: (nombre: String, url: String?)? {
        guard let id = propuesta.responsableId, let nombre = propuesta.responsableNombre else { return nil }
        return (nombre: nombre, url: modelo.persona(id: id)?.avatarUrl)
    }

    private var textoPara: String {
        if let nombre = propuesta.responsableNombre { return nombre }
        if let dicho = propuesta.textoResponsable { return "Dijiste «\(dicho)»: elegir…" }
        return "Elegir…"
    }

    private var textoCliente: String {
        if AsistenteIaRules.esInterna(propuesta) { return "Interna de la oficina" }
        if let nombre = propuesta.clienteNombre ?? propuesta.clienteDelProyecto?.nombre { return nombre }
        if propuesta.unico != nil, let nuevo = propuesta.clienteNuevo {
            return "\(nuevo) · \(textoDeNuevo(puedeCrear: modelo.opciones.altas?.cliente ?? true))"
        }
        if let nuevo = propuesta.clienteNuevo { return "«\(nuevo)» no está registrado" }
        return propuesta.textoCliente ?? "Sin cliente"
    }

    private func textoDeNuevo(puedeCrear: Bool) -> String {
        puedeCrear ? "nuevo, se crea al confirmar" : "nuevo, lo autoriza tu superior"
    }

    /// La API ya dijo el tipo por el cliente («Proyectos · Instalación»): se enseña ese y no los tipos internos, que a dos
    /// personas con el mismo trabajo les ponían nombres distintos.
    private var tipoPorNombre: Bool { propuesta.unico != nil || (propuesta.tipoNombre != nil && !cambiandoTipo) }

    /// El área va fija: solo se cambia por otro tipo de la misma.
    private var tiposDelArea: [(tipo: TipoActividad, nombre: String)] { modelo.tiposDelArea(de: propuesta) }

    /// Qué tarea o qué servicio: sobra cuando el nombre del tipo ya lo dice.
    private var pideSubtipo: Bool { propuesta.unico == nil && (!tipoPorNombre || propuesta.subtipo == nil) }

    private func pregunta(por clave: String) -> Bool {
        propuesta.preguntas.contains { $0.clave == clave }
    }

    private var proyectos: [AsistenteProyecto] { modelo.proyectos(para: propuesta) }

    private var sucursales: [AsistenteSucursal] { modelo.sucursales(para: propuesta) }

    private var faltaProyecto: Bool {
        propuesta.proyectoId == nil && propuesta.proyectoNuevo == nil && (AsistenteIaRules.llevaProyecto(propuesta) || pregunta(por: "proyecto"))
    }

    private var muestraProyecto: Bool {
        if AsistenteIaRules.llevaProyecto(propuesta) || propuesta.proyectoId != nil || faltaProyecto { return true }
        return propuesta.unico == nil && propuesta.clienteId != nil && !proyectos.isEmpty
    }

    private var textoProyecto: String {
        if propuesta.proyectoId != nil { return propuesta.proyectoNombre ?? "Elegido" }
        if let nuevo = propuesta.proyectoNuevo { return "\(nuevo) · \(textoDeNuevo(puedeCrear: modelo.opciones.altas?.proyecto ?? true))" }
        if !faltaProyecto { return "Sin proyecto" }
        if propuesta.unico != nil { return AsistenteIaRules.porElegir(propuesta, "proyecto") }
        return proyectos.isEmpty ? "Este cliente no tiene un proyecto activo" : AsistenteIaRules.porElegir(propuesta, "proyecto")
    }

    /// Sin proyectos de dónde elegir la fila solo informa (si ya trae uno, se puede quitar).
    private var accionDelProyecto: (() -> Void)? {
        if propuesta.unico == nil && proyectos.isEmpty && propuesta.proyectoId == nil { return nil }
        return { hojaAbierta = .proyecto }
    }

    private var muestraLugar: Bool {
        propuesta.lugar != nil || !sucursales.isEmpty || pregunta(por: "lugar")
    }

    private var textoLugar: String {
        guard let lugar = propuesta.lugar, let conNumero = AsistenteIaRules.lugarConNumero(propuesta) else { return AsistenteIaRules.porElegir(propuesta, "lugar") }
        // Con traslado, la dirección ya va en su renglón.
        guard propuesta.traslado == nil else { return conNumero }
        let completo = AsistenteIaRules.conDireccion(lugar, propuesta.lugarDireccion)
        return completo.hasPrefix(lugar) ? conNumero + completo.dropFirst(lugar.count) : completo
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

    private var avisos: [String] { AsistenteIaRules.avisosVisibles(propuesta) }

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
            NxFormGroup { filaCampo("Título", texto: ligar(\.titulo), lineas: 1...3) }
            tipoSeccion
            datosGrupo
            detalleDeTiempo
            notasSeccion
            pie
        }
        .disabled(bloqueada)
        .nxCard()
        .opacity(propuesta.yaCreada ? 0.8 : 1)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("asistente-propuesta-\(numero)")
        .sheet(item: $hojaAbierta) { cual in
            contenidoDeHoja(cual)
        }
    }

    @ViewBuilder
    private var encabezado: some View {
        if total > 1 {
            Text("\(numero) de \(total)" + (modelo.paraMi ? "" : (propuesta.responsableNombre.map { " · \($0)" } ?? "")))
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
            if tipoPorNombre {
                tipoDelCatalogo
            } else {
                filaDeChips {
                    ForEach(tipos) { tipo in
                        NxFiltroChipM3(label: tipo.title, selected: tipo == propuesta.tipo) {
                            modelo.elegirTipo(propuesta.indice, tipo)
                        }
                    }
                }
            }
            if !propuesta.razon.isEmpty {
                Text(propuesta.razon)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private var tipoDelCatalogo: some View {
        HStack(spacing: 8) {
            Text(AsistenteIaRules.nombreDelTipo(propuesta) ?? propuesta.tipo.title)
                .font(NxType.bodyLarge)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            if propuesta.unico == nil || tiposDelArea.count > 1 {
            Button {
                if propuesta.unico != nil { hojaAbierta = .tipoDelArea } else { cambiandoTipo = true }
            } label: {
                Text("Cambiar")
                    .font(NxType.labelLarge)
                    .foregroundStyle(NxColors.brandText)
                    .frame(minWidth: NxMetrics.minTap, minHeight: NxMetrics.minTap)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Cambiar el tipo")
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
    private func filaDato(
        _ titulo: String,
        valor: String,
        pendiente: Bool = false,
        cara: (nombre: String, url: String?)? = nil,
        accion: (() -> Void)?
    ) -> some View {
        Button {
            accion?()
        } label: {
            HStack(spacing: 12) {
                if let cara {
                    NxAvatar(nombre: cara.nombre, url: cara.url, size: 32, estilo: .persona)
                        .accessibilityHidden(true)
                }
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
        // Sin acción es un dato que se lee, no un botón apagado: con `.disabled` iOS lo deja casi borrado.
        .allowsHitTesting(accion != nil)
        .accessibilityElement(children: .combine)
        .accessibilityRemoveTraits(accion == nil ? .isButton : [])
        .accessibilityLabel("\(titulo): \(valor)")
        .accessibilityHint(accion == nil ? "" : "Toca para cambiarlo")
    }

    /// Un campo de texto como fila de la lista agrupada: la etiqueta chica arriba y lo escrito abajo (sin etiqueta que flota).
    private func filaCampo(_ titulo: String, texto: Binding<String>, lineas: ClosedRange<Int>) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(titulo)
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
            TextField(titulo, text: texto, prompt: Text("Escribe aquí").foregroundStyle(NxColors.muted), axis: .vertical)
                .lineLimit(lineas)
                .font(NxType.bodyLarge)
                .foregroundStyle(NxColors.fg)
                .tint(NxColors.brand)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 8)
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
        .accessibilityElement(children: .contain)
    }

    /// Sin la lista de clientes de la API no hay de dónde elegir: la fila solo informa.
    private var accionDelCliente: (() -> Void)? {
        if modelo.clientes.isEmpty || AsistenteIaRules.esInterna(propuesta) { return nil }
        return { hojaAbierta = .cliente }
    }

    private var textoServicio: String {
        AsistenteIaRules.tiposServicio.first { $0.id == propuesta.subtipo }?.etiqueta ?? "Elegir…"
    }

    /// Todo lo que se decide de la actividad, en UNA lista agrupada: cada fila abre su selector. Los chips quedan solo
    /// para el tipo (lo primero que se corrige); seis filas de chips apiladas eran un formulario de web encogido.
    private var datosGrupo: some View {
        NxFormGroup {
            if propuesta.tipo == .tarea && pideSubtipo {
                filaDato("Qué tarea", valor: propuesta.subtipo ?? "Elegir…", pendiente: propuesta.subtipo == nil) {
                    hojaAbierta = .tarea
                }
                NxInsetDivider()
            }
            if propuesta.tipo == .servicio && pideSubtipo {
                filaDato("Servicio", valor: textoServicio, pendiente: propuesta.subtipo == nil) {
                    hojaAbierta = .servicio
                }
                NxInsetDivider()
            }
            // La cara del responsable (paridad Android ronda 4), en cuanto hay uno elegido.
            if modelo.paraMi {
                // 3.17: al autoasignarse la actividad es de quien escribe; no se elige persona.
                filaDato("Para", valor: "Para ti", cara: caraDelResponsable, accion: nil)
            } else {
                filaDato("Para", valor: textoPara, pendiente: propuesta.responsableId == nil, cara: caraDelResponsable) {
                    hojaAbierta = .persona
                }
            }
            NxInsetDivider()
            filaDato("Cliente", valor: AsistenteIaRules.clientePorConfirmar(propuesta, textoCliente), pendiente: propuesta.tipo == .servicio && propuesta.clienteId == nil && !(propuesta.unico != nil && propuesta.clienteNuevo != nil), accion: accionDelCliente)
            filasDeDestino
            NxInsetDivider()
            filaDato("Cuándo", valor: textoCuando, pendiente: propuesta.dia == nil) {
                hojaAbierta = .cuando
            }
            NxInsetDivider()
            if modelo.paraMi {
                // Como el formulario de autoasignación: el tiempo lo calcula la API del título al crear.
                filaDato("Cuánto tiempo", valor: "Lo fija el sistema", accion: nil)
                NxInsetDivider()
            } else {
                filaDato("Cuánto tiempo", valor: AsistenteIaRules.textoDuracion(propuesta.duracionMin), pendiente: (propuesta.duracionMin ?? 0) <= 0) {
                    hojaAbierta = .duracion
                }
                NxInsetDivider()
                filaDato("Complejidad", valor: propuesta.complejidad?.label ?? "Sin definir") {
                    hojaAbierta = .complejidad
                }
                NxInsetDivider()
            }
            filaDato("Prioridad", valor: propuesta.prioridad) {
                hojaAbierta = .prioridad
            }
            if !modelo.paraMi, modelo.regla(de: propuesta).ofrecer {
                NxInsetDivider()
                filaDato("Encargo", valor: propuesta.encargo?.title ?? "Elegir…", pendiente: propuesta.encargo == nil) {
                    hojaAbierta = .encargo
                }
            }
        }
    }

    /// De qué proyecto es, a dónde van, sobre qué sistema y cuánto es de traslado: solo lo que aplica.
    @ViewBuilder
    private var filasDeDestino: some View {
        if muestraProyecto {
            NxInsetDivider()
            filaDato("Proyecto", valor: textoProyecto, pendiente: faltaProyecto, accion: accionDelProyecto)
        }
        if muestraLugar {
            NxInsetDivider()
            filaDato("Sucursal o lugar", valor: textoLugar, pendiente: propuesta.lugar == nil && pregunta(por: "lugar")) {
                hojaAbierta = .lugar
            }
        }
        if let sistema = propuesta.sistema {
            NxInsetDivider()
            filaDato("Sistema", valor: sistema, accion: nil)
        }
        if let traslado = propuesta.traslado {
            NxInsetDivider()
            filaDato("Traslado", valor: AsistenteIaRules.textoTraslado(traslado), accion: nil)
        }
    }

    /// Lo que explica el tiempo (de dónde salió) y, si lo cambiaste, el porqué.
    private var detalleDeTiempo: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let detalle = propuesta.duracionDetalle {
                Text(detalle)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if AsistenteIaRules.pideMotivoDeTiempo(propuesta) {
                NxFormGroup { filaCampo("¿Por qué cambias el tiempo?", texto: ligar(\.motivoCambioTiempo), lineas: 1...3) }
            }
        }
    }

    private var notasSeccion: some View {
        VStack(alignment: .leading, spacing: 8) {
            NxFormGroup { filaCampo("Indicaciones (opcional)", texto: ligar(\.indicaciones), lineas: 2...5) }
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
            Text("Queda en: \(AsistenteIaRules.quedaEn(propuesta, porAutorizar: modelo.solicitud(de: propuesta) != nil))")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.fg2)
                .fixedSize(horizontal: false, vertical: true)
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
        case .solicitada(let mensaje):
            VStack(alignment: .leading, spacing: 6) {
                NxStatusChip(text: "Por autorizar", tone: .warning)
                Text(mensaje)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
            }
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
            // La IA no entendió de qué es: se responde aquí mismo y se reinterpreta solo esta propuesta.
            if AsistenteIaRules.dudaPendiente(propuesta) != nil {
                TextField("Tu respuesta", text: $respuesta, prompt: Text("Ej.: de Hik-Connect, para dar soporte").foregroundStyle(NxColors.muted), axis: .vertical)
                    .lineLimit(1...3)
                    .font(NxType.bodyLarge)
                    .foregroundStyle(NxColors.fg)
                    .tint(NxColors.brand)
                    .padding(12)
                    .frame(minHeight: 48)
                    .overlay(RoundedRectangle(cornerRadius: 10).stroke(NxColors.borderStrong))
                    .disabled(propuesta.aclarando)
                    .accessibilityLabel("Tu respuesta")
                if let fallo = propuesta.falloAclaracion {
                    Text(fallo)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxTone.danger.fg)
                        .fixedSize(horizontal: false, vertical: true)
                }
                NxPrimaryButton(propuesta.aclarando ? "Entendiendo…" : "Responder", loading: propuesta.aclarando,
                                enabled: !AsistenteIaRules.limpio(respuesta).isEmpty && !propuesta.aclarando) {
                    modelo.aclarar(propuesta.indice, respuesta: respuesta)
                }
                .accessibilityIdentifier("asistente-responder-\(numero)")
            }
            // Una sola propuesta: «Asignar» vive fijo abajo de la hoja. Con varias, cada tarjeta lleva el suyo.
            if total > 1 {
                NxSecondaryButton(botonDeTarjeta, enabled: motivos.isEmpty && !modelo.contestando && !modelo.grabandoOTrabajando) {
                    modelo.crear(propuesta.indice)
                }
                .accessibilityIdentifier("asistente-asignar-\(numero)")
            }
        }
    }

    private var botonDeTarjeta: String {
        if case .fallo = propuesta.creacion { return "Reintentar" }
        if let pedido = modelo.solicitud(de: propuesta) { return AsistenteIaRules.textoSolicitar(pedido) }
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
                opciones: AsistenteIaRules.clientesDisponibles(propuesta, modelo.opciones).map {
                    AsistenteOpcion(
                        id: $0.id,
                        titulo: $0.nombre,
                        detalle: AsistenteIaRules.detalleDeCliente(modelo.opciones.sectores[$0.id])
                    )
                },
                seleccionado: propuesta.clienteId,
                opcionVacia: "Sin cliente",
                otroInicial: propuesta.unico == nil ? "" : (propuesta.clienteNuevo ?? ""),
                onOtro: propuesta.unico == nil ? nil : { nombre in
                    modelo.escribirCliente(propuesta.indice, nombre)
                    hojaAbierta = nil
                },
                pistaOtro: "Nombre del cliente nuevo",
                botonOtro: modelo.opciones.altas?.cliente == false ? "Solicitar este cliente" : "Usar cliente nuevo",
                maximoOtro: 200,
                onElegir: { id in
                    let elegido = modelo.clientes.first { $0.id == id }
                    modelo.elegirCliente(propuesta.indice, elegido)
                    hojaAbierta = nil
                },
                onCancelar: { hojaAbierta = nil }
            )
        case .proyecto:
            AsistenteSelectorSheet(
                titulo: "¿De qué proyecto es?",
                opciones: proyectos.map {
                    AsistenteOpcion(id: $0.id, titulo: $0.nombre, detalle: propuesta.clienteId == nil ? $0.clienteNombre : nil)
                },
                seleccionado: propuesta.proyectoId,
                opcionVacia: propuesta.unico == nil ? "Sin proyecto" : nil,
                textoVacio: "Este cliente no tiene proyectos activos. Escribe el nombre del nuevo.",
                otroInicial: propuesta.unico == nil ? "" : (propuesta.proyectoNuevo ?? ""),
                onOtro: propuesta.unico == nil ? nil : { nombre in
                    modelo.escribirProyecto(propuesta.indice, nombre)
                    hojaAbierta = nil
                },
                pistaOtro: "Nombre del proyecto nuevo",
                botonOtro: modelo.opciones.altas?.proyecto == false ? "Solicitar este proyecto" : "Usar proyecto nuevo",
                maximoOtro: 160,
                onElegir: { id in
                    let elegido = proyectos.first { $0.id == id }
                    modelo.elegirProyecto(propuesta.indice, elegido)
                    hojaAbierta = nil
                },
                onCancelar: { hojaAbierta = nil }
            )
        case .tipoDelArea:
            AsistenteSelectorSheet(
                titulo: "Tipo de \(propuesta.unico?.areaNombre ?? "")",
                opciones: tiposDelArea.enumerated().map { AsistenteOpcion(id: $0.offset + 1, titulo: $0.element.nombre) },
                seleccionado: tiposDelArea.firstIndex { $0.tipo.clave == propuesta.unico?.clave }.map { $0 + 1 },
                onElegir: { id in
                    let lista = tiposDelArea
                    if let id, lista.indices.contains(id - 1) {
                        modelo.elegirTipoDelArea(propuesta.indice, lista[id - 1].tipo)
                    }
                    hojaAbierta = nil
                },
                onCancelar: { hojaAbierta = nil }
            )
        case .lugar:
            AsistenteSelectorSheet(
                titulo: "¿A dónde van?",
                opciones: sucursales.map { AsistenteOpcion(id: $0.id, titulo: AsistenteIaRules.nombreConNumero($0), detalle: $0.direccion) },
                // Un lugar escrito a mano no es ninguna de la lista (-1): no se marca «Sin lugar».
                seleccionado: propuesta.sucursalId ?? (propuesta.lugar == nil ? nil : -1),
                opcionVacia: "Sin lugar",
                otroInicial: propuesta.sucursalId == nil ? (propuesta.lugar ?? "") : "",
                onOtro: { texto in
                    modelo.elegirLugar(propuesta.indice, texto)
                    hojaAbierta = nil
                },
                onElegir: { id in
                    let elegida = sucursales.first { $0.id == id }
                    modelo.elegirSucursal(propuesta.indice, elegida)
                    hojaAbierta = nil
                },
                onCancelar: { hojaAbierta = nil }
            )
        case .tarea:
            AsistenteSelectorSheet(
                titulo: "¿Qué tarea es?",
                opciones: CoreTareaTipo.all.enumerated().map { AsistenteOpcion(id: $0.offset + 1, titulo: $0.element.label) },
                seleccionado: CoreTareaTipo.all.firstIndex { $0.label == propuesta.subtipo }.map { $0 + 1 },
                otroInicial: OtroLibreRules.nombre(propuesta.subtipo),
                onOtro: { texto in
                    if let otro = OtroLibreRules.armar(texto) {
                        modelo.elegirSubtipo(propuesta.indice, otro)
                    }
                    hojaAbierta = nil
                },
                onElegir: { id in
                    if let id, CoreTareaTipo.all.indices.contains(id - 1) {
                        let etiqueta = CoreTareaTipo.all[id - 1].label
                        modelo.elegirSubtipo(propuesta.indice, etiqueta)
                    }
                    hojaAbierta = nil
                },
                onCancelar: { hojaAbierta = nil }
            )
        case .servicio:
            AsistenteSelectorSheet(
                titulo: "Tipo de servicio",
                opciones: AsistenteIaRules.tiposServicio.enumerated().map { AsistenteOpcion(id: $0.offset + 1, titulo: $0.element.etiqueta) },
                seleccionado: AsistenteIaRules.tiposServicio.firstIndex { $0.id == propuesta.subtipo }.map { $0 + 1 },
                onElegir: { id in
                    if let id, AsistenteIaRules.tiposServicio.indices.contains(id - 1) {
                        let servicio = AsistenteIaRules.tiposServicio[id - 1].id
                        modelo.elegirSubtipo(propuesta.indice, servicio)
                    }
                    hojaAbierta = nil
                },
                onCancelar: { hojaAbierta = nil }
            )
        case .duracion:
            AsistenteSelectorSheet(
                titulo: "¿Cuánto tiempo toma?",
                opciones: duraciones.map { AsistenteOpcion(id: $0, titulo: AsistenteIaRules.textoDuracion($0)) },
                seleccionado: propuesta.duracionMin,
                conBusqueda: false,
                onElegir: { minutos in
                    if let minutos { modelo.editar(propuesta.indice) { $0.duracionMin = minutos } }
                    hojaAbierta = nil
                },
                onCancelar: { hojaAbierta = nil }
            )
        case .complejidad:
            AsistenteSelectorSheet(
                titulo: "Complejidad",
                opciones: CoreComplejidad.allCases.enumerated().map { AsistenteOpcion(id: $0.offset + 1, titulo: $0.element.label) },
                seleccionado: propuesta.complejidad.flatMap { CoreComplejidad.allCases.firstIndex(of: $0) }.map { $0 + 1 },
                onElegir: { id in
                    if let id, CoreComplejidad.allCases.indices.contains(id - 1) {
                        let nivel = CoreComplejidad.allCases[id - 1]
                        modelo.editar(propuesta.indice) { $0.complejidad = nivel }
                    }
                    hojaAbierta = nil
                },
                onCancelar: { hojaAbierta = nil }
            )
        case .prioridad:
            AsistenteSelectorSheet(
                titulo: "Prioridad",
                opciones: AsistenteIaRules.prioridades.enumerated().map { AsistenteOpcion(id: $0.offset + 1, titulo: $0.element) },
                seleccionado: AsistenteIaRules.prioridades.firstIndex(of: propuesta.prioridad).map { $0 + 1 },
                onElegir: { id in
                    if let id, AsistenteIaRules.prioridades.indices.contains(id - 1) {
                        let prioridad = AsistenteIaRules.prioridades[id - 1]
                        modelo.editar(propuesta.indice) { $0.prioridad = prioridad }
                    }
                    hojaAbierta = nil
                },
                onCancelar: { hojaAbierta = nil }
            )
        case .encargo:
            AsistenteSelectorSheet(
                titulo: "Encargo",
                opciones: CoreAssignmentCharge.allCases.enumerated().map {
                    AsistenteOpcion(id: $0.offset + 1, titulo: $0.element.title, detalle: $0.element.help)
                },
                seleccionado: propuesta.encargo.flatMap { CoreAssignmentCharge.allCases.firstIndex(of: $0) }.map { $0 + 1 },
                onElegir: { id in
                    if let id, CoreAssignmentCharge.allCases.indices.contains(id - 1) {
                        let encargo = CoreAssignmentCharge.allCases[id - 1]
                        modelo.editar(propuesta.indice) { $0.encargo = encargo }
                    }
                    hojaAbierta = nil
                },
                onCancelar: { hojaAbierta = nil }
            )
        case .cuando:
            NxHojaCuando(
                titulo: "¿Cuándo?",
                dia: propuesta.dia ?? "",
                hora: horaEfectiva ?? propuesta.hora ?? CoreActivityRules.horaPorOmision,
                onCancelar: { hojaAbierta = nil },
                onListo: { dia, hora in
                    modelo.elegirCuando(propuesta.indice, dia: dia, hora: hora)
                    hojaAbierta = nil
                }
            )
        }
    }
}
