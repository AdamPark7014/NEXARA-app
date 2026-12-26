import SwiftUI
import PhotosUI
import UIKit

/// «Editar el plan» del proyecto en una sola hoja: la ficha, las etapas, los requerimientos, el alcance, el equipo y los
/// documentos. Se toca un renglón para corregirlo o quitarlo, y cada grupo tiene su «Agregar». Con `seccion` abre solo ese grupo.
/// Solo para quien lleva el proyecto (`ProyectoDetalleRules.gestiona`). Espejo de `EdicionProyectoHoja.kt`.
struct EdicionProyectoView: View {
    typealias Reglas = EdicionProyectoReglas

    var seccion: Reglas.Seccion?
    let onCambio: (ProyectoDetalle) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var modelo: EdicionProyectoModelo

    init(proyecto: ProyectoDetalle, seccion: Reglas.Seccion? = nil, onCambio: @escaping (ProyectoDetalle) -> Void) {
        self.seccion = seccion
        self.onCambio = onCambio
        _modelo = StateObject(wrappedValue: EdicionProyectoModelo(proyecto))
    }

    var body: some View {
        Group {
            switch modelo.paso {
            case .lista: ListaDelPlan(modelo: modelo, seccion: seccion) { dismiss() }
            case .ficha: FichaDelProyectoView(modelo: modelo)
            case .documentos: SubirDocumentosView(modelo: modelo)
            case .programar: ProgramarProyectoView(modelo: modelo)
            case .ligar: LigarActividadesDelProyectoView(modelo: modelo)
            case .renglon(let antes): RenglonDelPlanView(modelo: modelo, antes: antes).id(antes)
            }
        }
        .task { await modelo.cargarPersonas() }
        .onChange(of: modelo.p) { _, nuevo in onCambio(nuevo) }
    }
}

@MainActor
final class EdicionProyectoModelo: ObservableObject {
    enum Paso {
        case lista, ficha, documentos, ligar, programar
        case renglon(EdicionProyectoReglas.Forma)
    }

    @Published private(set) var p: ProyectoDetalle
    @Published private(set) var paso = Paso.lista
    @Published private(set) var guardando = false
    @Published private(set) var error: String?
    /// Lo que pasó con lo último que se hizo; se lee arriba de la lista.
    @Published private(set) var aviso: String?
    @Published private(set) var personas: [PersonaAsignable] = []
    @Published private(set) var personasNoCargaron = false

    var id: Int { p.id ?? 0 }

    init(_ p: ProyectoDetalle) { self.p = p }

    func ir(_ a: Paso) {
        guard !guardando else { return }
        error = nil
        aviso = nil
        paso = a
    }

    func avisar(_ texto: String) { aviso = texto }

    func cargarPersonas() async {
        guard personas.isEmpty else { return }
        let leidas = await CoreRepository.shared.personasDeApoyo()
        personasNoCargaron = leidas == nil
        personas = leidas ?? []
    }

    func aplicar(_ c: EdicionProyectoReglas.Cambio?) {
        // Sin cambios: se regresa a la lista y ya.
        guard let c else { return ir(.lista) }
        let id = id
        correr { try await EdicionProyectoRepository.shared.aplicar(id, c) }
    }

    /// Corre la llamada; si sale bien el proyecto queda al día y se regresa a la lista.
    func correr(_ llamada: @escaping () async throws -> ProyectoDetalle) {
        guard !guardando else { return }
        guardando = true
        error = nil
        aviso = nil
        Task {
            do {
                p = try await llamada()
                paso = .lista
            } catch {
                self.error = error.toUserMessage(fallback: "No se pudo guardar")
                // Se trae la versión de ahora sin tocar lo escrito: el siguiente «Guardar» ya no choca.
                if case ApiError.http(409, _) = error, let ahora = try? await CoreExtrasRepository.shared.proyecto(id: id) {
                    p = ahora
                    self.error = EdicionProyectoReglas.otroLoCambio
                }
            }
            guardando = false
        }
    }
}

// MARK: - Piezas

private struct Rotulo: View {
    let texto: String

    var body: some View {
        Text(texto).font(NxType.labelLarge).foregroundStyle(NxColors.fg).accessibilityAddTraits(.isHeader)
    }
}

struct ElegirPersonaDelProyecto: View {
    let etiqueta: String
    let personas: [PersonaAsignable]
    @Binding var elegida: Int?
    var permitirNadie = true

    var body: some View {
        ElegirEnMenu(
            etiqueta: etiqueta, valor: elegida.map { id in personas.first { $0.id == id }?.nombre ?? "Otra persona" }, vacio: "Elige a la persona"
        ) {
            if permitirNadie, elegida != nil { Button("Nadie") { elegida = nil } }
            ForEach(personas) { p in Button(p.nombre) { elegida = p.id } }
        }
    }
}

// MARK: - La lista

private struct ListaDelPlan: View {
    typealias Reglas = EdicionProyectoReglas

    @ObservedObject var modelo: EdicionProyectoModelo
    let seccion: Reglas.Seccion?
    let onCerrar: () -> Void

    /// Quitar un archivo no se deshace: el primer toque pregunta y el segundo lo quita.
    @State private var porQuitar: Int?

    var body: some View {
        NxSheet(
            title: seccion?.titulo ?? "Editar el plan", cancelLabel: "Cerrar", size: .completa, dismissDisabled: modelo.guardando,
            onCancel: onCerrar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                if let aviso = modelo.aviso {
                    Text(aviso)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.brandText)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if seccion == nil {
                    NxFormGroup(header: "Proyecto") {
                        NxFila(
                            titulo: modelo.p.title ?? "Sin nombre", subtitulo: "Nombre, objetivo, fechas y quién lo lleva", chevron: true,
                            onClick: { modelo.ir(.ficha) }
                        )
                    }
                }
                ForEach(Reglas.Seccion.allCases.filter { seccion == nil || $0 == seccion }, id: \.self) { s in grupo(s) }
                if seccion == nil {
                    actividades
                    documentos
                }
                ErrorEnHoja(texto: modelo.error)
            }
        }
    }

    private func grupo(_ s: Reglas.Seccion) -> some View {
        let filas = renglones(s).filter { $0.forma.id != nil }
        return NxFormGroup(header: s.titulo) {
            ForEach(filas, id: \.forma) { fila in
                NxFila(
                    titulo: fila.forma.titulo.isEmpty ? "Sin nombre" : fila.forma.titulo,
                    subtitulo: fila.detalle.isEmpty ? nil : fila.detalle,
                    chevron: true,
                    onClick: { modelo.ir(.renglon(fila.forma)) }
                )
                NxInsetDivider()
            }
            if s == .alcance, modelo.p.cotizacion != nil {
                NxFila(
                    titulo: "Traer el alcance de la cotización", subtitulo: "Si ya lo trajiste, no se duplica.",
                    onClick: { modelo.aplicar(Reglas.traerAlcance) }
                )
                NxInsetDivider()
            }
            NxTextButton(s.agregar) { modelo.ir(.renglon(Reglas.nueva(s))) }
                .frame(maxWidth: .infinity)
        }
    }

    private func renglones(_ s: Reglas.Seccion) -> [(forma: Reglas.Forma, detalle: String)] {
        let p = modelo.p
        func etiqueta(_ valor: String?) -> String? { Reglas.opciones(s).first { $0.valor == valor }?.texto }
        switch s {
        case .etapas:
            return ProyectoDetalleRules.etapasEnOrden(p.milestones).map { e in
                (Reglas.de(e), unir(etiqueta(e.status), ProyectosRules.fechaLegible(e.actualDate ?? e.plannedDate), e.responsable?.nombre))
            }
        case .requerimientos:
            return (p.requirements ?? []).map { r in
                (Reglas.de(r), unir(etiqueta(r.status), ProyectosRules.fechaLegible(r.dueDate), r.responsable?.nombre))
            }
        case .alcance:
            return (p.scopeItems ?? []).sorted { ($0.orden ?? 0) < ($1.orden ?? 0) }.map { a in
                (Reglas.de(a), unir(etiqueta(a.kind), a.detalle))
            }
        case .equipo:
            return (p.members ?? []).map { m in (Reglas.de(m), unir(ProyectoDetalleRules.etiquetaRol(m), m.notas)) }
        }
    }

    private func unir(_ partes: String?...) -> String {
        partes.compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }.joined(separator: " · ")
    }

    private var actividades: some View {
        let motivo = Reglas.noSePuedeLigar(estado: modelo.p.status, inicio: modelo.p.startDate, fin: modelo.p.endDate)
        let sinPrograma = Reglas.noSePuedeProgramar(estado: modelo.p.status, etapas: modelo.p.milestones?.count ?? 0)
        return NxFormGroup(header: "Actividades") {
            NxFila(
                titulo: "Programar una etapa",
                subtitulo: sinPrograma ?? "Una actividad por día de trabajo, con quien la lleva",
                chevron: sinPrograma == nil,
                onClick: sinPrograma == nil ? { modelo.ir(.programar) } : nil
            )
            NxInsetDivider()
            NxFila(
                titulo: "Ligar actividades que ya existen",
                subtitulo: motivo ?? "Del mismo cliente, sin proyecto y dentro de estas fechas",
                chevron: motivo == nil,
                onClick: motivo == nil ? { modelo.ir(.ligar) } : nil
            )
        }
    }

    private var documentos: some View {
        NxFormGroup(header: "Documentos") {
            ForEach(modelo.p.documents ?? []) { d in
                NxFila(titulo: ProyectoDocumentoRules.nombre(d), subtitulo: ProyectoDocumentoRules.detalle(d), trailing: {
                    NxTextButton(porQuitar == d.id ? "Sí, quitar" : "Quitar", tint: NxColors.dangerText) {
                        if porQuitar == d.id {
                            porQuitar = nil
                            modelo.aplicar(Reglas.quitarDocumento(d.id))
                        } else {
                            porQuitar = d.id
                        }
                    }
                })
                NxInsetDivider()
            }
            NxTextButton("Subir documentos") { modelo.ir(.documentos) }
                .frame(maxWidth: .infinity)
        }
        .disabled(modelo.guardando)
    }
}

// MARK: - Ligar actividades

/// Las que se crearon sueltas y son de esta obra: se marcan y quedan en el proyecto. Solo se ligan, no cambian de estatus.
private struct LigarActividadesDelProyectoView: View {
    typealias Reglas = EdicionProyectoReglas

    @ObservedObject var modelo: EdicionProyectoModelo

    @State private var actividades: [ProyectoActividad]?
    @State private var fallo: String?
    @State private var elegidas: Set<Int> = []

    var body: some View {
        NxSheet(
            title: "Ligar actividades",
            cancelLabel: "Volver",
            actionLabel: elegidas.isEmpty ? "Ligar" : "Ligar \(elegidas.count)",
            actionEnabled: !elegidas.isEmpty && !modelo.guardando,
            actionLoading: modelo.guardando,
            size: .completa,
            dismissDisabled: modelo.guardando,
            onCancel: { modelo.ir(.lista) },
            onAction: { modelo.aplicar(Reglas.ligar(elegidas)) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                contenido
                ErrorEnHoja(texto: modelo.error)
            }
        }
        // Si alguien más ligó una, al chocar se vuelve a leer la lista.
        .task(id: modelo.error) { await cargar() }
    }

    @ViewBuilder
    private var contenido: some View {
        if let fallo {
            NxErrorBlock(message: fallo) { Task { await cargar() } }
        } else if let actividades {
            if actividades.isEmpty {
                nota("No hay actividades de este cliente sin proyecto dentro de las fechas del proyecto.")
            } else {
                nota("Solo se ligan: no cambian de estatus ni se avisa a nadie.")
                NxFormGroup {
                    ForEach(actividades) { a in
                        fila(a)
                        if a.id != actividades.last?.id { NxInsetDivider() }
                    }
                }
            }
        } else {
            nota("Buscando actividades…")
        }
    }

    private func nota(_ texto: String) -> some View {
        Text(texto).font(NxType.bodySmall).foregroundStyle(NxColors.muted).fixedSize(horizontal: false, vertical: true)
    }

    private func fila(_ a: ProyectoActividad) -> some View {
        let marcada = elegidas.contains(a.id)
        let titulo = a.titulo ?? ""
        return NxFila(
            titulo: titulo.isEmpty ? (a.anNumber ?? "Actividad \(a.id)") : titulo,
            subtitulo: ProyectoDetalleRules.unir(a.anNumber, ProyectosRules.fechaLegible(ProyectoCronologiaDia.diaDe(a))),
            onClick: {
                guard !modelo.guardando else { return }
                if marcada { elegidas.remove(a.id) } else { elegidas.insert(a.id) }
            },
            trailing: {
                Image(systemName: marcada ? "checkmark.circle.fill" : "circle")
                    .font(.system(size: 22))
                    .foregroundStyle(marcada ? NxColors.brand : NxColors.muted)
                    .accessibilityHidden(true)
            }
        )
        .accessibilityAddTraits(marcada ? .isSelected : [])
    }

    private func cargar() async {
        fallo = nil
        do {
            let lista = try await EdicionProyectoRepository.shared.actividadesSinProyecto(modelo.id)
            actividades = lista
            elegidas = elegidas.intersection(lista.map(\.id))
        } catch {
            if Task.isCancelled { return }
            if actividades == nil { fallo = error.toUserMessage(fallback: "No se pudieron cargar las actividades sin proyecto") }
        }
    }
}

// MARK: - Un renglón

private struct RenglonDelPlanView: View {
    typealias Reglas = EdicionProyectoReglas

    @ObservedObject var modelo: EdicionProyectoModelo
    let antes: Reglas.Forma

    @State private var f: Reglas.Forma
    @State private var ocupacion: OcupacionDePersona?
    @State private var sale: [Int] = []
    @State private var confirmaQuitar = false

    init(modelo: EdicionProyectoModelo, antes: Reglas.Forma) {
        self.modelo = modelo
        self.antes = antes
        _f = State(initialValue: antes)
    }

    private var s: Reglas.Seccion { antes.seccion }
    private var esNuevo: Bool { antes.id == nil }
    private var lleva: Bool { Reglas.esResponsable(modelo.p.responsable?.id, antes) }

    var body: some View {
        let falta = Reglas.falta(f)
        NxSheet(
            title: esNuevo ? s.nueva : s.editar,
            cancelLabel: "Volver",
            actionLabel: esNuevo ? "Agregar" : "Guardar",
            actionEnabled: falta == nil && !modelo.guardando,
            actionLoading: modelo.guardando,
            disabledReason: falta,
            size: .completa,
            dismissDisabled: modelo.guardando,
            onCancel: { modelo.ir(.lista) },
            onAction: { modelo.aplicar(esNuevo ? Reglas.agregar(f, moverDe: sale) : Reglas.cambiar(antes, f)) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if s == .equipo { camposDeEquipo } else { camposDelPlan }
                ErrorEnHoja(texto: modelo.error)
                if !esNuevo, !lleva { quitar }
            }
        }
        .task(id: f.persona) { await verOcupacion() }
    }

    @ViewBuilder
    private var quitar: some View {
        NxTextButton(confirmaQuitar ? "Sí, \(s.quitar.prefix(1).lowercased() + s.quitar.dropFirst())" : s.quitar, tint: NxColors.dangerText) {
            if confirmaQuitar { modelo.aplicar(Reglas.quitar(antes)) } else { confirmaQuitar = true }
        }
        .frame(maxWidth: .infinity)
        .disabled(modelo.guardando)
        if confirmaQuitar { NotaDeVentas(texto: "No se puede deshacer.") }
    }

    @ViewBuilder
    private var camposDelPlan: some View {
        if s == .alcance {
            OpcionesEnChips(opciones: Reglas.tiposAlcance, elegida: f.opcion) { f.opcion = $0 }
            NotaDeVentas(texto: Reglas.ayudaDeAlcance(f.opcion))
        }
        CampoDelineado(
            etiqueta: s == .etapas ? "Nombre de la etapa" : (s == .requerimientos ? "Qué se necesita" : "Qué es"),
            texto: $f.titulo, maxLargo: s == .etapas ? 200 : 240
        )
        if s != .etapas {
            CampoDelineado(etiqueta: "Detalle (opcional)", texto: $f.detalle, multilinea: true, minLineas: 2, maxLargo: 4000)
        }
        if s != .alcance {
            NxFechaCampo(label: s == .etapas ? "Fecha planeada" : "Para cuándo", value: $f.dia)
            NxAvisoDeApoyo(modelo.personasNoCargaron ? [ListaDeApoyoRules.personas] : []) { Task { await modelo.cargarPersonas() } }
            ElegirPersonaDelProyecto(etiqueta: "Responsable", personas: modelo.personas, elegida: $f.persona)
        }
        if !esNuevo, s != .alcance {
            Rotulo(texto: "¿Cómo va?")
            OpcionesEnChips(opciones: Reglas.opciones(s), elegida: f.opcion) {
                f = Reglas.conEstado(f, $0, hoy: ProyectoDetalleRules.hoyISO())
            }
            if s == .etapas { NxFechaCampo(label: "Se cumplió el", value: $f.diaReal) }
        }
    }

    @ViewBuilder
    private var camposDeEquipo: some View {
        if esNuevo {
            let yaEstan = Set((modelo.p.members ?? []).compactMap { $0.userId ?? $0.user?.id })
            NxAvisoDeApoyo(modelo.personasNoCargaron ? [ListaDeApoyoRules.personas] : []) { Task { await modelo.cargarPersonas() } }
            ElegirPersonaDelProyecto(etiqueta: "Persona", personas: modelo.personas.filter { !yaEstan.contains($0.id) }, elegida: $f.persona)
        } else {
            Text(f.titulo).font(NxType.titleSmall).foregroundStyle(NxColors.fg)
        }
        if lleva {
            NotaDeVentas(texto: "Lleva el proyecto. Para cambiarlo, abre los datos del proyecto y elige a otra persona.")
        } else {
            Rotulo(texto: "Papel")
            OpcionesEnChips(opciones: Reglas.papeles, elegida: f.opcion) { f.opcion = $0 }
        }
        CampoDelineado(etiqueta: "Qué hará en el proyecto", texto: $f.detalle, multilinea: true, minLineas: 2, maxLargo: 300)
        let movibles = Reglas.movibles(ocupacion).map(\.proyectoId)
        let nombre = modelo.personas.first { $0.id == f.persona }?.nombre ?? "La persona"
        ForEach(ocupacion?.proyectos ?? [], id: \.proyectoId) { o in
            NotaDeVentas(texto: Reglas.fraseDeOtroProyecto(nombre, o))
            if movibles.contains(o.proyectoId) {
                OpcionesEnChips(
                    opciones: [(valor: true, texto: "Sale de ese proyecto"), (valor: false, texto: "Se queda en los dos")],
                    elegida: sale.contains(o.proyectoId)
                ) { saleDeAhi in
                    sale.removeAll { $0 == o.proyectoId }
                    if saleDeAhi { sale.append(o.proyectoId) }
                }
            }
        }
    }

    /// Si la consulta falla no se estorba: la persona se puede sumar igual, solo sin el aviso.
    private func verOcupacion() async {
        guard s == .equipo, esNuevo else { return }
        ocupacion = nil
        sale = []
        guard let persona = f.persona else { return }
        let leida = try? await EdicionProyectoRepository.shared.ocupacion(modelo.id, persona: persona)
        guard !Task.isCancelled else { return }
        ocupacion = leida
        sale = Reglas.saleDe(Reglas.movibles(leida))
    }
}

// MARK: - Ficha

private struct FichaDelProyectoView: View {
    typealias Reglas = EdicionProyectoReglas

    @ObservedObject var modelo: EdicionProyectoModelo
    /// Lo cargado al abrir: si otro lo cambió, se compara contra esto y se manda solo lo que esta persona tocó.
    @State private var antes: Reglas.Ficha
    @State private var f: Reglas.Ficha

    init(modelo: EdicionProyectoModelo) {
        self.modelo = modelo
        let ficha = Reglas.ficha(modelo.p)
        _antes = State(initialValue: ficha)
        _f = State(initialValue: ficha)
    }

    /// Quien lo lleva puede no estar entre a quienes puedo asignar: se suma para que su nombre se vea.
    private var quienes: [PersonaAsignable] {
        guard let r = modelo.p.responsable, !modelo.personas.contains(where: { $0.id == r.id }) else { return modelo.personas }
        return [PersonaAsignable(id: r.id, nombre: r.nombre)] + modelo.personas
    }

    var body: some View {
        let falta = Reglas.faltaEnFicha(f)
        NxSheet(
            title: "Datos del proyecto",
            cancelLabel: "Volver",
            actionLabel: "Guardar",
            actionEnabled: falta == nil && !modelo.guardando,
            actionLoading: modelo.guardando,
            disabledReason: falta,
            size: .completa,
            dismissDisabled: modelo.guardando,
            onCancel: { modelo.ir(.lista) },
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                CampoDelineado(etiqueta: "Nombre del proyecto", texto: $f.titulo, maxLargo: 220)
                CampoDelineado(etiqueta: "Objetivo", texto: $f.objetivo, multilinea: true, minLineas: 2, maxLargo: 4000)
                CampoDelineado(etiqueta: "El alcance en una frase", texto: $f.alcance, multilinea: true, minLineas: 2, maxLargo: 4000)
                CampoDelineado(etiqueta: "Descripción", texto: $f.descripcion, multilinea: true, minLineas: 2, maxLargo: 4000)
                NxFechaCampo(label: "Empieza", value: $f.inicio)
                NxFechaCampo(label: "Termina", value: $f.fin)
                NxAvisoDeApoyo(modelo.personasNoCargaron ? [ListaDeApoyoRules.personas] : []) { Task { await modelo.cargarPersonas() } }
                ElegirPersonaDelProyecto(etiqueta: "Quién lo lleva", personas: quienes, elegida: $f.responsable, permitirNadie: false)
                if f.responsable != antes.responsable {
                    NotaDeVentas(texto: "Quien lo llevaba se queda en el equipo como coordinador.")
                }
                ErrorEnHoja(texto: modelo.error)
            }
        }
    }

    private func guardar() {
        guard let cuerpo = Reglas.cambiarFicha(antes, f, version: modelo.p.updatedAt) else { return modelo.ir(.lista) }
        let id = modelo.id
        let anterior = modelo.p.responsable?.id
        modelo.correr { try await EdicionProyectoRepository.shared.guardarFicha(id, cuerpo, anterior: anterior) }
    }
}

// MARK: - Documentos

private struct SubirDocumentosView: View {
    typealias Reglas = EdicionProyectoReglas

    @ObservedObject var modelo: EdicionProyectoModelo
    @State private var tipo = "PLANO"
    @State private var nombre = ""
    @State private var archivos: [(id: UUID, archivo: ActivityAdjuntoArchivo)] = []
    @State private var avisos: [String] = []
    @State private var leyendo = false
    @State private var eligiendo = false
    @State private var fotos: [PhotosPickerItem] = []

    private var caben: Int { max(0, Reglas.maxArchivos - archivos.count) }

    var body: some View {
        NxSheet(
            title: "Subir documentos",
            cancelLabel: "Volver",
            actionLabel: "Subir",
            actionEnabled: !archivos.isEmpty && !modelo.guardando && !leyendo,
            actionLoading: modelo.guardando,
            disabledReason: archivos.isEmpty ? "Elige al menos un archivo." : nil,
            size: .completa,
            dismissDisabled: modelo.guardando,
            onCancel: { modelo.ir(.lista) },
            onAction: subir
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                Rotulo(texto: "¿Qué es?")
                OpcionesEnChips(opciones: Reglas.tiposDocumento, elegida: tipo) { tipo = $0 }
                if !archivos.isEmpty { elegidos }
                if archivos.count == 1 { CampoDelineado(etiqueta: "Nombre (opcional)", texto: $nombre, maxLargo: 220) }
                if caben > 0 {
                    NxSecondaryButton("Elegir archivos", systemImage: "folder", loading: leyendo, fullWidth: true) { eligiendo = true }
                    PhotosPicker(selection: $fotos, maxSelectionCount: caben, matching: .images) {
                        Label("Elegir de fotos", systemImage: "photo.on.rectangle").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(NxTextButtonStyle())
                    .disabled(leyendo)
                    NotaDeVentas(texto: "PDF, Office, planos o fotos. Hasta 10 archivos de 25 MB.")
                }
                ForEach(avisos, id: \.self) { ErrorEnHoja(texto: $0) }
                ErrorEnHoja(texto: modelo.error)
            }
        }
        .fileImporter(isPresented: $eligiendo, allowedContentTypes: [.item], allowsMultipleSelection: true) { resultado in
            switch resultado {
            case .success(let urls): Task { await leer(urls) }
            case .failure: avisos = ["No se pudo abrir el archivo."]
            }
        }
        .onChange(of: fotos) { _, elegidas in
            guard !elegidas.isEmpty else { return }
            fotos = []
            Task { await leer(elegidas) }
        }
    }

    private var elegidos: some View {
        NxFormGroup {
            ForEach(Array(archivos.enumerated()), id: \.element.id) { i, a in
                if i > 0 { NxInsetDivider() }
                NxFila(titulo: a.archivo.nombre, subtitulo: ActivityAdjuntosRules.tamano(a.archivo.data.count), trailing: {
                    NxTextButton("Quitar") { archivos.removeAll { $0.id == a.id } }
                })
            }
        }
    }

    private func leer(_ urls: [URL]) async {
        guard !leyendo else { return }
        leyendo = true
        avisos = urls.count > caben ? ["Sube como máximo 10 archivos a la vez."] : []
        for url in urls.prefix(caben) {
            do {
                let archivo = try await ActivityAdjuntosRepository.shared.leer(url, rechazo: Reglas.rechazoDeDocumento)
                archivos.append((id: UUID(), archivo: archivo))
            } catch {
                avisos.append(error.toUserMessage(fallback: "No se pudo leer «\(url.lastPathComponent)»."))
            }
        }
        leyendo = false
    }

    /// Una foto de la galería se manda como JPEG (un HEIC no se ve en todas partes).
    private func leer(_ elegidas: [PhotosPickerItem]) async {
        guard !leyendo else { return }
        leyendo = true
        avisos = []
        let ahora = Date()
        for (i, item) in elegidas.enumerated() {
            guard let bytes = try? await item.loadTransferable(type: Data.self),
                  let jpeg = UIImage(data: bytes)?.jpegData(compressionQuality: 0.85) else {
                avisos.append("No se pudo leer una de las fotos.")
                continue
            }
            let nombre = ActivityAdjuntosRules.nombreDeFoto(ahora, indice: i, total: elegidas.count)
            archivos.append((id: UUID(), archivo: ActivityAdjuntoArchivo(nombre: nombre, mimeType: "image/jpeg", data: jpeg)))
        }
        leyendo = false
    }

    private func subir() {
        let id = modelo.id
        let listos = archivos.map(\.archivo)
        let tipo = tipo
        let nombre = nombre
        modelo.correr { try await EdicionProyectoRepository.shared.subirDocumentos(id, listos, tipo: tipo, nombre: nombre) }
    }
}
