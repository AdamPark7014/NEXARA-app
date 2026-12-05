import SwiftUI

// MARK: - «Cuando no esté» en el Perfil (dirección v2, punto 6)
//
// La tarjeta de quien puede aprobar: lo que delegó («Luis cubre tus aprobaciones del 7 al 14 dic · Viaje a
// Monterrey», con «Cancelar»), lo que le delegaron («Cubres a Luis · hasta el 14 dic») y el botón «Delegar mis
// aprobaciones», que abre una hoja con persona, fechas y motivo. Las dos acciones son SOLO en línea. Si la API
// contesta 403 (este rol no aprueba) o 404 (servidor viejo) la tarjeta no se pinta.
//
// Las reglas viven en `CuandoNoEsteRules` (sin pantalla, con pruebas). La carga la pide `MyProfileView` con
// `CuandoNoEsteView.cargar()` y le pasa el estado; aquí solo se pinta y se actúa (crear y cancelar), y después de
// cada acción se le pide al perfil que vuelva a cargar (`onRecargar`).

struct CuandoNoEsteView: View {
    let estado: CuandoNoEsteEstado
    /// Vuelve a pedir la lista (tras delegar, cancelar o «Reintentar»).
    var onRecargar: () -> Void = {}
    /// Aviso corto al terminar una acción.
    var onAviso: (String) -> Void = { _ in }

    @Environment(\.dynamicTypeSize) private var tamano
    @ObservedObject private var red = NetworkMonitor.shared
    @State private var mostrandoHoja = false
    @State private var confirmando = false
    @State private var porCancelar: Delegacion?
    @State private var cancelandoId: Int?

    var body: some View {
        NxAgrupada(titulo: CuandoNoEsteRules.titulo, pie: pieDeConexion) {
            contenido
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("perfil-cuando-no-este")
        .sheet(isPresented: $mostrandoHoja) { hoja }
        .alert(CuandoNoEsteRules.tituloDeCancelacion, isPresented: $confirmando) {
            Button("Mantener", role: .cancel) {}
            Button("Cancelar delegación", role: .destructive) {
                if let delegacion = porCancelar { cancelar(delegacion) }
            }
        } message: {
            Text(CuandoNoEsteRules.mensajeDeCancelacion(porCancelar))
        }
    }

    /// Sin señal, delegar y cancelar no se pueden: se dice (no se encolan).
    private var pieDeConexion: String? {
        red.isOnline ? nil : "Sin señal: delegar y cancelar necesitan conexión."
    }

    // MARK: Carga

    /// Pide lo que delegué y lo que me delegaron. `nil` = se canceló la pantalla a medias: se conserva lo que había.
    static func cargar() async -> CuandoNoEsteEstado? {
        do {
            let mias = try await DelegacionesRepository.shared.mias()
            return .listo(mias)
        } catch {
            if Task.isCancelled { return nil }
            return CuandoNoEsteRules.estado(trasError: error)
        }
    }

    // MARK: Contenido

    @ViewBuilder
    private var contenido: some View {
        switch estado {
        case .cargando:
            esqueleto
        case .oculto:
            EmptyView()
        case .error(let mensaje):
            conError(mensaje)
        case .listo(let mias):
            lista(mias)
        }
    }

    private func lista(_ mias: DelegacionesMias) -> some View {
        let hoy = mias.hoy ?? NxHoraMexico.hoy()
        let dadas = CuandoNoEsteRules.activas(mias.dadas)
        let recibidas = CuandoNoEsteRules.activas(mias.recibidas)
        return VStack(alignment: .leading, spacing: 0) {
            if dadas.isEmpty && recibidas.isEmpty {
                vacio
                NxAgrupadaDivisor()
            }
            ForEach(dadas) { delegacion in
                filaDada(delegacion, hoy: hoy)
                NxAgrupadaDivisor()
            }
            ForEach(recibidas) { delegacion in
                filaRecibida(delegacion, hoy: hoy)
                NxAgrupadaDivisor()
            }
            botonDelegar
        }
    }

    private var vacio: some View {
        Text(CuandoNoEsteRules.textoVacio)
            .font(NxV2Type.cuerpo)
            .foregroundStyle(NxColors.fg2)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(NxSpacing.screenH)
            .accessibilityIdentifier("cuando-no-este-vacio")
    }

    private var botonDelegar: some View {
        NxSecondaryButton(CuandoNoEsteRules.textoDelBoton, systemImage: "person.2", fullWidth: true) {
            NxHaptics.tick()
            mostrandoHoja = true
        }
        .padding(NxSpacing.screenH)
        .accessibilityIdentifier("delegar-aprobaciones")
    }

    // MARK: Filas

    /// Lo que delegué: persona, titular, motivo, estado y «Cancelar».
    private func filaDada(_ delegacion: Delegacion, hoy: String) -> some View {
        let titular = CuandoNoEsteRules.titularDada(delegacion, hoy: hoy)
        let motivo = CuandoNoEsteRules.motivoVisible(delegacion)
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top, spacing: 12) {
                NxAvatar(nombre: delegacion.delegado?.nombre ?? "", size: 40, estilo: .persona)
                VStack(alignment: .leading, spacing: 2) {
                    Text(titular)
                        .font(NxV2Type.cuerpo)
                        .foregroundStyle(NxColors.fg)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    if !motivo.isEmpty {
                        Text(motivo)
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.muted)
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(CuandoNoEsteRules.descripcion(titular: titular, delegacion: delegacion, hoy: hoy))
            accionesDeFila(delegacion, hoy: hoy)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// Lo que me delegaron: «Cubres a Luis · hasta el 14 dic». Solo se lee; quien delegó es quien lo cancela.
    private func filaRecibida(_ delegacion: Delegacion, hoy: String) -> some View {
        let titular = CuandoNoEsteRules.titularRecibida(delegacion, hoy: hoy)
        let motivo = CuandoNoEsteRules.motivoVisible(delegacion)
        return HStack(alignment: .top, spacing: 12) {
            NxAvatar(nombre: delegacion.delegador?.nombre ?? "", size: 40, estilo: .persona)
            VStack(alignment: .leading, spacing: 6) {
                Text(titular)
                    .font(NxV2Type.cuerpo)
                    .foregroundStyle(NxColors.fg)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                if !motivo.isEmpty {
                    Text(motivo)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
                NxStatusChip(
                    text: CuandoNoEsteRules.etiquetaDeEstado(delegacion, hoy: hoy),
                    tone: tono(delegacion)
                )
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(CuandoNoEsteRules.descripcion(titular: titular, delegacion: delegacion, hoy: hoy))
        .accessibilityIdentifier("delegacion-recibida-\(delegacion.id)")
    }

    /// El estado en su píldora y, si se puede, «Cancelar». Con letra muy grande se apilan.
    @ViewBuilder
    private func accionesDeFila(_ delegacion: Delegacion, hoy: String) -> some View {
        let chip = NxStatusChip(text: CuandoNoEsteRules.etiquetaDeEstado(delegacion, hoy: hoy), tone: tono(delegacion))
        if tamano.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 4) {
                chip
                if CuandoNoEsteRules.sePuedeCancelar(delegacion) { botonCancelar(delegacion) }
            }
        } else {
            HStack(alignment: .center, spacing: 8) {
                chip
                Spacer(minLength: 8)
                if CuandoNoEsteRules.sePuedeCancelar(delegacion) { botonCancelar(delegacion) }
            }
        }
    }

    private func botonCancelar(_ delegacion: Delegacion) -> some View {
        let quien = CuandoNoEsteRules.primerNombre(delegacion.delegado?.nombre)
        return Button {
            guard cancelandoId == nil else { return }
            NxHaptics.tick()
            porCancelar = delegacion
            confirmando = true
        } label: {
            Group {
                if cancelandoId == delegacion.id {
                    ProgressView().controlSize(.small)
                } else {
                    Text("Cancelar")
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(NxColors.dangerText)
                }
            }
            .nxTapTarget()
        }
        .buttonStyle(.plain)
        .disabled(cancelandoId != nil)
        .accessibilityLabel("Cancelar la delegación a \(quien)")
        .accessibilityIdentifier("delegacion-cancelar-\(delegacion.id)")
    }

    private func tono(_ delegacion: Delegacion) -> NxTone {
        switch delegacion.estado {
        case .vigente: return .success
        case .programada: return .info
        case .vencida, .cancelada: return .neutral
        }
    }

    // MARK: Cancelar

    private func cancelar(_ delegacion: Delegacion) {
        guard cancelandoId == nil else { return }
        cancelandoId = delegacion.id
        Task { await ejecutarCancelacion(delegacion) }
    }

    private func ejecutarCancelacion(_ delegacion: Delegacion) async {
        defer { cancelandoId = nil }
        do {
            _ = try await DelegacionesRepository.shared.cancelar(id: delegacion.id)
            NxHaptics.exito()
            onAviso("Delegación cancelada.")
            onRecargar()
        } catch {
            NxHaptics.rechazo()
            onAviso(error.toUserMessage(fallback: "No se pudo cancelar la delegación."))
        }
    }

    // MARK: Hoja

    private var hoja: some View {
        DelegarAprobacionesHoja(
            miId: Int(SessionStore.shared.currentUser?.id ?? ""),
            onCancelar: { mostrandoHoja = false },
            onCreada: { creada in
                mostrandoHoja = false
                onAviso(CuandoNoEsteRules.avisoDeCreada(creada, hoy: NxHoraMexico.hoy()))
                onRecargar()
            }
        )
    }

    // MARK: Cargando y error

    private var esqueleto: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top, spacing: 12) {
                NxSkeletonBlock(height: 40, cornerRadius: 20)
                    .frame(width: 40)
                VStack(alignment: .leading, spacing: 8) {
                    NxSkeletonBlock(height: 16, cornerRadius: NxRadius.s)
                        .frame(maxWidth: 240, alignment: .leading)
                    NxSkeletonBlock(height: 14, cornerRadius: NxRadius.s)
                        .frame(maxWidth: 160, alignment: .leading)
                }
            }
            NxSkeletonBlock(height: 50, cornerRadius: NxRadius.m)
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Cargando «Cuando no esté»")
    }

    private func conError(_ mensaje: String) -> some View {
        let sinConexion = NxEstadoDeRed.esSinConexion(mensaje)
        let titulo = sinConexion ? "Sin conexión" : "No se pudo cargar «Cuando no esté»"
        let detalle = sinConexion
            ? "Delegar y cancelar necesitan señal. Revisa tu conexión e inténtalo de nuevo."
            : NxFriendlyError.text(mensaje)
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Image(systemName: sinConexion ? "wifi.slash" : "icloud.slash")
                    .foregroundStyle(NxColors.dangerText)
                    .accessibilityHidden(true)
                Text(titulo)
                    .font(NxV2Type.cuerpoFuerte)
                    .foregroundStyle(NxColors.fg)
            }
            Text(detalle)
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
            NxSecondaryButton("Reintentar", systemImage: "arrow.clockwise", action: onRecargar)
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .contain)
    }
}

// MARK: - La hoja «Delegar mis aprobaciones»

/// Persona (con búsqueda y avatar), fechas desde/hasta (hoy como mínimo, máximo 90 días), motivo (3 a 300
/// caracteres, con contador) y «Delegar» de 56 pt, que dice por qué está apagado mientras falte algo. Valida antes de
/// enviar con las palabras de la API y, ya enviado, muestra tal cual el `message` que conteste (400, 403, 409, 422).
/// El cerrojo `enviando` se cierra en el mismo toque (un segundo toque no hace nada) y la API es idempotente: repetir
/// la misma delegación devuelve la que ya existe.
struct DelegarAprobacionesHoja: View {
    let miId: Int?
    let onCancelar: () -> Void
    let onCreada: (Delegacion) -> Void

    @ObservedObject private var red = NetworkMonitor.shared
    @State private var personas: [PersonaAsignable] = []
    @State private var cargandoPersonas = true
    @State private var persona: PersonaAsignable?
    @State private var consulta = ""
    @State private var desde: Date
    @State private var hasta: Date
    @State private var motivo = ""
    @State private var enviando = false
    @State private var falla: String?

    init(miId: Int?, onCancelar: @escaping () -> Void, onCreada: @escaping (Delegacion) -> Void) {
        self.miId = miId
        self.onCancelar = onCancelar
        self.onCreada = onCreada
        let hoy = NxFormat.calendar.startOfDay(for: NxClock.now)
        let enUnaSemana = NxFormat.calendar.date(byAdding: .day, value: 6, to: hoy) ?? hoy
        _desde = State(initialValue: hoy)
        _hasta = State(initialValue: enUnaSemana)
    }

    // MARK: Cálculos

    private var claveDesde: String { NxHoraMexico.dia(desde) }
    private var claveHasta: String { NxHoraMexico.dia(hasta) }

    /// El primer dato que falta o está mal, o `nil` si ya se puede mandar.
    private var problema: String? {
        CuandoNoEsteRules.errorDelegacion(
            delegadoId: persona?.id,
            miId: miId,
            desde: claveDesde,
            hasta: claveHasta,
            motivo: motivo,
            hoy: NxHoraMexico.hoy()
        )
    }

    private var puedeEnviar: Bool { problema == nil && !enviando }

    /// Desde: de hoy a un año. Hasta: del «desde» a 89 días después (90 días en total).
    private var rangoDesde: ClosedRange<Date> {
        let hoy = NxFormat.calendar.startOfDay(for: NxClock.now)
        let limite = NxFormat.calendar.date(byAdding: .day, value: 365, to: hoy) ?? hoy
        return hoy...limite
    }

    private var rangoHasta: ClosedRange<Date> {
        let tope = DiaMx.sumar(claveDesde, dias: CuandoNoEsteRules.maxDias - 1).flatMap { NxHoraMexico.fecha($0) } ?? desde
        return desde...max(desde, tope)
    }

    /// Lo que se ve bajo el botón: el error del servidor, lo que falta o la falta de señal.
    private var textoInferior: (texto: String, esError: Bool)? {
        if let falla { return (falla, true) }
        if let problema { return (problema, false) }
        if !red.isOnline { return ("Sin señal: delegar necesita conexión.", false) }
        return nil
    }

    // MARK: Cuerpo

    var body: some View {
        NxSheet(
            title: "Delegar mis aprobaciones",
            size: .alta,
            scrolls: false,
            dismissDisabled: enviando,
            onCancel: onCancelar
        ) {
            VStack(spacing: 0) {
                ScrollView {
                    formulario
                        .padding(NxSpacing.screenH)
                }
                .scrollDismissesKeyboard(.interactively)
                Rectangle()
                    .fill(NxColors.border)
                    .frame(height: 1)
                    .accessibilityHidden(true)
                barraInferior
            }
        }
        .task { await cargarPersonas() }
        .onChange(of: desde) { _, nueva in
            falla = nil
            ajustarHasta(trasCambiarDesde: nueva)
        }
        .onChange(of: hasta) { _, _ in falla = nil }
        .onChange(of: motivo) { _, nuevo in
            falla = nil
            let recortado = CuandoNoEsteRules.recortarMotivo(nuevo)
            if recortado != nuevo { motivo = recortado }
        }
    }

    private var formulario: some View {
        VStack(alignment: .leading, spacing: NxSpacing.l) {
            seccionPersona
            seccionFechas
            seccionMotivo
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    // MARK: Persona

    @ViewBuilder
    private var seccionPersona: some View {
        if let persona {
            NxFormGroup(header: "Quién te cubre") {
                filaDePersona(persona, elegida: true)
            }
        } else {
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                NxSearchField(text: $consulta, placeholder: "Buscar persona")
                    .accessibilityIdentifier("delegar-buscar")
                listaDePersonas
            }
        }
    }

    private var listaDePersonas: some View {
        let coinciden = CuandoNoEsteRules.filtrarPersonas(personas, consulta: consulta, miId: miId)
        return NxFormGroup(header: "Quién te cubre", footer: CuandoNoEsteRules.pieDeLista(total: coinciden.count)) {
            if cargandoPersonas {
                NxSkeletonList(itemCount: 3, itemHeight: 40)
                    .padding(NxSpacing.s)
            } else if personas.isEmpty {
                textoDeLista("No se pudo leer la lista de personas. Cierra esta hoja e inténtalo de nuevo.")
            } else if coinciden.isEmpty {
                textoDeLista("Nadie coincide con «\(consulta)».")
            } else {
                let mostradas = CuandoNoEsteRules.visibles(coinciden)
                ForEach(Array(mostradas.enumerated()), id: \.element.id) { indice, candidata in
                    if indice > 0 { NxInsetDivider() }
                    filaDePersona(candidata, elegida: false)
                }
            }
        }
    }

    private func textoDeLista(_ texto: String) -> some View {
        Text(texto)
            .font(NxV2Type.secundario)
            .foregroundStyle(NxColors.muted)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(NxSpacing.screenH)
    }

    /// Una persona: avatar, nombre y, si ya está elegida, «Cambiar».
    private func filaDePersona(_ candidata: PersonaAsignable, elegida: Bool) -> some View {
        Button {
            NxHaptics.tick()
            falla = nil
            if elegida {
                persona = nil
                consulta = ""
            } else {
                persona = candidata
            }
        } label: {
            HStack(spacing: 12) {
                NxAvatar(nombre: candidata.nombre, size: 36, estilo: .persona)
                Text(candidata.nombre)
                    .font(NxV2Type.cuerpo)
                    .foregroundStyle(NxColors.fg)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if elegida {
                    Text("Cambiar")
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(NxColors.brandText)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(enviando)
        .accessibilityLabel(elegida ? "\(candidata.nombre). Cambiar persona" : candidata.nombre)
        .accessibilityAddTraits(elegida ? AccessibilityTraits.isSelected : [])
    }

    // MARK: Fechas

    private var seccionFechas: some View {
        NxFormGroup(
            header: "Fechas",
            footer: CuandoNoEsteRules.resumenDeFechas(desde: claveDesde, hasta: claveHasta, hoy: NxHoraMexico.hoy())
        ) {
            filaDeFecha("Desde", seleccion: $desde, rango: rangoDesde, id: "delegar-desde")
            NxInsetDivider()
            filaDeFecha("Hasta", seleccion: $hasta, rango: rangoHasta, id: "delegar-hasta")
        }
    }

    private func filaDeFecha(_ titulo: String, seleccion: Binding<Date>, rango: ClosedRange<Date>, id: String) -> some View {
        HStack(spacing: NxSpacing.s) {
            Text(titulo)
                .font(NxV2Type.cuerpo)
                .foregroundStyle(NxColors.fg)
            Spacer(minLength: 0)
            DatePicker(titulo, selection: seleccion, in: rango, displayedComponents: .date)
                .labelsHidden()
                .datePickerStyle(.compact)
                .tint(NxColors.brand)
                .environment(\.locale, Locale(identifier: "es_MX"))
                .environment(\.timeZone, NxFormat.zone)
                .environment(\.calendar, NxFormat.calendar)
                .disabled(enviando)
                .accessibilityIdentifier(id)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 6)
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
    }

    /// Si «desde» pasa a «hasta», «hasta» lo alcanza; si «hasta» quedó a más de 90 días, se acorta.
    private func ajustarHasta(trasCambiarDesde nueva: Date) {
        let nuevaClave = NxHoraMexico.dia(nueva)
        let claveActual = claveHasta
        if claveActual < nuevaClave {
            hasta = nueva
        } else if let tope = DiaMx.sumar(nuevaClave, dias: CuandoNoEsteRules.maxDias - 1),
                  claveActual > tope,
                  let fechaTope = NxHoraMexico.fecha(tope) {
            hasta = fechaTope
        }
    }

    // MARK: Motivo

    private var seccionMotivo: some View {
        let largo = CuandoNoEsteRules.motivoLimpio(motivo).utf16.count
        let fueraDeRango = largo > 0 && (largo < CuandoNoEsteRules.motivoMinimo || largo > CuandoNoEsteRules.motivoMaximo)
        return VStack(alignment: .leading, spacing: 6) {
            NxOutlinedCampo(
                label: "Motivo",
                text: $motivo,
                multiline: true,
                minLines: 3,
                fondoEtiqueta: NxColors.surface
            )
            .disabled(enviando)
            .accessibilityIdentifier("delegar-motivo")
            HStack(alignment: .firstTextBaseline) {
                Text("Por ejemplo: viaje, vacaciones o incapacidad.")
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 8)
                Text(CuandoNoEsteRules.contadorDeMotivo(motivo))
                    .font(NxV2Type.nota)
                    .monospacedDigit()
                    .foregroundStyle(fueraDeRango ? NxColors.dangerText : NxColors.muted)
                    .accessibilityLabel("\(largo) de \(CuandoNoEsteRules.motivoMaximo) caracteres")
            }
        }
    }

    // MARK: Barra inferior

    private var barraInferior: some View {
        VStack(spacing: 8) {
            if let inferior = textoInferior {
                Text(inferior.texto)
                    .font(NxV2Type.nota)
                    .foregroundStyle(inferior.esError ? NxColors.dangerText : NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .accessibilityIdentifier("delegar-aviso")
            }
            DelegarBotonGrande(titulo: "Delegar", cargando: enviando, habilitado: puedeEnviar) {
                delegar()
            }
            .accessibilityIdentifier("delegar-guardar")
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, NxSpacing.s)
        .frame(maxWidth: .infinity)
        .background(NxColors.surface)
    }

    // MARK: Acciones

    private func cargarPersonas() async {
        if personas.isEmpty {
            // Primero los candidatos que la API ya filtró (activos que sí aprueban, sin mí); si el servidor es viejo
            // o no contesta, la lista de personas asignables de siempre.
            var lista = (try? await DelegacionesRepository.shared.candidatos()) ?? []
            if lista.isEmpty { lista = await CoreRepository.shared.personasAsignables() }
            personas = lista.sorted { $0.nombre.localizedCaseInsensitiveCompare($1.nombre) == .orderedAscending }
        }
        cargandoPersonas = false
    }

    /// El cerrojo se cierra en el mismo toque, antes de salir a la red: un segundo toque no hace nada.
    private func delegar() {
        guard !enviando else { return }
        if let problema {
            falla = problema
            NxHaptics.rechazo()
            return
        }
        guard let elegida = persona else { return }
        enviando = true
        falla = nil
        let cuerpo = DelegacionNueva(
            delegadoId: elegida.id,
            desde: claveDesde,
            hasta: claveHasta,
            motivo: CuandoNoEsteRules.motivoLimpio(motivo)
        )
        Task { await enviar(cuerpo) }
    }

    private func enviar(_ cuerpo: DelegacionNueva) async {
        defer { enviando = false }
        do {
            let creada = try await DelegacionesRepository.shared.crear(cuerpo)
            NxHaptics.exito()
            onCreada(creada)
        } catch {
            NxHaptics.rechazo()
            // El `message` de la API tal cual (400, 403, 409, 422); sin señal, el aviso de que se necesita.
            falla = error.toUserMessage(fallback: "No se pudo delegar. Inténtalo de nuevo.")
        }
    }
}

/// «Delegar» de 56 pt (alto del botón del dock): relleno de marca, y apagado pero legible mientras falte algo.
private struct DelegarBotonGrande: View {
    let titulo: String
    let cargando: Bool
    let habilitado: Bool
    let accion: () -> Void

    private var activo: Bool { habilitado || cargando }

    var body: some View {
        Button(action: accion) {
            HStack(spacing: 8) {
                if cargando {
                    ProgressView()
                        .controlSize(.small)
                        .tint(.white)
                }
                Text(titulo)
                    .font(NxType.labelLarge)
                    .lineLimit(1)
            }
            .foregroundStyle(activo ? Color.white : NxColors.muted)
            .frame(maxWidth: .infinity, minHeight: NxMetrics.dockButtonHeight)
            .background(
                activo ? NxColors.brand : NxColors.border,
                in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
            )
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .disabled(!habilitado || cargando)
    }
}
