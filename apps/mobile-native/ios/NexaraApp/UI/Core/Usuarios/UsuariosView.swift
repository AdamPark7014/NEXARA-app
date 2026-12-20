import SwiftUI

/// Usuarios en el iPhone, solo consulta (Adam, 13-12-2026) — Android `UsuariosScreen`. Las cuatro cifras de
/// `/erp/users` como pastillas que filtran, la búsqueda y una tarjeta por cuenta (nombre, puesto · área, estado y
/// último acceso). Un toque abre la ficha con lo que sirve para decidir. Nada se edita aquí.
struct UsuariosView: View {
    @State private var usuarios: [UsuarioCuenta]?
    @State private var cargando = true
    @State private var error: String?
    @State private var aviso: String?
    @State private var foco: UsuariosRules.Foco = .todas
    @State private var consulta = ""

    var body: some View {
        let ahora = Date()
        let todos = usuarios ?? []
        let conteos = UsuariosRules.conteos(todos, ahora: ahora)
        let visibles = UsuariosRules.aplicar(todos, foco: foco, consulta: consulta, ahora: ahora)
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                FilaDePastillasDeConsulta(
                    pastillas: UsuariosRules.Foco.allCases.map { f in
                        PastillaDeConsulta(
                            etiqueta: f.etiqueta,
                            conteo: (conteos[f] ?? 0) > 0 ? conteos[f] : nil,
                            seleccionada: f == foco,
                            onClick: { foco = f }
                        )
                    },
                    alBorde: true
                )

                if let aviso {
                    MoreAvisoDesactualizado(mensaje: aviso) { self.aviso = nil }
                }

                if cargando && usuarios == nil {
                    NxSkeletonList(itemCount: 6, itemHeight: 76)
                } else if let error, usuarios == nil {
                    NxErrorState(message: error, retry: { Task { await cargar() } })
                } else {
                    if todos.count > 6 {
                        NxSearchField(text: $consulta, placeholder: "Buscar por nombre, correo, puesto o área")
                    }
                    if visibles.isEmpty {
                        vacio(todos: todos)
                    } else {
                        MoreCabecera(titulo: foco.etiqueta, trailing: "\(visibles.count)")
                        ForEach(visibles) { u in
                            NavigationLink {
                                UsuarioFichaView(usuario: u)
                                    .nxBrandNavBar(title: "Cuenta")
                            } label: {
                                TarjetaDeCuenta(usuario: u, ahora: ahora)
                            }
                            .buttonStyle(NxPressableStyle())
                            .accessibilityIdentifier("usuario-tarjeta")
                        }
                    }
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.screenH)
        }
        .nxScreenBackground()
        .refreshable { await cargar() }
        .task { if usuarios == nil { await cargar() } }
    }

    @ViewBuilder
    private func vacio(todos: [UsuarioCuenta]) -> some View {
        if todos.isEmpty {
            NxEmptyState(
                title: "Sin cuentas",
                subtitle: "Las cuentas se dan de alta desde la computadora.",
                systemImage: CoreExtraModule.usuarios.systemImage
            )
        } else if !consulta.trimmingCharacters(in: .whitespaces).isEmpty {
            NxEmptyState(
                title: "Sin coincidencias",
                subtitle: "",
                systemImage: "magnifyingglass",
                actionLabel: "Limpiar búsqueda",
                onAction: { consulta = "" }
            )
        } else {
            NxEmptyState(
                title: "Nadie en «\(foco.etiqueta.lowercased())»",
                subtitle: "",
                systemImage: CoreExtraModule.usuarios.systemImage,
                actionLabel: "Ver todas",
                onAction: { foco = .todas }
            )
        }
    }

    private func cargar() async {
        cargando = true
        do {
            usuarios = try await UsuariosRepository.shared.usuarios()
            error = nil
        } catch {
            let mensaje = error.toUserMessage(fallback: "No se pudieron cargar las cuentas")
            if usuarios == nil { self.error = mensaje } else { aviso = mensaje }
        }
        cargando = false
    }
}

private func tono(_ estado: UsuariosRules.Estado) -> NxTone {
    switch estado {
    case .bloqueada: return .danger
    case .activa: return .success
    case .inactiva: return .neutral
    }
}

private struct TarjetaDeCuenta: View {
    let usuario: UsuarioCuenta
    let ahora: Date

    var body: some View {
        let estado = UsuariosRules.estado(usuario, ahora: ahora)
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            HStack(alignment: .top, spacing: NxSpacing.s) {
                Text(usuario.nombre?.nilSiVacio ?? "Sin nombre")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                // Activa es lo normal: solo se marca lo que pide atención.
                if estado != .activa {
                    NxStatusChip(text: estado.rawValue, tone: tono(estado)).fixedSize()
                } else if usuario.riskLevel == "high" {
                    NxStatusChip(text: "Riesgo alto", tone: .danger).fixedSize()
                }
            }
            let sub = UsuariosRules.subtitulo(usuario)
            if !sub.isEmpty {
                Text(sub).font(NxType.bodySmall).foregroundStyle(NxColors.muted).lineLimit(1)
            }
            Text(UsuariosRules.ultimoAcceso(usuario, ahora: ahora))
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.muted)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCard(padding: NxSpacing.screenH)
    }
}

/// La ficha de una cuenta: lo que sirve para decidir (correo, jefe, número de empleado, acceso y riesgo).
struct UsuarioFichaView: View {
    let usuario: UsuarioCuenta
    @Environment(\.openURL) private var openURL
    @ObservedObject private var sesion = SessionStore.shared

    /// «Escribir»: el mensaje directo con esa persona (no a uno mismo, y solo con el módulo Chat).
    private var puedeEscribir: Bool {
        ChatAtajos.puedeEscribir(
            a: usuario.id,
            miId: sesion.currentUser.flatMap { Int($0.id) },
            tieneChat: ChatAtajos.sesionTieneChat(sesion.currentUser)
        )
    }

    var body: some View {
        let ahora = Date()
        let estado = UsuariosRules.estado(usuario, ahora: ahora)
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.l) {
                VStack(alignment: .leading, spacing: NxSpacing.s) {
                    Text(usuario.nombre?.nilSiVacio ?? "Sin nombre")
                        .font(NxType.titleLarge)
                        .foregroundStyle(NxColors.fg)
                    let sub = UsuariosRules.subtitulo(usuario)
                    if !sub.isEmpty {
                        Text(sub).font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                    }
                    HStack(spacing: NxSpacing.s) {
                        NxStatusChip(text: estado.rawValue, tone: tono(estado)).fixedSize()
                        if usuario.riskLevel == "high" || usuario.riskLevel == "medium" {
                            NxStatusChip(
                                text: "Riesgo \(UsuariosRules.riesgo(usuario.riskLevel).lowercased())",
                                tone: usuario.riskLevel == "high" ? .danger : .warning
                            ).fixedSize()
                        }
                    }
                    if let hasta = UsuariosRules.bloqueadaHasta(usuario, ahora: ahora) {
                        Text(hasta).font(NxType.bodySmall).foregroundStyle(NxColors.dangerText)
                    }
                    if puedeEscribir || LlamarPersonaRules.puedeLlamar(usuario.telefono) {
                        // «Escribir» y «Llamar» (tanda 2): en renglones si no caben juntos en 360 pt.
                        AsisFlowLayout(horizontal: 8, vertical: 8) {
                            if puedeEscribir {
                                EscribirBoton(userId: usuario.id)
                            }
                            if LlamarPersonaRules.puedeLlamar(usuario.telefono) {
                                LlamarBoton(telefono: usuario.telefono)
                            }
                        }
                    }
                }

                NxAgrupada(titulo: "Datos") {
                    if let correo = usuario.email?.nilSiVacio {
                        NxFila(titulo: correo, subtitulo: "Correo", onClick: {
                            if let url = URL(string: "mailto:\(correo)") { openURL(url) }
                        })
                    }
                    if let numero = usuario.employeeNumber?.nilSiVacio {
                        NxAgrupadaDivisor()
                        NxFila(titulo: numero, subtitulo: "Número de empleado")
                    }
                    if let jefe = usuario.manager?.nombre?.nilSiVacio {
                        NxAgrupadaDivisor()
                        NxFila(titulo: jefe, subtitulo: "Jefe directo")
                    }
                }

                NxAgrupada(titulo: "Acceso") {
                    NxFila(titulo: UsuariosRules.ultimoAcceso(usuario, ahora: ahora), subtitulo: usuario.lastLoginDevice?.nilSiVacio)
                    NxAgrupadaDivisor()
                    NxFila(titulo: usuario.mfaEnabled == true ? "Con verificación en dos pasos" : "Sin verificación en dos pasos")
                    NxAgrupadaDivisor()
                    NxFila(titulo: Self.sesiones(usuario.activeSessions ?? 0))
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.screenH)
        }
        .nxScreenBackground()
    }

    static func sesiones(_ n: Int) -> String {
        switch n {
        case 0: return "Sin sesiones abiertas"
        case 1: return "1 sesión abierta"
        default: return "\(n) sesiones abiertas"
        }
    }
}
