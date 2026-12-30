import SwiftUI

/// Motivos de los avisos insistentes (Android `MotivosAviso.kt`): la salida honesta ante «No has registrado tu
/// entrada» o «No tienes actividad en curso», y la bandeja del jefe. La regla vive en la API.

private func horaCorta(_ iso: String) -> String {
    guard let fecha = MotivosAvisoRules.fecha(iso) else { return "" }
    return AttendanceClock.shortTime(fecha)
}

private struct NxActividadEnCursoKey: EnvironmentKey { static let defaultValue = false }

extension EnvironmentValues {
    /// Hay una actividad con el reloj corriendo. Lo pone `CoreShellView`.
    var nxActividadEnCurso: Bool {
        get { self[NxActividadEnCursoKey.self] }
        set { self[NxActividadEnCursoKey.self] = newValue }
    }
}

/// Franja de «Mi jornada»: dejar motivo, o el que ya dejó. Se carga sola; sin red, sigue ofreciendo el botón.
struct MotivoAvisoFranja: View {
    let aviso: String

    @Environment(\.nxActividadEnCurso) private var conActividadEnCurso
    @State private var mios: [MotivoAviso] = []
    @State private var catalogo: [CategoriaMotivo] = []
    @State private var abierta = false
    @State private var categoria: String?
    @State private var detalle = ""
    @State private var enviando = false
    @State private var error: String?
    /// La API dijo que tiene pendientes (`SIN_ASIGNAR`): se ofrece ir a sus actividades.
    @State private var tienePendientes = false

    private let repo = MotivosAvisoRepository()

    var body: some View {
        // Con una en curso ya inició: el botón se desmentía con la actividad que corre.
        if MotivosAvisoRules.seOfrece(aviso, conActividadEnCurso: conActividadEnCurso) { franja }
    }

    @ViewBuilder
    private var franja: some View {
        let vigente = MotivosAvisoRules.vigente(mios, aviso: aviso)
        let objetado = mios.first { $0.aviso == aviso && $0.estado == "objetado" }
        VStack(alignment: .leading, spacing: 8) {
            if let vigente {
                Text(MotivosAvisoRules.textoVigente(vigente, hora: horaCorta))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                // Capataz 13-12: solo se escribe algo si el jefe objetó; si no, el botón ya dice qué hacer.
                if let texto = textoInvitacion(objetado) {
                    Text(texto)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.fg2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                // Nivel 3 (renglón de vidrio con flecha): el botón de la tarjeta es «Terminar jornada» / «Registrar
                // entrada»; dejar un motivo es la salida honesta, no una segunda acción grande (Asistencia «Obra», 20-12-2026).
                Button {
                    error = nil
                    abierta = true
                    if catalogo.isEmpty {
                        Task {
                            do { catalogo = try await repo.catalogo()[aviso] ?? [] } catch {
                                self.error = error.toUserMessage(fallback: "No se pudo cargar la lista de motivos")
                            }
                        }
                    }
                } label: {
                    HStack(spacing: 8) {
                        Text(MotivosAvisoRules.boton(aviso))
                            .font(NxV2Type.secundarioFuerte)
                            .foregroundStyle(NxColors.brandText)
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                        Spacer(minLength: 8)
                        Image(systemName: "chevron.right")
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(NxColors.muted)
                            .accessibilityHidden(true)
                    }
                    .frame(maxWidth: .infinity, minHeight: 32, alignment: .leading)
                    .contentShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                }
                .buttonStyle(.plain)
            }
        }
        .task(id: aviso) {
            if let lista = try? await repo.mios() { mios = lista }
        }
        .sheet(isPresented: $abierta) { hoja }
    }

    private func textoInvitacion(_ objetado: MotivoAviso?) -> String? {
        guard let objetado else { return nil }
        let nota = objetado.nota.map { ": «\($0)»" } ?? ""
        return "Tu jefe objetó tu motivo\(nota). Los avisos siguen."
    }

    private var hoja: some View {
        let elegida = catalogo.first { $0.clave == categoria }
        let minimo = MotivosAvisoRules.minimo(elegida)
        let largo = detalle.trimmingCharacters(in: .whitespacesAndNewlines).count
        return NavigationStack {
            Form {
                Section {
                    Picker("Motivo", selection: $categoria) {
                        ForEach(catalogo) { c in
                            Text(c.etiqueta).tag(Optional(c.clave))
                        }
                    }
                    .pickerStyle(.inline)
                    .labelsHidden()
                } header: {
                    Text("Tu jefe directo lo revisa. Si lo objeta, los avisos vuelven.")
                }
                if elegida?.pideAutorizo == true {
                    Text("Queda a nombre de tu jefe directo como quien lo autorizó; él lo confirma o lo objeta.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
                Section {
                    TextField("Explica el motivo", text: $detalle, axis: .vertical)
                        .lineLimit(3...6)
                } footer: {
                    Text(error ?? "Mínimo \(minimo) caracteres: qué, dónde y con quién.")
                        .foregroundStyle(error != nil ? NxColors.dangerText : NxColors.muted)
                }
                if tienePendientes {
                    Section {
                        Button("Ir a mis actividades") {
                            abierta = false
                            if let destino = DeepLinkParser.parseWebPath("/erp/actividades") {
                                DeepLinkCoordinator.shared.ingest(destination: destino)
                            }
                        }
                        .accessibilityIdentifier("motivo-ir-a-actividades")
                    }
                }
            }
            .navigationTitle(MotivosAvisoRules.titulo(aviso))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { abierta = false }.disabled(enviando)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(enviando ? "Enviando…" : "Enviar") { enviar() }
                        .disabled(categoria == nil || largo < minimo || enviando)
                }
            }
        }
        .presentationDetents([.large])
    }

    private func enviar() {
        guard let clave = categoria else { return }
        enviando = true
        error = nil
        tienePendientes = false
        Task {
            do {
                let nuevo = try await repo.registrar(
                    aviso: aviso,
                    categoria: clave,
                    detalle: detalle.trimmingCharacters(in: .whitespacesAndNewlines)
                )
                mios.insert(nuevo, at: 0)
                abierta = false
                categoria = nil
                detalle = ""
            } catch {
                self.error = error.toUserMessage(fallback: "No se pudo registrar el motivo")
                tienePendientes = MotivosAvisoRules.esSinAsignar(error)
            }
            enviando = false
        }
    }
}

/// Bandeja del jefe: aceptar u objetar los motivos de su gente. Sin pendientes (o sin permiso) no se pinta.
struct MotivosEquipoCard: View {
    @State private var lista: [MotivoAviso] = []
    @State private var objetando: MotivoAviso?
    @State private var nota = ""
    @State private var enviando: Int?
    @State private var error: String?

    private let repo = MotivosAvisoRepository()

    var body: some View {
        Group {
            if !lista.isEmpty {
                VStack(alignment: .leading, spacing: 12) {
                    Text("Motivos de tu equipo").font(NxType.titleSmall).foregroundStyle(NxColors.fg)
                    Text(lista.count == 1 ? "1 espera tu decisión" : "\(lista.count) esperan tu decisión")
                        .font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                    if let error, objetando == nil {
                        Text(error).nxSeVe(error).font(NxType.bodySmall).foregroundStyle(NxColors.dangerText)
                    }
                    ForEach(lista) { m in fila(m) }
                }
                .nxCard(padding: NxSpacing.screenH)
            }
        }
        .task { if let l = try? await repo.porDecidir() { lista = l } }
        .sheet(item: $objetando) { m in hojaObjetar(m) }
    }

    private func fila(_ m: MotivoAviso) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(m.persona ?? "Alguien de tu equipo").font(NxType.labelMedium).foregroundStyle(NxColors.fg)
            Text((m.aviso == MotivosAvisoRules.sinEntrada ? "Sin entrada · " : "Sin actividad · ") + m.etiqueta
                + (m.hasta.map { " · hasta las \(horaCorta($0))" } ?? ""))
                .font(NxType.bodySmall).foregroundStyle(NxColors.fg2)
            Text("«\(m.detalle)»").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 8) {
                NxSecondaryButton("Objetar", enabled: enviando != m.id, fullWidth: true, tint: NxColors.dangerText) {
                    objetando = m
                }
                NxPrimaryButton("Aceptar", loading: enviando == m.id) { decidir(m, "aceptar") }
            }
            .padding(.top, 4)
        }
    }

    private func hojaObjetar(_ m: MotivoAviso) -> some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Por qué lo objetas", text: $nota, axis: .vertical).lineLimit(2...5)
                } header: {
                    Text("\(m.etiqueta): «\(m.detalle)»")
                } footer: {
                    Text(error ?? "A la persona le vuelven los avisos y recibe tu nota.")
                        .foregroundStyle(error != nil ? NxColors.dangerText : NxColors.muted)
                }
            }
            .navigationTitle("Objetar motivo")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { objetando = nil } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Objetar", role: .destructive) {
                        decidir(m, "objetar", nota: nota.trimmingCharacters(in: .whitespacesAndNewlines))
                    }
                    .disabled(nota.trimmingCharacters(in: .whitespacesAndNewlines).count < 5 || enviando != nil)
                }
            }
        }
        .presentationDetents([.medium])
    }

    private func decidir(_ m: MotivoAviso, _ decision: String, nota texto: String? = nil) {
        enviando = m.id
        error = nil
        Task {
            do {
                try await repo.decidir(id: m.id, decision: decision, nota: texto)
                lista.removeAll { $0.id == m.id }
                objetando = nil
                nota = ""
            } catch {
                self.error = error.toUserMessage(fallback: "No se pudo guardar tu decisión")
            }
            enviando = nil
        }
    }
}
