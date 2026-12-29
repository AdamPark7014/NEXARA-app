import SwiftUI

/// «Qué hace cada quien» (web `/erp/actividades/ahora`, Adam 13-12 y 18-12): una fila por persona con el reloj
/// corriendo, la frase que arma la API, cuánto lleva y si ya se pasó del estimado. Solo lectura; se relee cada minuto.
/// La API (`GET actividades-panel/en-curso`) contesta a dirección, Luis y Tere; a los demás, 403.

struct FilaEnCurso: Decodable, Hashable, Identifiable {
    var userId: Int
    var nombre: String?
    var actividadId: Int
    var frase: String?
    /// PROYECTO · SERVICIO · OPERATIVO.
    var vertiente: String?
    /// campo · administrativa.
    var clase: String?
    var minutos: Double?
    var estimadoMin: Double?
    var pasada: Bool?

    var id: String { "\(userId)-\(actividadId)" }
}

struct CuentaEnCurso: Decodable, Hashable {
    var personas: Int?
    var campo: Int?
    var administrativas: Int?
}

struct PanelEnCurso: Decodable {
    var enCurso: [FilaEnCurso]?
    var cuenta: CuentaEnCurso?
}

enum QueHaceCadaQuienRules {
    /// Web `veQueHaceCadaQuien`: los mismos puestos a los que la API les contesta.
    static let roles: Set<String> = ["super_admin", "ceo", "dir_operaciones", "dir_admin", "rh"]

    static func ve(roleKey: String?, isSuperAdmin: Bool) -> Bool {
        if isSuperAdmin { return true }
        return roles.contains((roleKey ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased())
    }

    enum Vista: Int, CaseIterable {
        case todas, campo, administrativa
        var etiqueta: String {
            switch self {
            case .todas: return "Todas"
            case .campo: return "De campo"
            case .administrativa: return "Administrativas"
            }
        }
    }

    static func filtrar(_ filas: [FilaEnCurso], _ vista: Vista) -> [FilaEnCurso] {
        switch vista {
        case .todas: return filas
        case .campo: return filas.filter { $0.clase == "campo" }
        case .administrativa: return filas.filter { $0.clase == "administrativa" }
        }
    }

    /// 95 → «1 h 35 min»; 40 → «40 min» (web `duracion`).
    static func duracion(_ minutos: Double?) -> String {
        let m = max(0, Int((minutos ?? 0).rounded()))
        let h = m / 60
        if h == 0 { return "\(m) min" }
        return m % 60 == 0 ? "\(h) h" : "\(h) h \(m % 60) min"
    }

    static func meta(_ f: FilaEnCurso) -> String {
        let vertiente: String
        switch f.vertiente {
        case "PROYECTO": vertiente = "Proyecto"
        case "SERVICIO": vertiente = "Servicio"
        default: vertiente = "Operativo"
        }
        var partes = [vertiente, f.clase == "campo" ? "De campo" : "Administrativa"]
        if let e = f.estimadoMin, e > 0 { partes.append("estimado \(duracion(e))") }
        return partes.joined(separator: " · ")
    }

    static func vacio(_ vista: Vista) -> String {
        vista == .todas ? "Nadie tiene una actividad corriendo" : "Nadie en este tipo de actividad"
    }
}

struct QueHaceCadaQuienView: View {
    var onOpenActivity: (Int) -> Void = { _ in }

    @State private var panel: PanelEnCurso?
    @State private var error: String?
    @State private var vista: QueHaceCadaQuienRules.Vista = .todas

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                NxSegmented(
                    options: QueHaceCadaQuienRules.Vista.allCases.map(\.etiqueta),
                    selectedIndex: vista.rawValue,
                    onSelect: { vista = QueHaceCadaQuienRules.Vista(rawValue: $0) ?? .todas }
                )
                contenido
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
        .nxRecargable { await cargar() }
        .nxScreenBackground()
        .task {
            // Se relee cada minuto mientras la pantalla está abierta (la tarea se cancela al salir).
            while !Task.isCancelled {
                await cargar()
                try? await Task.sleep(nanoseconds: 60_000_000_000)
            }
        }
    }

    @ViewBuilder
    private var contenido: some View {
        if let error, panel == nil {
            NxErrorBlock(message: error) { Task { await cargar() } }
        } else if let panel {
            let todas = panel.enCurso ?? []
            let filas = QueHaceCadaQuienRules.filtrar(todas, vista)
            if !todas.isEmpty {
                cifras(panel, pasadas: todas.filter { $0.pasada == true }.count)
            }
            if filas.isEmpty {
                NxEmptyState(
                    title: QueHaceCadaQuienRules.vacio(vista),
                    subtitle: "Aquí aparece cada persona en cuanto inicia su actividad.",
                    systemImage: "person.2"
                )
            } else {
                NxAgrupada {
                    ForEach(Array(filas.enumerated()), id: \.element.id) { i, f in
                        if i > 0 { NxAgrupadaDivisor() }
                        NxFila(
                            titulo: f.frase ?? f.nombre ?? "—",
                            subtitulo: QueHaceCadaQuienRules.meta(f),
                            chevron: true,
                            onClick: { onOpenActivity(f.actividadId) }
                        ) {
                            VStack(alignment: .trailing, spacing: 4) {
                                Text(QueHaceCadaQuienRules.duracion(f.minutos))
                                    .font(NxFont.fijo(size: 15, weight: .semibold).monospacedDigit())
                                    .foregroundStyle(f.pasada == true ? NxColors.dangerText : NxColors.fg)
                                if f.pasada == true {
                                    NxStatusChip(text: "Pasada", tone: .danger)
                                }
                            }
                        }
                    }
                }
                .accessibilityIdentifier("que-hace-cada-quien")
            }
        } else {
            NxSkeletonList(itemCount: 4, itemHeight: 64)
        }
    }

    private func cifras(_ panel: PanelEnCurso, pasadas: Int) -> some View {
        NxAgrupada {
            NxFila(titulo: "Personas trabajando") { cifra(panel.cuenta?.personas ?? 0) }
            NxAgrupadaDivisor()
            NxFila(titulo: "De campo") { cifra(panel.cuenta?.campo ?? 0) }
            NxAgrupadaDivisor()
            NxFila(titulo: "Administrativas") { cifra(panel.cuenta?.administrativas ?? 0) }
            NxAgrupadaDivisor()
            NxFila(titulo: "Pasadas de tiempo") { cifra(pasadas, peligro: pasadas > 0) }
        }
    }

    private func cifra(_ n: Int, peligro: Bool = false) -> some View {
        Text("\(n)")
            .font(NxFont.fijo(size: 17, weight: .bold).monospacedDigit())
            .foregroundStyle(peligro ? NxColors.dangerText : NxColors.fg)
    }

    private func cargar() async {
        do {
            try await CoreRepository.requireOnline()
            let data = try await ApiClient.shared.get("actividades-panel/en-curso")
            panel = try JSONDecoder().decode(PanelEnCurso.self, from: data)
            error = nil
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo leer qué hace el equipo.")
        }
    }
}

/// Dentro de la pila de Actividades: tocar una fila abre esa actividad en la misma pila.
struct QueHaceCadaQuienEnRuta: View {
    @State private var actividad: Int?

    var body: some View {
        QueHaceCadaQuienView(onOpenActivity: { actividad = $0 })
            .navigationDestination(item: $actividad) { id in
                ActivityCoreDetailView(activityId: id, initialTab: nil)
                    .nxBrandNavBar()
            }
    }
}
