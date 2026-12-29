import SwiftUI

/// Reglas de los formatos en la app, espejo de `FormatosRules` en Android y de
/// `lib/formatos-actividad.ts` en la web.
enum FormatosRules {
    /// Con 3 días laborales de cronómetro para comparar: viernes 06-11 a las 6:00 de México.
    private static let visiblesDesde: Date = AttendanceClock.parse("2026-11-06T12:00:00Z") ?? .distantFuture

    private static let roles: Set<String> = [
        "ceo", "dir_admin", "dir_operaciones", "arquitecto", "coord_operaciones", "enc_soporte",
        "superadmin",
    ]

    /// Solo decide si se enseña el acceso; quien manda es la API.
    static func visible(_ user: SessionUser?, ahora: Date = NxClock.now) -> Bool {
        guard ahora >= visiblesDesde, let user else { return false }
        return user.isSuperAdmin
            || user.permissions.contains("activities.manage")
            || roles.contains(user.roleKey ?? "")
    }

    static func minutos(_ r: RenglonFormato, cantidad: Int) -> Int {
        max(5, r.minutosBase + r.minutosPorUnidad * max(0, cantidad))
    }

    /// Una jornada de 10 a 18 con una hora de comida.
    static func jornadas(_ totalMin: Int) -> Int {
        max(1, Int((Double(totalMin) / 420).rounded(.up)))
    }

    /// «45 min», «1 h», «1 h 30 min»: la duración única de la app (`NxFormat`).
    static func duracion(_ min: Int) -> String {
        NxFormat.duracion(minutos: min)
    }

    static func total(_ totalMin: Int) -> String {
        let j = jornadas(totalMin)
        return "Total \(duracion(totalMin)) · cabe en \(j) \(j == 1 ? "jornada" : "jornadas")"
    }

    static func evidencia(_ r: RenglonFormato) -> String {
        let puntos = r.puntos
            .map { $0.nombre }
            .filter { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
        return puntos.isEmpty ? "\(r.fotos) fotos" : puntos.joined(separator: ", ")
    }

    /// Mañana, o el lunes si mañana cae en fin de semana. Días `yyyy-MM-dd` de México.
    static func siguienteDiaLaboral(_ hoy: String) -> String {
        guard var dia = AttendanceClock.date(fromDay: hoy) else { return hoy }
        let calendario = AttendanceClock.calendar
        repeat {
            dia = calendario.date(byAdding: .day, value: 1, to: dia) ?? dia.addingTimeInterval(86_400)
        } while calendario.component(.weekday, from: dia) == 1 || calendario.component(.weekday, from: dia) == 7
        return AttendanceClock.dayString(dia)
    }

    /// «Mañana» o «Lun 9»: se lee mejor que una fecha.
    static func etiquetaDia(_ dia: String, hoy: String) -> String {
        if let h = AttendanceClock.date(fromDay: hoy), let d = AttendanceClock.date(fromDay: dia) {
            let calendario = AttendanceClock.calendar
            if let manana = calendario.date(byAdding: .day, value: 1, to: h), calendario.isDate(d, inSameDayAs: manana) {
                return "Mañana"
            }
            let nombres = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"]
            return "\(nombres[calendario.component(.weekday, from: d) - 1]) \(calendario.component(.day, from: d))"
        }
        return dia
    }

    static func faltante(responsableId: Int?, clienteId: Int?, renglones: [RenglonEditable]) -> String? {
        if renglones.isEmpty { return "Deja al menos una actividad" }
        if renglones.contains(where: { $0.titulo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }) {
            return "A una actividad le falta el título"
        }
        if renglones.contains(where: { $0.base.coreKind == "servicio" }) && clienteId == nil {
            return "Elige el cliente: lleva actividades de servicio"
        }
        if responsableId == nil { return "Elige quién la lleva" }
        return nil
    }

    static func etiqueta(_ n: Int) -> String {
        n == 1 ? "Asignar 1 actividad" : "Asignar \(n) actividades"
    }

    /// Cómo se lee un atajo en la lista desplegable: «Instalación de cámaras completa · 6 actividades».
    static func textoOpcion(_ formato: FormatoActividad) -> String {
        let n = formato.receta.renglones.count
        guard n > 0 else { return formato.nombre }
        return "\(formato.nombre) · \(n) \(n == 1 ? "actividad" : "actividades")"
    }
}

/// Un renglón en pantalla: lo que se edita al asignar no cambia el formato.
struct RenglonEditable: Identifiable {
    let id = UUID()
    let base: RenglonFormato
    var titulo: String
    var minutos: Int
    var minutosEditado: Bool = false
}

/// «Asignar actividad» a partir de un formato: se elige el formato, cliente, quién y cuándo, y salen todas
/// sus actividades de un toque, con cronómetro (`POST proceso-tiempos`). Espejo de `FormatosScreen.kt`.
struct FormatosView: View {
    /// «Escribe el atajo»: persona + una línea → «Entendí: …» → «Aplicar» (solo si la API da «Asignar con IA»).
    @StateObject private var atajo = AtajoEscritoModelo()
    @ObservedObject private var accesoIa = AsistenteIaAcceso.shared
    @State private var formatos: [FormatoActividad]?
    @State private var fallo: String?
    @State private var personas: [PersonaAsignable] = []
    @State private var clientes: [CoreSalesClient] = []
    @State private var clientesCargados = false
    /// Las listas que no se pudieron leer.
    @State private var noCargaron: [String] = []

    @State private var elegido: FormatoActividad?
    @State private var cantidad = 1
    @State private var renglones: [RenglonEditable] = []
    @State private var cliente: CoreSalesClient?
    @State private var clienteServicioId: Int?
    @State private var buscaCliente = ""
    @State private var sucursal = ""
    @State private var responsable: PersonaAsignable?
    @State private var fecha = FormatosRules.siguienteDiaLaboral(AttendanceClock.today())
    @State private var intento = false
    @State private var enviando = false
    @State private var resultado: ResultadoAplicarFormato?
    /// Evita duplicar con dos toques: se renueva solo al pedir «Asignar otro».
    @State private var clave = UUID().uuidString

    @State private var inicio: Date?
    @State private var toques = 0
    @State private var segundos = 0
    /// Actividad recién creada que se abrió desde el resultado.
    @State private var actividadAbierta: Int?
    /// Asignar como en la web (Adam, 18-12-2026): la persona elegida abre el mismo formulario de la web.
    @State private var asignarA: PersonaAsignable?

    private var total: Int { renglones.reduce(0) { $0 + $1.minutos } }

    private var faltante: String? {
        FormatosRules.faltante(responsableId: responsable?.id, clienteId: clienteServicioId, renglones: renglones)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                contenido
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .scrollDismissesKeyboard(.interactively)
        .safeAreaInset(edge: .bottom, spacing: 0) { barraInferior }
        .nxScreenBackground()
        .nxOcultaBarraInferior()
        // El cronómetro empieza con el primer toque y cuenta todos los que se dan aquí.
        .simultaneousGesture(TapGesture().onEnded {
            toques += 1
            if inicio == nil { inicio = Date() }
        })
        .task { await cargar() }
        .task {
            await AsistenteIaAcceso.shared.refrescar()
            await atajo.cargarPersonas()
        }
        // La persona del atajo escrito y el «Quién» del formato son la misma: se elige una sola vez.
        .onChange(of: responsable?.id) { _, nuevo in
            guard let nuevo, let quien = responsable, atajo.persona?.id != nuevo else { return }
            atajo.elegirPersona(id: nuevo, nombre: quien.nombre)
        }
        .onChange(of: atajo.persona?.id) { _, nuevo in
            guard let nuevo, responsable?.id != nuevo, let quien = personas.first(where: { $0.id == nuevo }) else { return }
            responsable = quien
        }
        .navigationDestination(item: $actividadAbierta) { id in
            ActivityCoreDetailView(activityId: id, initialTab: nil)
                .nxBrandNavBar()
        }
        .navigationDestination(item: $asignarA) { persona in
            CoreAssignActivityView(userId: persona.id)
                .nxBrandNavBar()
        }
    }

    // MARK: Contenido

    @ViewBuilder
    private var contenido: some View {
        if let fallo {
            Text(fallo)
                .font(NxFont.fijo(size: 13))
                .foregroundStyle(NxColors.dangerText)
                .fixedSize(horizontal: false, vertical: true)
        }
        NxAvisoDeApoyo(noCargaron) { Task { await cargarListas() } }
        // Primero el camino de la web: la persona, luego el tipo que puede recibir y su proyecto, servicio o cliente.
        Text("Elige a la persona: verás los tipos que puede recibir y el proyecto, servicio o cliente, igual que en la web.")
            .font(NxFont.fijo(size: 13))
            .foregroundStyle(NxColors.muted)
            .fixedSize(horizontal: false, vertical: true)
        Menu {
            ForEach(personas) { persona in
                Button(persona.nombre) { asignarA = persona }
            }
        } label: {
            Text("¿A quién se la asignas?")
                .font(NxFont.fijo(size: 15, weight: .semibold))
                .foregroundStyle(NxColors.fg)
                .lineLimit(1)
                .padding(.horizontal, 12)
                .frame(maxWidth: .infinity, minHeight: 48)
                .overlay(
                    RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                        .strokeBorder(NxColors.campo, lineWidth: 1)
                )
                .contentShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        }
        .disabled(personas.isEmpty)
        if accesoIa.estado == .disponible {
            AtajoEscritoCard(modelo: atajo) { persona in
                asignarA = PersonaAsignable(id: persona.id, nombre: persona.nombre)
            }
        }
        titulo("O elige un atajo")
        Text("Un atajo ya trae las actividades, sus pasos y su evidencia.")
            .font(NxFont.fijo(size: 13))
            .foregroundStyle(NxColors.muted)
        if formatos == nil && fallo == nil {
            NxSkeletonList(itemCount: 2, itemHeight: 72)
        }
        if let lista = formatos {
            selectorFormato(lista)
        }
        if let formato = elegido {
            formulario(formato)
        }
    }

    /// Los atajos en una lista desplegable de una sola opción (la API aplica un formato por vez).
    private func selectorFormato(_ lista: [FormatoActividad]) -> some View {
        Menu {
            ForEach(lista) { formato in
                Button {
                    elegir(formato)
                } label: {
                    if formato.id == elegido?.id {
                        Label(FormatosRules.textoOpcion(formato), systemImage: "checkmark")
                    } else {
                        Text(FormatosRules.textoOpcion(formato))
                    }
                }
            }
        } label: {
            HStack(spacing: 6) {
                Text(elegido?.nombre ?? "Elige un atajo")
                    .font(NxFont.fijo(size: 15, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                Spacer(minLength: 4)
                Image(systemName: "chevron.down")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, minHeight: 48)
            .overlay(
                RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                    .strokeBorder(NxColors.campo, lineWidth: 1)
            )
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        }
        .disabled(resultado != nil || lista.isEmpty)
        .accessibilityLabel("Atajo")
    }

    @ViewBuilder
    private func formulario(_ formato: FormatoActividad) -> some View {
        titulo(renglones.contains(where: { $0.base.coreKind == "servicio" }) ? "Cliente *" : "Cliente")
        seccionCliente
        NxOutlinedCampo(
            label: "Sucursal (opcional)",
            text: Binding(
                get: { sucursal },
                set: { sucursal = String($0.prefix(160)) }
            ),
            fondoEtiqueta: NxColors.surface
        )
        titulo("Quién *")
        seccionQuien
        titulo("Cuándo")
        seccionCuando
        if let unidad = formato.receta.unidad {
            titulo(unidad)
            seccionCantidad
        }
        ForEach(renglones) { renglon in
            filaRenglon(renglon)
        }
        if let resultado {
            seccionResultado(resultado)
        }
    }

    private func titulo(_ texto: String) -> some View {
        Text(texto)
            .font(NxFont.fijo(size: 13, weight: .semibold))
            .foregroundStyle(NxColors.fg)
    }

    // MARK: Cliente

    @ViewBuilder
    private var seccionCliente: some View {
        if let elegidoCliente = cliente {
            HStack(alignment: .center, spacing: 8) {
                Text(elegidoCliente.name)
                    .font(NxFont.fijo(size: 15))
                    .foregroundStyle(NxColors.fg)
                    .frame(maxWidth: .infinity, alignment: .leading)
                NxIconButton(systemName: "xmark", label: "Quitar cliente", tint: NxColors.muted) {
                    cliente = nil
                    clienteServicioId = nil
                }
            }
        } else {
            NxSearchField(text: $buscaCliente, placeholder: "Buscar cliente")
            // Sin escribir ya salen los recientes de las tres listas, con su etiqueta (Adam, 18-12-2026).
            if clientesCargados, let vacio = BuscadorClientesRules.vacio(clientes, texto: buscaCliente) {
                Text(vacio)
                    .font(NxFont.fijo(size: 13))
                    .foregroundStyle(NxColors.muted)
                    .padding(.vertical, 6)
            }
            ForEach(BuscadorClientesRules.opciones(clientes, texto: buscaCliente)) { opcion in
                Button {
                    elegirCliente(opcion)
                } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(opcion.name)
                            .font(NxFont.fijo(size: 15))
                            .foregroundStyle(NxColors.fg)
                        if let etiqueta = BuscadorClientesRules.etiqueta(opcion) {
                            Text(etiqueta)
                                .font(NxFont.fijo(size: 12))
                                .foregroundStyle(NxColors.muted)
                        }
                    }
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
    }

    private func elegirCliente(_ opcion: CoreSalesClient) {
        cliente = opcion
        buscaCliente = ""
        clienteServicioId = opcion.serviceClientId
        guard opcion.serviceClientId == nil else { return }
        Task { @MainActor in
            let servicio = try? await ClientesRepository.shared.provisionServiceClient(id: opcion.id)
            if cliente?.id == opcion.id { clienteServicioId = servicio }
        }
    }

    // MARK: Quién y cuándo

    @ViewBuilder
    private var seccionQuien: some View {
        Menu {
            ForEach(personas) { persona in
                Button(persona.nombre) { responsable = persona }
            }
        } label: {
            Text(responsable?.nombre ?? "Elige a la persona")
                .font(NxFont.fijo(size: 15, weight: .semibold))
                .foregroundStyle(NxColors.fg)
                .lineLimit(1)
                .padding(.horizontal, 12)
                .frame(maxWidth: .infinity, minHeight: 48)
                .overlay(
                    RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                        .strokeBorder(NxColors.campo, lineWidth: 1)
                )
                .contentShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        }
        if intento && responsable == nil {
            Text("Elige quién la lleva")
                .font(NxFont.fijo(size: 12))
                .foregroundStyle(NxColors.dangerText)
        }
    }

    @ViewBuilder
    private var seccionCuando: some View {
        let hoy = AttendanceClock.today()
        let manana = FormatosRules.siguienteDiaLaboral(hoy)
        let otro = FormatosRules.siguienteDiaLaboral(manana)
        HStack(alignment: .center, spacing: 8) {
            NxFilterPill(label: FormatosRules.etiquetaDia(manana, hoy: hoy), selected: fecha == manana) { fecha = manana }
            NxFilterPill(label: "Hoy", selected: fecha == hoy) { fecha = hoy }
            NxFilterPill(label: FormatosRules.etiquetaDia(otro, hoy: hoy), selected: fecha == otro) { fecha = otro }
        }
    }

    private var seccionCantidad: some View {
        HStack(alignment: .center, spacing: 8) {
            NxIconButton(systemName: "minus", label: "Menos") { cambiarCantidad(cantidad - 1) }
                .disabled(cantidad <= 1)
            Text("\(cantidad)")
                .font(NxFont.fijo(size: 17, weight: .semibold))
                .monospacedDigit()
                .foregroundStyle(NxColors.fg)
            NxIconButton(systemName: "plus", label: "Más") { cambiarCantidad(cantidad + 1) }
        }
    }

    // MARK: Renglones

    private func filaRenglon(_ renglon: RenglonEditable) -> some View {
        let sinTitulo = intento && renglon.titulo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        return VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .center, spacing: 6) {
                NxOutlinedCampo(
                    label: "Actividad",
                    text: tituloDe(renglon.id),
                    fondoEtiqueta: NxColors.surface
                )
                .overlay {
                    if sinTitulo {
                        RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous)
                            .strokeBorder(NxColors.danger, lineWidth: 1)
                    }
                }
                NxOutlinedCampo(
                    label: "min",
                    text: minutosDe(renglon.id),
                    keyboard: .numberPad,
                    fondoEtiqueta: NxColors.surface
                )
                .frame(width: 92)
                NxIconButton(systemName: "xmark", label: "Quitar \(renglon.titulo)", tint: NxColors.muted) {
                    renglones.removeAll { $0.id == renglon.id }
                }
            }
            Text(FormatosRules.evidencia(renglon.base))
                .font(NxFont.fijo(size: 12))
                .foregroundStyle(NxColors.brandText)
        }
    }

    private func tituloDe(_ id: UUID) -> Binding<String> {
        Binding(
            get: { renglones.first(where: { $0.id == id })?.titulo ?? "" },
            set: { valor in
                if let i = renglones.firstIndex(where: { $0.id == id }) { renglones[i].titulo = valor }
            }
        )
    }

    private func minutosDe(_ id: UUID) -> Binding<String> {
        Binding(
            get: { renglones.first(where: { $0.id == id }).map { String($0.minutos) } ?? "" },
            set: { valor in
                guard let i = renglones.firstIndex(where: { $0.id == id }) else { return }
                renglones[i].minutos = Int(String(valor.filter { $0.isNumber }.prefix(4))) ?? 0
                renglones[i].minutosEditado = true
            }
        )
    }

    // MARK: Resultado

    private func textoListo(_ res: ResultadoAplicarFormato) -> String {
        let nombreCliente = cliente.map { " en \($0.name)" } ?? ""
        let persona = responsable?.nombre ?? ""
        return "Listo en \(segundos) s y \(toques) toques: \(res.actividades.count) actividades para \(persona)\(nombreCliente)."
    }

    private func seccionResultado(_ res: ResultadoAplicarFormato) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            if !res.actividades.isEmpty {
                Text(textoListo(res))
                    .font(NxFont.fijo(size: 15))
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
            }
            ForEach(res.actividades) { actividad in
                Button {
                    actividadAbierta = actividad.id
                } label: {
                    Text("\(actividad.anNumber ?? "") \(actividad.titulo)")
                        .font(NxFont.fijo(size: 13))
                        .foregroundStyle(NxColors.brandText)
                        .multilineTextAlignment(.leading)
                        .padding(.vertical, 4)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            ForEach(res.fallidas, id: \.self) { fallida in
                Text("No se pudo crear: \(fallida.titulo) (\(fallida.motivo))")
                    .font(NxFont.fijo(size: 13))
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
            }
            NxSecondaryButton("Asignar otro", tint: NxColors.fg) { asignarOtro() }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.successSoft, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
    }

    // MARK: Barra inferior

    @ViewBuilder
    private var barraInferior: some View {
        if elegido != nil {
            // Lo que falta se dice desde el principio: el botón parecía listo sin persona ni cliente.
            let aviso: String? = faltante
            let linea: String = aviso.map { "\(FormatosRules.total(total)) · \($0)" } ?? FormatosRules.total(total)
            VStack(alignment: .leading, spacing: 6) {
                Text(linea)
                    .font(NxFont.fijo(size: 13))
                    .foregroundStyle(intento && aviso != nil ? NxColors.dangerText : NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
                NxPrimaryButton(
                    enviando ? "Asignando…" : FormatosRules.etiqueta(renglones.count),
                    enabled: !enviando && resultado == nil && !renglones.isEmpty
                ) {
                    asignar()
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background { NxLosaInferior() }
        }
    }

    // MARK: Acciones

    @MainActor
    private func cargar() async {
        // Al volver de una actividad abierta, lo capturado se queda como estaba.
        guard formatos == nil else { return }
        fallo = nil
        do {
            let lista = try await CoreRepository.shared.formatosActividad()
            formatos = lista
            // Sin elegir uno por la persona: salía «Asignar 2 actividades» de un atajo que nadie tocó.
            await cargarListas()
        } catch {
            fallo = error.toUserMessage(fallback: "No se pudieron cargar los formatos")
        }
    }

    /// Lo que no llegó se dice y se vuelve a pedir; lo que ya está, no.
    @MainActor
    private func cargarListas() async {
        var fallaron: [String] = []
        if personas.isEmpty {
            let leidas = await CoreRepository.shared.personasDeApoyo()
            if let leidas { personas = leidas } else { fallaron.append(ListaDeApoyoRules.personas) }
        }
        if !clientesCargados {
            let leidos = await leerDeApoyo { try await ClientesRepository.shared.listAll() }
            if let leidos {
                clientes = leidos
                clientesCargados = true
            } else {
                fallaron.append(ListaDeApoyoRules.clientes)
            }
        }
        noCargaron = fallaron
    }

    private func elegir(_ formato: FormatoActividad) {
        let n = formato.receta.unidad != nil ? formato.receta.cantidadPorOmision : 1
        elegido = formato
        cantidad = n
        renglones = formato.receta.renglones.map { r in
            RenglonEditable(base: r, titulo: r.titulo, minutos: FormatosRules.minutos(r, cantidad: n))
        }
    }

    private func cambiarCantidad(_ n: Int) {
        let nueva = min(200, max(1, n))
        cantidad = nueva
        for i in renglones.indices where !renglones[i].minutosEditado {
            renglones[i].minutos = FormatosRules.minutos(renglones[i].base, cantidad: nueva)
        }
    }

    private func asignar() {
        guard let formato = elegido else { return }
        intento = true
        guard faltante == nil, let quien = responsable?.id else { return }
        enviando = true
        fallo = nil
        let lugar = sucursal.trimmingCharacters(in: .whitespacesAndNewlines)
        let datos = AplicarFormatoBody(
            clave: clave,
            responsableId: quien,
            equipoIds: [],
            fecha: fecha,
            clientId: clienteServicioId,
            sucursal: lugar.isEmpty ? nil : lugar,
            renglones: renglones.map { r in
                RenglonAplicar(
                    titulo: r.titulo.trimmingCharacters(in: .whitespacesAndNewlines),
                    coreKind: r.base.coreKind,
                    tipo: r.base.tipo,
                    minutos: max(5, r.minutos),
                    minutosBase: r.base.minutosBase,
                    minutosPorUnidad: r.base.minutosPorUnidad,
                    fotos: r.base.fotos,
                    indicaciones: r.base.indicaciones,
                    puntos: r.base.puntos,
                    herramientas: r.base.herramientas,
                    tipoClave: r.base.tipoClave,
                    sistema: r.base.sistema
                )
            }
        )
        Task { @MainActor in
            defer { enviando = false }
            do {
                let res = try await CoreRepository.shared.aplicarFormato(id: formato.id, datos: datos)
                resultado = res
                let ms = inicio.map { Int(Date().timeIntervalSince($0) * 1000) } ?? 0
                segundos = ms / 1000
                if let primera = res.actividades.first {
                    await CoreRepository.shared.registrarTiempo(ProcesoTiempoBody(
                        proceso: "asignar_formato",
                        duracionMs: ms,
                        clics: toques,
                        entidadId: primera.id,
                        detalle: "\(res.actividades.count) actividades · app"
                    ))
                }
            } catch {
                fallo = error.toUserMessage(fallback: "No se pudo asignar")
            }
        }
    }

    private func asignarOtro() {
        resultado = nil
        intento = false
        clave = UUID().uuidString
        inicio = nil
        toques = 0
        cliente = nil
        clienteServicioId = nil
        sucursal = ""
        responsable = nil
        if let formato = elegido { elegir(formato) }
    }
}
