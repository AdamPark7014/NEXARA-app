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

    /// Los tipos que son un paso del proyecto: tienen lista de qué documentar (y la redacta la IA).
    private static let tiposDePaso: [String: String] = [
        "levantamiento": "proyectos.levantamiento",
        "planos": "proyectos.planos",
        "cierre": "proyectos.cierre",
    ]

    static func tipoDePaso(_ paso: String?) -> String? { paso.flatMap { tiposDePaso[$0] } }

    static func pasoDeTipo(_ clave: String?) -> String? { tiposDePaso.first { $0.value == clave }?.key }

    /// Lo que se puede hacer dentro de un proyecto, el levantamiento incluido (Adam, 24-12-2026).
    static func tiposDeProyecto(_ catalogo: CatalogoTipos?) -> [TipoActividad] {
        (catalogo?.tipos ?? []).filter { $0.area == "proyectos" }
    }

    /// «Levantamiento: Plaza Norte»; vacío si el tipo no trae arranque (una instalación), para que se escriba.
    static func tituloDeTipo(_ tipo: TipoActividad?, proyecto: String) -> String {
        guard let arranque = tipo?.titulo else { return "" }
        return String((arranque + proyecto).prefix(200))
    }

    /// El arranque cambia con el tipo mientras no se haya escrito algo propio.
    static func tituloAlCambiarTipo(_ actual: String, antes: TipoActividad?, nuevo: TipoActividad?, proyecto: String) -> String {
        let vacio = actual.trimmingCharacters(in: .whitespaces).isEmpty
        return vacio || actual == tituloDeTipo(antes, proyecto: proyecto) ? tituloDeTipo(nuevo, proyecto: proyecto) : actual
    }

    /// El paso que toca, si se trabaja como actividad y todavía no tiene una (igual que la web).
    static func pasoActual(_ flujo: FlujoProyectoApi?, actividades: Int = 0) -> String? {
        guard let clave = flujo?.actual, nombre[clave] != nil else { return nil }
        let paso = flujo?.pasos.first(where: { $0.clave == clave })
        if clave == "levantamiento", (paso?.detalle ?? "").range(of: "programado", options: .caseInsensitive) != nil { return nil }
        // Con el trabajo ya repartido, «Toca: instalación» pedía asignar lo que ya está en curso o por revisar.
        if clave == "cronologia", actividades > 0 { return nil }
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

    /// Cuerpo de `POST operational-projects/:id/activities`; lo que va en nil no viaja.
    struct Nueva: Encodable {
        let titulo: String
        let responsableId: Int
        /// AAAA-MM-DD.
        var fecha: String?
        var indicaciones: String?
        var paso: String?
        /// `proyectos.levantamiento`…; sin él la API lo deduce del título.
        var tipoClave: String?
        var sistema: String?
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
    static func asignar(proyectoId: Int, actividad: Nueva, vanTambien: [Int]) async throws {
        struct Equipo: Encodable {
            let userId: Int
            let rol: String
        }
        let data = try await ApiClient.shared.postJSON(
            "operational-projects/\(proyectoId)/activities",
            body: actividad
        )
        guard let id = StockParse.int(ConsoleHelpers.decodeMap(data)["id"]) else { return }
        for u in Set(vanTambien) where u != actividad.responsableId {
            _ = try await ApiClient.shared.postJSON("activities/\(id)/team", body: Equipo(userId: u, rol: "TECNICO"))
        }
    }
}

/// «Asignar <paso>»: responsable, «Van también», «¿Qué deben documentar?» y «Redactar con IA». Con `paso` nil es «Nueva
/// actividad»: se elige el tipo de Proyectos, el levantamiento incluido (24-12-2026).
struct HojaAsignarPaso: View {
    let proyectoId: Int
    let proyecto: String
    let paso: String?
    let onAsignado: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var personas: [PersonaAsignable] = []
    @State private var personasNoCargaron = false
    @State private var titulo = ""
    @State private var responsable: PersonaAsignable?
    @State private var vanTambien: [PersonaAsignable] = []
    @State private var indicaciones = ""
    @State private var redactando = false
    @State private var avisoIa: String?
    @State private var enviando = false
    @State private var fallo: String?

    @State private var catalogo: CatalogoTipos?
    @State private var tipoElegido: TipoActividad?
    @State private var sistema = ""
    @State private var sistemaEsOtro = false
    @State private var otroSistema = ""
    /// AAAA-MM-DD o vacío.
    @State private var fecha = ""

    private var soloMia: Bool { SoloSusTareasRules.aplica(SessionStore.shared.currentUser) }

    private var tituloHoja: String {
        guard let paso else { return "Nueva actividad" }
        return "Asignar \((PasoAsignableRules.nombre[paso] ?? paso).lowercased())"
    }

    private var tipos: [TipoActividad] { PasoAsignableRules.tiposDeProyecto(catalogo) }
    private var tipo: TipoActividad? {
        guard let paso else { return tipoElegido }
        let clave = PasoAsignableRules.tipoDePaso(paso)
        return tipos.first { $0.clave == clave }
    }
    private var pasoVigente: String? { paso ?? PasoAsignableRules.pasoDeTipo(tipo?.clave) }
    private var pideTipo: Bool { paso == nil && !tipos.isEmpty }
    private var pideSistema: Bool { tipo?.pideSistema == true }
    private var valorSistema: String { sistemaEsOtro ? SistemasActividadRules.deOtro(otroSistema) : sistema }
    /// Qué falta para poder asignar, en el orden de la hoja.
    private var falta: String? {
        if completa { return nil }
        if pideTipo && tipo == nil { return "Elige qué tipo de trabajo es" }
        if titulo.trimmingCharacters(in: .whitespaces).count < 3 { return "Escribe qué hay que hacer" }
        if responsable == nil { return "Elige a la persona responsable" }
        return "Revisa el sistema"
    }
    private var completa: Bool {
        responsable != nil
            && titulo.trimmingCharacters(in: .whitespaces).count >= 3
            && (!pideTipo || tipo != nil)
            && (!pideSistema || SistemasActividadRules.validar(valorSistema) == nil)
    }

    var body: some View {
        NxSheet(
            title: tituloHoja,
            actionLabel: paso == nil ? "Crear actividad" : "Asignar",
            actionEnabled: completa && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: { Task { await asignar() } }
        ) {
            VStack(alignment: .leading, spacing: 14) {
                if paso == nil && !proyecto.isEmpty {
                    Text("Para el proyecto \(proyecto)").font(NxFont.fijo(size: 13)).foregroundStyle(NxColors.muted)
                }
                if pideTipo { campoTipo }
                NxOutlinedCampo(label: paso == nil ? "¿Qué hay que hacer? *" : "Título", text: $titulo)
                if soloMia {
                    BotonSolicitarActividad(trabajo: titulo, paraQue: proyecto.isEmpty ? "Es de un proyecto." : "Es del proyecto \(proyecto).")
                } else {
                    campoResponsable
                }
                NxFechaCampo(label: "¿Cuándo? (opcional)", value: $fecha)
                if pideSistema { campoSistema }
                if pasoVigente != nil { camposDelPaso }
                if let fallo {
                    Text(fallo).font(NxFont.fijo(size: 13)).foregroundStyle(NxColors.dangerText)
                }
            }
        }
        .task {
            if let paso, titulo.isEmpty { titulo = PasoAsignableRules.tituloInicial(paso, proyecto: proyecto) }
            // Si no cargan los tipos se puede crear igual: la API lo deduce del título.
            let tiposLeidos = Task { await TiposActividadRules.cargar() }
            await cargarPersonas()
            catalogo = await tiposLeidos.value
        }
    }

    @ViewBuilder
    private var campoResponsable: some View {
        NxAvisoDeApoyo(personasNoCargaron ? [ListaDeApoyoRules.personas] : []) { Task { await cargarPersonas() } }
        etiqueta("Responsable *")
        Menu {
            ForEach(personas) { p in
                Button(p.nombre) {
                    responsable = p
                    vanTambien.removeAll { $0.id == p.id }
                }
            }
        } label: { caja(responsable?.nombre ?? "Elige a la persona") }
    }

    @MainActor
    private func cargarPersonas() async {
        // Lizeth, ventas y finanzas solo se la ponen a sí mismas (Adam, 28-12-2026); la de otro se solicita.
        if soloMia {
            if let yo = SessionStore.shared.currentUser, let id = Int(yo.id) { responsable = PersonaAsignable(id: id, nombre: yo.nombre) }
            return
        }
        let leidas = await CoreRepository.shared.personasDeApoyo()
        personasNoCargaron = leidas == nil
        if let leidas { personas = leidas }
    }

    @ViewBuilder
    private var campoTipo: some View {
        etiqueta("¿Qué tipo de trabajo es? *")
        Menu {
            ForEach(tipos) { t in
                Button(t.nombre) {
                    titulo = PasoAsignableRules.tituloAlCambiarTipo(titulo, antes: tipoElegido, nuevo: t, proyecto: proyecto)
                    tipoElegido = t
                }
            }
        } label: { caja(tipo?.nombre ?? "Elige el tipo") }
        .accessibilityIdentifier("proyecto-actividad-tipo")
        if let tipo {
            Text("\(tipo.ayuda) \(tipo.cierreTexto)")
                .font(NxFont.fijo(size: 13)).foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    @ViewBuilder
    private var campoSistema: some View {
        etiqueta("Sistema (opcional)")
        Menu {
            Button("Sin sistema") {
                sistema = ""
                sistemaEsOtro = false
            }
            ForEach(SistemasActividadRules.lista(catalogo), id: \.self) { nombre in
                Button(nombre) {
                    sistema = nombre
                    sistemaEsOtro = false
                }
            }
            Button(SistemasActividadRules.etiquetaOtro(catalogo)) { sistemaEsOtro = true }
        } label: {
            caja(sistemaEsOtro ? SistemasActividadRules.etiquetaOtro(catalogo) : (sistema.isEmpty ? "Sin sistema" : sistema))
        }
        if sistemaEsOtro {
            NxOutlinedCampo(label: "¿Qué sistema es?", text: $otroSistema)
            if !otroSistema.isEmpty, let aviso = SistemasActividadRules.validar(valorSistema) {
                Text(aviso).font(NxFont.fijo(size: 13)).foregroundStyle(NxColors.dangerText)
            }
        }
    }

    @ViewBuilder
    private var camposDelPaso: some View {
        if !soloMia { campoVanTambien }
        etiqueta("¿Qué deben documentar?")
        NxOutlinedCampo(label: "Una cosa por renglón", text: $indicaciones, multiline: true, minLines: 5)
        Text("Les llega como indicaciones de la actividad.")
            .font(NxFont.fijo(size: 12)).foregroundStyle(NxColors.muted)
        Button {
            Task { await redactar() }
        } label: {
            caja(redactando ? "Redactando…" : (indicaciones.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "Redactar con IA" : "Mejorar con IA"))
        }
        .disabled(redactando)
        if let avisoIa {
            Text(avisoIa).font(NxFont.fijo(size: 13)).foregroundStyle(NxColors.muted)
        }
    }

    @ViewBuilder
    private var campoVanTambien: some View {
        etiqueta("Van también (opcional)")
        ForEach(vanTambien) { p in
            HStack {
                Text(p.nombre).font(NxFont.fijo(size: 15)).foregroundStyle(NxColors.fg)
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
    }

    private func etiqueta(_ texto: String) -> some View {
        Text(texto).font(NxFont.fijo(size: 13, weight: .semibold)).foregroundStyle(NxColors.fg)
    }

    private func caja(_ texto: String) -> some View {
        Text(texto)
            .font(NxFont.fijo(size: 15, weight: .semibold))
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
        guard let pasoVigente else { return }
        redactando = true
        avisoIa = nil
        do {
            let r = try await PasoProyectoRepository.indicaciones(proyectoId: proyectoId, paso: pasoVigente, nota: indicaciones)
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
                actividad: PasoProyectoRepository.Nueva(
                    titulo: titulo.trimmingCharacters(in: .whitespaces),
                    responsableId: r.id,
                    fecha: fecha.isEmpty ? nil : fecha,
                    // Lo escrito para un paso no se manda si después se eligió otro tipo.
                    indicaciones: pasoVigente == nil ? nil : PasoAsignableRules.indicacionesComoTexto(indicaciones),
                    paso: pasoVigente,
                    tipoClave: tipo?.clave,
                    sistema: pideSistema ? SistemasActividadRules.paraGuardar(valorSistema) : nil
                ),
                vanTambien: pasoVigente == nil ? [] : vanTambien.map(\.id)
            )
            onAsignado()
            dismiss()
        } catch {
            fallo = error.toUserMessage(fallback: "No se pudo asignar")
        }
        enviando = false
    }
}
