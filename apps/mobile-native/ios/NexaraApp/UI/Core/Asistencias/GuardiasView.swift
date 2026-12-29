import SwiftUI

/// Pestaña «Guardias» de Asistencias (para quien tiene equipo) — espejo de `GuardiasPanel.kt` y de la web.
/// Sábado y domingo checa cualquiera: la guardia dice a quién le toca, le llega el aviso «Tienes guardia hoy»
/// y, si no llega, aquí se ve y su jefe se entera. Un fallo al refrescar no borra lo que ya se veía.
struct GuardiasView: View {
    @State private var datos: GuardiasRango?
    @State private var error: String?
    @State private var aviso: String?
    @State private var hecho: String?
    @State private var programando = false
    @State private var quitando: Guardia?
    @State private var quitandoAhora = false
    @State private var errorQuitar: String?

    private var hoy: String { datos?.hoy ?? AttendanceClock.today() }
    private var puede: Bool { datos?.puedeProgramar == true && !(datos?.personas ?? []).isEmpty }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                cabeza
                if let aviso {
                    MoreAvisoDesactualizado(mensaje: aviso, onCerrar: { self.aviso = nil })
                }
                if let error, datos == nil {
                    NxErrorBlock(message: error, onRetry: { Task { await cargar() } })
                } else if datos == nil {
                    NxSkeletonList(itemCount: 4, itemHeight: 64)
                } else {
                    contenido
                }
            }
            .padding(NxSpacing.screenH)
        }
        .nxRecargable { await cargar() }
        .task { await cargar() }
        .sheet(isPresented: $programando) {
            if let datos {
                ProgramarGuardiaView(datos: datos, hoy: hoy) { texto in
                    hecho = texto
                    Task { await cargar() }
                }
            }
        }
        .alert(
            "¿Quitar la guardia?",
            isPresented: Binding(get: { quitando != nil }, set: { if !$0 { quitando = nil; errorQuitar = nil } }),
            presenting: quitando
        ) { g in
            Button("Quitar", role: .destructive) { quitar(g) }
            Button("Cancelar", role: .cancel) {}
        } message: { g in
            Text(GuardiasReglas.textoQuitar(nombre: g.persona?.nombre ?? "Esta persona", dia: g.fecha ?? ""))
        }
    }

    private var cabeza: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Sábado y domingo checa cualquiera. Quien tiene guardia recibe el aviso de que le toca y, si no llega, su jefe se entera.")
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg2)
                .fixedSize(horizontal: false, vertical: true)
            if puede {
                NxBotonMarca("Programar guardia", systemImage: "plus") {
                    hecho = nil
                    programando = true
                }
            }
            if let hecho {
                Label(hecho, systemImage: "checkmark.circle")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.successText)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let errorQuitar {
                Text(errorQuitar).nxSeVe(errorQuitar)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    @ViewBuilder
    private var contenido: some View {
        let items = datos?.items ?? []
        let desde = datos?.desde ?? GuardiasReglas.sumar(hoy, -GuardiasReglas.diasAtras)
        let hasta = datos?.hasta ?? GuardiasReglas.sumar(hoy, GuardiasReglas.diasAdelante)
        let porDia = Dictionary(grouping: items, by: { String(($0.fecha ?? "").prefix(10)) })
        // Un fin de semana pasado sin guardias no dice nada: se omite.
        let fines = GuardiasReglas.finesDeSemana(desde: desde, hasta: hasta, hoy: hoy)
            .filter { f in !f.pasado || f.dias.contains { !(porDia[$0] ?? []).isEmpty } }
        if items.isEmpty && !puede {
            NxEmptyState(
                title: "Sin guardias programadas",
                subtitle: "Aquí aparece quién tiene guardia el fin de semana.",
                systemImage: "calendar.badge.checkmark"
            )
        }
        // «Este fin de semana» primero, luego los próximos y, al final, los que ya pasaron (solo con guardias).
        let este = fines.first { AsistenciaPremiumReglas.esEsteFinDeSemana(sabado: $0.sabado, pasado: $0.pasado, hoy: hoy) }
        let proximos = fines.filter { !$0.pasado && $0.sabado != este?.sabado }
        let pasados = fines.filter { $0.pasado }
        if let este {
            finDeSemana(este, porDia: porDia, titulo: "Este fin de semana")
        }
        if !proximos.isEmpty {
            NxSectionHeader(title: "Próximos fines de semana")
                .padding(.top, NxSpacing.xs)
            ForEach(proximos, id: \.sabado) { fin in
                finDeSemana(fin, porDia: porDia, titulo: "Fin de semana del \(GuardiasReglas.diaCorto(fin.sabado))")
            }
        }
        if !pasados.isEmpty {
            NxSectionHeader(title: "Pasados")
                .padding(.top, NxSpacing.xs)
            ForEach(pasados, id: \.sabado) { fin in
                finDeSemana(fin, porDia: porDia, titulo: "Fin de semana del \(GuardiasReglas.diaCorto(fin.sabado))")
            }
        }
    }

    private func finDeSemana(_ fin: GuardiasReglas.FinDeSemana, porDia: [String: [Guardia]], titulo: String) -> some View {
        let delFin = fin.dias.flatMap { porDia[$0] ?? [] }
        let dias = fin.dias.filter { !fin.pasado || !(porDia[$0] ?? []).isEmpty }
        return VStack(alignment: .leading, spacing: 8) {
            NxSectionHeader(title: titulo) {
                if let insignia = GuardiasReglas.insigniaFin(delFin) {
                    NxStatusChip(text: insignia, tone: GuardiasReglas.faltaron(delFin) > 0 ? .danger : .brand)
                }
            }
            VStack(alignment: .leading, spacing: 0) {
                ForEach(Array(dias.enumerated()), id: \.element) { i, d in
                    if i > 0 { NxRowDivider() }
                    Text(primeraMayuscula(GuardiasReglas.etiquetaDia(d, hoy: hoy)))
                        .font(NxType.bodySmall.weight(.semibold))
                        .foregroundStyle(NxColors.muted)
                        .padding(.horizontal, 16)
                        .padding(.top, 12)
                        .padding(.bottom, 4)
                    let lista = porDia[d] ?? []
                    if lista.isEmpty {
                        Text("Nadie de guardia")
                            .font(NxType.bodyMedium)
                            .foregroundStyle(NxColors.muted)
                            .padding(.horizontal, 16)
                            .padding(.bottom, 12)
                    } else {
                        ForEach(lista) { g in filaGuardia(g) }
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .nxVidrio()
        }
    }

    private func filaGuardia(_ g: Guardia) -> some View {
        let nombre = g.persona?.nombre ?? "Persona"
        let detalle = (g.nota?.trimmingCharacters(in: .whitespacesAndNewlines)).flatMap { $0.isEmpty ? nil : $0 } ?? g.persona?.puesto
        return HStack(alignment: .center, spacing: 12) {
            NxAvatar(nombre: nombre, url: g.persona?.avatarUrl, size: 36, estilo: .persona).nxCaraAbre(g.persona?.id)
            VStack(alignment: .leading, spacing: 4) {
                Text(nombre)
                    .font(NxFont.fijo(size: 15, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                HStack(spacing: 8) {
                    if let e = GuardiasReglas.estado(g) {
                        NxStatusChip(text: e.texto, tone: tono(e.tono))
                    } else {
                        // Aún no toca: la guardia está programada.
                        NxStatusChip(text: "Programada", tone: .neutral)
                    }
                    if let detalle {
                        Text(detalle)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .lineLimit(1)
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if g.puedeQuitar == true {
                Button {
                    errorQuitar = nil
                    quitando = g
                } label: {
                    Image(systemName: "xmark")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(NxColors.muted)
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(quitandoAhora)
                .accessibilityLabel("Quitar la guardia de \(nombre)")
            }
        }
        .padding(.leading, 16)
        .padding(.trailing, 4)
        .padding(.vertical, 6)
        .frame(minHeight: 56)
    }

    private func tono(_ t: GuardiasReglas.Tono) -> NxTone {
        switch t {
        case .exito: return .success
        case .peligro: return .danger
        case .aviso: return .warning
        }
    }

    private func primeraMayuscula(_ s: String) -> String {
        s.prefix(1).uppercased() + s.dropFirst()
    }

    private func quitar(_ g: Guardia) {
        guard !quitandoAhora else { return }
        quitandoAhora = true
        Task { @MainActor in
            do {
                try await GuardiasRepository.shared.quitar(id: g.id)
                quitandoAhora = false
                await cargar()
            } catch {
                quitandoAhora = false
                errorQuitar = error.toUserMessage(fallback: "No se pudo quitar la guardia")
            }
        }
    }

    private func cargar() async {
        let base = AttendanceClock.today()
        do {
            datos = try await GuardiasRepository.shared.listar(
                desde: GuardiasReglas.sumar(base, -GuardiasReglas.diasAtras),
                hasta: GuardiasReglas.sumar(base, GuardiasReglas.diasAdelante)
            )
            error = nil
            aviso = nil
        } catch is CancellationError {
            return
        } catch {
            let texto = error.toUserMessage(fallback: "No se pudieron cargar las guardias")
            // Con datos viejos a la vista, una cinta; sin nada que enseñar, el bloque de error.
            if datos != nil { aviso = texto } else { self.error = texto }
        }
    }
}

/// Programar una guardia: día (sábados y domingos que vienen), persona y nota. Hoja única (`NxSheet`).
struct ProgramarGuardiaView: View {
    let datos: GuardiasRango
    let hoy: String
    let onListo: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var dia: String?
    @State private var personaId: Int?
    @State private var nota = ""
    @State private var buscar = ""
    @State private var enviando = false
    @State private var error: String?

    private var dias: [String] {
        GuardiasReglas.diasProgramables(hoy: hoy, hasta: datos.hasta ?? GuardiasReglas.sumar(hoy, GuardiasReglas.diasAdelante))
    }
    private var personas: [PersonaGuardia] { datos.personas ?? [] }
    /// Quien ya tiene guardia ese día no se ofrece dos veces.
    private var ocupados: Set<Int> {
        Set((datos.items ?? []).filter { String(($0.fecha ?? "").prefix(10)) == dia }.compactMap { $0.userId })
    }
    private var visibles: [PersonaGuardia] {
        let q = buscar.trimmingCharacters(in: .whitespacesAndNewlines)
        return personas.filter { p in
            !ocupados.contains(p.id) && (q.isEmpty || (p.nombre ?? "").localizedCaseInsensitiveContains(q))
        }
    }
    private var falta: String? { GuardiasReglas.falta(persona: personaId, dia: dia) }

    var body: some View {
        NxSheet(
            title: "Programar guardia",
            actionLabel: "Programar",
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: { guardar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxFormGroup(header: "Día") {
                    NxChoiceList(
                        opciones: dias.map { NxOpcion(id: $0, titulo: primeraMayuscula(GuardiasReglas.etiquetaDia($0, hoy: hoy))) },
                        seleccion: dia,
                        habilitado: !enviando,
                        onSelect: { nuevo in
                            dia = nuevo
                            if let p = personaId, ocupados.contains(p) { personaId = nil }
                        }
                    )
                }
                if personas.count > 8 {
                    CampoDelineado(etiqueta: "Buscar por nombre", texto: $buscar, habilitado: !enviando)
                }
                NxFormGroup(header: "Persona", footer: visibles.isEmpty ? "Nadie más disponible ese día" : nil) {
                    NxChoiceList(
                        opciones: visibles.map { NxOpcion(id: $0.id, titulo: $0.nombre ?? "", detalle: $0.puesto) },
                        seleccion: personaId,
                        habilitado: !enviando,
                        onSelect: { personaId = $0 }
                    )
                }
                CampoDelineado(etiqueta: "Nota (opcional)", texto: $nota, habilitado: !enviando)
                if let error {
                    Text(error).nxSeVe(error)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Text("Le llega el aviso «Tienes guardia» al programarla y ese día a su hora de entrada.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .onAppear { if dia == nil { dia = dias.first } }
        .onChange(of: nota) { _, nuevo in
            if nuevo.count > GuardiasReglas.notaMax { nota = String(nuevo.prefix(GuardiasReglas.notaMax)) }
        }
    }

    private func primeraMayuscula(_ s: String) -> String {
        s.prefix(1).uppercased() + s.dropFirst()
    }

    private func guardar() {
        guard falta == nil, !enviando, let dia, let personaId else { return }
        enviando = true
        error = nil
        let nombre = personas.first { $0.id == personaId }?.nombre ?? "La persona"
        let texto = nota
        Task { @MainActor in
            do {
                try await GuardiasRepository.shared.programar(userId: personaId, fecha: dia, nota: texto)
                enviando = false
                onListo("Listo: \(nombre) tiene guardia el \(GuardiasReglas.diaCorto(dia)). Le avisamos.")
                dismiss()
            } catch {
                enviando = false
                self.error = error.toUserMessage(fallback: "No se pudo programar la guardia")
            }
        }
    }
}
