import SwiftUI

/// Cada paso del proyecto se asigna como actividad (Adam, 18-12-2026; web 89e736cc4; Android `PasoAsignableRules`):
/// «el paso de levantamiento es como una actividad donde asignas gente y deben documentar lo que les indiques, y debes
/// poder hacerlo con IA».
enum PasoAsignableRules {
    static let nombre: [String: String] = [
        "levantamiento": "Levantamiento",
        "planos": "Planos",
        "cronologia": "Instalación",
        "cierre": "Cierre y entrega",
    ]

    /// El paso que toca, si se trabaja como actividad y todavía no tiene una (igual que la web).
    static func pasoActual(_ flujo: FlujoProyectoApi?) -> String? {
        guard let clave = flujo?.actual, nombre[clave] != nil else { return nil }
        let paso = flujo?.pasos.first(where: { $0.clave == clave })
        if clave == "levantamiento", (paso?.detalle ?? "").range(of: "programado", options: .caseInsensitive) != nil { return nil }
        return clave
    }

    static func tituloInicial(_ paso: String, proyecto: String) -> String {
        String("\(nombre[paso] ?? paso): \(proyecto)".trimmingCharacters(in: .whitespaces).prefix(200))
    }

    /// Una cosa por renglón con «• » al frente, sin renglones vacíos (lo que manda la web).
    static func indicacionesComoTexto(_ texto: String) -> String? {
        let renglones = texto.components(separatedBy: .newlines)
            .map { $0.replacingOccurrences(of: "^[•\\-*]\\s*", with: "", options: .regularExpression).trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
        return renglones.isEmpty ? nil : renglones.map { "• \($0)" }.joined(separator: "\n")
    }
}

enum PasoProyectoRepository {
    struct Indicaciones {
        let lista: [String]
        let conIa: Bool
    }

    /// POST `operational-projects/:id/pasos/:paso/indicaciones`. No crea nada.
    static func indicaciones(proyectoId: Int, paso: String, nota: String) async throws -> Indicaciones {
        struct Body: Encodable { let nota: String? }
        let limpia = nota.trimmingCharacters(in: .whitespacesAndNewlines)
        let data = try await ApiClient.shared.postJSON(
            "operational-projects/\(proyectoId)/pasos/\(paso)/indicaciones",
            body: Body(nota: limpia.isEmpty ? nil : limpia)
        )
        let map = ConsoleHelpers.decodeMap(data)
        let lista = (map["indicaciones"] as? [Any])?.compactMap { $0 as? String } ?? []
        return Indicaciones(lista: lista, conIa: (map["conIa"] as? Bool) ?? false)
    }

    /// Crea la actividad del paso ligada al proyecto y suma a los demás como técnicos (como la web).
    static func asignar(proyectoId: Int, titulo: String, responsableId: Int, indicaciones: String?, paso: String, vanTambien: [Int]) async throws {
        struct Body: Encodable {
            let titulo: String
            let responsableId: Int
            let indicaciones: String?
            let paso: String
        }
        struct Equipo: Encodable {
            let userId: Int
            let rol: String
        }
        let data = try await ApiClient.shared.postJSON(
            "operational-projects/\(proyectoId)/activities",
            body: Body(titulo: titulo, responsableId: responsableId, indicaciones: indicaciones, paso: paso)
        )
        guard let id = StockParse.int(ConsoleHelpers.decodeMap(data)["id"]) else { return }
        for u in Set(vanTambien) where u != responsableId {
            _ = try await ApiClient.shared.postJSON("activities/\(id)/team", body: Equipo(userId: u, rol: "TECNICO"))
        }
    }
}

/// «Asignar <paso>»: responsable, «Van también», «¿Qué deben documentar?» y «Redactar con IA».
struct HojaAsignarPaso: View {
    let proyectoId: Int
    let proyecto: String
    let paso: String
    let onAsignado: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var personas: [PersonaAsignable] = []
    @State private var titulo = ""
    @State private var responsable: PersonaAsignable?
    @State private var vanTambien: [PersonaAsignable] = []
    @State private var indicaciones = ""
    @State private var redactando = false
    @State private var avisoIa: String?
    @State private var enviando = false
    @State private var fallo: String?

    private var nombrePaso: String { PasoAsignableRules.nombre[paso] ?? paso }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    NxOutlinedCampo(label: "Título", text: $titulo)
                    etiqueta("Responsable *")
                    Menu {
                        ForEach(personas) { p in
                            Button(p.nombre) {
                                responsable = p
                                vanTambien.removeAll { $0.id == p.id }
                            }
                        }
                    } label: { caja(responsable?.nombre ?? "Elige a la persona") }
                    etiqueta("Van también (opcional)")
                    ForEach(vanTambien) { p in
                        HStack {
                            Text(p.nombre).font(.system(size: 15)).foregroundStyle(NxColors.fg)
                            Spacer()
                            Button { vanTambien.removeAll { $0.id == p.id } } label: {
                                Image(systemName: "xmark.circle.fill").foregroundStyle(NxColors.muted)
                            }
                            .accessibilityLabel("Quitar a \(p.nombre)")
                        }
                    }
                    Menu {
                        ForEach(personas.filter { p in p.id != responsable?.id && !vanTambien.contains(where: { $0.id == p.id }) }) { p in
                            Button(p.nombre) { vanTambien.append(p) }
                        }
                    } label: { caja("Agregar persona") }
                    etiqueta("¿Qué deben documentar?")
                    NxOutlinedCampo(label: "Una cosa por renglón", text: $indicaciones, multiline: true, minLines: 5)
                    Text("Les llega como indicaciones de la actividad.")
                        .font(.system(size: 12)).foregroundStyle(NxColors.muted)
                    Button {
                        Task { await redactar() }
                    } label: {
                        caja(redactando ? "Redactando…" : (indicaciones.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "Redactar con IA" : "Mejorar con IA"))
                    }
                    .disabled(redactando)
                    if let avisoIa {
                        Text(avisoIa).font(.system(size: 13)).foregroundStyle(NxColors.muted)
                    }
                    if let fallo {
                        Text(fallo).font(.system(size: 13)).foregroundStyle(NxColors.dangerText)
                    }
                    NxPrimaryButton(
                        "Asignar",
                        loading: enviando,
                        enabled: !enviando && responsable != nil && !titulo.trimmingCharacters(in: .whitespaces).isEmpty
                    ) { Task { await asignar() } }
                }
                .padding(16)
            }
            .navigationTitle("Asignar \(nombrePaso.lowercased())")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { dismiss() } }
            }
            .nxScreenBackground()
        }
        .task {
            if titulo.isEmpty { titulo = PasoAsignableRules.tituloInicial(paso, proyecto: proyecto) }
            personas = await CoreRepository.shared.personasAsignables()
        }
    }

    private func etiqueta(_ texto: String) -> some View {
        Text(texto).font(.system(size: 13, weight: .semibold)).foregroundStyle(NxColors.fg)
    }

    private func caja(_ texto: String) -> some View {
        Text(texto)
            .font(.system(size: 15, weight: .semibold))
            .foregroundStyle(NxColors.fg)
            .lineLimit(1)
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, minHeight: 48)
            .overlay(
                RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                    .strokeBorder(NxColors.borderStrong, lineWidth: 1)
            )
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
    }

    @MainActor
    private func redactar() async {
        redactando = true
        avisoIa = nil
        do {
            let r = try await PasoProyectoRepository.indicaciones(proyectoId: proyectoId, paso: paso, nota: indicaciones)
            indicaciones = r.lista.joined(separator: "\n")
            avisoIa = r.conIa ? "Lo redactó la IA para este proyecto: revísalo y cámbialo si hace falta." : "La IA no contestó: va la lista base."
        } catch {
            avisoIa = "No se pudo redactar ahora. Escríbelo a mano."
        }
        redactando = false
    }

    @MainActor
    private func asignar() async {
        guard let r = responsable else { return }
        enviando = true
        fallo = nil
        do {
            try await PasoProyectoRepository.asignar(
                proyectoId: proyectoId,
                titulo: titulo.trimmingCharacters(in: .whitespaces),
                responsableId: r.id,
                indicaciones: PasoAsignableRules.indicacionesComoTexto(indicaciones),
                paso: paso,
                vanTambien: vanTambien.map(\.id)
            )
            onAsignado()
            dismiss()
        } catch {
            fallo = error.toUserMessage(fallback: "No se pudo asignar")
        }
        enviando = false
    }
}
