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
        case "EN_CURSO": return .info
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
    static func fechaDeEtapa(_ e: ProyectoEtapa) -> String? {
        if e.status == "CUMPLIDO" {
            return ProyectosRules.fechaLegible(e.actualDate ?? e.plannedDate).map { "Terminó el \($0)" }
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

    @State private var proyecto: ProyectoDetalle?
    @State private var cargando = true
    @State private var error: String?
    @State private var cambiando = false
    @State private var ocupado = false
    @State private var errorCambio: String?

    /// Lo mismo que pide el servidor para cambiar el estado; si no tiene, ni se ofrece.
    private var puedeCambiarEstado: Bool {
        guard let u = SessionStore.shared.currentUser else { return false }
        return u.isSuperAdmin || u.permissions.contains("activities.manage")
    }

    var body: some View {
        // Una sola pantalla de listas agrupadas (antes: cinco pestañas en la parte de arriba, la última cortada, y
        // pares etiqueta/valor apilados en una tarjeta). Cada sección que tiene datos es su propio grupo.
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                if let p = proyecto {
                    contenido(p)
                } else if cargando {
                    NxSkeletonList(itemCount: 4, itemHeight: 96)
                } else {
                    NxErrorState(message: error ?? "No se pudo abrir el proyecto", retry: { Task { await cargar() } })
                }
            }
            .padding(NxSpacing.screenH)
        }
        .refreshable { await cargar() }
        .nxScreenBackground()
        .task { if proyecto == nil { await cargar() } }
        // Hoja única del sistema: «Cancelar» a la izquierda, «Cambiar» a la derecha (apagada hasta elegir, y dice por qué).
        .sheet(isPresented: $cambiando) {
            HojaCambiarEstado(
                actual: proyecto?.status,
                onCancelar: { cambiando = false },
                onConfirmar: { estado, motivo in
                    cambiando = false
                    cambiar(estado, motivo)
                }
            )
        }
    }

    @ViewBuilder
    private func contenido(_ p: ProyectoDetalle) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text((p.title ?? "").isEmpty ? "Proyecto sin título" : (p.title ?? ""))
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
            if let cliente = p.client?.name, !cliente.isEmpty {
                Text(cliente)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        resumenGrupo(p)
        if !(p.milestones ?? []).isEmpty {
            NxAgrupadaLista(
                ProyectoDetalleRules.etapasEnOrden(p.milestones),
                titulo: "Cronograma", subtitulo: "Las etapas del proyecto y sus fechas"
            ) { e in
                Renglon(
                    titulo: e.name ?? "",
                    detalle: ProyectoDetalleRules.unir(ProyectoDetalleRules.fechaDeEtapa(e), e.responsable?.nombre),
                    estado: ProyectoDetalleRules.etiquetaEtapa(e.status),
                    tono: ProyectoDetalleRules.tonoEtapa(e.status)
                )
            }
        }
        ForEach(ProyectoDetalleRules.alcancePorTipo(p.scopeItems), id: \.titulo) { grupo in
            NxAgrupadaLista(grupo.renglones, titulo: grupo.titulo) { r in
                Renglon(titulo: r.titulo ?? "", detalle: r.detalle ?? "")
            }
        }
        if let requerimientos = p.requirements, !requerimientos.isEmpty {
            NxAgrupadaLista(requerimientos, titulo: "Requerimientos") { r in
                Renglon(
                    titulo: r.titulo ?? "",
                    detalle: ProyectoDetalleRules.unir(ProyectosRules.fechaLegible(r.dueDate), r.responsable?.nombre),
                    estado: ProyectoDetalleRules.etiquetaRequerimiento(r.status),
                    tono: ProyectoDetalleRules.tonoRequerimiento(r.status)
                )
            }
        }
        if let miembros = p.members, !miembros.isEmpty {
            NxAgrupadaLista(miembros, titulo: "Equipo", subtitulo: "Quién trabaja en este proyecto") { m in
                Renglon(titulo: m.user?.nombre ?? "", detalle: ProyectoDetalleRules.etiquetaRol(m))
            }
        }
        if let documentos = p.documents, !documentos.isEmpty {
            NxAgrupadaLista(documentos, titulo: "Documentos") { d in
                Renglon(titulo: d.nombre ?? "", detalle: "Se abre desde la computadora")
            }
        }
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
        historialDelProyecto(p)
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
        return NxAgrupada {
            NxFila(titulo: "Estado") {
                NxStatusChip(
                    text: ProyectoDetalleRules.etiquetaEstado(p.status),
                    tone: ProyectoDetalleRules.tonoEstado(p.status)
                )
                .fixedSize()
            }
            if let avance = p.resumen?.avance?.porcentaje {
                NxAgrupadaDivisor()
                NxFila(titulo: "Avance") {
                    NxProgressBar(valor: Double(avance) / 100)
                        .frame(width: 150)
                }
            }
            ForEach(filas, id: \.etiqueta) { fila in
                NxAgrupadaDivisor()
                if fila.largo {
                    NxFila(titulo: fila.etiqueta, subtitulo: fila.valor)
                } else {
                    NxFila(titulo: fila.etiqueta) {
                        Text(fila.valor)
                            .font(NxV2Type.cuerpo)
                            .foregroundStyle(NxColors.fg2)
                            .multilineTextAlignment(.trailing)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
            if let errorCambio {
                NxAgrupadaDivisor()
                Text(errorCambio)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.dangerText)
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.vertical, 10)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            if puedeCambiarEstado {
                NxAgrupadaDivisor()
                NxFila(
                    titulo: "Cambiar estado",
                    tituloColor: ocupado ? NxColors.muted : NxColors.brandText,
                    chevron: true,
                    onClick: { if !ocupado { cambiando = true } }
                )
            }
        }
    }

    private struct DatoDelResumen {
        let etiqueta: String
        let valor: String
        var largo: Bool = false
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
        if let fin = ProyectosRules.fechaLegible(p.actualEndDate ?? p.endDate) {
            datos.append(DatoDelResumen(etiqueta: "Fin", valor: fin))
        }
        if let responsable = p.responsable?.nombre, !responsable.isEmpty {
            datos.append(DatoDelResumen(etiqueta: "Responsable", valor: responsable))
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
            proyecto = try await CoreExtrasRepository.shared.proyecto(id: proyectoId)
            error = nil
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo abrir el proyecto")
        }
        cargando = false
    }

    private func cambiar(_ estado: String, _ motivo: String) {
        ocupado = true
        errorCambio = nil
        Task { @MainActor in
            do {
                proyecto = try await CoreExtrasRepository.shared.cambiarEstadoProyecto(id: proyectoId, estado: estado, motivo: motivo)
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
            }
        }
    }
}

/// «Cambiar estado» en la hoja única: el estado nuevo se elige de una lista con selección visible y, solo al
/// cancelar un proyecto, el motivo. «Cambiar» queda apagado hasta que haya con qué, y dice por qué.
private struct HojaCambiarEstado: View {
    let actual: String?
    let onCancelar: () -> Void
    let onConfirmar: (String, String) -> Void

    @State private var elegido: String?
    @State private var motivo = ""

    /// Qué falta para poder cambiar; `nil` = ya se puede.
    private var falta: String? {
        guard let elegido else { return "Elige el nuevo estado del proyecto" }
        if !ProyectoDetalleRules.motivoValido(elegido, motivo) {
            return "Escribe por qué se cancela (mínimo 3 letras)"
        }
        return nil
    }

    var body: some View {
        NxSheet(
            title: "Cambiar estado",
            actionLabel: "Cambiar",
            actionEnabled: falta == nil,
            disabledReason: falta,
            onCancel: onCancelar,
            onAction: {
                if let elegido { onConfirmar(elegido, motivo) }
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                NxFormGroup(header: "Nuevo estado") {
                    NxChoiceList(
                        opciones: ProyectoDetalleRules.estadosPosibles(actual).map {
                            NxOpcion(id: $0, titulo: ProyectoDetalleRules.etiquetaEstado($0))
                        },
                        seleccion: elegido,
                        onSelect: { elegido = $0 }
                    )
                }
                if let elegido, ProyectoDetalleRules.pideMotivo(elegido) {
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
