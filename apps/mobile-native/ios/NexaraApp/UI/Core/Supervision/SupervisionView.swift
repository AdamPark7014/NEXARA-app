import SwiftUI

/// Supervisión (`/erp/supervision`) — espejo de `SupervisionScreen.kt`. Cada encargado arma el plan de mañana; el supervisor
/// general lo programa y al final del día entrega el cierre a dirección. Qué se ve y qué se puede hacer lo dice el servidor.
struct SupervisionView: View {
    @StateObject private var modelo = SupervisionModelo()
    @State private var pestana = 0
    @State private var actividad: Int?

    private var veCierre: Bool { modelo.planes.map(SupervisionReglas.veCierre) ?? false }
    private var enCierre: Bool { veCierre && pestana == 1 }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                if enCierre { cierreDelDia } else { planDeManana }
            }
            .padding(NxSpacing.screenH)
        }
        // Quien no supervisa a nadie solo ve su plan: la barra lo dice así.
        .preference(key: NxTituloDeAreaKey.self, value: SessionStore.shared.currentUser?.navSoloMiPlan == true ? ModulosRules.miPlan : nil)
        .nxRecargable { await cargar() }
        .nxScreenBackground()
        .nxEncabezadoFijo {
            if veCierre {
                NxSegmented(options: ["Plan del día", "Cierre del día"], selection: $pestana)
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
        case .editar(let r, let nuevo, let destino): RenglonDePlanView(modelo: modelo, inicial: r, nuevo: nuevo, destino: destino)
        case .pegar(let destino): PegarPlanView(modelo: modelo, destino: destino)
        case .renglon(let planId, let r, let acceso, let autor):
            FichaDeRenglonView(modelo: modelo, planId: planId, renglon: r, acceso: acceso, autor: autor)
        case .devolver(let plan): DevolverPlanView(modelo: modelo, plan: plan)
        case .fallas(let texto): FallasDelPlanView(modelo: modelo, texto: texto)
        case .persona(let p): PersonaDelCierreView(modelo: modelo, persona: p, onAbrir: { abrir($0) })
        case .entregar(let anterior): EntregarCierreView(modelo: modelo, anterior: anterior)
        }
    }

    // MARK: Plan de mañana

    @ViewBuilder
    private var planDeManana: some View {
        if let datos = modelo.planes {
            if SupervisionReglas.vePlan(datos) {
                NxPeriodNavigator(
                    titulo: modelo.diaPlan.map { SupervisionReglas.tituloDia($0, hoy: modelo.hoy) } ?? "",
                    onAtras: { modelo.moverPlan(-1) },
                    onAdelante: { modelo.moverPlan(1) }
                )
                if let error = modelo.errorPlanes { MoreAvisoDesactualizado(mensaje: error, onCerrar: reintentar) }
                if datos.planes != nil {
                    porDecidir(datos.porDecidir ?? [])
                    if SupervisionReglas.mandaElSuyo(datos) {
                        miPlan(datos)
                        tuGente(SupervisionReglas.planPropio(datos))
                    }
                    if datos.rol == "supervisor" { delEquipo(datos) }
                } else if modelo.errorPlanes == nil {
                    NxSkeletonList(itemCount: 4, itemHeight: 64)
                }
            } else {
                NxEmptyState(
                    title: "Nada para ti en este plan",
                    subtitle: "Aquí planea quien tiene gente a cargo. Lo tuyo de mañana sale en Actividades.",
                    systemImage: "calendar.badge.checkmark"
                )
            }
        } else if let error = modelo.errorPlanes {
            NxErrorBlock(message: error, onRetry: reintentar)
        } else {
            NxSkeletonList(itemCount: 5, itemHeight: 64)
        }
    }

    @ViewBuilder
    private func chip(_ marca: SupervisionReglas.Marca?) -> some View {
        if let marca { NxStatusChip(text: marca.texto, tone: marca.tono) }
    }

    private func avatar(_ nombre: String?, _ url: String?) -> some View {
        NxAvatar(nombre: nombre ?? "", url: url, size: 40)
    }

    @ViewBuilder
    private func porDecidir(_ lista: [PorDecidir]) -> some View {
        if !lista.isEmpty {
            NxFormGroup(header: "Te toca decidir") {
                ForEach(Array(lista.enumerated()), id: \.offset) { i, d in
                    if i > 0 { NxInsetDivider() }
                    NxFila(
                        titulo: d.renglon.personaNombre ?? "",
                        subtitulo: "Está en «\(d.renglon.choque?.proyecto ?? "")» y \(d.autor ?? "") lo planeó en «\(d.renglon.proyectoNombre ?? "")».",
                        chevron: true,
                        onClick: { modelo.abrir(.renglon(planId: d.planId, d.renglon, nil, autor: d.autor)) },
                        leading: { avatar(d.renglon.personaNombre, d.renglon.personaAvatar) },
                        trailing: { chip(SupervisionReglas.marca(d.renglon)) }
                    )
                }
            }
        }
    }

    /// Lo que falta mandar: se corrige aquí y sale junto.
    @ViewBuilder
    private func porMandar(_ filas: [PlanRenglon], _ destino: DestinoRenglon, titulo: String, boton: String) -> some View {
        if !filas.isEmpty {
            NxFormGroup(header: titulo) {
                ForEach(Array(filas.enumerated()), id: \.element.id) { i, r in
                    if i > 0 { NxInsetDivider() }
                    filaPorMandar(r, destino)
                }
            }
            NxPrimaryButton(boton, loading: modelo.enviando) { modelo.mandar(destino) }
            VaciarBorrador(cuantas: filas.count, habilitado: !modelo.enviando) { modelo.vaciar(destino) }
        }
    }

    private func filaPorMandar(_ r: PlanRenglon, _ destino: DestinoRenglon) -> some View {
        let falta = SupervisionReglas.falta(en: r)
        let que = r.actividad ?? ""
        return NxFila(
            titulo: que.isEmpty ? "Falta escribir qué va a hacer" : que,
            subtitulo: SupervisionReglas.detalle(r) + (falta.map { "\n\($0)." } ?? ""),
            chevron: true,
            onClick: { modelo.abrir(.editar(r, nuevo: false, destino)) },
            trailing: { if falta != nil { NxStatusChip(text: "Incompleta", tone: .warning) } }
        )
    }

    /// Sin nada armado, agregar es el paso que sigue; con algo, el principal es «Mandar el plan».
    private func agregarOPegar(_ destino: DestinoRenglon, primero: Bool = false) -> some View {
        HStack(spacing: NxSpacing.s) {
            if primero {
                NxPrimaryButton("Agregar", fullWidth: true) { modelo.abrir(.editar(modelo.nuevoRenglon(), nuevo: true, destino)) }
            } else {
                NxSecondaryButton("Agregar", fullWidth: true) { modelo.abrir(.editar(modelo.nuevoRenglon(), nuevo: true, destino)) }
            }
            NxSecondaryButton("Pegar o dictar", fullWidth: true) { modelo.abrir(.pegar(destino)) }
        }
    }

    /// El plan de quien lo hace: lo que ya mandó, que se corrige actividad por actividad, y lo que está armando.
    private func miPlan(_ datos: PlanesSupervision) -> some View {
        let plan = SupervisionReglas.planPropio(datos)
        let devuelto = plan?.estado == "DEVUELTO"
        let enviado = devuelto ? nil : plan
        let nota = plan?.notaSupervisor ?? ""
        return VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            if devuelto {
                NxFormGroup(header: "Te devolvieron el plan") {
                    NxFila(titulo: nota.isEmpty ? "Hay que corregirlo" : nota, subtitulo: "Corrígelo aquí abajo y vuelve a mandarlo.")
                }
            }
            if let enviado {
                planMandado(enviado)
            } else if modelo.mias.isEmpty && !devuelto {
                NxFormGroup(header: "Tu plan") {
                    NxFila(
                        titulo: datos.seEspera == false ? "Sin plan para ese día" : "Todavía no lo mandas",
                        subtitulo: SupervisionReglas.entregaDelPlan(
                            modelo.diaPlan, horaPlan: datos.horaPlan, hoy: modelo.hoy, ahora: NxClock.now, seEspera: datos.seEspera != false
                        )
                    )
                }
            }
            if enviado == nil || enviado?.acceso?.editar == true { agregarOPegar(.mio, primero: enviado == nil && modelo.mias.isEmpty) }
            porMandar(
                modelo.mias, .mio,
                titulo: enviado == nil ? "Sin mandar" : "Agregar a tu plan",
                boton: enviado != nil
                    ? "Agregar \(SupervisionReglas.actividades(modelo.mias.count))"
                    : devuelto ? "Volver a mandarlo" : "Mandar el plan"
            )
        }
    }

    private func planMandado(_ plan: PlanDiario) -> some View {
        let hora = SupervisionReglas.horaDelDia(plan.createdAt)
        let quien = plan.estado == "PROGRAMADO" ? nil : plan.supervisor?.nombre
        let linea = [hora.isEmpty ? nil : "Mandado a las \(hora)", quien.map { "lo programa \($0)" }].compactMap { $0 }.joined(separator: " · ")
        return NxFormGroup(header: "Tu plan") {
            NxFila(
                titulo: SupervisionReglas.actividades((plan.renglones ?? []).count),
                subtitulo: linea.isEmpty ? nil : linea,
                trailing: { chip(SupervisionReglas.estado(plan)) }
            )
            renglones(plan)
        }
    }

    /// A quién le falta algo ese día.
    @ViewBuilder
    private func tuGente(_ plan: PlanDiario?) -> some View {
        if let equipo = modelo.equipo {
            let mandadas = plan?.estado == "DEVUELTO" ? [] : (plan?.renglones ?? [])
            let gente = SupervisionReglas.gente(equipo, mandadas + modelo.mias)
            if !gente.isEmpty, !SupervisionReglas.sobraLaLista(gente, yo: modelo.yo) {
                NxFormGroup(header: SupervisionReglas.titulo(deGente: gente, yo: modelo.yo), footer: SupervisionReglas.pie(deGente: gente, yo: modelo.yo)) {
                    ForEach(Array(gente.enumerated()), id: \.element.id) { i, g in
                        if i > 0 { NxInsetDivider() }
                        NxFila(
                            titulo: (g.persona.nombre ?? "") + (g.id == modelo.yo ? " (tú)" : ""),
                            subtitulo: g.libre ? "Sin nada todavía" : g.tiene.joined(separator: "\n"),
                            chevron: true,
                            onClick: { modelo.abrir(.editar(modelo.nuevoRenglon(g.persona), nuevo: true, .mio)) },
                            leading: { avatar(g.persona.nombre, g.persona.avatarUrl) },
                            trailing: { EmptyView() }
                        )
                    }
                }
            }
        }
    }

    // MARK: Lo que manda el equipo

    @ViewBuilder
    private func delEquipo(_ datos: PlanesSupervision) -> some View {
        let recibidos = SupervisionReglas.recibidos(datos)
        let faltan = SupervisionReglas.faltanPorMandar(datos, yo: modelo.yo)
        let abierto = SupervisionReglas.abierto(recibidos, elegido: modelo.elegido)?.id
        if datos.puedeCerrar == true { anotarPlan(datos) }
        ForEach(recibidos) { plan in recibido(plan, abierto: plan.id == abierto) }
        if !faltan.isEmpty {
            let vencio = SupervisionReglas.yaVencio(modelo.diaPlan, horaPlan: datos.horaPlan, hoy: modelo.hoy, ahora: NxClock.now)
            NxFormGroup(header: "Faltan por mandar") {
                ForEach(Array(faltan.enumerated()), id: \.element.id) { i, c in
                    if i > 0 { NxInsetDivider() }
                    NxFila(
                        titulo: c.nombre ?? "",
                        subtitulo: SupervisionReglas.detalle(deQuienFalta: c, venceA: vencio ? datos.horaPlan : nil),
                        leading: { avatar(c.nombre, c.avatarUrl) },
                        trailing: { NxTextButton("Recordar") { modelo.recordar(c) }.disabled(modelo.enviando) }
                    )
                }
            }
        } else if recibidos.isEmpty && datos.puedeEnviar != true {
            NxEmptyState(
                title: "Aún no hay planes para este día",
                subtitle: "Cuando tu gente los mande, aquí los programas.",
                systemImage: "calendar.badge.checkmark"
            )
        }
    }

    /// El plan que llegó por WhatsApp o de palabra, a nombre de su coordinador.
    @ViewBuilder
    private func anotarPlan(_ datos: PlanesSupervision) -> some View {
        let autores = SupervisionReglas.autores(datos, yo: modelo.yo)
        if !autores.isEmpty {
            let deQuien = autores.first { $0.id == modelo.autor }?.nombre ?? "Plan"
            let yaMando = SupervisionReglas.recibidos(datos).contains { $0.autorId == modelo.autor && $0.acceso?.editar == true }
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if modelo.ajenas.isEmpty {
                    NxAgrupada(vidrio: true) {
                        NxFila(
                            titulo: "Anotar un plan",
                            subtitulo: "El que llegó por WhatsApp o de palabra",
                            chevron: true,
                            onClick: { modelo.abrir(.pegar(.ajeno)) },
                            leading: { NxIconoTintado(clave: "actividades") },
                            trailing: { EmptyView() }
                        )
                    }
                } else {
                    porMandar(modelo.ajenas, .ajeno, titulo: "\(deQuien), por revisar", boton: yaMando ? "Agregar al plan" : "Anotar el plan")
                    agregarOPegar(.ajeno)
                }
            }
        }
    }

    private func renglones(_ plan: PlanDiario) -> some View {
        ForEach(plan.renglones ?? []) { r in
            NxInsetDivider()
            NxFila(
                titulo: r.actividad ?? "",
                subtitulo: SupervisionReglas.detalle(r),
                chevron: accion(plan, r) != nil,
                onClick: accion(plan, r),
                trailing: { chip(SupervisionReglas.marca(r)) }
            )
        }
    }

    private func accion(_ plan: PlanDiario, _ r: PlanRenglon) -> (() -> Void)? {
        if let id = r.actividadCreadaId { return { abrir(id) } }
        if plan.acceso?.programar == true || r.choque != nil {
            return { modelo.abrir(.renglon(planId: plan.id, r, plan.acceso, autor: plan.autor?.nombre)) }
        }
        guard plan.acceso?.editar == true else { return nil }
        return { modelo.abrir(.editar(SupervisionReglas.borrador(de: r, revisado: true), nuevo: false, .plan(plan.id))) }
    }

    /// Un plan recibido: se abre uno a la vez, y ahí mismo se programa, se corrige o se devuelve.
    private func recibido(_ plan: PlanDiario, abierto: Bool) -> some View {
        let mio = plan.autorId == modelo.yo
        let nota = plan.notaSupervisor ?? ""
        let texto = plan.texto ?? ""
        return VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            NxFormGroup {
                NxFila(
                    titulo: mio ? "Tu gente directa" : (plan.autor?.nombre ?? "Plan recibido"),
                    subtitulo: SupervisionReglas.detalle(del: plan, mio: mio),
                    chevron: !abierto,
                    onClick: abierto ? nil : { modelo.elegido = plan.id },
                    leading: { avatar(plan.autor?.nombre, plan.autor?.avatarUrl) },
                    trailing: { chip(SupervisionReglas.estado(plan)) }
                )
                if abierto {
                    if plan.estado == "DEVUELTO" {
                        NxInsetDivider()
                        NxFila(titulo: "Le pediste", subtitulo: nota.isEmpty ? "Que lo corrija" : nota)
                    }
                    if (plan.renglones ?? []).isEmpty {
                        NxInsetDivider()
                        NxFila(titulo: texto.isEmpty ? "Este plan llegó sin actividades." : texto)
                    }
                    renglones(plan)
                }
            }
            if abierto { botones(plan) }
        }
    }

    @ViewBuilder
    private func botones(_ plan: PlanDiario) -> some View {
        let faltan = SupervisionReglas.porProgramar(plan).count
        let todas = faltan == (plan.renglones ?? []).count
        if plan.acceso?.programar == true && faltan > 0 {
            NxPrimaryButton(
                todas ? "Programar todo" : faltan == 1 ? "Programar la que falta" : "Programar las \(faltan) que faltan",
                loading: modelo.enviando
            ) { modelo.programarTodo(plan) }
        }
        if plan.acceso?.retomar == true {
            NxSecondaryButton("Retomarlo como llegó", enabled: !modelo.enviando, fullWidth: true) { modelo.retomar(plan) }
        }
        if plan.acceso?.editar == true {
            NxSecondaryButton("Agregar actividad", enabled: !modelo.enviando, fullWidth: true) {
                modelo.abrir(.editar(modelo.nuevoRenglon(), nuevo: true, .plan(plan.id)))
            }
        }
        if plan.acceso?.devolver == true {
            NxTextButton("Devolver para que lo corrija") { modelo.abrir(.devolver(plan)) }
                .disabled(modelo.enviando)
                .frame(maxWidth: .infinity)
        }
    }

    // MARK: Cierre del día

    private var esHoy: Bool { modelo.diaCierre == modelo.hoy }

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
            if datos.rol == "direccion" { cierresRecibidos(datos) } else { cierrePropio(datos) }
        } else if let error = modelo.errorCierre {
            NxErrorBlock(message: error, onRetry: reintentar)
        } else {
            NxSkeletonList(itemCount: 5, itemHeight: 64)
        }
    }

    private func pista(_ texto: String) -> some View {
        Text(texto).font(NxType.bodyMedium).foregroundStyle(NxColors.fg2)
    }

    @ViewBuilder
    private func cierrePropio(_ datos: CierreSupervision) -> some View {
        resumen(personas: datos.personas ?? [], totales: datos.totales ?? [:], plan: datos.planVsReal)
        if datos.soloLectura == true {
            pista("El cierre a dirección lo entrega el supervisor general.")
        } else if let entregado = datos.cierre {
            let hora = SupervisionReglas.horaDelDia(entregado.createdAt)
            let comentario = entregado.comentario ?? ""
            NxFormGroup {
                NxFila(
                    titulo: hora.isEmpty ? "Entregado a dirección" : "Entregado a las \(hora)",
                    subtitulo: comentario.isEmpty ? "Sin comentario" : comentario
                )
            }
            if datos.puedeCorregir == true {
                NxSecondaryButton("Corregir", fullWidth: true) { modelo.abrir(.entregar(comentario)) }
            }
        } else if datos.puedeEntregar == true {
            if esHoy { pista("Se entrega a las \(SupervisionReglas.enHoras(datos.horaCierre)).") }
            NxPrimaryButton("Entregar a dirección") { modelo.abrir(.entregar(nil)) }
        }
    }

    /// Lo que ve dirección: los cierres entregados y, mientras no lleguen, cómo va el día.
    @ViewBuilder
    private func cierresRecibidos(_ datos: CierreSupervision) -> some View {
        let cierres = datos.cierres ?? []
        let pendientes = datos.pendientes ?? []
        if cierres.isEmpty && pendientes.isEmpty {
            NxEmptyState(
                title: "Sin cierre de este día",
                subtitle: "No hay un supervisor general que lo entregue. Se elige en Usuarios.",
                systemImage: "calendar.badge.checkmark"
            )
        }
        ForEach(cierres) { c in
            let comentario = c.comentario ?? ""
            cabeza(c.supervisor, comentario.isEmpty ? "Sin comentario" : comentario, ("Entregado", .success))
            if let r = c.resumenJson { resumen(personas: r.personas ?? [], totales: r.totales ?? [:], plan: nil) }
        }
        ForEach(Array(pendientes.enumerated()), id: \.offset) { _, p in
            cabeza(
                p.supervisor,
                esHoy ? "Así va el día. Lo entrega a las \(SupervisionReglas.enHoras(datos.horaCierre))." : "No entregó su cierre.",
                (esHoy ? "En curso" : "Sin entregar", .warning)
            )
            resumen(personas: p.personas ?? [], totales: p.totales ?? [:], plan: nil)
        }
    }

    private func cabeza(_ quien: PersonaSupervision?, _ linea: String, _ marca: SupervisionReglas.Marca) -> some View {
        NxFormGroup {
            NxFila(
                titulo: quien?.nombre ?? "Supervisor general",
                subtitulo: linea,
                leading: { avatar(quien?.nombre, quien?.avatarUrl) },
                trailing: { chip(marca) }
            )
        }
    }

    @ViewBuilder
    private func resumen(personas: [PersonaCierre], totales: [String: Int], plan: PlanVsReal?) -> some View {
        let linea = SupervisionReglas.linea(delDia: totales, plan: plan)
        let orden = SupervisionReglas.enOrden(personas)
        NxCifrasCompactas(cifras: SupervisionReglas.cifras(totales).map { c in
            NxCifraCompacta(id: c.etiqueta, valor: String(c.valor), etiqueta: c.etiqueta)
        })
        if !linea.isEmpty { pista(linea) }
        if personas.isEmpty {
            NxEmptyState(
                title: "Nadie en este día",
                subtitle: "No hay personas a cargo para la fecha elegida.",
                systemImage: "calendar.badge.checkmark"
            )
        }
        if !orden.con.isEmpty {
            NxFormGroup(header: "Por persona") {
                ForEach(Array(orden.con.enumerated()), id: \.element.id) { i, p in
                    if i > 0 { NxInsetDivider() }
                    conActividades(p)
                }
            }
        }
        if !orden.sin.isEmpty {
            NxFormGroup(header: "Sin actividades") {
                ForEach(Array(orden.sin.enumerated()), id: \.element.id) { i, p in
                    if i > 0 { NxInsetDivider() }
                    sinActividades(p)
                }
            }
        }
    }

    private func conActividades(_ p: PersonaCierre) -> some View {
        let nota = SupervisionReglas.nota(p)
        let hechas = SupervisionReglas.hechas(p)
        let total = p.programadas ?? 0
        let tono: NxTone = hechas >= total ? .success : (p.noCumplidas ?? 0) > 0 ? .danger : .warning
        return NxFila(
            titulo: p.nombre ?? "",
            subtitulo: nota.isEmpty ? nil : nota,
            chevron: true,
            onClick: { modelo.abrir(.persona(p)) },
            leading: { avatar(p.nombre, p.avatarUrl) },
            trailing: { NxStatusChip(text: "\(hechas) de \(total)", tone: tono) }
        )
    }

    private func sinActividades(_ p: PersonaCierre) -> some View {
        let nota = SupervisionReglas.nota(p)
        return NxFila(
            titulo: p.nombre ?? "",
            subtitulo: nota.isEmpty ? (p.checo == true ? "Checó" : nil) : nota,
            leading: { avatar(p.nombre, p.avatarUrl) },
            trailing: { EmptyView() }
        )
    }
}

/// «Vaciar borrador» va pegado a «Mandar» y no se puede deshacer: pregunta antes.
private struct VaciarBorrador: View {
    let cuantas: Int
    let habilitado: Bool
    let onVaciar: () -> Void

    @State private var preguntando = false

    var body: some View {
        NxTextButton("Vaciar borrador") { preguntando = true }
            .disabled(!habilitado)
            .frame(maxWidth: .infinity)
            .alert("¿Vaciar el borrador?", isPresented: $preguntando) {
                Button("Vaciar", role: .destructive, action: onVaciar)
                Button("Cancelar", role: .cancel) {}
            } message: {
                Text(SupervisionReglas.avisoDeVaciar(cuantas))
            }
    }
}
