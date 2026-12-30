import SwiftUI

/// El personal en el iPhone (24-12-2026) — Android `UsuariosScreen`: las cuentas (altas, cambios, bajas y accesos, como
/// `/erp/users` y `/erp/perfiles`) y, en sus pestañas, incidencias, medidas, cargos por pérdida y evaluaciones. Lo abren dirección y RH.
struct UsuariosView: View {
    /// La cuenta que se abre al entrar, si se llegó por una persona («Capturar sueldo» en Nómina).
    private let abrirId: Int?

    init(abrirId: Int? = nil) { self.abrirId = abrirId }

    @State private var usuarios: [UsuarioCuenta]?
    @State private var cargando = true
    @State private var error: String?
    @State private var aviso: String?
    @State private var foco: UsuariosRules.Foco = .todas
    @State private var consulta = ""
    @State private var pestana: PersonalRules.Pestana = .cuentas
    /// Qué puede dar de alta y editar quien mira; `nil` mientras llega o si no se pudo.
    @State private var contexto: ContextoPersonal?
    @State private var bajasPendientes: Set<Int> = []
    @State private var dandoDeAlta = false
    /// Lo último que se hizo («Cuenta desbloqueada.»).
    @State private var hecho: String?
    @State private var abierta: UsuarioCuenta?
    @ObservedObject private var sesion = SessionStore.shared

    private var direccion: Bool {
        CoreOrg.esDireccion(email: sesion.currentUser?.email, roleKey: sesion.currentUser?.roleKey) || sesion.currentUser?.isSuperAdmin == true
    }
    private var esRh: Bool {
        guard let u = sesion.currentUser else { return false }
        return RolePanelMatrix.canonicalRoleKey(roleKey: u.roleKey, orgRoleKey: u.orgRoleKey, roleDisplayName: u.role) == RolePanelMatrix.rh
    }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxUnderlineTabs(tabs: PersonalRules.Pestana.allCases.map { NxUnderlineTab(id: $0, title: $0.rawValue) }, selection: $pestana)
                    .nxSangradoHorizontal()
                switch pestana {
                case .cuentas: cuentas
                case .organigrama: OrganigramaView(editable: direccion)
                case .incidencias: TableroDeIncidenciasView(puedeEscribir: direccion || esRh, puedeAplicar: direccion)
                case .medidas: MedidasPersonalView()
                case .cargos: CargosPersonalView(decide: !esRh)
                case .evaluaciones: EvaluacionesPersonalView()
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.screenH)
        }
        .nxScreenBackground()
        .nxAddButton("Dar de alta", visible: pestana == .cuentas && contexto?.puede == true) { dandoDeAlta = true }
        .nxRecargable { await cargar() }
        .task {
            guard usuarios == nil else { return }
            await cargar()
            if let abrirId { abierta = usuarios?.first { $0.id == abrirId } }
        }
        .onChange(of: pestana) { _, _ in
            hecho = nil
            abierta = nil
        }
        .nxDetalle(item: $abierta, id: { $0.id }, activo: pestana == .cuentas, vacio: "Elige una cuenta", "Aquí ves su acceso y sus datos sin perder la lista.") { u in
            UsuarioFichaView(usuario: u, contexto: contexto, permisos: permisos(de: u)) { texto in
                abierta = nil
                cambio(texto)
            }
            .nxBrandNavBar(title: "Cuenta")
        }
        .sheet(isPresented: $dandoDeAlta) {
            if let contexto {
                HojaPersona(contexto: contexto, persona: nil) {
                    dandoDeAlta = false
                    cambio("Cuenta creada.")
                }
            }
        }
    }

    private func permisos(de u: UsuarioCuenta) -> PermisosDeCuenta {
        let editable = contexto?.equipo?.first { $0.id == u.id }
        return PermisosDeCuenta(
            editar: UsuariosRules.activa(u) ? editable : nil,
            activar: contexto?.completo == true && editable != nil,
            baja: esRh && editable != nil,
            bajaPendiente: bajasPendientes.contains(u.id),
            seguridad: !esRh && sesion.currentUser.flatMap { Int($0.id) } != u.id,
            expediente: direccion || esRh
        )
    }

    private func cambio(_ texto: String) {
        hecho = texto
        Task { await cargar() }
    }

    @ViewBuilder
    private var cuentas: some View {
        let ahora = Date()
        let todos = usuarios ?? []
        let conteos = UsuariosRules.conteos(todos, ahora: ahora)
        let visibles = UsuariosRules.aplicar(todos, foco: foco, consulta: consulta, ahora: ahora)
        if let hecho { Text(hecho).font(NxType.bodySmall).foregroundStyle(NxColors.muted) }
        NxEncabezadoDeModulo(
            pastillas: UsuariosRules.Foco.allCases.map { f in
                PastillaDeConsulta(
                    etiqueta: f.etiqueta,
                    conteo: (conteos[f] ?? 0) > 0 ? conteos[f] : nil,
                    seleccionada: f == foco,
                    onClick: { foco = f }
                )
            },
            consulta: todos.count > 6 ? $consulta : nil,
            placeholder: "Nombre, correo, puesto o área",
            comoMenu: true
        )

        if let aviso {
            MoreAvisoDesactualizado(mensaje: aviso) { self.aviso = nil }
        }

        if cargando && usuarios == nil {
            NxSkeletonList(itemCount: 6, itemHeight: 76)
        } else if let error, usuarios == nil {
            NxErrorState(message: error, retry: { Task { await cargar() } })
        } else {
            if visibles.isEmpty {
                vacio(todos: todos)
            } else {
                // Sin título: la pestaña y el filtro de arriba ya dicen qué lista es.
                Group {
                    NxAgrupada(vidrio: true) {
                        ForEach(Array(visibles.enumerated()), id: \.element.id) { i, u in
                            if i > 0 { NxAgrupadaDivisor() }
                            fila(u, ahora: ahora)
                        }
                    }
                }
                .nxAbrirPrimero(visibles.first?.id) { id in abierta = visibles.first { $0.id == id } }
            }
        }
    }

    /// Una cuenta en su renglón: foto, nombre, puesto y último acceso.
    private func fila(_ u: UsuarioCuenta, ahora: Date) -> some View {
        let estado = UsuariosRules.estado(u, ahora: ahora)
        let riesgo = estado == .activa && u.riskLevel == "high"
        // «Entró hoy» es lo normal y se repetía en cada renglón: solo se dice cuando alguien lleva días sin entrar.
        let lineas = [UsuariosRules.subtitulo(u), UsuariosRules.ultimoAcceso(u, ahora: ahora)].filter { !$0.isEmpty && $0 != "Entró hoy" }
        return NxFila(
            titulo: u.nombre?.nilSiVacio ?? "Sin nombre",
            subtitulo: lineas.joined(separator: "\n"),
            chevron: estado == .activa && !riesgo,
            onClick: {
                hecho = nil
                abierta = u
            },
            leading: { NxAvatar(nombre: u.nombre ?? "", url: u.avatarUrl, size: 40, estilo: .persona) },
            trailing: {
                // Activa es lo normal: solo se marca lo que pide atención.
                if estado != .activa {
                    NxStatusChip(text: estado.rawValue, tone: tono(estado)).fixedSize()
                } else if riesgo {
                    NxStatusChip(text: "Riesgo alto", tone: .danger).fixedSize()
                }
            }
        )
        .nxRenglonAbierto(u.id)
        .accessibilityIdentifier("usuario-tarjeta")
    }

    @ViewBuilder
    private func vacio(todos: [UsuarioCuenta]) -> some View {
        if todos.isEmpty {
            NxEmptyState(
                title: "Sin cuentas",
                subtitle: "",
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
        let personal = Task { await leerPersonal() }
        do {
            usuarios = try await UsuariosRepository.shared.usuarios()
            error = nil
        } catch {
            let mensaje = error.toUserMessage(fallback: "No se pudieron cargar las cuentas")
            if usuarios == nil { self.error = mensaje } else { aviso = mensaje }
        }
        cargando = false
        await personal.value
    }

    private func leerPersonal() async {
        guard let nuevo = try? await PersonalRepository.contexto() else { return }
        contexto = nuevo
        if nuevo.completo { bajasPendientes = Set(await PersonalRepository.bajasPendientes().map { $0.userId }) }
    }
}

private func tono(_ estado: UsuariosRules.Estado) -> NxTone {
    switch estado {
    case .bloqueada: return .danger
    case .activa: return .success
    case .inactiva: return .neutral
    }
}

/// La ficha de una cuenta: lo que sirve para decidir (correo, jefe, número de empleado, acceso y riesgo) y sus acciones.
struct UsuarioFichaView: View {
    let usuario: UsuarioCuenta
    let contexto: ContextoPersonal?
    let permisos: PermisosDeCuenta
    let onCambio: (String) -> Void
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

                AccionesDeCuenta(usuario: usuario, contexto: contexto, permisos: permisos, onCambio: onCambio)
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
