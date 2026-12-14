import SwiftUI

/// A qué se carga un viático (reestructura 14-12, Adam: «en viáticos vendría igual separado proyecto, servicio, o por
/// ejemplo operativo»). Espejo de `DestinoGastoRules.kt` y de `destino-gasto.ts` solo en lo que se pinta; la API
/// valida igual y contesta con su mensaje.
enum DestinoGasto: String, CaseIterable, Identifiable {
    case proyecto = "PROYECTO"
    case servicio = "SERVICIO"
    case operativo = "OPERATIVO"

    var id: String { rawValue }

    var etiqueta: String {
        switch self {
        case .proyecto: return "Proyecto"
        case .servicio: return "Servicio"
        case .operativo: return "Operativo"
        }
    }
}

/// Lo que el formulario manda: destino, su liga (si la lleva) y si el viaje es foráneo.
struct DestinoElegido: Equatable {
    let destino: DestinoGasto
    var proyectoId: Int? = nil
    var servicioClienteId: Int? = nil
    var foraneo: Bool = false

    /// Campos para el multipart o el JSON; vacío no (`@IsInt()` lo tiraría).
    var campos: [String: String] {
        var c = ["destino": destino.rawValue, "foraneo": foraneo ? "true" : "false"]
        if let proyectoId { c["proyectoId"] = String(proyectoId) }
        if let servicioClienteId { c["servicioClienteId"] = String(servicioClienteId) }
        return c
    }
}

struct OpcionDestino: Identifiable, Equatable {
    let id: Int
    let nombre: String
}

struct OpcionesDestino: Equatable {
    var proyectos: [OpcionDestino] = []
    var clientes: [OpcionDestino] = []
}

enum DestinoGastoRules {
    /// Los rubros por omisión, en el orden de la API; hospedaje y casetas solo fuera de la ciudad.
    private static let todos: [(clave: String, etiqueta: String, soloForaneo: Bool)] = [
        ("ALIMENTACION", "Comidas", false),
        ("COMBUSTIBLE", "Gasolina", false),
        ("HERRAMIENTA", "Herramienta y material", false),
        ("TRANSPORTE", "Transporte", false),
        ("HOSPEDAJE", "Hospedaje", true),
        ("CASETA", "Casetas", true),
        ("OTROS", "Otros", false),
    ]

    static func rubros(foraneo: Bool) -> [(clave: String, etiqueta: String)] {
        todos.filter { foraneo || !$0.soloForaneo }.map { ($0.clave, $0.etiqueta) }
    }

    /// Si al quitar «Foráneo» el rubro elegido ya no aplica, vuelve al primero.
    static func rubroVigente(_ actual: String, en disponibles: [(clave: String, etiqueta: String)]) -> String {
        disponibles.contains { $0.clave == actual } ? actual : (disponibles.first?.clave ?? actual)
    }

    /// Lo que falta, con el mismo texto de la API; nil si está completo.
    static func falta(_ destino: DestinoGasto?, proyectoId: Int?, clienteId: Int?) -> String? {
        guard let destino else { return "Di si el gasto es de un proyecto, de un servicio u operativo." }
        if destino == .proyecto && proyectoId == nil { return "Elige el proyecto" }
        if destino == .servicio && clienteId == nil { return "Elige el cliente de servicio" }
        return nil
    }

    static func elegido(_ destino: DestinoGasto?, proyectoId: Int?, clienteId: Int?, foraneo: Bool) -> DestinoElegido? {
        guard let destino, falta(destino, proyectoId: proyectoId, clienteId: clienteId) == nil else { return nil }
        return DestinoElegido(
            destino: destino,
            proyectoId: destino == .proyecto ? proyectoId : nil,
            servicioClienteId: destino == .servicio ? clienteId : nil,
            foraneo: foraneo
        )
    }

    static func filtrar(_ opciones: [OpcionDestino], consulta: String) -> [OpcionDestino] {
        let q = consulta.trimmingCharacters(in: .whitespaces).lowercased()
        return q.isEmpty ? opciones : opciones.filter { $0.nombre.lowercased().contains(q) }
    }
}

/// «¿De qué es?»: proyecto, servicio u operativo, la liga cuando la lleva y «Fuera de la ciudad», que abre
/// hospedaje y casetas. Mismo bloque para pedir y para asignar (Android `SeccionDestinoGasto`).
struct SeccionDestinoGasto: View {
    @Binding var destino: DestinoGasto?
    @Binding var eleccion: OpcionDestino?
    @Binding var foraneo: Bool
    /// nil mientras carga.
    let opciones: OpcionesDestino?
    let habilitado: Bool
    /// Vehículos no lleva «Fuera de la ciudad»: solo lo usan los rubros de viáticos.
    var conForaneo: Bool = true

    @State private var eligiendo = false

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.m) {
            NxFormGroup(header: "¿De qué es?") {
                Picker("¿De qué es?", selection: Binding(
                    get: { destino },
                    set: { nuevo in
                        if nuevo != destino { eleccion = nil }
                        destino = nuevo
                    }
                )) {
                    ForEach(DestinoGasto.allCases) { d in
                        Text(d.etiqueta).tag(Optional(d))
                    }
                }
                .pickerStyle(.segmented)
                .disabled(!habilitado)
                .padding(NxSpacing.s)
                .accessibilityIdentifier("viatico-destino")

                if let destino, destino != .operativo {
                    NxInsetDivider()
                    NxFormRow(
                        destino == .proyecto ? "Proyecto" : "Cliente de servicio",
                        detalle: eleccion?.nombre ?? "Elegir",
                        onClick: { eligiendo = true }
                    ) {
                        Image(systemName: "chevron.right")
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(NxColors.muted)
                            .accessibilityHidden(true)
                    }
                    .disabled(!habilitado)
                }
                if conForaneo {
                NxInsetDivider()
                Toggle(isOn: $foraneo) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text("Fuera de la ciudad").font(NxType.bodyMedium).foregroundStyle(NxColors.fg)
                        Text("Abre hospedaje y casetas.").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                    }
                }
                .tint(NxColors.brand)
                .disabled(!habilitado)
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, 8)
                }
            }
        }
        .sheet(isPresented: $eligiendo) {
            HojaElegirDestino(
                titulo: destino == .proyecto ? "¿De qué proyecto?" : "¿De qué cliente de servicio?",
                opciones: destino == .proyecto ? opciones?.proyectos : opciones?.clientes,
                textoVacio: destino == .proyecto ? "No hay proyectos activos." : "No hay clientes de servicio."
            ) { op in
                eleccion = op
                eligiendo = false
            }
        }
    }
}

private struct HojaElegirDestino: View {
    let titulo: String
    let opciones: [OpcionDestino]?
    let textoVacio: String
    let onElegir: (OpcionDestino) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var consulta = ""

    var body: some View {
        NxSheet(title: titulo, cancelLabel: "Cerrar", onCancel: { dismiss() }) {
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                if (opciones?.count ?? 0) > 8 {
                    NxSearchField(text: $consulta, placeholder: "Buscar")
                }
                let visibles = DestinoGastoRules.filtrar(opciones ?? [], consulta: consulta)
                NxFormGroup {
                    if opciones == nil {
                        NxSkeletonList(itemCount: 3, itemHeight: 40).padding(NxSpacing.s)
                    } else if visibles.isEmpty {
                        Text((opciones ?? []).isEmpty ? textoVacio : "Nada coincide con «\(consulta)».")
                            .font(NxType.bodyMedium)
                            .foregroundStyle(NxColors.muted)
                            .padding(NxSpacing.screenH)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    } else {
                        NxChoiceList(
                            opciones: visibles.map { NxOpcion(id: $0.id, titulo: $0.nombre) },
                            seleccion: nil as Int?
                        ) { id in
                            if let op = visibles.first(where: { $0.id == id }) { onElegir(op) }
                        }
                    }
                }
            }
        }
    }
}
