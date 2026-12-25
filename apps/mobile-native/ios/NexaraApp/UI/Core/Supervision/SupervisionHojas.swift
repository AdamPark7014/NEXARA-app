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

/// Una actividad del plan: quién, qué, de qué es y a qué hora. Elegir es otro paso de la MISMA hoja.
struct RenglonDePlanView: View {
    @ObservedObject var modelo: SupervisionModelo
    let nuevo: Bool
    let destino: DestinoRenglon

    private enum Paso { case datos, persona, liga }

    @State private var r: PlanRenglon
    @State private var que: QueEs?
    @State private var paso = Paso.datos
    @State private var busca = ""

    init(modelo: SupervisionModelo, inicial: PlanRenglon, nuevo: Bool, destino: DestinoRenglon) {
        self.modelo = modelo
        self.nuevo = nuevo
        self.destino = destino
        let porNombre: QueEs? = !(inicial.proyectoNombre ?? "").isEmpty ? .proyecto : !(inicial.clienteNombre ?? "").isEmpty ? .servicio : nil
        _r = State(initialValue: inicial)
        _que = State(initialValue: SupervisionReglas.deQueEs(inicial) ?? porNombre)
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
        let falta = SupervisionReglas.falta(en: r) ?? SupervisionReglas.horaMal(r)
        return NxSheet(
            title: nuevo ? "Agregar al plan" : "Corregir",
            actionLabel: nuevo ? "Agregar" : "Guardar",
            actionEnabled: falta == nil && !modelo.enviando,
            actionLoading: modelo.enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: modelo.enviando,
            onCancel: { modelo.cerrar() },
            onAction: { modelo.guardar(r, en: destino) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: modelo.errorEnvio)
                quien
                CampoDelineado(etiqueta: "¿Qué va a hacer?", texto: texto(\.actividad), multilinea: true, minLineas: 2, maxLargo: 500)
                deQue
                horas
                OpcionesEnChips(opciones: SupervisionReglas.prioridades, elegida: r.prioridad ?? "media") { r.prioridad = $0 }
                CampoDelineado(etiqueta: "Cómo o hasta dónde (opcional)", texto: texto(\.como), multilinea: true, maxLargo: 800)
                CampoDelineado(etiqueta: "Para qué (opcional)", texto: texto(\.porque), multilinea: true, maxLargo: 800)
                if !nuevo {
                    NxTextButton("Quitar del plan", tint: NxColors.dangerText) { modelo.quitar(r.id, de: destino) }
                        .disabled(modelo.enviando)
                        .frame(maxWidth: .infinity)
                }
            }
        }
    }

    private var quien: some View {
        let todos = (modelo.equipo?.equipo ?? []) + (modelo.equipo?.otros ?? [])
        let persona = todos.first { $0.id == r.personaId }
        let escrito = r.personaNombre ?? ""
        let sinElegir = r.personaId == nil
        return NxFormGroup(footer: SupervisionReglas.yaTiene(r.personaId, modelo.equipo)) {
            NxFila(
                titulo: sinElegir || escrito.isEmpty ? "¿Quién lo hace?" : escrito,
                subtitulo: sinElegir && !escrito.isEmpty ? "El texto decía «\(escrito)»." : persona?.puesto,
                chevron: true,
                onClick: { ir(a: .persona) },
                leading: { NxAvatar(nombre: escrito, url: persona?.avatarUrl, size: 40) },
                trailing: { EmptyView() }
            )
        }
    }

    @ViewBuilder
    private var deQue: some View {
        NxSegmented(
            options: QueEs.allCases.map { $0.rawValue },
            selectedIndex: que.flatMap { QueEs.allCases.firstIndex(of: $0) } ?? -1,
            onSelect: { elegir(QueEs.allCases[$0]) }
        )
        if let que {
            if que == .interno {
                Nota(texto: "No se carga a ningún proyecto ni cliente: oficina, compras, capacitación.")
            } else {
                NxFormGroup {
                    NxFila(
                        titulo: SupervisionReglas.liga(de: r) ?? (que == .proyecto ? "Elige el proyecto" : "Elige el cliente"),
                        chevron: true,
                        onClick: { ir(a: .liga) }
                    )
                }
            }
        } else {
            Nota(texto: "Di de qué es: así las horas caen donde deben.")
        }
    }

    /// Es de una sola cosa: al cambiar se suelta la otra.
    private func elegir(_ nuevoQue: QueEs) {
        que = nuevoQue
        r.interna = nuevoQue == .interno
        if nuevoQue != .proyecto {
            r.proyectoId = nil
            r.proyectoNombre = nil
        }
        if nuevoQue != .servicio {
            r.clienteId = nil
            r.clienteNombre = nil
        }
    }

    @ViewBuilder
    private var horas: some View {
        if SupervisionReglas.hora(de: r.horarioEstimado) == nil {
            NxSecondaryButton("Poner hora", fullWidth: true) {
                r.horarioEstimado = "10:00"
                r.horarioFin = nil
            }
        } else {
            HStack(spacing: NxSpacing.s) {
                NxHoraCampo(label: "Desde", value: texto(\.horarioEstimado), fondoEtiqueta: NxColors.elevada)
                if !(r.horarioFin ?? "").isEmpty {
                    NxHoraCampo(label: "Hasta", value: texto(\.horarioFin), fondoEtiqueta: NxColors.elevada)
                }
            }
            if let mal = SupervisionReglas.horaMal(r) { ErrorEnHoja(texto: mal) }
            HStack {
                if (r.horarioFin ?? "").isEmpty { NxTextButton("Poner hora de fin") { r.horarioFin = "18:00" } }
                Spacer()
                NxTextButton("Quitar la hora") {
                    r.horarioEstimado = nil
                    r.horarioFin = nil
                }
            }
        }
    }

    private var buscado: String { busca.trimmingCharacters(in: .whitespacesAndNewlines) }

    private func coincide(_ texto: String?) -> Bool { buscado.isEmpty || (texto ?? "").localizedStandardContains(buscado) }

    /// Mientras no se lee la gente y los proyectos, se espera o se reintenta aquí mismo.
    @ViewBuilder
    private var sinEquipo: some View {
        if let error = modelo.errorEquipo {
            NxErrorBlock(message: error, onRetry: { Task { await modelo.cargarEquipo() } })
        } else {
            NxSkeletonList(itemCount: 5, itemHeight: 56)
        }
    }

    private var elegirPersona: some View {
        NxSheet(title: "¿Quién lo hace?", cancelLabel: "Volver", size: .alta, onCancel: { ir(a: .datos) }) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let equipo = modelo.equipo {
                    let suyos = (equipo.equipo ?? []).filter { coincide($0.nombre) }
                    let otros = (equipo.otros ?? []).filter { coincide($0.nombre) }
                    NxSearchField(text: $busca, placeholder: "Buscar por nombre")
                    if suyos.isEmpty && otros.isEmpty {
                        Nota(texto: buscado.isEmpty ? "No tienes a quién asignarle." : "Nadie se llama así.")
                    }
                    grupo("Tu gente", suyos)
                    grupo("De otras áreas", otros)
                } else {
                    sinEquipo
                }
            }
        }
    }

    @ViewBuilder
    private func grupo(_ titulo: String, _ gente: [PersonaSupervision]) -> some View {
        if !gente.isEmpty {
            NxFormGroup(header: titulo) {
                ForEach(Array(gente.enumerated()), id: \.element.id) { i, p in
                    if i > 0 { NxInsetDivider() }
                    NxFila(
                        titulo: p.nombre ?? "",
                        subtitulo: SupervisionReglas.yaTiene(p.id, modelo.equipo) ?? p.puesto,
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

    /// Cuántas opciones se pintan sin buscar: la lista completa puede ser de cientos.
    private static let aLaVista = 40

    private var elegirLiga: some View {
        let esCliente = que == .servicio
        return NxSheet(
            title: esCliente ? "¿De qué cliente?" : "¿De qué proyecto?", cancelLabel: "Volver", size: .alta, onCancel: { ir(a: .datos) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let equipo = modelo.equipo {
                    NxSearchField(text: $busca, placeholder: esCliente ? "Buscar cliente" : "Buscar proyecto o cliente")
                    listaDeLigas(
                        esCliente
                            ? (equipo.clientes ?? []).map { ProyectoDePlan(id: $0.id, nombre: $0.nombre, cliente: nil) }
                            : (equipo.proyectos ?? []),
                        vacio: esCliente ? "No hay clientes de Servicios activos." : "No hay proyectos abiertos."
                    )
                } else {
                    sinEquipo
                }
            }
        }
    }

    @ViewBuilder
    private func listaDeLigas(_ todas: [ProyectoDePlan], vacio: String) -> some View {
        let hallados = todas.filter { coincide($0.nombre) || (!buscado.isEmpty && coincide($0.cliente)) }
        if hallados.isEmpty {
            Nota(texto: todas.isEmpty ? vacio : "Nada con ese nombre.")
        } else {
            NxFormGroup(footer: hallados.count > Self.aLaVista ? "Hay más. Escribe parte del nombre para encontrarlos." : nil) {
                ForEach(Array(hallados.prefix(Self.aLaVista).enumerated()), id: \.element.id) { i, l in
                    if i > 0 { NxInsetDivider() }
                    NxFila(titulo: l.nombre ?? "", subtitulo: l.cliente, onClick: { ligar(l) })
                }
            }
        }
    }

    private func ligar(_ l: ProyectoDePlan) {
        if que == .servicio {
            r.clienteId = l.id
            r.clienteNombre = l.nombre
        } else {
            r.proyectoId = l.id
            r.proyectoNombre = l.nombre
        }
        ir(a: .datos)
    }
}

/// Un plan que llegó por WhatsApp, o dictado con el micrófono del teclado: se parte en renglones y se revisan.
struct PegarPlanView: View {
    @ObservedObject var modelo: SupervisionModelo
    let destino: DestinoRenglon
    @State private var texto = ""

    private var autores: [(id: Int, nombre: String)] {
        guard destino == .ajeno, let datos = modelo.planes else { return [] }
        return SupervisionReglas.autores(datos, yo: modelo.yo)
    }

    private var falta: String? {
        if destino == .ajeno && modelo.autor == nil { return "Di de quién es el plan" }
        return texto.trimmingCharacters(in: .whitespacesAndNewlines).count < 3 ? "Pega o dicta el plan" : nil
    }

    var body: some View {
        NxSheet(
            title: destino == .ajeno ? "Anotar un plan" : "Pegar o dictar",
            actionLabel: "Separar",
            actionEnabled: falta == nil && !modelo.enviando,
            actionLoading: modelo.enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: modelo.enviando,
            onCancel: { modelo.cerrar() },
            onAction: { modelo.separar(texto, en: destino) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: modelo.errorEnvio)
                if destino == .ajeno {
                    ElegirEnMenu(
                        etiqueta: "De quién es el plan", valor: autores.first { $0.id == modelo.autor }?.nombre, vacio: "Elige de quién"
                    ) {
                        ForEach(autores, id: \.id) { a in Button(a.nombre) { modelo.autor = a.id } }
                    }
                }
                CampoDelineado(
                    etiqueta: "Texto del plan", texto: $texto, multilinea: true, minLineas: 6,
                    habilitado: !modelo.enviando, maxLargo: SupervisionReglas.maxTexto
                )
                Nota(texto: "Dilo como lo dirías por WhatsApp. La IA lo parte en actividades con persona, proyecto y horario, y las revisas antes de mandarlas.")
                if destino == .ajeno && modelo.autor != nil {
                    NxTextButton("Mejor escribo una por una") { modelo.abrir(.editar(modelo.nuevoRenglon(), nuevo: true, destino)) }
                        .disabled(modelo.enviando)
                }
            }
        }
    }
}

/// Un renglón de un plan: lo que hay que saber de él, decidir si la persona se mueve, programarlo o corregirlo.
struct FichaDeRenglonView: View {
    @ObservedObject var modelo: SupervisionModelo
    let planId: Int
    let renglon: PlanRenglon
    let acceso: AccesoAlPlan?
    let autor: String?

    private var datos: [(que: String, valor: String)] {
        let avisos = SupervisionReglas.avisos(renglon, dia: modelo.diaPlan ?? "").map { (que: "Ojo", valor: $0) }
        let lo = [
            (que: "Lo planeó", valor: autor ?? ""), (que: "Cómo", valor: renglon.como ?? ""), (que: "Para qué", valor: renglon.porque ?? ""),
            (que: "Ese día está en", valor: renglon.choque?.titulo ?? ""),
        ].filter { !$0.valor.isEmpty }
        return avisos + lo
    }

    var body: some View {
        let programa = acceso?.programar == true
        NxSheet(
            title: "Actividad del plan",
            cancelLabel: "Cerrar",
            actionLabel: programa ? "Programar" : nil,
            actionEnabled: renglon.personaId != nil && !modelo.enviando,
            actionLoading: modelo.enviando,
            disabledReason: programa && renglon.personaId == nil ? "Falta elegir a la persona" : nil,
            size: .alta,
            dismissDisabled: modelo.enviando,
            onCancel: { modelo.cerrar() },
            onAction: programa ? { modelo.programar(planId: planId, renglon) } : nil
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: modelo.errorEnvio)
                NxFormGroup {
                    NxFila(titulo: renglon.actividad ?? "", subtitulo: SupervisionReglas.detalle(renglon))
                    ForEach(Array(datos.enumerated()), id: \.offset) { _, d in
                        NxInsetDivider()
                        NxFila(titulo: d.que, subtitulo: d.valor)
                    }
                }
                decidir
                if acceso?.editar == true { corregir }
            }
        }
    }

    @ViewBuilder
    private var decidir: some View {
        let si = SupervisionReglas.puedeDecirSi(renglon)
        let no = SupervisionReglas.puedeDecirNo(renglon)
        if si || no {
            HStack(spacing: NxSpacing.s) {
                if si {
                    NxSecondaryButton("Sí se mueve", enabled: !modelo.enviando, fullWidth: true) { modelo.decidir(planId: planId, renglon, si: true) }
                }
                if no {
                    NxSecondaryButton("No se mueve", enabled: !modelo.enviando, fullWidth: true) { modelo.decidir(planId: planId, renglon, si: false) }
                }
            }
        }
    }

    @ViewBuilder
    private var corregir: some View {
        NxSecondaryButton("Corregir", enabled: !modelo.enviando, fullWidth: true) {
            modelo.abrir(.editar(SupervisionReglas.borrador(de: renglon, revisado: true), nuevo: false, .plan(planId)))
        }
        NxTextButton("Quitar del plan", tint: NxColors.dangerText) { modelo.quitar(renglon.id, de: .plan(planId)) }
            .disabled(modelo.enviando)
            .frame(maxWidth: .infinity)
    }
}

/// Lo que no se pudo programar, completo: en un aviso que se va solo no se alcanza a leer.
struct FallasDelPlanView: View {
    @ObservedObject var modelo: SupervisionModelo
    let texto: String

    var body: some View {
        NxSheet(title: "Falta resolver", cancelLabel: "Entendido", onCancel: { modelo.cerrar() }) {
            Text(texto).font(NxType.bodyMedium).foregroundStyle(NxColors.fg2).fixedSize(horizontal: false, vertical: true)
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
        let nota = SupervisionReglas.nota(persona)
        NxSheet(title: persona.nombre ?? "", cancelLabel: "Cerrar", size: .alta, onCancel: { modelo.cerrar() }) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                Nota(texto: nota.isEmpty ? "Llegó a tiempo" : nota)
                if suyas.isEmpty {
                    Nota(texto: "Sin actividades ese día.")
                } else {
                    NxFormGroup {
                        ForEach(Array(suyas.enumerated()), id: \.element.id) { i, a in
                            if i > 0 { NxInsetDivider() }
                            fila(a)
                        }
                    }
                }
            }
        }
    }

    private func fila(_ a: ActividadDelCierre) -> some View {
        let marca = SupervisionReglas.bucket(a.bucket)
        return NxFila(
            titulo: a.titulo ?? "",
            subtitulo: a.fuera == true ? "Fuera de plan" : (marca == nil ? a.estatus : nil),
            chevron: true,
            onClick: { onAbrir(a.id) },
            trailing: { if let marca { NxStatusChip(text: marca.texto, tone: marca.tono) } }
        )
    }
}

struct EntregarCierreView: View {
    @ObservedObject var modelo: SupervisionModelo
    /// El comentario ya entregado, si se está corrigiendo.
    let anterior: String?
    @State private var comentario: String

    init(modelo: SupervisionModelo, anterior: String?) {
        self.modelo = modelo
        self.anterior = anterior
        _comentario = State(initialValue: anterior ?? "")
    }

    var body: some View {
        NxSheet(
            title: anterior == nil ? "Entregar a dirección" : "Corregir el cierre",
            actionLabel: "Entregar",
            actionEnabled: !modelo.enviando,
            actionLoading: modelo.enviando,
            dismissDisabled: modelo.enviando,
            onCancel: { modelo.cerrar() },
            onAction: { modelo.entregarCierre(comentario, corrige: anterior != nil) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                CampoDelineado(
                    etiqueta: "Comentario para dirección (opcional)", texto: $comentario, multilinea: true, minLineas: 4,
                    habilitado: !modelo.enviando, maxLargo: 2000
                )
                Nota(texto: "Qué no salió y por qué, y qué pasa a mañana. Dirección recibe el aviso con las cifras del día.")
                ErrorEnHoja(texto: modelo.errorEnvio)
            }
        }
    }
}
