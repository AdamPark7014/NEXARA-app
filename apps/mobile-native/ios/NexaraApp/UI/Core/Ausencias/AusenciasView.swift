import SwiftUI

/// Vacaciones y permisos (`/erp/ausencias`) — espejo de `AusenciasScreen.kt`. Dirección y RH dan días distintos a varias
/// personas y autorizan; quien tiene equipo ve el suyo; cada quien pide y sigue lo propio.
struct AusenciasView: View {
    @StateObject private var modelo = AusenciasModelo()
    @ObservedObject private var session = SessionStore.shared
    @State private var pestana = 0
    @State private var busca = ""

    /// Las cuentas que no son de personal no piden días.
    private var pide: Bool {
        guard let user = session.currentUser else { return false }
        return !CoreOrg.isNonEmployee(user.email)
    }

    private var verEquipo: Bool { !modelo.sinEquipo && (pestana == 0 || !pide) }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                if verEquipo { equipo } else { loMio }
            }
            .padding(NxSpacing.screenH)
        }
        .refreshable { await cargar() }
        .nxScreenBackground()
        .nxEncabezadoFijo {
            if pide && !modelo.sinEquipo {
                NxSegmented(options: [tituloEquipo, "Lo mío"], selection: $pestana)
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.top, 4)
                    .padding(.bottom, NxSpacing.xs)
            }
        }
        .safeAreaInset(edge: .bottom) { pie }
        .avisoSnackbar($modelo.aviso, abajo: NxSpacing.screenH)
        .task(id: verEquipo) { await cargar() }
        .sheet(item: $modelo.hoja) { hoja in contenido(de: hoja) }
    }

    private var tituloEquipo: String {
        guard let n = modelo.equipo?.pendientes, n > 0 else { return "Equipo" }
        return "Equipo · \(n)"
    }

    private func cargar() async {
        if verEquipo { await modelo.cargarEquipo() } else { await modelo.cargarMio() }
    }

    private func reintentar() { Task { await cargar() } }

    @ViewBuilder
    private func contenido(de hoja: HojaAusencias) -> some View {
        switch hoja {
        case .pedir: PedirDiasView(modelo: modelo)
        case .dar: DarDiasView(modelo: modelo)
        case .persona(let p): PersonaAusenciasView(modelo: modelo, persona: p)
        case .ficha(let a, let nombre, let puedeQuitar):
            FichaAusenciaView(modelo: modelo, ausencia: a, nombre: nombre, puedeQuitar: puedeQuitar)
        case .omitidos(let lista): DiasOmitidosView(modelo: modelo, omitidos: lista)
        }
    }

    // MARK: Abajo, la acción

    @ViewBuilder
    private var pie: some View {
        if verEquipo && !modelo.eleccion.isEmpty {
            barra {
                Text("\(AusenciasReglas.cuantos(modelo.diasElegidos)) de \(AusenciasReglas.personas(modelo.eleccion.count))")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg2)
                HStack(spacing: NxSpacing.s) {
                    NxSecondaryButton("Quitar selección", fullWidth: true) { modelo.quitarSeleccion() }
                    NxPrimaryButton("Dar días") { modelo.hoja = .dar }
                }
            }
        } else if !verEquipo && pide {
            barra {
                NxPrimaryButton("Pedir días o permiso") { modelo.hoja = .pedir }
                    .accessibilityIdentifier("ausencias-pedir")
            }
        }
    }

    private func barra<C: View>(@ViewBuilder _ contenido: () -> C) -> some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) { contenido() }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity)
            .background(.bar)
    }

    // MARK: El equipo

    @ViewBuilder
    private var equipo: some View {
        if let datos = modelo.equipo {
            if let error = modelo.errorEquipo { MoreAvisoDesactualizado(mensaje: error, onCerrar: reintentar) }
            let personas = datos.personas ?? []
            let porDecidir = (datos.ausencias ?? []).filter { $0.puedeDecidir == true }
            if !porDecidir.isEmpty {
                NxFormGroup(header: "Por autorizar") {
                    ForEach(Array(porDecidir.enumerated()), id: \.element.id) { i, a in
                        if i > 0 { NxInsetDivider() }
                        let nombre = personas.first { $0.id == a.userId }?.nombre ?? ""
                        NxFila(
                            titulo: nombre,
                            subtitulo: "\(a.etiqueta ?? ""): \(AusenciasReglas.cuando(a))",
                            chevron: true,
                            onClick: { modelo.hoja = .ficha(a, nombre: nombre, puedeQuitar: false) }
                        )
                    }
                }
            }
            if let decididas = datos.decididas, !decididas.isEmpty {
                NxFormGroup(header: "Contestadas hace poco") {
                    ForEach(Array(decididas.enumerated()), id: \.element.id) { i, a in
                        if i > 0 { NxInsetDivider() }
                        let nombre = personas.first { $0.id == a.userId }?.nombre ?? ""
                        let estado = AusenciasReglas.estado(a.estado)
                        NxFila(
                            titulo: nombre,
                            subtitulo: "\(a.etiqueta ?? ""): \(AusenciasReglas.cuando(a))",
                            onClick: { modelo.hoja = .ficha(a, nombre: nombre, puedeQuitar: false) },
                            trailing: { NxStatusChip(text: estado.texto, tone: estado.tono) }
                        )
                    }
                }
            }
            NxPeriodNavigator(
                titulo: AusenciasReglas.tituloMes(modelo.mes),
                onAtras: { modelo.mover(a: AusenciasReglas.sumarMeses(modelo.mes, -1)) },
                onAdelante: { modelo.mover(a: AusenciasReglas.sumarMeses(modelo.mes, 1)) }
            )
            if personas.count > 6 { NxSearchField(text: $busca, placeholder: "Buscar persona") }
            let texto = busca.trimmingCharacters(in: .whitespacesAndNewlines)
            let visibles = texto.isEmpty ? personas : personas.filter { ($0.nombre ?? "").localizedCaseInsensitiveContains(texto) }
            if visibles.isEmpty {
                NxEmptyState(
                    title: personas.isEmpty ? "No tienes personas a tu cargo" : "Nadie coincide",
                    subtitle: personas.isEmpty ? "Aquí salen los días de tu equipo." : "Prueba con otro nombre.",
                    systemImage: "calendar"
                )
            } else {
                NxFormGroup(footer: datos.administra == true ? "Toca a una persona para darle días. Cada quien puede tener los suyos." : nil) {
                    ForEach(Array(visibles.enumerated()), id: \.element.id) { i, p in
                        if i > 0 { NxInsetDivider() }
                        filaPersona(p, datos)
                    }
                }
            }
        } else if let error = modelo.errorEquipo {
            NxErrorBlock(message: error, onRetry: reintentar)
        } else {
            NxSkeletonList(itemCount: 6, itemHeight: 64)
        }
    }

    private func filaPersona(_ p: PersonaAusencias, _ datos: CalendarioAusencias) -> some View {
        let suyas = AusenciasReglas.delMes(datos.ausencias, userId: p.id, mes: modelo.mes)
        let detalle = suyas.isEmpty
            ? "Sin días este mes"
            : suyas.map { "\($0.etiqueta ?? ""): \(AusenciasReglas.cuando($0))" }.joined(separator: "\n")
        return NxFila(
            titulo: p.nombre ?? "",
            subtitulo: detalle,
            chevron: true,
            onClick: { modelo.hoja = .persona(p) },
            leading: { NxAvatar(nombre: p.nombre ?? "", url: p.avatarUrl, size: 40) },
            trailing: {
                if modelo.eleccion[p.id] != nil { NxStatusChip(text: "Elegido", tone: .success) }
            }
        )
    }

    // MARK: Lo mío

    @ViewBuilder
    private var loMio: some View {
        if let datos = modelo.mio {
            if let error = modelo.errorMio { MoreAvisoDesactualizado(mensaje: error, onCerrar: reintentar) }
            let proximas = datos.proximas ?? []
            let anteriores = datos.anteriores ?? []
            if proximas.isEmpty && anteriores.isEmpty {
                NxEmptyState(
                    title: "No tienes días pedidos",
                    subtitle: "Pide vacaciones, un día o permiso para salir antes. Dirección o Recursos Humanos lo autoriza y te avisamos.",
                    systemImage: "calendar"
                )
            } else {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Vacaciones de este año").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                    Text(AusenciasReglas.cuantos(datos.vacacionesDelAnio ?? 0)).font(NxType.headlineSmall).foregroundStyle(NxColors.fg)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .nxCard()
                .accessibilityElement(children: .combine)
                grupoMio("Próximos", proximas)
                grupoMio("Anteriores", anteriores)
            }
        } else if let error = modelo.errorMio {
            NxErrorBlock(message: error, onRetry: reintentar)
        } else {
            NxSkeletonList(itemCount: 4, itemHeight: 64)
        }
    }

    @ViewBuilder
    private func grupoMio(_ titulo: String, _ lista: [Ausencia]) -> some View {
        if !lista.isEmpty {
            NxFormGroup(header: titulo) {
                ForEach(Array(lista.enumerated()), id: \.element.id) { i, a in
                    if i > 0 { NxInsetDivider() }
                    let estado = AusenciasReglas.estado(a.estado)
                    NxFila(
                        titulo: a.etiqueta ?? "",
                        subtitulo: AusenciasReglas.cuando(a),
                        onClick: { modelo.hoja = .ficha(a, nombre: nil, puedeQuitar: false) },
                        trailing: { NxStatusChip(text: estado.texto, tone: estado.tono) }
                    )
                }
            }
        }
    }
}
