import SwiftUI

/// Proyectos (`/erp/proyectos`) en iPhone — Android `ProyectosScreen`.
///
/// Tarjeta compacta (ronda 1 del capataz, 03-12): nombre y UN chip de estado, cliente, barra de
/// avance con su porcentaje y una sola línea con el plazo y el próximo hito. El vacío y el error
/// caben en una frase. La lista sigue poniendo arriba lo que va tarde, y no lo explica.
struct ProyectosView: View {
    /// El proyecto que abrió un aviso: va primero, aunque el filtro lo esconda.
    /// Verlo arriba y marcado evita buscarlo en la lista.
    var resaltarId: Int?
    @State private var estado = CoreExtrasEstado<[ProyectoResumenFila]>()
    @State private var filtro: ProyectosRules.Filtro = .activos
    @State private var consulta = ""

    private var todos: [ProyectoResumenFila] { estado.datos ?? [] }

    var body: some View {
        let visibles: [ProyectoResumenFila] = ProyectosRules.conResaltado(
            ProyectosRules.aplicar(todos, filtro: filtro, consulta: consulta),
            todos: todos,
            id: resaltarId
        )
        let conteos = ProyectosRules.conteos(todos)
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                FilaDePastillasDeConsulta(
                    pastillas: ProyectosRules.Filtro.allCases.map { opcion in
                        PastillaDeConsulta(
                            etiqueta: opcion.etiqueta,
                            conteo: conteos[opcion],
                            seleccionada: opcion == filtro,
                            onClick: { filtro = opcion }
                        )
                    },
                    alBorde: true
                )

                if let aviso = estado.avisoDesactualizado {
                    MoreAvisoDesactualizado(mensaje: aviso) { estado.avisoDesactualizado = nil }
                }

                if estado.mostrandoEsqueleto {
                    NxSkeletonList(itemCount: 4, itemHeight: 120)
                }

                if let error = estado.error, !estado.hayDatos {
                    NxErrorState(message: error, retry: { Task { await cargar() } })
                }

                if estado.hayDatos {
                    if todos.count > 6 {
                        NxSearchField(text: $consulta, placeholder: "Buscar por proyecto, cliente o responsable")
                    }
                    if visibles.isEmpty {
                        vacio
                    } else {
                        // Sin «· 4»: la cuenta ya la dice el chip del filtro.
                        MoreCabecera(titulo: filtro.etiqueta)
                        NxAgrupadaLista(visibles) { proyecto in
                            NavigationLink {
                                ProyectoDetalleView(proyectoId: proyecto.id)
                                    .nxBrandNavBar(title: "Proyecto")
                            } label: {
                                TarjetaDeProyecto(proyecto: proyecto, resaltado: proyecto.id == resaltarId)
                            }
                            .buttonStyle(NxPressableStyle())
                            .accessibilityIdentifier("proyecto-tarjeta")
                        }
                    }
                }

                MoreNotaDeAlcance(texto: ProyectosRules.limite)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.screenH)
        }
        .nxScreenBackground()
        .refreshable { await cargar() }
        .task { if !estado.hayDatos { await cargar() } }
    }

    @ViewBuilder
    private var vacio: some View {
        if todos.isEmpty {
            NxEmptyState(
                title: "Sin proyectos",
                subtitle: "Los proyectos se dan de alta desde la computadora; el primero aparecerá aquí.",
                systemImage: "folder"
            )
        } else if !consulta.trimmingCharacters(in: .whitespaces).isEmpty {
            NxEmptyState(
                title: "Sin coincidencias",
                subtitle: "Ningún proyecto coincide con «\(consulta.trimmingCharacters(in: .whitespaces))».",
                systemImage: "magnifyingglass",
                actionLabel: "Limpiar búsqueda",
                onAction: { consulta = "" }
            )
        } else {
            NxEmptyState(
                title: "Nada en «\(filtro.etiqueta.lowercased())»",
                subtitle: "Ningún proyecto cumple este filtro por ahora.",
                systemImage: "folder",
                actionLabel: "Ver todos",
                onAction: { filtro = .todos }
            )
        }
    }

    private func cargar() async {
        estado.empezar()
        do {
            estado.exito(try await CoreExtrasRepository.shared.proyectos())
        } catch {
            estado.fallo(error.toUserMessage(fallback: "No se pudieron cargar los proyectos"))
        }
    }
}

/// Un proyecto en una tarjeta compacta: nombre con UN chip de estado (todos lo llevan), cliente y
/// responsable, barra de avance PLANA de un color con su número («33 %») y una línea con el plazo y el
/// próximo hito. El porcentaje desconocido no se pinta como cero. Si el aviso abrió este proyecto, la
/// tarjeta ES la señal: borde de marca.
private struct TarjetaDeProyecto: View {
    let proyecto: ProyectoResumenFila
    var resaltado = false

    var body: some View {
        let tono = ProyectosRules.tono(ProyectosRules.salud(proyecto.resumen?.salud))
        let avance = proyecto.resumen?.avance?.porcentaje
        let fechas = ProyectosRules.lineaDeFechas(proyecto)
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            HStack(alignment: .top, spacing: NxSpacing.s) {
                Text(proyecto.title)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                NxStatusChip(text: ProyectosRules.etiquetaChip(proyecto), tone: tono)
                    .fixedSize()
            }
            Text(proyecto.contextoTexto)
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .lineLimit(1)
                .frame(maxWidth: .infinity, alignment: .leading)
            if let avance {
                NxProgressBar(valor: Double(avance) / 100)
            } else {
                Text(proyecto.resumen?.avance?.texto ?? "Sin avance que calcular")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(1)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            if let fechas {
                Text(fechas)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .nxCard(padding: NxSpacing.screenH, highlight: resaltado ? NxColors.brand : nil)
        .accessibilityElement(children: .combine)
    }
}

/// Filtros, orden y textos de la tarjeta (Android `ProyectosRules`).
enum ProyectosRules {
    /// `SaludProyecto` del servidor (`apps/api/src/projects/proyecto-salud.ts`).
    enum Salud: String {
        case enRiesgo = "EN_RIESGO"
        case retrasado = "RETRASADO"
        case enTiempo = "EN_TIEMPO"
        case planeado = "PLANEADO"
        case sinPlan = "SIN_PLAN"
        case terminado = "TERMINADO"
        case cancelado = "CANCELADO"
        case desconocida = ""

        var etiqueta: String {
            switch self {
            case .enRiesgo: return "En riesgo"
            case .retrasado: return "Retrasado"
            case .enTiempo: return "En tiempo"
            case .planeado: return "Planeado"
            case .sinPlan: return "Sin fecha de fin"
            case .terminado: return "Terminado"
            case .cancelado: return "Cancelado"
            case .desconocida: return "Sin clasificar"
            }
        }

        /// Lo que arde primero.
        var peso: Int {
            switch self {
            case .retrasado: return 0
            case .enRiesgo: return 1
            case .sinPlan: return 2
            case .enTiempo: return 3
            case .planeado: return 4
            case .desconocida: return 5
            case .terminado: return 6
            case .cancelado: return 7
            }
        }
    }

    /// Los filtros de arriba. `todos` no filtra; `atencion` junta retrasado y en riesgo.
    enum Filtro: String, CaseIterable, Identifiable, Hashable {
        case todos, atencion, activos, cerrados

        var id: String { rawValue }

        var etiqueta: String {
            switch self {
            case .todos: return "Todos"
            case .atencion: return "Necesitan atención"
            case .activos: return "Activos"
            case .cerrados: return "Cerrados"
            }
        }
    }

    static let limite = "Aquí solo consultas. Crear proyectos, mover hitos y subir documentos se hacen desde la computadora."

    static func salud(_ valor: String?) -> Salud {
        let clave = (valor ?? "").trimmingCharacters(in: .whitespaces).uppercased()
        guard !clave.isEmpty, let s = Salud(rawValue: clave) else { return .desconocida }
        return s
    }

    static func tono(_ salud: Salud) -> NxTone {
        switch salud {
        case .retrasado: return .danger
        case .enRiesgo: return .warning
        case .enTiempo, .terminado: return .success
        case .planeado: return .info
        default: return .neutral
        }
    }

    static func cumple(_ proyecto: ProyectoResumenFila, _ filtro: Filtro) -> Bool {
        let s = salud(proyecto.resumen?.salud)
        switch filtro {
        case .todos: return true
        case .atencion: return s == .retrasado || s == .enRiesgo || proyecto.resumen?.enRiesgo == true
        case .activos: return s != .terminado && s != .cancelado
        case .cerrados: return s == .terminado || s == .cancelado
        }
    }

    /// Filtro + búsqueda por título, cliente o responsable, ya ordenado.
    /// El proyecto que abrió un aviso va primero, aunque el filtro lo esconda.
    static func conResaltado(_ visibles: [ProyectoResumenFila], todos: [ProyectoResumenFila], id: Int?) -> [ProyectoResumenFila] {
        guard let id, let elegido = todos.first(where: { $0.id == id }) else { return visibles }
        return [elegido] + visibles.filter { $0.id != id }
    }

    static func aplicar(_ proyectos: [ProyectoResumenFila], filtro: Filtro, consulta: String) -> [ProyectoResumenFila] {
        let q = consulta.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return proyectos
            .filter { p in
                cumple(p, filtro) && (q.isEmpty || [p.title, p.client?.name, p.responsable?.nombre]
                    .compactMap { $0?.lowercased() }
                    .contains { $0.contains(q) })
            }
            .sorted { a, b in
                let pa = salud(a.resumen?.salud).peso
                let pb = salud(b.resumen?.salud).peso
                if pa != pb { return pa < pb }
                return a.title.lowercased() < b.title.lowercased()
            }
    }

    /// Cuántos hay en cada filtro, para el número de la pastilla.
    static func conteos(_ proyectos: [ProyectoResumenFila]) -> [Filtro: Int] {
        var out: [Filtro: Int] = [:]
        for filtro in Filtro.allCases {
            out[filtro] = proyectos.filter { cumple($0, filtro) }.count
        }
        return out
    }

    /// La etiqueta del servidor si viene; si no, la nuestra.
    static func etiquetaSalud(_ proyecto: ProyectoResumenFila) -> String {
        proyecto.resumen?.etiqueta.nilSiVacio ?? salud(proyecto.resumen?.salud).etiqueta
    }

    /// El único texto de estado de la tarjeta: «Retrasado 6 días» (la etiqueta y el atraso juntos, sin
    /// repetirlos en otro renglón) o, en los demás casos, la etiqueta («En riesgo», «En tiempo»…).
    static func etiquetaChip(_ proyecto: ProyectoResumenFila) -> String {
        let etiqueta = etiquetaSalud(proyecto)
        guard salud(proyecto.resumen?.salud) == .retrasado,
              let dias = proyecto.resumen?.diasDeRetraso, dias > 0 else { return etiqueta }
        return "\(etiqueta) \(dias) \(dias == 1 ? "día" : "días")"
    }

    /// La línea de fechas de la tarjeta: «Quedan 9 días · Próximo: Entrega de acabados · 5 dic». Un
    /// proyecto retrasado no repite el atraso (ya va en el chip) y uno cerrado no cuenta plazo. `nil`
    /// si no hay nada que decir.
    static func lineaDeFechas(_ proyecto: ProyectoResumenFila) -> String? {
        let s = salud(proyecto.resumen?.salud)
        let retrasado = (proyecto.resumen?.diasDeRetraso ?? 0) > 0
        let cerrado = s == .terminado || s == .cancelado
        var partes: [String] = []
        if !retrasado && !cerrado { partes.append(plazoTexto(proyecto)) }
        if let hito = proximoHitoTexto(proyecto) { partes.append(hito) }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }

    /// «Retrasado 6 días» · «Quedan 3 días» · el motivo del servidor.
    static func plazoTexto(_ proyecto: ProyectoResumenFila) -> String {
        guard let r = proyecto.resumen else { return "Sin plan de fechas" }
        if r.diasDeRetraso > 0 {
            return "Retrasado \(r.diasDeRetraso) \(r.diasDeRetraso == 1 ? "día" : "días")"
        }
        if let faltan = r.diasRestantes {
            if faltan <= 0 { return "Vence hoy" }
            if faltan == 1 { return "Queda 1 día" }
            return "Quedan \(faltan) días"
        }
        return r.motivo.nilSiVacio ?? "Sin fecha de fin"
    }

    /// «Próximo: Entrega de equipos · 25 sept» · `nil` si no hay cronograma.
    static func proximoHitoTexto(_ proyecto: ProyectoResumenFila) -> String? {
        guard let hito = proyecto.proximoHito, let nombre = hito.name.nilSiVacio else { return nil }
        guard let fecha = fechaCorta(hito.plannedDate) else { return "Próximo: \(nombre)" }
        return "Próximo: \(nombre) · \(fecha)"
    }

    /// La fecha como en todas partes: «7 dic» y, solo si no es el año en curso, «7 dic 2025»; nunca ISO. El día
    /// de calendario del API (los 10 primeros caracteres, sin mover de zona) contra el reloj de la app
    /// (`NxClock.now`); `nil` si no se puede leer.
    static func fechaLegible(_ iso: String?) -> String? {
        let texto = (iso ?? "").trimmingCharacters(in: .whitespaces)
        guard texto.count >= 10, let leida = FechaMexico.leer(String(texto.prefix(10))) else { return nil }
        return NxFormat.day(leida.fecha, now: NxClock.now)
    }

    /// «25 sept» del día de calendario del API (los 10 primeros caracteres, sin
    /// mover de zona); `nil` si no se puede leer.
    static func fechaCorta(_ iso: String?) -> String? {
        let texto = (iso ?? "").trimmingCharacters(in: .whitespaces)
        guard texto.count >= 10, let leida = FechaMexico.leer(String(texto.prefix(10))) else { return nil }
        return FechaMexico.diaCorto(leida.fecha)
    }
}
