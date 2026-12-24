import SwiftUI

/// Supervisión (`/erp/supervision`) — espejo de `SupervisionScreen.kt`. Cada encargado arma el plan de mañana; el supervisor lo
/// recibe y lo programa de un toque, y al final del día entrega el cierre a dirección, que aquí ve los recibidos.
struct SupervisionView: View {
    @StateObject private var modelo = SupervisionModelo()
    @State private var pestana = 0
    @State private var actividad: Int?

    private var vePlan: Bool { modelo.planes.map(SupervisionReglas.vePlan) ?? false }
    private var veCierre: Bool { modelo.planes.map(SupervisionReglas.veCierre) ?? false }
    private var enCierre: Bool { veCierre && (pestana == 1 || !vePlan) }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                if enCierre { cierreDelDia } else { planDeManana }
            }
            .padding(NxSpacing.screenH)
        }
        .refreshable { await cargar() }
        .nxScreenBackground()
        .nxEncabezadoFijo {
            if vePlan && veCierre {
                NxSegmented(options: ["Plan de mañana", "Cierre del día"], selection: $pestana)
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.top, 4)
                    .padding(.bottom, NxSpacing.xs)
            }
        }
        .avisoSnackbar($modelo.aviso, abajo: NxSpacing.screenH)
        .task(id: enCierre) { await cargar() }
        .sheet(item: $modelo.hoja) { hoja in contenido(de: hoja) }
        .navigationDestination(item: $actividad) { id in
            ActivityCoreDetailView(activityId: id, initialTab: nil)
                .nxBrandNavBar()
        }
    }

    private func cargar() async {
        if enCierre { await modelo.cargarCierre() } else { await modelo.cargarPlanes() }
    }

    private func reintentar() { Task { await cargar() } }

    private func abrir(_ id: Int) {
        modelo.cerrar()
        actividad = id
    }

    @ViewBuilder
    private func contenido(de hoja: HojaSupervision) -> some View {
        switch hoja {
        case .editar(let r, let nuevo): RenglonDePlanView(modelo: modelo, inicial: r, nuevo: nuevo)
        case .pegar: PegarPlanView(modelo: modelo)
        case .renglon(let plan, let r): FichaDeRenglonView(modelo: modelo, plan: plan, renglon: r)
        case .devolver(let plan): DevolverPlanView(modelo: modelo, plan: plan)
        case .persona(let p): PersonaDelCierreView(modelo: modelo, persona: p, onAbrir: { abrir($0) })
        case .entregar: EntregarCierreView(modelo: modelo)
        }
    }

    // MARK: Plan de mañana

    @ViewBuilder
    private var planDeManana: some View {
        if let datos = modelo.planes {
            if SupervisionReglas.vePlan(datos) {
                NxPeriodNavigator(
                    titulo: SupervisionReglas.tituloDia(modelo.diaPlan, hoy: modelo.hoy),
                    onAtras: { modelo.moverPlan(-1) },
                    onAdelante: { modelo.moverPlan(1) }
                )
                if let error = modelo.errorPlanes { MoreAvisoDesactualizado(mensaje: error, onCerrar: reintentar) }
                if let recibidos = datos.planes {
                    if datos.puedeEnviar == true { miPlan(SupervisionReglas.planPropio(datos)) }
                    if datos.rol == "supervisor" { delEquipo(datos, recibidos) }
                } else if modelo.errorPlanes == nil {
                    NxSkeletonList(itemCount: 4, itemHeight: 64)
                }
            } else {
                NxEmptyState(
                    title: "No tienes gente a tu cargo",
                    subtitle: "Aquí mandan su plan quienes llevan un equipo.",
                    systemImage: "calendar.badge.checkmark"
                )
            }
        } else if let error = modelo.errorPlanes {
            NxErrorBlock(message: error, onRetry: reintentar)
        } else {
            NxSkeletonList(itemCount: 5, itemHeight: 64)
        }
    }

    /// Lo que esta persona manda: lo que está armando, lo que ya mandó o la invitación a empezar.
    @ViewBuilder
    private func miPlan(_ mandado: PlanDiario?) -> some View {
        let fijo = SupervisionReglas.yaTieneActividades(mandado)
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            if let armando = modelo.borrador, !fijo {
                armado(armando)
            } else if let mandado {
                enviado(mandado, fijo: fijo)
            } else {
                NxFormGroup(header: "Tu plan") {
                    NxFila(titulo: "Todavía no lo mandas", subtitulo: "Di qué hará cada quien; tu supervisor lo programa.")
                }
                NxPrimaryButton("Armar el plan") {
                    modelo.empezar(desde: nil)
                    modelo.hoja = .editar(modelo.nuevoRenglon(), nuevo: true)
                }
                .accessibilityIdentifier("supervision-armar")
            }
        }
    }

    @ViewBuilder
    private func armado(_ renglones: [PlanRenglon]) -> some View {
        if !renglones.isEmpty {
            NxFormGroup(header: "Tu plan, sin mandar") {
                ForEach(Array(renglones.enumerated()), id: \.element.id) { i, r in
                    if i > 0 { NxInsetDivider() }
                    NxFila(
                        titulo: (r.actividad ?? "").isEmpty ? "Falta escribir qué va a hacer" : (r.actividad ?? ""),
                        subtitulo: SupervisionReglas.detalle(r),
                        chevron: true,
                        onClick: { modelo.hoja = .editar(r, nuevo: false) },
                        trailing: {
                            if SupervisionReglas.falta(en: r) != nil { NxStatusChip(text: "Incompleta", tone: .warning) }
                        }
                    )
                }
            }
        }
        HStack(spacing: NxSpacing.s) {
            NxSecondaryButton("Agregar", fullWidth: true) { modelo.hoja = .editar(modelo.nuevoRenglon(), nuevo: true) }
            NxSecondaryButton("Varias de una vez", fullWidth: true) { modelo.hoja = .pegar }
        }
        NxPrimaryButton("Mandar plan", loading: modelo.enviando, enabled: !renglones.isEmpty) { modelo.enviarPlan() }
        NxTextButton("Descartar lo que llevo") { modelo.descartarBorrador() }
            .disabled(modelo.enviando)
            .frame(maxWidth: .infinity)
    }

    @ViewBuilder
    private func enviado(_ plan: PlanDiario, fijo: Bool) -> some View {
        let renglones = SupervisionReglas.renglones(de: plan)
        let nota = plan.notaSupervisor ?? ""
        NxFormGroup(header: "Tu plan") {
            NxFila(
                titulo: SupervisionReglas.actividades(renglones.count),
                subtitulo: nota.isEmpty ? nil : "Tu supervisor dice: \(nota)",
                trailing: { chipEstado(plan) }
            )
            ForEach(renglones) { r in
                NxInsetDivider()
                NxFila(titulo: r.actividad ?? "", subtitulo: SupervisionReglas.detalle(r))
            }
        }
        if !fijo {
            NxSecondaryButton("Corregir y volver a mandar", fullWidth: true) { modelo.empezar(desde: plan) }
        }
    }

    private func chipEstado(_ plan: PlanDiario) -> some View {
        let estado = SupervisionReglas.estado(plan)
        return NxStatusChip(text: estado.texto, tone: estado.tono)
    }

    // MARK: Lo que manda el equipo

    @ViewBuilder
    private func delEquipo(_ datos: PlanesSupervision, _ recibidos: [PlanDiario]) -> some View {
        let faltan = datos.faltantes ?? []
        let choques = datos.indicadores?.conflictosHorario ?? []
        if !recibidos.isEmpty { NxCifrasEnLinea(cifras: cifrasDelPlan(datos, recibidos)) }
        if !choques.isEmpty {
            NxFormGroup(header: "Se enciman a la misma hora") {
                ForEach(Array(choques.enumerated()), id: \.offset) { i, c in
                    if i > 0 { NxInsetDivider() }
                    NxFila(
                        titulo: c.personaNombre ?? "",
                        subtitulo: "\(SupervisionReglas.actividades(c.count ?? 0)) a las \(c.horario ?? "")"
                    )
                }
            }
        }
        ForEach(recibidos) { plan in recibido(plan) }
        if !faltan.isEmpty {
            NxFormGroup(header: "Faltan por mandar") {
                ForEach(Array(faltan.enumerated()), id: \.element.id) { i, p in
                    if i > 0 { NxInsetDivider() }
                    NxFila(
                        titulo: p.nombre ?? "",
                        leading: { NxAvatar(nombre: p.nombre ?? "", url: p.avatarUrl, size: 40) },
                        trailing: { EmptyView() }
                    )
                }
            }
        } else if recibidos.isEmpty {
            NxEmptyState(
                title: "Aún no hay planes para este día",
                subtitle: "Cuando tu gente los mande, aquí los programas.",
                systemImage: "calendar.badge.checkmark"
            )
        }
    }

    private func cifrasDelPlan(_ datos: PlanesSupervision, _ recibidos: [PlanDiario]) -> [NxCifraEnLinea] {
        let sin = datos.indicadores?.personasSinAsignacion ?? 0
        let programadas = datos.indicadores?.actividadesProgramadas ?? 0
        var cifras = [NxCifraEnLinea(
            id: "recibidos", valor: String(recibidos.count), etiqueta: recibidos.count == 1 ? "plan recibido" : "planes recibidos"
        )]
        if programadas > 0 {
            cifras.append(NxCifraEnLinea(id: "actividades", valor: String(programadas), etiqueta: programadas == 1 ? "actividad" : "actividades"))
        }
        if sin > 0 {
            cifras.append(NxCifraEnLinea(
                id: "sin", valor: String(sin), etiqueta: sin == 1 ? "persona sin nada" : "personas sin nada", pideAccion: true
            ))
        }
        return cifras
    }

    private func recibido(_ plan: PlanDiario) -> some View {
        let renglones = SupervisionReglas.renglones(de: plan)
        let faltan = SupervisionReglas.porProgramar(plan)
        let nota = plan.estado == "DEVUELTO" ? (plan.notaSupervisor ?? "") : ""
        return VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            NxFormGroup {
                NxFila(
                    titulo: plan.autor?.nombre ?? "Plan recibido",
                    subtitulo: nota.isEmpty ? SupervisionReglas.actividades(renglones.count) : "Le pediste: \(nota)",
                    leading: { NxAvatar(nombre: plan.autor?.nombre ?? "", url: plan.autor?.avatarUrl, size: 40) },
                    trailing: { chipEstado(plan) }
                )
                ForEach(renglones) { r in
                    NxInsetDivider()
                    NxFila(
                        titulo: r.actividad ?? "",
                        subtitulo: SupervisionReglas.detalle(r),
                        chevron: true,
                        onClick: {
                            if let id = r.actividadCreadaId { abrir(id) } else { modelo.hoja = .renglon(plan, r) }
                        },
                        trailing: {
                            if r.actividadCreadaId != nil { NxStatusChip(text: "Programada", tone: .success) }
                        }
                    )
                }
            }
            if faltan > 0 {
                NxPrimaryButton(faltan == 1 ? "Programar la que falta" : "Programar las \(faltan)", loading: modelo.enviando) {
                    modelo.programarTodo(plan)
                }
            }
            if plan.estado != "DEVUELTO" && !SupervisionReglas.yaTieneActividades(plan) {
                NxTextButton("Devolver para que lo corrija") { modelo.hoja = .devolver(plan) }
                    .disabled(modelo.enviando)
                    .frame(maxWidth: .infinity)
            }
        }
    }

    // MARK: Cierre del día

    @ViewBuilder
    private var cierreDelDia: some View {
        NxPeriodNavigator(
            titulo: SupervisionReglas.tituloDia(modelo.diaCierre, hoy: modelo.hoy),
            puedeIrAdelante: modelo.diaCierre < modelo.hoy,
            onAtras: { modelo.moverCierre(-1) },
            onAdelante: { modelo.moverCierre(1) }
        )
        if let datos = modelo.cierre {
            if let error = modelo.errorCierre { MoreAvisoDesactualizado(mensaje: error, onCerrar: reintentar) }
            if datos.rol == "direccion" {
                recibidos(datos.cierres ?? [])
            } else {
                resumen(personas: datos.personas ?? [], totales: datos.totales ?? [:], plan: SupervisionReglas.planVsReal(datos.planVsReal))
                if datos.puedeEntregar == true {
                    NxPrimaryButton("Entregar a dirección") { modelo.hoja = .entregar }
                } else {
                    NxFormGroup { NxFila(titulo: "Ya lo entregaste a dirección", subtitulo: datos.cierre?.comentario) }
                }
            }
        } else if let error = modelo.errorCierre {
            NxErrorBlock(message: error, onRetry: reintentar)
        } else {
            NxSkeletonList(itemCount: 5, itemHeight: 64)
        }
    }

    @ViewBuilder
    private func recibidos(_ cierres: [CierreEntregado]) -> some View {
        if cierres.isEmpty {
            NxEmptyState(
                title: "Sin cierre de este día",
                subtitle: "Cuando el supervisor lo entregue, aquí lo ves y te avisamos.",
                systemImage: "calendar.badge.checkmark"
            )
        }
        ForEach(cierres) { c in
            let comentario = c.comentario ?? ""
            NxFormGroup {
                NxFila(
                    titulo: c.supervisor?.nombre ?? "Supervisor",
                    subtitulo: comentario.isEmpty ? "Sin comentario" : comentario,
                    leading: { NxAvatar(nombre: c.supervisor?.nombre ?? "", url: c.supervisor?.avatarUrl, size: 40) },
                    trailing: { EmptyView() }
                )
            }
            if let r = c.resumenJson { resumen(personas: r.personas ?? [], totales: r.totales ?? [:], plan: nil) }
        }
    }

    @ViewBuilder
    private func resumen(personas: [PersonaCierre], totales: [String: Int], plan: String?) -> some View {
        NxCifrasEnLinea(cifras: SupervisionReglas.cifras.compactMap { c in
            let n = totales[c.clave] ?? 0
            guard n > 0 else { return nil }
            return NxCifraEnLinea(id: c.clave, valor: String(n), etiqueta: c.etiqueta, pideAccion: c.clave == "no_cumplidas" || c.clave == "faltas")
        })
        if let plan { Text(plan).font(NxType.bodyMedium).foregroundStyle(NxColors.fg2) }
        if personas.isEmpty {
            NxEmptyState(
                title: "Nadie en este día",
                subtitle: "No hay personas en tu equipo para la fecha elegida.",
                systemImage: "calendar.badge.checkmark"
            )
        } else {
            NxFormGroup(header: "Por persona") {
                ForEach(Array(personas.enumerated()), id: \.element.id) { i, p in
                    if i > 0 { NxInsetDivider() }
                    filaPersona(p)
                }
            }
        }
    }

    private func filaPersona(_ p: PersonaCierre) -> some View {
        NxFila(
            titulo: p.nombre ?? "",
            subtitulo: SupervisionReglas.resumen(de: p),
            chevron: true,
            onClick: { modelo.hoja = .persona(p) },
            leading: { NxAvatar(nombre: p.nombre ?? "", url: nil, size: 40) },
            trailing: {
                if let texto = SupervisionReglas.asistencia(p) { NxStatusChip(text: texto, tone: p.falta == true ? .danger : .warning) }
            }
        )
    }
}
