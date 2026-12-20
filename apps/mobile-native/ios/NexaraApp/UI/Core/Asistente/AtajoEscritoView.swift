import SwiftUI

// «Escribe el atajo» de Atajos (Adam, 20-12-2026): persona + una línea de texto → «Entendí: …» → «Aplicar». Usa la misma
// puerta de «Asignar con IA» (`ai/asistente/interpretar`); la IA solo propone y crear pide un toque en «Aplicar».
// Las reglas viven en `AtajoEscritoRules` (con pruebas); aquí solo el estado y la tarjeta.

// MARK: - Estado

@MainActor
final class AtajoEscritoModelo: ObservableObject {
    enum Fase: Equatable {
        case reposo, interpretando, entendido, creando, listo
    }

    @Published var texto = ""
    @Published private(set) var fase: Fase = .reposo
    @Published private(set) var persona: AsistentePersona?
    @Published private(set) var personas: [AsistentePersona] = []
    @Published private(set) var propuestas: [AsistentePropuesta] = []
    /// Lo que dice la IA cuando aclara o no entendió, o por qué no se pudo (sin señal…).
    @Published private(set) var mensaje: String?
    @Published private(set) var aclaracion: String?
    /// Resultado de «Aplicar»: cuántas quedaron, cuántas faltan por revisar y qué falló.
    @Published private(set) var creadas = 0
    @Published private(set) var pendientes = 0
    @Published private(set) var fallos: [String] = []
    @Published private(set) var avisos: [String] = []

    /// Se llama cada vez que una actividad queda creada (las listas de atrás se recargan).
    var alCrear: (() -> Void)?

    private let repositorio = AsistenteIaRepository.shared
    private var tarea: Task<Void, Never>?
    private var cargando = false
    private var idsCreados: [Int] = []
    /// La persona para la que se pidió la lectura que está en pantalla.
    private var personaDeLaLectura: Int?

    // MARK: Lo que la tarjeta pregunta

    var ocupado: Bool { fase == .interpretando || fase == .creando }

    var listas: [AsistentePropuesta] {
        propuestas.filter { !$0.yaCreada && motivos(de: $0).isEmpty }
    }

    func motivos(de propuesta: AsistentePropuesta) -> [String] {
        AtajoEscritoRules.motivos(propuesta, persona: persona, permitidos: tiposPermitidos())
    }

    private func tiposPermitidos() -> [CoreActivityKind] {
        CoreActivityRules.kindsForAssignment(creator: SessionStore.shared.currentUser, targetEmail: persona?.email)
    }

    // MARK: Cargar y elegir

    /// Las personas a las que se les puede asignar (con su correo y hora de entrada para las reglas).
    func cargarPersonas() async {
        guard personas.isEmpty, !cargando else { return }
        cargando = true
        defer { cargando = false }
        if let lista = try? await repositorio.personas() { personas = lista }
        // Si la persona se eligió antes de que llegara la lista, se completa con su correo.
        if let actual = persona, let completa = personas.first(where: { $0.id == actual.id }) { persona = completa }
    }

    func elegirPersona(_ nueva: AsistentePersona) {
        guard persona?.id != nueva.id else { return }
        persona = nueva
        invalidar(aviso: fase == .entendido ? AtajoEscritoRules.mensajeCambioPersona : nil)
    }

    /// Desde fuera (el «Quién» del formato): solo el id y el nombre; si ya llegó la lista, se usa la completa.
    func elegirPersona(id: Int, nombre: String) {
        if let completa = personas.first(where: { $0.id == id }) {
            elegirPersona(completa)
        } else {
            elegirPersona(AsistentePersona(id: id, nombre: nombre, email: nil, horaEntrada: nil))
        }
    }

    /// El texto cambió: la lectura de antes ya no vale.
    func textoCambio() {
        if texto.count > AtajoEscritoRules.maxLargo { texto = String(texto.prefix(AtajoEscritoRules.maxLargo)) }
        if fase == .entendido || fase == .listo { invalidar(aviso: nil) }
        else if mensaje != nil && fase == .reposo { mensaje = nil }
    }

    private func invalidar(aviso: String?) {
        tarea?.cancel()
        propuestas = []
        aclaracion = nil
        creadas = 0
        pendientes = 0
        fallos = []
        avisos = []
        fase = .reposo
        mensaje = aviso
    }

    /// «Escribir otro»: deja la tarjeta como nueva (la persona se queda).
    func nuevo() {
        texto = ""
        invalidar(aviso: nil)
    }

    // MARK: Interpretar

    func interpretar() {
        guard !ocupado else { return }
        if let falta = AtajoEscritoRules.faltaParaInterpretar(texto: texto, personaNombre: persona?.nombre) {
            mensaje = falta
            return
        }
        guard let persona else { return }
        let consulta = AtajoEscritoRules.textoParaPersona(nombre: persona.nombre, texto: texto)
        propuestas = []
        aclaracion = nil
        mensaje = nil
        fase = .interpretando
        personaDeLaLectura = persona.id
        tarea?.cancel()
        tarea = Task { [weak self] in
            await self?.pedir(consulta, persona: persona)
        }
    }

    private func pedir(_ consulta: String, persona: AsistentePersona) async {
        do {
            let respuesta = try await repositorio.interpretar(consulta)
            guard !Task.isCancelled else { return }
            // Cambió de persona mientras la IA pensaba: esa lectura es de otra.
            guard self.persona?.id == persona.id, personaDeLaLectura == persona.id else {
                fase = .reposo
                mensaje = AtajoEscritoRules.mensajeCambioPersona
                return
            }
            let nuevas = AtajoEscritoRules.propuestas(respuesta, persona: self.persona ?? persona)
            let nota = AsistenteIaRules.limpio(respuesta.aclaracion)
            if nuevas.isEmpty {
                fase = .reposo
                mensaje = nota.isEmpty ? AtajoEscritoRules.mensajeNoEntendi : nota
                return
            }
            propuestas = nuevas
            aclaracion = nota.isEmpty ? nil : nota
            fase = .entendido
        } catch {
            guard !Task.isCancelled else { return }
            fase = .reposo
            mensaje = AsistenteIaRules.clasificar(error).mensaje
        }
    }

    // MARK: Aplicar

    /// Crea las propuestas que no tienen motivos (una por una). Las demás se terminan en el formulario de la persona.
    func aplicar() {
        guard fase == .entendido, let destino = persona else { return }
        let indices = listas.map { $0.indice }
        guard !indices.isEmpty else { return }
        let restantes = propuestas.count - indices.count
        fase = .creando
        creadas = 0
        fallos = []
        avisos = []
        pendientes = restantes
        tarea?.cancel()
        tarea = Task { [weak self] in
            guard let self else { return }
            for indice in indices {
                await self.crearUna(indice, destino: destino)
            }
            self.terminar()
        }
    }

    private func terminar() {
        if creadas > 0 { ofrecerDeshacer() }
        fase = .listo
    }

    private func crearUna(_ indice: Int, destino: AsistentePersona) async {
        guard let propuesta = propuestas.first(where: { $0.indice == indice }), !propuesta.yaCreada else { return }
        let cuerpo = AsistenteIaRules.payloadFinal(
            propuesta,
            entradaDelResponsable: destino.horaEntrada,
            destinoEmail: destino.email
        )
        do {
            let resultado = try await repositorio.crear(cuerpo, paraMi: false)
            switch resultado {
            case .enCola:
                // Sin señal: queda en la cola y se manda al volver.
                creadas += 1
                avisos.append("Sin conexión: «\(propuesta.titulo)» se manda cuando vuelva la señal.")
            case .creada(let id):
                creadas += 1
                idsCreados.append(id)
                if let nota = await sumarAlEquipo(actividad: id, propuesta: propuesta, cuerpo: cuerpo, destinoEmail: destino.email) {
                    avisos.append(nota)
                }
                if let comercial = AsistenteIaRules.ligaComercial(propuesta) {
                    do {
                        try await repositorio.ligarComercial(actividad: id, clienteFinalId: comercial)
                    } catch {
                        avisos.append("Se creó, pero no quedó en Comercial. Lígala desde su detalle.")
                    }
                }
                alCrear?()
            }
            NxHaptics.exito()
        } catch {
            fallos.append("«\(propuesta.titulo)»: \(error.toUserMessage(fallback: "No se pudo crear la actividad"))")
        }
    }

    /// Como «Asignar actividad»: LEAD y ayudantes con el tiempo estimado. Si falla, la actividad ya existe: se dice.
    private func sumarAlEquipo(
        actividad: Int,
        propuesta: AsistentePropuesta,
        cuerpo: [String: AsistenteJson],
        destinoEmail: String?
    ) async -> String? {
        let pasos = AsistenteIaRules.pasosEquipo(propuesta, payload: cuerpo, destinoEmail: destinoEmail)
        for paso in pasos {
            do {
                try await CoreRepository.shared.addTeamMember(
                    activityId: actividad,
                    userId: paso.userId,
                    rol: paso.rol,
                    indicaciones: paso.indicaciones,
                    horasPlan: paso.horasPlan
                )
            } catch {
                return "La actividad se creó, pero no se guardó el equipo: \(error.toUserMessage()). Ponlo desde la actividad."
            }
        }
        return nil
    }

    private func ofrecerDeshacer() {
        guard !idsCreados.isEmpty else { return }
        let total = idsCreados.count
        DeshacerCentro.shared.ofrecer(
            total == 1 ? "Actividad asignada" : "\(total) actividades asignadas",
            tipo: DeshacerCentro.tipoActividad,
            ids: idsCreados,
            detalle: "Le avisamos en unos segundos"
        )
        idsCreados = []
    }
}

// MARK: - Tarjeta

/// «Escribe el atajo»: la persona, el encargo en una línea y lo que la IA entendió. Solo se pinta cuando la API dice
/// que esta cuenta puede usar «Asignar con IA» (`AsistenteIaAcceso`).
struct AtajoEscritoCard: View {
    @ObservedObject var modelo: AtajoEscritoModelo
    /// Para lo que no se pudo crear con un toque: abre el formulario normal de esa persona.
    let alAbrirFormulario: (AsistentePersona) -> Void

    private var hoy: String { NxHoraMexico.hoy() }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Escribe el atajo")
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(NxColors.fg)
            Text("Dime qué asignar en una línea. Te digo lo que entendí y, si está bien, lo aplicas.")
                .font(.system(size: 13))
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
            selectorPersona
            campoTexto
            if modelo.fase == .reposo || modelo.fase == .interpretando {
                botonInterpretar
            }
            resultado
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                .strokeBorder(NxColors.border, lineWidth: 1)
        )
    }

    // MARK: Campos

    private var selectorPersona: some View {
        Menu {
            ForEach(modelo.personas) { persona in
                Button(persona.nombre) { modelo.elegirPersona(persona) }
            }
        } label: {
            HStack(spacing: 6) {
                Text(modelo.persona?.nombre ?? "¿A quién se la asignas?")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                Spacer(minLength: 4)
                Image(systemName: "chevron.up.chevron.down")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, minHeight: 48)
            .overlay(
                RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                    .strokeBorder(NxColors.borderStrong, lineWidth: 1)
            )
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        }
        .disabled(modelo.personas.isEmpty || modelo.ocupado)
        .accessibilityLabel("Persona del atajo")
    }

    private var campoTexto: some View {
        TextField(AtajoEscritoRules.ejemplo, text: $modelo.texto, axis: .vertical)
            .lineLimit(2...5)
            .font(NxType.bodyLarge)
            .foregroundStyle(NxColors.fg)
            .tint(NxColors.brand)
            .textInputAutocapitalization(.sentences)
            .padding(12)
            .background(NxColors.sunken, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
            .disabled(modelo.ocupado)
            .accessibilityLabel("Escribe el atajo")
            .onChange(of: modelo.texto) { _, _ in modelo.textoCambio() }
    }

    private var botonInterpretar: some View {
        NxSecondaryButton(
            "Interpretar",
            systemImage: "sparkles",
            loading: modelo.fase == .interpretando,
            fullWidth: true
        ) {
            modelo.interpretar()
        }
    }

    // MARK: Resultado

    @ViewBuilder
    private var resultado: some View {
        if let mensaje = modelo.mensaje {
            Text(mensaje)
                .font(.system(size: 13))
                .foregroundStyle(NxColors.dangerText)
                .fixedSize(horizontal: false, vertical: true)
        }
        switch modelo.fase {
        case .entendido:
            entendido
        case .creando:
            Text("Creando…")
                .font(.system(size: 13))
                .foregroundStyle(NxColors.muted)
        case .listo:
            listo
        case .reposo, .interpretando:
            EmptyView()
        }
    }

    private var entendido: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let aclaracion = modelo.aclaracion {
                Text(aclaracion)
                    .font(.system(size: 13))
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            ForEach(modelo.propuestas) { propuesta in
                filaEntendida(propuesta)
            }
            NxPrimaryButton(
                AtajoEscritoRules.textoAplicar(listas: modelo.listas.count),
                enabled: !modelo.listas.isEmpty
            ) {
                modelo.aplicar()
            }
            NxSecondaryButton("Reintentar", fullWidth: true) {
                modelo.interpretar()
            }
        }
    }

    private func filaEntendida(_ propuesta: AsistentePropuesta) -> some View {
        let linea = AtajoEscritoRules.lineaEntendida(propuesta, hoy: hoy)
        let motivos = modelo.motivos(de: propuesta)
        return VStack(alignment: .leading, spacing: 3) {
            Text("Entendí:")
                .font(NxType.labelMedium.weight(.semibold))
                .foregroundStyle(NxColors.brandText)
            Text(linea.titulo)
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
            Text(linea.detalle)
                .font(.system(size: 13))
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
            ForEach(motivos, id: \.self) { motivo in
                Text(motivo)
                    .font(.system(size: 12))
                    .foregroundStyle(NxColors.warningText)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.brandSoft, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
    }

    private var listo: some View {
        VStack(alignment: .leading, spacing: 8) {
            if modelo.creadas > 0 {
                Text(AtajoEscritoRules.textoListo(creadas: modelo.creadas, persona: modelo.persona?.nombre ?? ""))
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(NxColors.brandText)
            }
            ForEach(modelo.fallos, id: \.self) { fallo in
                Text(fallo)
                    .font(.system(size: 13))
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
            }
            ForEach(modelo.avisos, id: \.self) { aviso in
                Text(aviso)
                    .font(.system(size: 12))
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            pendientes
            NxSecondaryButton("Escribir otro", fullWidth: true) {
                modelo.nuevo()
            }
        }
    }

    @ViewBuilder
    private var pendientes: some View {
        if modelo.pendientes > 0, let persona = modelo.persona {
            Text(AtajoEscritoRules.textoPendientes(modelo.pendientes, persona: persona.nombre))
                .font(.system(size: 13))
                .foregroundStyle(NxColors.warningText)
                .fixedSize(horizontal: false, vertical: true)
            NxSecondaryButton("Abrir el formulario de \(persona.nombre)", fullWidth: true) {
                alAbrirFormulario(persona)
            }
        }
    }
}
