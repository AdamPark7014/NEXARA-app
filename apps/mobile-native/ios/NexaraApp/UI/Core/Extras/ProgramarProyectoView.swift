import SwiftUI

/// «Programar una etapa» dentro de «Editar el plan»: primero la etapa; luego sus fechas y su gente. Repetirla no duplica: la API
/// solo crea los días que faltan. Espejo de Android `HojaProgramar`.
struct ProgramarProyectoView: View {
    @ObservedObject var modelo: EdicionProyectoModelo

    @State private var propuesta: PropuestaProgramacion?
    @State private var fallo: String?
    @State private var etapa: EtapaPropuesta?

    var body: some View {
        if let etapa, let propuesta {
            ProgramarEtapaView(modelo: modelo, etapa: etapa, propuesta: propuesta) { self.etapa = nil }
        } else {
            NxSheet(title: "Programar una etapa", cancelLabel: "Volver", size: .completa, onCancel: { modelo.ir(.lista) }) {
                VStack(alignment: .leading, spacing: NxSpacing.listGap) { contenido }
            }
            .task { await cargar() }
        }
    }

    @ViewBuilder
    private var contenido: some View {
        if let fallo {
            NxErrorBlock(message: fallo) { Task { await cargar() } }
        } else if let propuesta {
            let etapas = propuesta.etapas ?? []
            NxFormGroup(header: "¿Cuál?") {
                ForEach(etapas) { e in
                    NxFila(titulo: e.titulo, subtitulo: detalle(e), chevron: true, onClick: { etapa = e })
                    if e.id != etapas.last?.id { NxInsetDivider() }
                }
            }
        } else {
            NotaDeVentas(texto: "Preparando las etapas…")
        }
    }

    private func detalle(_ e: EtapaPropuesta) -> String {
        let desde = ProyectosRules.fechaLegible(e.inicio)
        let hasta = ProyectosRules.fechaLegible(e.fin)
        let periodo = desde == hasta ? desde : [desde, hasta].compactMap { $0 }.joined(separator: " al ")
        let hechas = e.programadas?.count ?? 0
        let cuantas = hechas == 0 ? "Sin programar" : hechas == 1 ? "1 actividad programada" : "\(hechas) actividades programadas"
        return ProyectoDetalleRules.unir(periodo, cuantas)
    }

    private func cargar() async {
        fallo = nil
        do {
            propuesta = try await EdicionProyectoRepository.shared.programacion(modelo.id)
        } catch {
            if Task.isCancelled { return }
            fallo = error.toUserMessage(fallback: "No se pudo preparar la programación")
        }
    }
}

private struct ProgramarEtapaView: View {
    typealias Reglas = ProgramarProyectoReglas

    @ObservedObject var modelo: EdicionProyectoModelo
    let etapa: EtapaPropuesta
    let propuesta: PropuestaProgramacion
    let onVolver: () -> Void

    @State private var f: Reglas.Forma
    @State private var nuevoApoyo: Int?

    init(modelo: EdicionProyectoModelo, etapa: EtapaPropuesta, propuesta: PropuestaProgramacion, onVolver: @escaping () -> Void) {
        self.modelo = modelo
        self.etapa = etapa
        self.propuesta = propuesta
        self.onVolver = onVolver
        _f = State(initialValue: Reglas.Forma(
            hitoId: etapa.id,
            inicio: String((etapa.inicio ?? "").prefix(10)),
            fin: String((etapa.fin ?? "").prefix(10)),
            persona: etapa.responsableId
        ))
    }

    private var hoy: String { propuesta.proyecto?.hoy ?? ProyectoDetalleRules.hoyISO() }
    private var sitios: Int? {
        guard let n = propuesta.proyecto?.siteCount, n > 0 else { return nil }
        return n
    }

    var body: some View {
        let falta = Reglas.falta(f, hoy: hoy, sitios: sitios)
        let total = Reglas.porCrear(f, hoy: hoy, sitios: sitios)
        NxSheet(
            title: etapa.titulo,
            cancelLabel: "Volver",
            actionLabel: falta == nil ? Reglas.boton(total) : "Crear actividades",
            actionEnabled: falta == nil && !modelo.guardando,
            actionLoading: modelo.guardando,
            disabledReason: falta,
            size: .completa,
            dismissDisabled: modelo.guardando,
            onCancel: { if !modelo.guardando { onVolver() } },
            onAction: crear
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxFechaCampo(label: "Primer día", value: $f.inicio, permitirLimpiar: false)
                NxFechaCampo(label: "Último día", value: $f.fin, permitirLimpiar: false)
                NxAvisoDeApoyo(modelo.personasNoCargaron ? [ListaDeApoyoRules.personas] : []) { Task { await modelo.cargarPersonas() } }
                ElegirPersonaDelProyecto(etiqueta: "Quién la lleva", personas: modelo.personas, elegida: $f.persona, permitirNadie: false)
                apoyo
                porSitio
                ForEach(
                    Reglas.avisos(f, hoy: hoy, inicioProyecto: propuesta.proyecto?.inicio, finProyecto: propuesta.proyecto?.fin),
                    id: \.self
                ) { NotaDeVentas(texto: $0) }
                ErrorEnHoja(texto: modelo.error)
            }
        }
        .onChange(of: f.persona) { _, quien in f.apoyo.removeAll { $0 == quien } }
        .onChange(of: nuevoApoyo) { _, quien in
            guard let quien else { return }
            if !f.apoyo.contains(quien) { f.apoyo.append(quien) }
            nuevoApoyo = nil
        }
    }

    @ViewBuilder
    private var apoyo: some View {
        if !f.apoyo.isEmpty {
            NxFormGroup(header: "De apoyo") {
                ForEach(f.apoyo, id: \.self) { id in
                    NxFila(titulo: modelo.personas.first { $0.id == id }?.nombre ?? "Otra persona", trailing: {
                        NxTextButton("Quitar") { f.apoyo.removeAll { $0 == id } }
                    })
                    if id != f.apoyo.last { NxInsetDivider() }
                }
            }
        }
        ElegirPersonaDelProyecto(
            etiqueta: "Sumar a alguien de apoyo",
            personas: modelo.personas.filter { $0.id != f.persona && !f.apoyo.contains($0.id) },
            elegida: $nuevoApoyo
        )
    }

    @ViewBuilder
    private var porSitio: some View {
        if let sitios, sitios > 1 {
            NxFormGroup {
                NxFila(
                    titulo: "Una por sitio",
                    subtitulo: "El proyecto tiene \(sitios) sitios",
                    onClick: { f.porSitio.toggle() },
                    trailing: {
                        Image(systemName: f.porSitio ? "checkmark.circle.fill" : "circle")
                            .font(.system(size: 22))
                            .foregroundStyle(f.porSitio ? NxColors.brand : NxColors.muted)
                            .accessibilityHidden(true)
                    }
                )
                .accessibilityAddTraits(f.porSitio ? .isSelected : [])
            }
        }
    }

    private func crear() {
        let id = modelo.id
        let cuerpo = Reglas.cuerpo(f)
        modelo.correr { [modelo] in
            let r = try await EdicionProyectoRepository.shared.programar(id, cuerpo)
            await modelo.avisar(Reglas.resultado(
                creadas: r.creadas?.count ?? 0,
                yaEstaban: (r.omitidas ?? []).contains { $0.activityId != nil },
                fallidas: r.fallidas?.count ?? 0,
                apoyosFallidos: r.apoyosFallidos?.count ?? 0
            ))
            return r.proyecto
        }
    }
}
