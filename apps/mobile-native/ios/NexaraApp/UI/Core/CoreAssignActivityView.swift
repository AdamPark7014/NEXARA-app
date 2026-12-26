import SwiftUI

private func assignClean(_ text: String) -> String {
    text.trimmingCharacters(in: .whitespacesAndNewlines)
}

/// «Asignar actividad» desde el día de una persona — espejo de
/// `/erp/pizarra/[userId]/asignar`: responsable fijo, tipo válido para creador ×
/// destinatario, encargo (ejecución / despacho con cupo), puente de servicios a
/// Antonio, equipo extra y coordinadores LEAD automáticos. Crea con
/// `POST activities` y suma el equipo con `POST activities/:id/team`.
struct CoreAssignActivityView: View {
    let onDone: (String) -> Void
    /// El mensaje de chat con el que arranca el formulario («Crear actividad desde este mensaje»); vacío = el de siempre.
    let textoInicial: String

    @Environment(\.dismiss) private var dismiss
    @ObservedObject private var session = SessionStore.shared
    @State private var targetId: Int
    @State private var person: TeamBoardUser?
    @State private var boardUsers: [TeamBoardUser] = []
    @State private var kind: CoreActivityKind?
    @State private var charge: CoreAssignmentCharge?
    @State private var extraIds: [Int] = []
    @State private var extraNotes: [Int: String] = [:]
    @State private var leadNotes = ""
    @State private var headcount = 1
    @State private var loadError: String?
    /// Modelo único (18-12-2026): Área → Tipo. Sin catálogo (API vieja o caída) queda la lista de tipos de antes.
    @State private var catalogo: CatalogoTipos?
    @State private var area: String?
    @State private var tipo: TipoActividad?
    /// Equipos del tipo (b0a9aa3a7): cada unidad suma un punto con fotos.
    @State private var equipos: [EquipoElegido] = []
    private var pideEquipos: Bool { tipo?.pide.contains("equipos") == true }

    init(userId: Int, textoInicial: String = "", onDone: @escaping (String) -> Void = { _ in }) {
        self.onDone = onDone
        self.textoInicial = textoInicial
        _targetId = State(initialValue: userId)
    }

    // MARK: Reglas

    private var me: SessionUser? { session.currentUser }
    private var personEmail: String? { person?.email }
    private var displayName: String { person?.nombre ?? "Persona #\(targetId)" }
    private var shortName: String { CoreFormat.shortName(displayName) }
    private var roster: [TeamBoardUser] { boardUsers.filter { $0.id != targetId } }

    private var allowedKinds: [CoreActivityKind] {
        CoreActivityRules.kindsForAssignment(creator: me, targetEmail: personEmail)
    }

    private var permitidos: (areas: [AreaActividad], tipos: [TipoActividad]) {
        TiposActividadRules.permitidos(catalogo, kinds: allowedKinds)
    }
    private var conTipos: Bool { !permitidos.tipos.isEmpty }

    private var despachoOnly: Bool { CoreActivityRules.forcesDespachoOnly(personEmail, kind: kind) }
    private var ejecucionOnly: Bool { CoreActivityRules.forcesEjecucionOnly(personEmail, kind: kind) }
    private var managerCanChoose: Bool { CoreActivityRules.canOfferAssignmentCharge(personEmail) }
    private var offerCharge: Bool { managerCanChoose && !despachoOnly && !ejecucionOnly }
    private var chargeReady: Bool { despachoOnly || ejecucionOnly || !managerCanChoose || charge != nil }

    private var effectiveCharge: CoreAssignmentCharge? {
        if despachoOnly { return .despacho }
        if ejecucionOnly { return .ejecucion }
        return charge
    }

    private var bridgeNeeded: Bool {
        kind == .servicio && CoreActivityRules.servicioShouldGoToBridge(creator: me, targetEmail: personEmail)
    }

    private var antonioOnBoard: TeamBoardUser? {
        boardUsers.first(where: { CoreOrg.normalized($0.email) == CoreOrg.antonioEmail })
    }

    private var targetIsAntonio: Bool { CoreOrg.normalized(personEmail) == CoreOrg.antonioEmail }

    private var teamForExtras: [TeamBoardUser] {
        if kind == .servicio && targetIsAntonio {
            let allow = Set(CoreOrg.servicioDelegateEmails)
            return roster.filter { allow.contains(CoreOrg.normalized($0.email)) }
        }
        let pool = CoreActivityRules.teamPoolEmails(managerEmail: personEmail, kind: kind, charge: effectiveCharge)
        guard !pool.isEmpty else { return roster }
        let allow = Set(pool)
        return roster.filter { allow.contains(CoreOrg.normalized($0.email)) }
    }

    private var autoPeerCoordinators: [TeamBoardUser] {
        let emails: [String] = extraIds.compactMap { id in
            let member = teamForExtras.first(where: { $0.id == id }) ?? boardUsers.first(where: { $0.id == id })
            let email = CoreOrg.normalized(member?.email)
            return email.isEmpty ? nil : email
        }
        let peers = CoreActivityRules.peerCoordinatorEmails(primaryEmail: personEmail, memberEmails: emails)
        return peers.compactMap { email in
            boardUsers.first(where: { CoreOrg.normalized($0.email) == email })
        }
    }

    private var teamHelp: String {
        if effectiveCharge == .despacho {
            if kind == .proyecto {
                return "Reparto: puedes sumar instaladores y soporte. Si mezclas ambos, también se suma al coordinador del otro equipo, además de \(shortName) y de quienes elijas."
            }
            return "Como la repartes, suma a quien debe ejecutarla con \(shortName). Si no eliges a nadie, \(shortName) decidirá quién la hace."
        }
        switch kind {
        case .servicio?:
            return targetIsAntonio
                ? "Suma a quien dará el servicio; el día y la hora ya van en el formulario."
                : "Solo personal de soporte."
        case .obra?:
            return "Solo instaladores de campo."
        case .proyecto?:
            return "Soporte e instaladores pueden colaborar en el proyecto. Si hay ambos lados, se suman ambos coordinadores."
        default:
            return effectiveCharge == .ejecucion
                ? "La hace \(shortName) directamente. Puedes sumar apoyo si lo necesita."
                : "La lleva \(displayName). Puedes sumar apoyo."
        }
    }

    private var formKey: String {
        "\(targetId)-\(tipo?.clave ?? kind?.rawValue ?? "")-\(effectiveCharge?.rawValue ?? "none")-\(despachoOnly ? String(headcount) : "x")"
    }

    // MARK: Vista

    var body: some View {
        Form {
            Section {
                HStack(spacing: 12) {
                    CoreAvatar(name: displayName, url: person?.avatarUrl, size: 56)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Responsable")
                            .font(NxType.labelMedium)
                            .foregroundStyle(NxColors.muted)
                        Text(displayName)
                            .font(NxType.titleMedium)
                            .foregroundStyle(NxColors.fg)
                        Text(person?.puesto ?? person?.email ?? "Elige el tipo y completa los datos")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .padding(.vertical, 4)
            }

            if let loadError {
                Section {
                    Text(loadError).foregroundStyle(NxColors.dangerText)
                    Button("Reintentar") { Task { await load() } }
                }
            }

            if conTipos {
                Section {
                    ForEach(permitidos.areas) { a in
                        CoreOpcionRow(symbol: simboloDeArea(a.clave), title: a.nombre, help: a.ayuda, selected: area == a.clave) {
                            area = a.clave
                            if tipo?.area != a.clave { elegirTipo(nil) }
                        }
                    }
                } header: {
                    Text("1 · Área")
                } footer: {
                    Text("Solo se muestran los tipos de actividad que puedes asignar a \(displayName).")
                }
                if let area {
                    Section {
                        ForEach(permitidos.tipos.filter { $0.area == area }) { t in
                            CoreOpcionRow(symbol: t.kind?.symbol ?? "square.grid.2x2", title: t.nombre, help: t.ayuda, selected: tipo?.clave == t.clave) {
                                elegirTipo(t)
                            }
                        }
                    } header: {
                        Text("¿Qué tipo?")
                    } footer: {
                        if let tipo { Text(tipo.resumenTexto).foregroundStyle(NxColors.successText) }
                    }
                }
            } else {
                Section {
                    ForEach(allowedKinds) { option in
                        CoreKindRow(kind: option, selected: kind == option) { select(option) }
                    }
                } header: {
                    Text("1 · Tipo de actividad")
                } footer: {
                    Text("Solo se muestran los tipos de actividad que puedes asignar a \(displayName).")
                }
            }

            if kind != nil && despachoOnly && !bridgeNeeded {
                Section {
                    Text(CoreOrg.normalized(personEmail) == CoreOrg.antonioEmail
                         ? "Se la dejas a \(shortName), quien elige a la persona de su equipo que la atiende. Tú no eliges quién la ejecuta."
                         : "Solo en servicios: dejas la actividad y cuántas personas se ocupan; \(shortName) decide quién la atiende.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                    Stepper("Personas que se ocupan: \(headcount)", value: $headcount, in: 1...50)
                    TextField("Indicaciones para \(shortName) (opcional)", text: $leadNotes, axis: .vertical)
                        .lineLimit(2...5)
                } header: {
                    Text("2 · Encargo a \(shortName): Despacho a equipo")
                }
            }

            if kind != nil && ejecucionOnly && !bridgeNeeded {
                Section {
                    Text("Es una actividad personal de \(shortName): la hace directamente, sin repartirla al equipo.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                    TextField("Indicaciones (opcional)", text: $leadNotes, axis: .vertical)
                        .lineLimit(2...5)
                } header: {
                    Text("2 · Encargo a \(shortName): Ejecución directa")
                }
            }

            if kind != nil && offerCharge && !bridgeNeeded {
                Section("2 · Encargo a \(shortName)") {
                    ForEach(CoreAssignmentCharge.allCases) { option in
                        Button {
                            charge = option
                        } label: {
                            HStack(alignment: .top) {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(option.title).font(NxType.titleSmall).foregroundStyle(NxColors.fg)
                                    Text(option.help).font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                                }
                                Spacer()
                                Image(systemName: charge == option ? "checkmark.circle.fill" : "circle")
                                    .foregroundStyle(charge == option ? NxColors.brand : NxColors.muted)
                            }
                        }
                    }
                }
            }

            if bridgeNeeded {
                Section {
                    (Text("Los servicios pasan primero por el coordinador de soporte. ").bold()
                        + Text("Él agenda día y hora a su equipo."))
                        .font(NxType.bodySmall)
                    if let antonio = antonioOnBoard {
                        Button("Ir a asignar a \(CoreFormat.shortName(antonio.nombre)) →") {
                            retarget(antonio.id)
                        }
                    } else {
                        Text("No encontramos al coordinador de soporte en tu equipo. Avisa a un administrador.")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                    }
                }
                .listRowBackground(NxColors.warningSoft)
            }

            if let kind, !bridgeNeeded, chargeReady {
                if !despachoOnly && !ejecucionOnly && !(effectiveCharge == .despacho && managerCanChoose) {
                    teamSection
                }
                if pideEquipos {
                    SeccionEquipos(equipos: $equipos)
                }
                CoreActivityFormView(
                    kind: kind,
                    charge: effectiveCharge,
                    responsableId: targetId,
                    selfAssign: false,
                    submitLabel: "Asignar actividad",
                    onCreated: { id in await afterCreate(id) },
                    textoInicial: textoInicial,
                    tipoModelo: tipo,
                    catalogoTipos: catalogo
                )
                .id(formKey)
            } else if kind != nil && !bridgeNeeded && offerCharge && charge == nil {
                Section {
                    Text("Elige el encargo (ejecución directa o reparto al equipo) para continuar.")
                        .foregroundStyle(NxColors.muted)
                }
            } else if kind == nil {
                Section {
                    Text(conTipos ? "Elige el área y el tipo para continuar." : "Elige un tipo para continuar.").foregroundStyle(NxColors.muted)
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(NxFondoProfundo().ignoresSafeArea())
        .navigationTitle("Asignar actividad")
        .navigationBarTitleDisplayMode(.inline)
        .task(id: targetId) { await load() }
        .onChange(of: allowedKinds) { _, kinds in syncKind(kinds) }
        .task { if catalogo == nil { catalogo = await TiposActividadRules.cargar(); syncTipos() } }
        .onChange(of: teamForExtras.map(\.id)) { _, ids in
            let allowed = Set(ids)
            let kept = extraIds.filter { allowed.contains($0) }
            if kept != extraIds { extraIds = kept }
        }
    }

    @ViewBuilder
    private var teamSection: some View {
        Section {
            Text(teamHelp)
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
            let peers = autoPeerCoordinators
            if !peers.isEmpty {
                (Text("Coordinación automática: ").bold()
                    + Text("además del responsable, se suma como coordinador a \(peers.map { CoreFormat.shortName($0.nombre) }.joined(separator: ", ")) (equipo cruzado de instalación y soporte)."))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.successText)
            }
            if teamForExtras.isEmpty {
                Text("No hay más personas para sumar ahora.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
            ForEach(teamForExtras) { member in
                Button {
                    toggleExtra(member.id)
                } label: {
                    HStack(spacing: 10) {
                        CoreAvatar(name: member.nombre, url: member.avatarUrl, size: 32)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(CoreFormat.shortName(member.nombre)).foregroundStyle(NxColors.fg)
                            // Su carga de hoy (web `cargaDelDia`): elegir a quien está libre sin abrir su perfil.
                            if let carga = CargaDelDiaRules.carga(member) {
                                Text(carga.texto)
                                    .font(NxType.bodySmall)
                                    .foregroundStyle(carga.libre ? NxColors.successText : NxColors.muted)
                            }
                        }
                        Spacer()
                        Image(systemName: extraIds.contains(member.id) ? "checkmark.circle.fill" : "circle")
                            .foregroundStyle(extraIds.contains(member.id) ? NxColors.brand : NxColors.muted)
                    }
                }
            }
            if !extraIds.isEmpty {
                TextField("Indicaciones para \(shortName) (responsable, opcional)", text: $leadNotes, axis: .vertical)
                    .lineLimit(2...5)
                ForEach(extraIds, id: \.self) { id in
                    if let member = teamForExtras.first(where: { $0.id == id }) {
                        TextField(
                            "Indicaciones para \(CoreFormat.shortName(member.nombre)) (opcional)",
                            text: Binding(
                                get: { extraNotes[id] ?? "" },
                                set: { extraNotes[id] = $0 }
                            ),
                            axis: .vertical
                        )
                        .lineLimit(1...4)
                    }
                }
            }
        } header: {
            Text("\(offerCharge ? "3" : "2") · Equipo \(effectiveCharge == .despacho ? "(quien la ejecuta y apoyo)" : "extra (opcional)")")
        }
    }

    // MARK: Acciones

    private func select(_ option: CoreActivityKind) {
        guard kind != option else { return }
        kind = option
        charge = nil
        headcount = 1
        extraIds = []
    }

    /// Con el modelo único el tipo manda: el tipo Core sale de él.
    private func elegirTipo(_ nuevo: TipoActividad?) {
        tipo = nuevo
        if let k = nuevo?.kind { select(k) } else { kind = nil }
    }

    /// Una sola área o un solo tipo se eligen solos; un tipo que ya no se puede asignar se quita.
    private func syncTipos() {
        guard conTipos else { return }
        let p = permitidos
        if let t = tipo, !p.tipos.contains(where: { $0.clave == t.clave }) { elegirTipo(nil) }
        if area == nil && p.areas.count == 1 { area = p.areas[0].clave }
        if tipo == nil && p.tipos.count == 1 {
            area = p.tipos[0].area
            elegirTipo(p.tipos[0])
        }
    }

    private func simboloDeArea(_ clave: String) -> String { TiposActividadRules.simboloDeArea(clave) }

    private func syncKind(_ kinds: [CoreActivityKind]) {
        if conTipos { syncTipos(); return }
        if kinds.count == 1 {
            if kind != kinds[0] { select(kinds[0]) }
        } else if let current = kind, !kinds.contains(current) {
            kind = nil
        }
    }

    private func toggleExtra(_ id: Int) {
        if let index = extraIds.firstIndex(of: id) {
            extraIds.remove(at: index)
        } else {
            extraIds.append(id)
        }
    }

    /// Un servicio pasa primero por el coordinador de soporte: se asigna a él en su lugar.
    private func retarget(_ id: Int) {
        person = nil
        kind = nil
        area = nil
        tipo = nil
        charge = nil
        headcount = 1
        leadNotes = ""
        extraIds = []
        extraNotes = [:]
        targetId = id
    }

    @MainActor
    private func load() async {
        do {
            let personTask = Task { try await CoreRepository.shared.teamBoardUser(userId: targetId) }
            let board = try? await CoreRepository.shared.teamBoard()
            person = try await personTask.value
            boardUsers = board?.users ?? []
            loadError = nil
            syncKind(allowedKinds)
        } catch {
            loadError = error.toUserMessage(fallback: "No se pudo cargar a la persona")
        }
    }

    /// Igual que `handleSuccess` de la web: LEAD con cupo, LEAD con indicaciones,
    /// coordinadores cruzados y el equipo elegido.
    @MainActor
    private func afterCreate(_ activityId: Int) async {
        let repo = CoreRepository.shared
        let name = shortName
        var avisoEquipos = ""
        if pideEquipos && !equipos.isEmpty {
            do {
                try await EquiposRepository.ponerEquiposYPuntos(activityId: activityId, equipos: equipos, tipoClave: tipo?.clave)
            } catch {
                avisoEquipos = " No se guardaron los equipos: \(error.toUserMessage())"
            }
        }
        do {
            if despachoOnly {
                try await repo.addTeamMember(
                    activityId: activityId,
                    userId: targetId,
                    rol: "LEAD",
                    indicaciones: CoreActivityRules.dispatchHeadcountNote(headcount, extra: leadNotes)
                )
            } else if effectiveCharge == .despacho && managerCanChoose {
                let notes = assignClean(leadNotes)
                try await repo.addTeamMember(
                    activityId: activityId,
                    userId: targetId,
                    rol: "LEAD",
                    indicaciones: notes.isEmpty ? nil : notes
                )
            } else if ejecucionOnly {
                let notes = assignClean(leadNotes)
                if !notes.isEmpty {
                    try await repo.addTeamMember(activityId: activityId, userId: targetId, rol: "LEAD", indicaciones: notes)
                }
            } else {
                let peers = autoPeerCoordinators
                let notes = assignClean(leadNotes)
                let needPrimaryLead = !notes.isEmpty || !peers.isEmpty || (effectiveCharge == .despacho && !extraIds.isEmpty)
                if needPrimaryLead {
                    let leadText: String? = notes.isEmpty
                        ? (peers.isEmpty ? nil : "Coordinación de su equipo en esta actividad.")
                        : notes
                    try await repo.addTeamMember(activityId: activityId, userId: targetId, rol: "LEAD", indicaciones: leadText)
                }
                let peerIds = Set(peers.map(\.id))
                for peer in peers where peer.id != targetId && !extraIds.contains(peer.id) {
                    try await repo.addTeamMember(
                        activityId: activityId,
                        userId: peer.id,
                        rol: "LEAD",
                        indicaciones: "Coordinación de su equipo en esta actividad cruzada (instalación / soporte)."
                    )
                }
                for id in extraIds {
                    let rol = (peerIds.contains(id) || id == targetId) ? "LEAD" : "TECNICO"
                    try await repo.addTeamMember(activityId: activityId, userId: id, rol: rol, indicaciones: extraNotes[id])
                }
            }
            onDone("Actividad asignada a \(name).\(avisoEquipos)")
        } catch {
            onDone("Actividad creada, pero falló al sumar el equipo: \(error.toUserMessage())")
        }
        dismiss()
    }
}

/// Fila de opción (área o tipo del modelo único), con el mismo dibujo que `CoreKindRow`.
struct CoreOpcionRow: View {
    let symbol: String
    let title: String
    let help: String
    let selected: Bool
    let onSelect: () -> Void

    var body: some View {
        Button(action: onSelect) {
            HStack(alignment: .top, spacing: 12) {
                NxIconBadge(systemName: symbol, size: 36)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(NxType.titleSmall).foregroundStyle(NxColors.fg)
                    Text(help)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer()
                Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                    .foregroundStyle(selected ? NxColors.brand : NxColors.muted)
            }
        }
    }
}
