import SwiftUI

/// Lo que decide el detalle de un proyecto. Adam (04-11-2026): «en proyectos aparece pero no deja apretar
/// nada ni ver nada». Mismas etiquetas que la web. Espejo de `ProyectoDetalleRules.kt`.
enum ProyectoDetalleRules {
    enum Seccion: String, CaseIterable, Identifiable {
        case resumen = "Resumen"
        case cronograma = "Cronograma"
        case alcance = "Alcance"
        case equipo = "Equipo"
        case documentos = "Documentos"
        case actividades = "Actividades"
        var id: String { rawValue }
    }

    /// Las secciones sin nada no salen: una pestaña vacía es un toque perdido.
    static func secciones(_ p: ProyectoDetalle) -> [Seccion] {
        Seccion.allCases.filter { s in
            switch s {
            case .resumen: return true
            case .cronograma: return !(p.milestones ?? []).isEmpty
            case .alcance: return !(p.scopeItems ?? []).isEmpty || !(p.requirements ?? []).isEmpty
            case .equipo: return !(p.members ?? []).isEmpty
            case .documentos: return !(p.documents ?? []).isEmpty
            case .actividades: return !(p.activities ?? []).isEmpty
            }
        }
    }

    /// Lo que se mueve, antes de confirmar: no se deshace desde la app.
    static func preguntaComercial(_ cliente: String?) -> String {
        let nombre = (cliente ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return "Deja de ser proyecto y pasa a la parte comercial de \(nombre.isEmpty ? "su cliente" : nombre), con sus actividades, "
            + "cotizaciones, documentos y reuniones. El proyecto queda cancelado y no se puede regresar desde aquí."
    }

    /// «Quedó con «IPADE»: 3 actividades y 1 cotización.»
    static func avisoDeComercial(_ r: PasadoAComercial) -> String {
        let cuentas: [(Int?, String, String)] = [
            (r.movidas?.actividades, "actividad", "actividades"),
            (r.movidas?.cotizaciones, "cotización", "cotizaciones"),
            (r.movidas?.documentos, "documento", "documentos"),
            (r.movidas?.reuniones, "reunión", "reuniones"),
        ]
        let partes = cuentas.compactMap { cuenta -> String? in
            guard let n = cuenta.0, n > 0 else { return nil }
            return "\(n) \(n == 1 ? cuenta.1 : cuenta.2)"
        }
        let nombre = (r.clienteFinal?.nombre ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let quien = nombre.isEmpty ? "su cliente comercial" : "«\(nombre)»"
        guard let ultima = partes.last else { return "Quedó con \(quien). No tenía nada más que mover." }
        let lista = partes.count == 1 ? ultima : partes.dropLast().joined(separator: ", ") + " y " + ultima
        return "Quedó con \(quien): \(lista)."
    }

    /// «Que un proyecto solo vea lo que tiene que ver» (Adam 18-12, API 438f101). Sin `miPapel`, como antes.
    static func gestiona(_ p: ProyectoDetalle) -> Bool { p.miPapel?.gestiona ?? true }
    static func veDinero(_ p: ProyectoDetalle) -> Bool { p.miPapel?.veDinero ?? true }

    /// El siguiente paso que se le ofrece: «Nueva actividad» solo a quien gestiona; «facturar» solo a quien ve dinero.
    static func pasoVisible(_ paso: SiguientePaso?, gestiona: Bool, veDinero: Bool) -> SiguientePaso? {
        guard let paso else { return nil }
        switch paso.accion {
        case .actividad: return gestiona ? paso : nil
        case .facturar: return veDinero ? paso : nil
        case nil: return gestiona ? paso : nil
        }
    }

    static func etiquetaEstado(_ status: String?) -> String {
        switch status {
        case "PLANNED": return "Planeado"
        case "ACTIVE": return "En curso"
        case "ON_HOLD": return "En pausa"
        case "COMPLETED": return "Terminado"
        case "CANCELLED": return "Cancelado"
        default: return "Sin estado"
        }
    }

    static func etiquetaEtapa(_ status: String?) -> String {
        switch status {
        case "PENDIENTE": return "Pendiente"
        case "EN_CURSO": return "En curso"
        case "CUMPLIDO": return "Cumplida"
        case "CANCELADO": return "Cancelada"
        default: return "Sin estado"
        }
    }

    static func etiquetaRequerimiento(_ status: String?) -> String {
        switch status {
        case "PENDIENTE": return "Pendiente"
        case "EN_PROCESO": return "En curso"
        case "CUMPLIDO": return "Listo"
        case "NO_APLICA": return "No aplica"
        default: return "Sin estado"
        }
    }

    static func etiquetaRol(_ m: ProyectoMiembro) -> String {
        if let e = m.rolEtiqueta?.trimmingCharacters(in: .whitespaces), !e.isEmpty { return AprobacionesRules.oracion(e) }
        switch m.role {
        case "RESPONSABLE": return "Responsable"
        case "COORDINADOR": return "Coordinador"
        case "INGENIERO": return "Ingeniero"
        case "INSTALADOR": return "Instalador"
        case "ADMINISTRATIVO": return "Administrativo"
        case "APOYO": return "Apoyo"
        default: return "Equipo"
        }
    }

    static func tituloAlcance(_ kind: String?) -> String {
        switch kind {
        case "ENTREGABLE": return "Qué entregamos"
        case "EXCLUSION": return "Qué no incluye"
        case "SUPUESTO": return "De qué partimos"
        default: return "Alcance"
        }
    }

    static func alcancePorTipo(_ items: [ProyectoAlcance]?) -> [(titulo: String, renglones: [ProyectoAlcance])] {
        let orden = ["ENTREGABLE", "EXCLUSION", "SUPUESTO"]
        let grupos = Dictionary(grouping: items ?? []) { $0.kind ?? "" }
        return grupos.keys
            .sorted { (orden.firstIndex(of: $0) ?? orden.count) < (orden.firstIndex(of: $1) ?? orden.count) }
            .map { k in
                (tituloAlcance(k), (grupos[k] ?? []).sorted { ($0.orden ?? 0) < ($1.orden ?? 0) })
            }
    }

    static func etapasEnOrden(_ etapas: [ProyectoEtapa]?) -> [ProyectoEtapa] {
        (etapas ?? []).sorted { ($0.orden ?? Int.max) < ($1.orden ?? Int.max) }
    }

    /// Las etapas vivas: sin las canceladas, en su orden (igual que `lib/proyecto-cronologia.ts` de la web).
    static func etapasVivas(_ etapas: [ProyectoEtapa]?) -> [ProyectoEtapa] {
        etapasEnOrden(etapas).filter { $0.status != "CANCELADO" }
    }

    /// En qué etapa va el proyecto: la que está en curso o, si ninguna, la primera que falta.
    static func etapaActual(_ etapas: [ProyectoEtapa]?) -> ProyectoEtapa? {
        let vivas = etapasVivas(etapas)
        return vivas.first { $0.status == "EN_CURSO" } ?? vivas.first { $0.status != "CUMPLIDO" }
    }

    /// «3 de 5 cumplidas», o nil si el proyecto no tiene etapas.
    static func conteoDeEtapas(_ etapas: [ProyectoEtapa]?) -> String? {
        let vivas = etapasVivas(etapas)
        if vivas.isEmpty { return nil }
        return "\(vivas.filter { $0.status == "CUMPLIDO" }.count) de \(vivas.count) cumplidas"
    }

    /// El nombre de la etapa actual para el resumen; con todas cumplidas lo dice.
    static func nombreDeEtapaActual(_ etapas: [ProyectoEtapa]?) -> String? {
        if etapasVivas(etapas).isEmpty { return nil }
        let nombre = (etapaActual(etapas)?.name ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if etapaActual(etapas) == nil { return "Todas cumplidas" }
        return nombre.isEmpty ? "Sin nombre" : nombre
    }

    static func estadosPosibles(_ actual: String?) -> [String] {
        ["PLANNED", "ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"].filter { $0 != actual }
    }

    static func pideMotivo(_ estado: String) -> Bool { estado == "CANCELLED" }

    static func motivoValido(_ estado: String, _ motivo: String) -> Bool {
        !pideMotivo(estado) || motivo.trimmingCharacters(in: .whitespacesAndNewlines).count >= 3
    }

    static func unir(_ partes: String?...) -> String {
        partes.compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
    }

    /// Tono del chip de estado del proyecto: un chip en TODO estado.
    static func tonoEstado(_ status: String?) -> NxTone {
        switch status {
        case "PLANNED": return .info
        case "ACTIVE": return .brand
        case "ON_HOLD": return .warning
        case "COMPLETED": return .success
        case "CANCELLED": return .danger
        default: return .neutral
        }
    }

    static func tonoEtapa(_ status: String?) -> NxTone {
        switch status {
        case "CUMPLIDO": return .success
        case "EN_CURSO": return .brand
        case "CANCELADO": return .danger
        default: return .neutral
        }
    }

    static func tonoRequerimiento(_ status: String?) -> NxTone {
        switch status {
        case "CUMPLIDO": return .success
        case "EN_PROCESO": return .info
        default: return .neutral
        }
    }

    /// La fecha de una etapa con palabras: «Terminó el 25 oct» · «Prevista el 7 dic». `nil` sin fecha. Fecha como
    /// en todas partes («2 dic»; el año solo si no es el actual), nunca ISO.
    /// Etapa viva con la fecha prevista ya pasada: se dice «Atrasada» en rojo, no «En curso» (capataz 13-12).
    static func etapaVencida(_ e: ProyectoEtapa) -> Bool {
        guard e.status != "CUMPLIDO", e.status != "CANCELADO" else { return false }
        let plan = String((e.plannedDate ?? "").prefix(10))
        return !plan.isEmpty && plan < ProyectoDetalleRules.hoyISO()
    }

    static func fechaDeEtapa(_ e: ProyectoEtapa) -> String? {
        if e.status == "CUMPLIDO" {
            return ProyectosRules.fechaLegible(e.actualDate ?? e.plannedDate).map { "Terminó el \($0)" }
        }
        let plan = String((e.plannedDate ?? "").prefix(10))
        if !plan.isEmpty, plan < ProyectoDetalleRules.hoyISO() {
            return ProyectosRules.fechaLegible(e.plannedDate).map { "Venció el \($0)" }
        }
        return ProyectosRules.fechaLegible(e.plannedDate).map { "Prevista el \($0)" }
    }
}

/// Un proyecto completo. Cada actividad abre su detalle. Va dentro del `NavigationStack` de quien la abre.
///
/// Cabecera fija: la barra y las secciones como PESTAÑAS con subrayado (antes eran chips, y los chips son solo
/// para filtrar). El título del proyecto y su cliente abren el contenido, que se desplaza. El estado se dice
/// SIEMPRE con chip y el avance con la barra plana de un color y su número.
struct ProyectoDetalleView: View {
    let proyectoId: Int
    /// Pasó a Comercial y ya no es proyecto: la lista se vuelve a leer.
    var onPasado: () -> Void = {}

    @State private var proyecto: ProyectoDetalle?
    @State private var cargando = true
    @State private var error: String?
    @State private var accionPedida: ProyectoDetalleRules.AccionDeEstado?
    @State private var ocupado = false
    @State private var errorCambio: String?
    /// «Pasar a Comercial»: solo dirección general (el mismo permiso que eliminar); sin respuesta no se ofrece.
    @State private var puedePasarAComercial = false
    @State private var preguntaComercial = false
    /// Ya pasó: lo que se dice antes de salir de la ficha.
    @State private var pasado: String?
    @Environment(\.dismiss) private var salir
    /// «Nueva actividad» del proyecto: se elige el tipo (levantamiento incluido) y a quién le toca.
    @State private var nuevaActividad = false
    /// «Asignar <paso>» (levantamiento, planos…) abierto, o nil (18-12-2026).
    @State private var pasoAsignando: String?
    /// «Editar el plan» abierto: entero o en un solo grupo (como la página del proyecto en la web).
    @State private var editando: EdicionPedida?
    /// Reestructura 3.5: cuánto del plan le toca a cada quien y por día.
    @State private var planeacion = PlaneacionLeida()
    @State private var planeando = false
    /// 3.1: del lead a proyectos anteriores (`proyectos/:id/expediente` → `flujo`). nil = no se pinta.
    @State private var flujo: FlujoProyectoApi?
    /// «Dinero del proyecto»: nil si la API no deja ver costos (403) o no respondió; entonces no sale.
    @State private var costos: CostosDelProyectoResumen?
    /// Abre los documentos dentro de la app: el PDF en el visor y lo demás con Vista Rápida (nunca el navegador).
    @StateObject private var visorDeDocumentos = ChatAttachmentViewer()
    private var reparto: RepartoDelPlan? { planeacion.reparto }

    private struct EdicionPedida: Identifiable {
        var seccion: EdicionProyectoReglas.Seccion?
        var id: String { seccion?.titulo ?? "todo" }
    }

    /// Lo mismo que pide el servidor para editarlo o cambiar su estado; si no le toca, ni se ofrece.
    private func puedeEditar(_ p: ProyectoDetalle) -> Bool {
        guard let u = SessionStore.shared.currentUser else { return false }
        return QuienMueveProyectosReglas.loCambia(esSuperAdmin: u.isSuperAdmin, permisos: u.permissions, gestiona: p.miPapel?.gestiona)
    }

    var body: some View {
        // Una sola pantalla de listas agrupadas (antes: cinco pestañas en la parte de arriba, la última cortada, y
        // pares etiqueta/valor apilados en una tarjeta). Cada sección que tiene datos es su propio grupo.
        ScrollViewReader { lector in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                    if let p = proyecto {
                        contenido(p, ir: { destino in withAnimation { lector.scrollTo(destino, anchor: .top) } })
                    } else if cargando {
                        NxSkeletonList(itemCount: 4, itemHeight: 96)
                    } else {
                        NxErrorState(message: error ?? "No se pudo abrir el proyecto", retry: { Task { await cargar() } })
                    }
                }
                .padding(NxSpacing.screenH)
            }
        }
        .nxRecargable { await cargar() }
        .nxScreenBackground()
        // Visor de los documentos (PDF, imágenes…) y su aviso «Abriendo archivo…» / «No se pudo abrir».
        .modifier(ChatAttachmentPresenter(viewer: visorDeDocumentos, uploading: false))
        .task { if proyecto == nil { await cargar() } }
        .task { puedePasarAComercial = (try? await ClientesRepository.shared.permissions())?.puedeEliminar ?? false }
        .alert("¿Pasar a Comercial?", isPresented: $preguntaComercial) {
            Button("Pasar") { pasarAComercial() }
            Button("Volver", role: .cancel) {}
        } message: {
            Text(ProyectoDetalleRules.preguntaComercial(proyecto?.client?.name))
        }
        .alert("Ya está en Comercial", isPresented: Binding(get: { pasado != nil }, set: { if !$0 { pasado = nil } })) {
            Button("Listo") {
                onPasado()
                salir()
            }
        } message: {
            Text(pasado ?? "")
        }
        // Hoja única del sistema: «Volver» a la izquierda y la acción a la derecha (cancelar pide motivo).
        .sheet(item: $accionPedida) { accion in
            HojaAccionDeEstado(
                accion: accion,
                onCancelar: { accionPedida = nil },
                onConfirmar: { motivo in
                    accionPedida = nil
                    cambiar(accion, motivo)
                }
            )
        }
        .sheet(item: Binding(
            get: { pasoAsignando.map { PasoElegido(clave: $0) } },
            set: { pasoAsignando = $0?.clave }
        )) { elegido in
            HojaAsignarPaso(proyectoId: proyectoId, proyecto: proyecto?.title ?? "", paso: elegido.clave) {
                Task { await cargar() }
            }
        }
        .sheet(item: $editando) { pedida in
            if let p = proyecto {
                EdicionProyectoView(proyecto: p, seccion: pedida.seccion) { proyecto = $0 }
            }
        }
        .sheet(isPresented: $planeando) {
            PlaneacionHoja(proyectoId: proyectoId, plan: planeacion, onCambio: { planeacion = $0 }, onCerrar: { planeando = false })
        }
        .sheet(isPresented: $nuevaActividad) {
            HojaAsignarPaso(proyectoId: proyectoId, proyecto: proyecto?.title ?? "", paso: nil) {
                Task { await cargar() }
            }
        }
    }

    @ViewBuilder
    private func contenido(_ p: ProyectoDetalle, ir: @escaping (String) -> Void) -> some View {
        let gestiona = ProyectoDetalleRules.gestiona(p)
        let veDinero = ProyectoDetalleRules.veDinero(p)
        cabecera(p)
        if let etapas = FlujoProyectoRules.etapas(flujo) {
            FichaLineaDeEtapas(etapas: etapas, tinta: ModulosRules.tintaDe(CoreExtraModule.proyectos.rawValue))
                .accessibilityIdentifier("proyecto-flujo")
        }
        // Con el paso que toca abajo («Asignar levantamiento»), «programar el trabajo» pedía lo mismo dos veces.
        if let paso = ProyectoDetalleRules.pasoVisible(ProyectoDetalleRules.siguientePaso(p), gestiona: gestiona, veDinero: veDinero),
           !(hayPasoAsignable(p) && paso.accion == .actividad) {
            siguientePasoTarjeta(paso, p)
        }
        // El paso que toca se asigna como actividad con gente e indicaciones (web 89e736cc4, 18-12-2026).
        if gestiona, let clave = PasoAsignableRules.pasoActual(flujo, actividades: (p.activities ?? []).count) {
            let nombre = (PasoAsignableRules.nombre[clave] ?? clave).lowercased()
            VStack(alignment: .leading, spacing: 6) {
                Text("Toca: \(nombre)").font(NxV2Type.cuerpo.weight(.semibold)).foregroundStyle(NxColors.fg)
                Text("Asigna a la gente y diles qué documentar; la IA te ayuda a redactarlo.")
                    .font(NxV2Type.cuerpo).foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
                NxPrimaryButton("Asignar \(nombre)") { pasoAsignando = clave }
                    .padding(.top, 4)
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(NxColors.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        // Sin gestionar no se ve el plan: ni lo que le falta, ni el cierre, ni equipo, cronograma, alcance o historial.
        let faltan = gestiona ? ProyectoDetalleRules.faltantes(p) : []
        if !faltan.isEmpty {
            NxAgrupada(titulo: faltan.count == 1 ? "Al plan le falta 1 cosa" : "Al plan le faltan \(faltan.count) cosas") {
                ForEach(Array(faltan.enumerated()), id: \.element.id) { i, f in
                    if i > 0 { NxAgrupadaDivisor() }
                    NxFila(titulo: f.etiqueta, subtitulo: f.ayuda, chevron: true, onClick: {
                        switch f.donde {
                        case .resumen: ir("resumen")
                        case .equipo: ir("equipo")
                        case .requerimientos: ir("requerimientos")
                        }
                    })
                }
            }
        }
        resumenGrupo(p)
            .id("resumen")
        // Cronología por día (maqueta tanda 2, como la web 7624d52): un renglón por día de obra.
        let hoy = ProyectoCronologiaDia.diaDeMexico(NxClock.now)
        let cronologia = ProyectoCronologiaDia.cronologia(p.activities ?? [], hoy: hoy, proyecto: p.title)
        if !cronologia.dias.isEmpty {
            ProyectoCronologiaDiaCard(cronologia: cronologia, hoy: hoy)
        }
        // «Para cerrar el proyecto» (web 03d2397): solo enseña; la API sigue decidiendo el cierre.
        if gestiona, p.status != "CANCELLED" {
            ProyectoParaCerrarCard(lista: ProyectoParaCerrar.lista(p), ir: ir)
        }
        // «Equipo y su papel» y, para quien ve costos, «Dinero del proyecto» (web 4be40bc).
        if gestiona {
            ProyectoEquipoCard(
                filas: ProyectoEquipoYDinero.equipo(miembros: p.members ?? [], responsable: p.responsable),
                onAgregar: { ir("equipo") }
            )
        }
        if veDinero, let costos {
            ProyectoDineroCard(dinero: ProyectoEquipoYDinero.dinero(costos))
        }
        if gestiona, !(p.milestones ?? []).isEmpty {
            NxAgrupadaLista(
                ProyectoDetalleRules.etapasEnOrden(p.milestones),
                titulo: "Cronograma"
            ) { e in
                Renglon(
                    titulo: e.name ?? "",
                    detalle: ProyectoDetalleRules.unir(ProyectoDetalleRules.fechaDeEtapa(e), e.responsable?.nombre),
                    estado: ProyectoDetalleRules.etapaVencida(e) ? "Atrasada" : ProyectoDetalleRules.etiquetaEtapa(e.status),
                    tono: ProyectoDetalleRules.etapaVencida(e) ? .danger : ProyectoDetalleRules.tonoEtapa(e.status)
                )
            }
        }
        ForEach(gestiona ? ProyectoDetalleRules.alcancePorTipo(p.scopeItems) : [], id: \.titulo) { grupo in
            NxAgrupadaLista(grupo.renglones, titulo: grupo.titulo) { r in
                Renglon(titulo: r.titulo ?? "", detalle: r.detalle ?? "")
            }
        }
        if (p.requirements ?? []).isEmpty, faltan.contains(where: { $0.donde == .requerimientos }) {
            NxAgrupada(titulo: "Requerimientos") {
                if puedeEditar(p) {
                    NxFila(
                        titulo: "Agregar los requerimientos del sitio",
                        subtitulo: "Accesos, permisos y horarios.",
                        chevron: true,
                        onClick: { editando = EdicionPedida(seccion: .requerimientos) }
                    )
                } else {
                    NxFila(titulo: "Faltan los requerimientos del sitio", subtitulo: "Accesos, permisos y horarios.")
                }
            }
            .id("requerimientos")
        }
        if gestiona, let requerimientos = p.requirements, !requerimientos.isEmpty {
            NxAgrupadaLista(requerimientos, titulo: "Requerimientos") { r in
                Renglon(
                    titulo: r.titulo ?? "",
                    detalle: ProyectoDetalleRules.unir(ProyectosRules.fechaLegible(r.dueDate), r.responsable?.nombre),
                    estado: ProyectoDetalleRules.etiquetaRequerimiento(r.status),
                    tono: ProyectoDetalleRules.tonoRequerimiento(r.status)
                )
            }
        }
        // Destino de «Para cerrar»: con requerimientos, el renglón lleva aquí.
        if !(p.requirements ?? []).isEmpty { Color.clear.frame(height: 0).id("requerimientos") }
        if gestiona, let miembros = p.members, !miembros.isEmpty {
            NxAgrupadaLista(miembros, titulo: "Equipo", subtitulo: "Quién trabaja en este proyecto") { m in
                Renglon(titulo: m.user?.nombre ?? "", detalle: ProyectoDetalleRules.etiquetaRol(m))
            }
            .id("equipo")
        } else if faltan.contains(where: { $0.donde == .equipo }) {
            NxAgrupada(titulo: "Equipo") {
                if puedeEditar(p) {
                    NxFila(
                        titulo: "Sumar gente al equipo",
                        subtitulo: "Por ahora solo está quien lo lleva.",
                        chevron: true,
                        onClick: { editando = EdicionPedida(seccion: .equipo) }
                    )
                } else {
                    NxFila(titulo: "Solo está quien lo lleva", subtitulo: "Falta el equipo de trabajo.")
                }
            }
            .id("equipo")
        }
        if puedeEditar(p), planeacion.tienePlan != nil, !ProyectoDetalleRules.cerrado(p.status) {
            NxAgrupada {
                NxFila(
                    titulo: "Planeación",
                    subtitulo: PlaneacionReglas.detalleDeFila(planeacion),
                    chevron: true,
                    onClick: { planeando = true }
                )
            }
        }
        if !ProyectoDetalleRules.cerrado(p.status), let fecha = ProyectoDetalleRules.textoFechaEsperada(planeacion.fechaEsperada) {
            NxAgrupada(titulo: "Fecha esperada") {
                NxFila(titulo: fecha)
            }
        }
        let yo = Int(SessionStore.shared.currentUser?.id ?? "")
        let deCadaQuien = ProyectoDetalleRules.repartoVisible(reparto, yo: yo)
        if gestiona, let r = reparto, !deCadaQuien.isEmpty, !ProyectoDetalleRules.cerrado(p.status) {
            NxAgrupadaLista(deCadaQuien, titulo: "Lo que le toca a cada quien", subtitulo: ProyectoDetalleRules.pieDelReparto(r)) { x in
                Renglon(
                    titulo: x.userId == yo ? "Tú" : (x.nombre ?? "Persona"),
                    detalle: ProyectoDetalleRules.unir(ProyectoDetalleRules.horasDe(x), ProyectoDetalleRules.partidasDe(x).nilSiVacio),
                    estado: x.pasaLaJornada == true ? "No cabe en su jornada" : nil,
                    tono: .warning
                )
            }
        }
        Color.clear.frame(height: 0).id("documentos")
        if let documentos = p.documents, !documentos.isEmpty {
            NxAgrupadaLista(documentos, titulo: "Documentos", subtitulo: "Toca uno para abrirlo") { d in
                if let ruta = ProyectoDocumentoRules.ruta(d) {
                    Button {
                        NxHaptics.tick()
                        visorDeDocumentos.open(url: ruta, name: ProyectoDocumentoRules.nombre(d))
                    } label: {
                        Renglon(titulo: ProyectoDocumentoRules.nombre(d), detalle: ProyectoDocumentoRules.detalle(d), abre: true)
                    }
                    .buttonStyle(NxPressableStyle())
                    .accessibilityHint("Abre el documento")
                } else {
                    Renglon(titulo: ProyectoDocumentoRules.nombre(d), detalle: ProyectoDocumentoRules.detalle(d))
                }
            }
        }
        Color.clear.frame(height: 0).id("actividades")
        if let actividades = p.activities, !actividades.isEmpty {
            NxAgrupadaLista(actividades, titulo: "Actividades", subtitulo: "Toca una para ver su detalle") { a in
                NavigationLink {
                    ActivityCoreDetailView(activityId: a.id, initialTab: nil)
                        .nxBrandNavBar(title: "Actividad")
                } label: {
                    Renglon(
                        titulo: (a.titulo ?? "").isEmpty ? (a.anNumber ?? "Actividad \(a.id)") : (a.titulo ?? ""),
                        // El folio (AN-0146) va al final, como dato secundario.
                        detalle: ProyectoDetalleRules.unir(
                            a.responsable?.nombre,
                            a.branchName,
                            ProyectosRules.fechaLegible(a.fechaEntregaEsperada),
                            (a.titulo ?? "").isEmpty ? nil : a.anNumber
                        ),
                        estado: a.estatus.map { NxStatusText.label($0) },
                        tono: NxStatusText.tone(a.estatus)
                    )
                }
                .buttonStyle(.plain)
            }
        }
        // Sin actividades el botón ya sale en «Siguiente paso».
        if gestiona, !(p.activities ?? []).isEmpty {
            NxSecondaryButton("Nueva actividad", systemImage: "plus", fullWidth: true) { nuevaActividad = true }
                .accessibilityIdentifier("proyecto-nueva-actividad")
        }
        if gestiona { historialDelProyecto(p) }
    }

    /// Un solo botón lleno en la ficha: el del paso que toca.
    private func hayPasoAsignable(_ p: ProyectoDetalle) -> Bool {
        ProyectoDetalleRules.gestiona(p) && PasoAsignableRules.pasoActual(flujo, actividades: (p.activities ?? []).count) != nil
    }

    /// Estado, nombre, quién lo lleva, cliente, botones de estado y las etapas (como la cabecera de la web).
    private func cabecera(_ p: ProyectoDetalle) -> some View {
        let acciones = puedeEditar(p) ? ProyectoDetalleRules.accionesDeEstado(p.status) : []
        // Capataz 13-12: «Poner en pausa», «Dar por terminado» y «Cancelar proyecto» iban arriba de todo, antes de
        // cualquier dato, y se tocaban sin querer. Botón grande solo para arrancar o reanudar; lo demás, en «⋯».
        let principal = ProyectoDetalleRules.accionPrincipal(acciones, desde: p.status, hayPaso: hayPasoAsignable(p))
        let enMenu = acciones.filter { $0 != principal }
        let salud = ProyectoDetalleRules.chipDeSalud(p.status, p.resumen)
        return VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                NxStatusChip(text: ProyectoDetalleRules.etiquetaEstado(p.status), tone: ProyectoDetalleRules.tonoEstado(p.status))
                    .fixedSize()
                // El mismo atraso que dice la lista («Retrasado 6 días»): antes la ficha solo decía «En curso».
                if let salud {
                    NxStatusChip(text: salud.texto, tone: salud.tono).fixedSize()
                }
                Spacer(minLength: 0)
                if !enMenu.isEmpty || puedePasarAComercial {
                    Menu {
                        ForEach(enMenu) { a in
                            Button(role: a.peligro ? .destructive : nil) { accionPedida = a } label: { Text(a.etiqueta) }
                        }
                        if puedePasarAComercial {
                            Button("Pasar a Comercial") { preguntaComercial = true }
                        }
                    } label: {
                        Image(systemName: "ellipsis")
                            .font(.system(size: 17, weight: .semibold))
                            .foregroundStyle(NxColors.brandText)
                            .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                            .contentShape(Rectangle())
                    }
                    .disabled(ocupado)
                    .accessibilityLabel("Cambiar el estado del proyecto")
                }
            }
            Text((p.title ?? "").isEmpty ? "Proyecto sin título" : (p.title ?? ""))
                .font(NxType.titleLarge)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
            VStack(alignment: .leading, spacing: 2) {
                if let responsable = p.responsable?.nombre, !responsable.isEmpty {
                    Text("\(responsable) · Responsable").font(NxV2Type.cuerpo).foregroundStyle(NxColors.fg2)
                }
                if let cliente = p.client?.name, !cliente.isEmpty {
                    if let ficha = p.client?.fichaId.map({ NxFicha.clienteComercial($0) }), ficha.seAbre {
                        NxRenglonFicha(etiqueta: "Cliente", valor: cliente, ficha: ficha)
                    } else {
                        Text(cliente).font(NxV2Type.cuerpo).foregroundStyle(NxColors.fg2)
                    }
                }
            }
            if let principal, hayPasoAsignable(p) {
                NxSecondaryButton(principal.etiqueta, fullWidth: true) { if !ocupado { accionPedida = principal } }
            } else if let principal {
                NxPrimaryButton(principal.etiqueta, loading: ocupado, enabled: !ocupado) { accionPedida = principal }
            }
            if puedeEditar(p) {
                NxSecondaryButton("Editar el plan", systemImage: "pencil", fullWidth: true) { editando = EdicionPedida() }
                    .accessibilityIdentifier("proyecto-editar-plan")
            }
            if let errorCambio {
                Text(errorCambio).nxSeVe(errorCambio).font(NxType.bodySmall).foregroundStyle(NxColors.dangerText)
            }
            // Sin cronología en la cabecera (capataz, 13-12): en esta ficha de una sola columna ya la dicen
            // «Etapa actual» del resumen y la sección Cronograma, que ahora marca la etapa vencida.
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func siguientePasoTarjeta(_ paso: ProyectoDetalleRules.SiguientePaso, _ p: ProyectoDetalle) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(paso.titulo).font(NxV2Type.cuerpo.weight(.semibold)).foregroundStyle(NxColors.fg)
            Text(paso.texto).font(NxV2Type.cuerpo).foregroundStyle(NxColors.fg2)
                .fixedSize(horizontal: false, vertical: true)
            switch paso.accion {
            case .actividad:
                if hayPasoAsignable(p) {
                    NxSecondaryButton("Nueva actividad", fullWidth: true) { nuevaActividad = true }
                        .padding(.top, 4)
                } else {
                    NxPrimaryButton("Nueva actividad") { nuevaActividad = true }
                        .padding(.top, 4)
                }
            case .facturar:
                if let cotizacionId = p.cotizacion?.id {
                    NavigationLink {
                        CotizacionDetalleView(cotizacionId: cotizacionId)
                            .nxBrandNavBar(title: "Cotización")
                    } label: {
                        Text("Abrir cotización")
                            .font(NxV2Type.cuerpo.weight(.semibold))
                            .foregroundStyle(NxColors.primarioTexto)
                            .frame(maxWidth: .infinity, minHeight: 54)
                            .background(NxColors.primario, in: RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .padding(.top, 4)
                }
            case nil:
                EmptyView()
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.brandSoft, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    /// «Quién cambió qué» del proyecto: lo que cambió con su antes y su después, las notas y lo que
    /// Nexara hace sola. Quien abre el proyecto (consola) también puede abrir su historial.
    private func historialDelProyecto(_ p: ProyectoDetalle) -> some View {
        NxAgrupada {
            NavigationLink {
                ExpedienteHistorialView(
                    tipo: "OperationalProject",
                    registroId: proyectoId,
                    encabezado: p.title,
                    etiquetaRegistro: "este proyecto"
                )
                .nxBrandNavBar(title: "Historial")
            } label: {
                HistorialEnlaceTarjeta()
            }
            .buttonStyle(.plain)
        }
    }

    /// El resumen como lista agrupada: etiqueta a la izquierda y valor a la derecha en cada fila (antes, pares
    /// etiqueta/valor apilados). Lo largo (objetivo, descripción) va debajo de su título.
    private func resumenGrupo(_ p: ProyectoDetalle) -> some View {
        let filas = datosDelResumen(p)
        return NxAgrupada(titulo: "Resumen") {
            if let avance = p.resumen?.avance?.porcentaje {
                NxFila(titulo: "Avance") {
                    NxProgressBar(valor: Double(avance) / 100)
                        .frame(width: 150)
                }
            }
            ForEach(Array(filas.enumerated()), id: \.element.etiqueta) { i, fila in
                if i > 0 || p.resumen?.avance?.porcentaje != nil { NxAgrupadaDivisor() }
                if fila.largo {
                    NxFila(titulo: fila.etiqueta, subtitulo: fila.valor)
                } else {
                    NxAbreFicha(ficha: fila.ficha) { abre in
                        NxFila(titulo: fila.etiqueta, chevron: abre) {
                            Text(fila.valor)
                                .font(NxV2Type.cuerpo)
                                .foregroundStyle(NxColors.fg2)
                                .multilineTextAlignment(.trailing)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
            }
        }
    }

    private struct DatoDelResumen {
        let etiqueta: String
        let valor: String
        var largo: Bool = false
        var ficha: NxFicha? = nil
    }

    private func datosDelResumen(_ p: ProyectoDetalle) -> [DatoDelResumen] {
        // En qué etapa va (como la cronología de la web), no solo cuántas tiene.
        var datos: [DatoDelResumen] = []
        if let actual = ProyectoDetalleRules.nombreDeEtapaActual(p.milestones) {
            datos.append(DatoDelResumen(etiqueta: "Etapa actual", valor: actual))
        }
        if let conteo = ProyectoDetalleRules.conteoDeEtapas(p.milestones) {
            datos.append(DatoDelResumen(etiqueta: "Etapas", valor: conteo))
        }
        if let inicio = ProyectosRules.fechaLegible(p.startDate) {
            datos.append(DatoDelResumen(etiqueta: "Inicio", valor: inicio))
        }
        datos.append(DatoDelResumen(etiqueta: "Entrega", valor: ProyectosRules.fechaLegible(p.actualEndDate ?? p.endDate) ?? "Sin fecha"))
        if ProyectoDetalleRules.veDinero(p), let folio = p.cotizacion?.quoteNumber, !folio.isEmpty {
            datos.append(DatoDelResumen(etiqueta: "Cotización", valor: folio, ficha: p.cotizacion?.id.map { .cotizacion($0) }))
        }
        if let objetivo = p.objective, !objetivo.isEmpty {
            datos.append(DatoDelResumen(etiqueta: "Objetivo", valor: objetivo, largo: true))
        }
        if let descripcion = p.description, !descripcion.isEmpty {
            datos.append(DatoDelResumen(etiqueta: "Descripción", valor: descripcion, largo: true))
        }
        if let motivo = p.cancelReason, !motivo.isEmpty {
            datos.append(DatoDelResumen(etiqueta: "Por qué se canceló", valor: motivo, largo: true))
        }
        return datos
    }

    private func cargar() async {
        cargando = true
        do {
            let planeacionTarea = Task { () -> PlaneacionLeida in
                (try? await CoreExtrasRepository.shared.planeacion(proyectoId: proyectoId)) ?? PlaneacionLeida()
            }
            let flujoTarea = Task { () -> FlujoProyectoApi? in
                (try? await CoreExtrasRepository.shared.flujoDelProyecto(proyectoId: proyectoId)) ?? nil
            }
            let costosTarea = Task { () -> CostosDelProyectoResumen? in
                try? await CoreExtrasRepository.shared.costosDelProyecto(id: proyectoId)
            }
            proyecto = try await CoreExtrasRepository.shared.proyecto(id: proyectoId)
            error = nil
            planeacion = await planeacionTarea.value
            flujo = await flujoTarea.value
            costos = await costosTarea.value
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo abrir el proyecto")
        }
        cargando = false
    }

    private func pasarAComercial() {
        guard !ocupado else { return }
        ocupado = true
        errorCambio = nil
        Task { @MainActor in
            do {
                pasado = ProyectoDetalleRules.avisoDeComercial(try await NuevoProyectoRepository.pasarAComercial(proyectoId))
            } catch {
                errorCambio = error.toUserMessage(fallback: "No se pudo pasar el proyecto a Comercial")
            }
            ocupado = false
        }
    }

    private func cambiar(_ accion: ProyectoDetalleRules.AccionDeEstado, _ motivo: String) {
        ocupado = true
        errorCambio = nil
        Task { @MainActor in
            do {
                proyecto = try await CoreExtrasRepository.shared.cambiarEstadoProyecto(
                    id: proyectoId,
                    estado: accion.hacia,
                    motivo: accion.pideMotivo ? motivo : nil,
                    fechaDeEntrega: accion.pideFechaDeEntrega ? ProyectoDetalleRules.hoyISO() : nil
                )
            } catch {
                errorCambio = error.toUserMessage(fallback: "No se pudo cambiar el estado")
            }
            ocupado = false
        }
    }
}

/// Una etapa, requerimiento, actividad o persona: título 15 seminegrita, detalle 13 gris y, si tiene estado,
/// su CHIP de estado (antes el estado era letra gris suelta).
private struct Renglon: View {
    let titulo: String
    var detalle: String = ""
    var estado: String? = nil
    var tono: NxTone = .neutral
    /// Con `abre` el renglón es un botón (documento): lleva su chevron, como los demás renglones tocables.
    var abre: Bool = false

    var body: some View {
        MoreTarjeta {
            HStack(alignment: .top, spacing: 10) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(titulo)
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                    if !detalle.isEmpty {
                        Text(detalle)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if let estado, !estado.isEmpty {
                    NxStatusChip(text: estado, tone: tono)
                        .fixedSize()
                }
                if abre {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(NxColors.muted)
                        .padding(.top, 3)
                        .accessibilityHidden(true)
                }
            }
        }
    }
}

/// Las etapas como pasos numerados que se deslizan de lado: hecha con palomita, la actual resaltada.
private struct CronologiaDeEtapas: View {
    let pasos: [ProyectoDetalleRules.PasoCronologia]

    /// Vertical (capataz, 13-12): en horizontal los nombres de etapa se cortaban y la tercera quedaba fuera de pantalla.
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(pasos.enumerated()), id: \.element.id) { i, paso in
                let actual = paso.estado == .actual
                let hecho = paso.estado == .hecho
                HStack(alignment: .top, spacing: 12) {
                    VStack(spacing: 0) {
                        ZStack {
                            Circle().fill(actual ? NxColors.brand : (hecho ? NxColors.brandSoft : NxColors.card))
                            Circle().strokeBorder(actual || hecho ? NxColors.brand : NxColors.borderStrong, lineWidth: 1)
                            if hecho {
                                Image(systemName: "checkmark").font(.system(size: 12, weight: .bold)).foregroundStyle(NxColors.brandText)
                            } else {
                                Text("\(i + 1)").font(NxType.bodySmall.weight(.semibold))
                                    .foregroundStyle(actual ? .white : NxColors.fg2)
                            }
                        }
                        .frame(width: 28, height: 28)
                        if i < pasos.count - 1 {
                            Rectangle()
                                .fill(hecho ? NxColors.brand : NxColors.borderStrong)
                                .frame(width: 2)
                                .frame(minHeight: 14, maxHeight: .infinity)
                        }
                    }
                    VStack(alignment: .leading, spacing: 2) {
                        Text(paso.etiqueta)
                            .font(actual ? NxV2Type.cuerpo.weight(.semibold) : NxV2Type.cuerpo)
                            .foregroundStyle(NxColors.fg)
                            .fixedSize(horizontal: false, vertical: true)
                        Text(paso.pista)
                            .font(NxType.bodySmall)
                            .foregroundStyle(paso.pista.hasPrefix("Venció") ? NxColors.dangerText : NxColors.fg2)
                    }
                    .padding(.top, 3)
                    .padding(.bottom, i < pasos.count - 1 ? 12 : 0)
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("Etapa \(i + 1), \(paso.etiqueta), \(paso.pista)\(actual ? ", actual" : "")")
            }
        }
        .padding(.vertical, 4)
    }
}

/// Confirma un cambio de estado en la hoja única: cancelar pide el motivo; terminar anota hoy como entrega.
private struct HojaAccionDeEstado: View {
    let accion: ProyectoDetalleRules.AccionDeEstado
    let onCancelar: () -> Void
    let onConfirmar: (String) -> Void

    @State private var motivo = ""

    private var falta: String? {
        if accion.pideMotivo && !ProyectoDetalleRules.motivoValido(accion.hacia, motivo) {
            return "Escribe por qué se cancela (mínimo 3 letras)"
        }
        return nil
    }

    var body: some View {
        NxSheet(
            title: accion.etiqueta,
            actionLabel: accion.pideMotivo ? "Cancelar proyecto" : "Confirmar",
            actionEnabled: falta == nil,
            disabledReason: falta,
            onCancel: onCancelar,
            onAction: { onConfirmar(motivo) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text(
                    accion.pideMotivo ? "Queda en el historial del proyecto."
                        : accion.pideFechaDeEntrega ? "Se anota hoy como día de entrega."
                        : "El proyecto pasa a «\(ProyectoDetalleRules.etiquetaEstado(accion.hacia))»."
                )
                .font(NxV2Type.cuerpo)
                .foregroundStyle(NxColors.fg2)
                if accion.pideMotivo {
                    NxOutlinedCampo(
                        label: "Motivo de la cancelación",
                        text: $motivo,
                        multiline: true,
                        minLines: 2,
                        fondoEtiqueta: NxColors.surface
                    )
                }
            }
        }
    }
}

/// Para `.sheet(item:)` del paso que se asigna.
private struct PasoElegido: Identifiable {
    let clave: String
    var id: String { clave }
}
