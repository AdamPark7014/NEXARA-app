import SwiftUI

// Las hojas de Supervisión: una actividad del plan, varias de una vez, el renglón recibido, devolver, la persona del cierre y
// entregar. El error de un envío sale dentro de la hoja abierta, que no se cierra ni pierde lo escrito.

private struct Nota: View {
    let texto: String

    var body: some View {
        Text(texto)
            .font(NxType.bodySmall)
            .foregroundStyle(NxColors.muted)
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// Una actividad del plan: quién, qué, a qué hora y de qué proyecto o cliente. Elegir es otro paso de la MISMA hoja.
struct RenglonDePlanView: View {
    @ObservedObject var modelo: SupervisionModelo
    let nuevo: Bool

    private enum Paso { case datos, persona, liga }

    @State private var r: PlanRenglon
    @State private var paso = Paso.datos
    @State private var busca = ""

    init(modelo: SupervisionModelo, inicial: PlanRenglon, nuevo: Bool) {
        self.modelo = modelo
        self.nuevo = nuevo
        _r = State(initialValue: inicial)
    }

    private func texto(_ campo: WritableKeyPath<PlanRenglon, String?>) -> Binding<String> {
        Binding(get: { r[keyPath: campo] ?? "" }, set: { r[keyPath: campo] = $0 })
    }

    var body: some View {
        switch paso {
        case .datos: datos
        case .persona: elegirPersona
        case .liga: elegirLiga
        }
    }

    private func ir(a nuevoPaso: Paso) {
        busca = ""
        paso = nuevoPaso
    }

    private var datos: some View {
        let falta = SupervisionReglas.falta(en: r)
        let persona = modelo.equipo.first { $0.id == r.personaId }
        return NxSheet(
            title: nuevo ? "Agregar al plan" : "Cambiar",
            actionLabel: "Listo",
            actionEnabled: falta == nil,
            disabledReason: falta,
            size: .alta,
            onCancel: { modelo.cerrar() },
            onAction: {
                modelo.guardarRenglon(r)
                modelo.cerrar()
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxFormGroup {
                    NxFila(
                        titulo: r.personaNombre ?? "¿Quién lo hace?",
                        subtitulo: persona?.puesto,
                        chevron: true,
                        onClick: { ir(a: .persona) },
                        leading: { NxAvatar(nombre: r.personaNombre ?? "", url: persona?.avatarUrl, size: 40) },
                        trailing: { EmptyView() }
                    )
                }
                CampoDelineado(etiqueta: "¿Qué va a hacer?", texto: texto(\.actividad), multilinea: true, minLineas: 2, maxLargo: 500)
                NxFormGroup {
                    NxFila(
                        titulo: SupervisionReglas.liga(de: r) ?? "Proyecto o cliente (opcional)",
                        chevron: true,
                        onClick: { ir(a: .liga) }
                    )
                }
                if (r.horarioEstimado ?? "").isEmpty {
                    NxSecondaryButton("Poner hora", fullWidth: true) { r.horarioEstimado = "10:00" }
                } else {
                    NxFormGroup { FilaDeHora(titulo: "Hora", hora: texto(\.horarioEstimado)) }
                    NxTextButton("Quitar la hora") { r.horarioEstimado = nil }
                }
                OpcionesEnChips(opciones: SupervisionReglas.prioridades, elegida: r.prioridad ?? "media") { r.prioridad = $0 }
                CampoDelineado(etiqueta: "Cómo o hasta dónde (opcional)", texto: texto(\.como), multilinea: true, maxLargo: 800)
                CampoDelineado(etiqueta: "Para qué (opcional)", texto: texto(\.porque), multilinea: true, maxLargo: 800)
                if !nuevo {
                    NxTextButton("Quitar del plan", tint: NxColors.dangerText) {
                        modelo.quitarRenglon(r.id)
                        modelo.cerrar()
                    }
                    .frame(maxWidth: .infinity)
                }
            }
        }
    }

    private var buscado: String { busca.trimmingCharacters(in: .whitespacesAndNewlines) }

    private var elegirPersona: some View {
        let visibles = buscado.isEmpty ? modelo.equipo : modelo.equipo.filter { ($0.nombre ?? "").localizedStandardContains(buscado) }
        return NxSheet(title: "¿Quién lo hace?", cancelLabel: "Volver", size: .alta, onCancel: { ir(a: .datos) }) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if modelo.equipo.count > 8 { NxSearchField(text: $busca, placeholder: "Buscar por nombre") }
                if visibles.isEmpty {
                    Nota(texto: buscado.isEmpty
                        ? "No se pudo leer a tu equipo. Vuelve y jala la pantalla hacia abajo para reintentar."
                        : "Nadie se llama así.")
                } else {
                    NxFormGroup {
                        ForEach(Array(visibles.enumerated()), id: \.element.id) { i, p in
                            if i > 0 { NxInsetDivider() }
                            NxFila(
                                titulo: p.nombre ?? "",
                                subtitulo: p.puesto,
                                onClick: {
                                    r.personaId = p.id
                                    r.personaNombre = p.nombre
                                    ir(a: .datos)
                                },
                                leading: { NxAvatar(nombre: p.nombre ?? "", url: p.avatarUrl, size: 40) },
                                trailing: {
                                    if p.id == r.personaId { Image(systemName: "checkmark").foregroundStyle(NxColors.brand) }
                                }
                            )
                        }
                    }
                }
            }
        }
    }

    /// Cuántas opciones se pintan sin buscar: la lista completa puede ser de cientos.
    private static let aLaVista = 40

    private var elegirLiga: some View {
        NxSheet(title: "¿De qué proyecto o cliente?", cancelLabel: "Volver", size: .alta, onCancel: { ir(a: .datos) }) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxSearchField(text: $busca, placeholder: "Buscar proyecto o cliente")
                if let todas = modelo.ligas {
                    listaDeLigas(todas)
                } else if let error = modelo.errorLigas {
                    NxErrorBlock(message: error, onRetry: { Task { await modelo.cargarLigas() } })
                } else {
                    NxSkeletonList(itemCount: 5, itemHeight: 56)
                }
            }
        }
        .task { await modelo.cargarLigas() }
    }

    @ViewBuilder
    private func listaDeLigas(_ todas: [LigaDePlan]) -> some View {
        let hallados = buscado.isEmpty
            ? todas
            : todas.filter { $0.nombre.localizedStandardContains(buscado) || $0.detalle.localizedStandardContains(buscado) }
        if buscado.isEmpty {
            NxFormGroup { NxFila(titulo: "Ninguno, es trabajo interno", onClick: { ligar(nil) }) }
        }
        if hallados.isEmpty {
            if !buscado.isEmpty { Nota(texto: "Nada con ese nombre.") }
        } else {
            NxFormGroup(footer: hallados.count > Self.aLaVista ? "Hay más. Escribe parte del nombre para encontrarlos." : nil) {
                ForEach(Array(hallados.prefix(Self.aLaVista).enumerated()), id: \.element.id) { i, l in
                    if i > 0 { NxInsetDivider() }
                    NxFila(titulo: l.nombre, subtitulo: l.detalle, onClick: { ligar(l) })
                }
            }
        }
    }

    private func ligar(_ l: LigaDePlan?) {
        r.proyectoId = l?.proyectoId
        r.proyectoNombre = l?.proyectoId == nil ? nil : l?.nombre
        r.clienteId = l?.clienteId
        r.clienteNombre = l?.clienteId == nil ? nil : l?.nombre
        ir(a: .datos)
    }
}

struct PegarPlanView: View {
    @ObservedObject var modelo: SupervisionModelo
    @State private var texto = ""

    var body: some View {
        NxSheet(
            title: "Varias de una vez",
            actionLabel: "Agregar",
            actionEnabled: !texto.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
            size: .alta,
            onCancel: { modelo.cerrar() },
            onAction: {
                modelo.agregar(deTexto: texto)
                modelo.cerrar()
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                Nota(texto: "Escribe o dicta una por renglón, con el nombre primero. Por ejemplo: «Ana: instalar 4 cámaras».")
                CampoDelineado(etiqueta: "Actividades", texto: $texto, multilinea: true, minLineas: 6)
            }
        }
    }
}

/// Un renglón de un plan recibido, completo antes de programarlo.
struct FichaDeRenglonView: View {
    @ObservedObject var modelo: SupervisionModelo
    let plan: PlanDiario
    let renglon: PlanRenglon

    private var datos: [(que: String, valor: String)] {
        [
            (que: "Cómo", valor: renglon.como ?? ""), (que: "Para qué", valor: renglon.porque ?? ""),
            (que: "Cliente", valor: renglon.clienteNombre ?? ""), (que: "Proyecto", valor: renglon.proyectoNombre ?? ""),
        ].filter { !$0.valor.isEmpty }
    }

    var body: some View {
        let sePuede = plan.estado != "DEVUELTO"
        NxSheet(
            title: "Actividad del plan",
            cancelLabel: "Cerrar",
            actionLabel: sePuede ? "Programar" : nil,
            actionEnabled: renglon.personaId != nil && !modelo.enviando,
            actionLoading: modelo.enviando,
            disabledReason: sePuede && renglon.personaId == nil ? "No trae persona. Devuélvelo para que digan quién lo hace." : nil,
            size: .alta,
            dismissDisabled: modelo.enviando,
            onCancel: { modelo.cerrar() },
            onAction: sePuede ? { modelo.programar(plan, renglon) } : nil
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxFormGroup {
                    NxFila(titulo: renglon.actividad ?? "", subtitulo: SupervisionReglas.detalle(renglon))
                    ForEach(datos, id: \.que) { d in
                        NxInsetDivider()
                        NxFila(titulo: d.que, subtitulo: d.valor)
                    }
                }
                if !sePuede { Nota(texto: "Lo devolviste: se programa cuando lo corrijan y lo vuelvan a mandar.") }
                ErrorEnHoja(texto: modelo.errorEnvio)
            }
        }
    }
}

struct DevolverPlanView: View {
    @ObservedObject var modelo: SupervisionModelo
    let plan: PlanDiario
    @State private var nota = ""

    var body: some View {
        let lista = nota.trimmingCharacters(in: .whitespacesAndNewlines).count >= 3
        NxSheet(
            title: "Devolver el plan",
            actionLabel: "Devolver",
            actionEnabled: lista && !modelo.enviando,
            actionLoading: modelo.enviando,
            disabledReason: lista ? nil : "Di qué le falta",
            dismissDisabled: modelo.enviando,
            onCancel: { modelo.cerrar() },
            onAction: { modelo.devolver(plan, nota: nota) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                CampoDelineado(
                    etiqueta: "¿Qué le falta o qué cambia?", texto: $nota, multilinea: true, minLineas: 3,
                    habilitado: !modelo.enviando, maxLargo: 500
                )
                Nota(texto: "Le llega el aviso con tu nota y lo vuelve a mandar corregido.")
                ErrorEnHoja(texto: modelo.errorEnvio)
            }
        }
    }
}

struct PersonaDelCierreView: View {
    @ObservedObject var modelo: SupervisionModelo
    let persona: PersonaCierre
    let onAbrir: (Int) -> Void

    var body: some View {
        let suyas = persona.actividades ?? []
        NxSheet(title: persona.nombre ?? "", cancelLabel: "Cerrar", size: .alta, onCancel: { modelo.cerrar() }) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                Nota(texto: SupervisionReglas.asistencia(persona) ?? "Llegó a tiempo")
                if suyas.isEmpty {
                    Nota(texto: "Sin actividades ese día.")
                } else {
                    NxFormGroup {
                        ForEach(Array(suyas.enumerated()), id: \.element.id) { i, a in
                            if i > 0 { NxInsetDivider() }
                            NxFila(titulo: a.titulo ?? "", subtitulo: a.estatus, chevron: true, onClick: { onAbrir(a.id) })
                        }
                    }
                }
            }
        }
    }
}

struct EntregarCierreView: View {
    @ObservedObject var modelo: SupervisionModelo
    @State private var comentario = ""

    var body: some View {
        NxSheet(
            title: "Entregar a dirección",
            actionLabel: "Entregar",
            actionEnabled: !modelo.enviando,
            actionLoading: modelo.enviando,
            dismissDisabled: modelo.enviando,
            onCancel: { modelo.cerrar() },
            onAction: { modelo.entregarCierre(comentario) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                CampoDelineado(
                    etiqueta: "Comentario para dirección (opcional)", texto: $comentario, multilinea: true, minLineas: 4,
                    habilitado: !modelo.enviando, maxLargo: 2000
                )
                Nota(texto: "Dirección recibe el aviso con las cifras del día y el detalle por persona.")
                ErrorEnHoja(texto: modelo.errorEnvio)
            }
        }
    }
}
