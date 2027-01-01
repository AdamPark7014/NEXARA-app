import SwiftUI

/// «Nuevo proyecto»: lo indispensable en una hoja (cliente, tipo, nombre, fechas y quién lo lleva). Al crearlo se abre su ficha y ahí
/// se suman etapas, equipo y alcance con «Editar el plan». Espejo de `NuevoProyectoHoja.kt`.
struct NuevoProyectoView: View {
    typealias Reglas = NuevoProyectoReglas

    /// Cliente ya elegido en la lista, por su id de operación.
    var clienteServicioId: Int?
    let onCreado: (Int) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var b = Reglas.Borrador()
    @State private var eligiendo = false
    @State private var clientes: [Reglas.Cliente]?
    @State private var errorClientes: String?
    @State private var personas: [PersonaAsignable] = []
    @State private var personasNoCargaron = false
    @State private var cotizaciones: [CotizacionResumen] = []
    @State private var guardando = false
    @State private var error: String?

    var body: some View {
        Group {
            if eligiendo {
                ElegirClienteDeProyecto(
                    clientes: clientes,
                    error: errorClientes,
                    onReintentar: { Task { await cargarClientes() } },
                    onElegir: elegir,
                    onVolver: { eligiendo = false }
                )
            } else {
                formulario
            }
        }
        .task { await cargarClientes() }
        .task { await cargarPersonas() }
        // Quien no ve cotizaciones simplemente no la puede ligar aquí.
        .task { cotizaciones = (try? await CotizacionesRepository.shared.lista()) ?? [] }
    }

    private var formulario: some View {
        let falta = Reglas.falta(b)
        return NxSheet(
            title: "Nuevo proyecto",
            actionLabel: "Crear proyecto",
            actionEnabled: falta == nil && !guardando,
            actionLoading: guardando,
            disabledReason: falta,
            size: .completa,
            dismissDisabled: guardando,
            onCancel: { dismiss() },
            onAction: crear
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxFormGroup {
                    NxFila(
                        titulo: b.cliente?.nombre ?? "Elige el cliente",
                        subtitulo: b.cliente == nil ? "Del padrón de proyectos, o dalo de alta" : "Cliente",
                        chevron: true,
                        onClick: { eligiendo = true }
                    )
                }
                ElegirEnMenu(etiqueta: "Tipo de proyecto", valor: Reglas.tipos.first { $0.valor == b.tipo }?.texto, vacio: "Elige el tipo") {
                    ForEach(Reglas.tipos, id: \.valor) { t in Button(t.texto) { b.tipo = t.valor } }
                }
                CampoDelineado(etiqueta: "Nombre del proyecto", texto: $b.titulo, maxLargo: 220)
                if b.titulo.trimmingCharacters(in: .whitespaces).isEmpty,
                   let sugerido = Reglas.nombreSugerido(tipo: b.tipo, cliente: b.cliente?.nombre ?? "") {
                    NxTextButton("Usar «\(sugerido)»") { b.titulo = sugerido }
                }
                NxFechaCampo(label: "Empieza", value: $b.inicio)
                NxFechaCampo(label: "Termina", value: $b.fin)
                NxAvisoDeApoyo(personasNoCargaron ? [ListaDeApoyoRules.personas] : []) { Task { await cargarPersonas() } }
                ElegirPersonaDelProyecto(etiqueta: "Quién lo lleva", personas: personas, elegida: $b.responsable, permitirNadie: false)
                CampoDelineado(
                    etiqueta: b.tipo == "OTRO" ? "Descripción" : "Descripción (opcional)", texto: $b.descripcion, multilinea: true, minLineas: 2,
                    maxLargo: 4000
                )
                CampoDelineado(etiqueta: "Número de sitios (opcional)", texto: $b.sitios, teclado: .numberPad, maxLargo: 4)
                cotizacion
                ErrorEnHoja(texto: error)
            }
        }
    }

    @ViewBuilder
    private var cotizacion: some View {
        let suyas = b.cliente.map { c in
            cotizaciones.filter { $0.id != nil && Reglas.esDelCliente(c, $0.clienteNombre, $0.clienteEmpresa) }
        } ?? []
        if !suyas.isEmpty {
            ElegirEnMenu(
                etiqueta: "Cotización de origen (opcional)", valor: suyas.first { $0.id == b.cotizacion }.map(Self.texto), vacio: "Sin cotización"
            ) {
                if b.cotizacion != nil { Button("Sin cotización") { b.cotizacion = nil } }
                ForEach(suyas, id: \.id) { c in Button(Self.texto(c)) { b.cotizacion = c.id } }
            }
            if b.cotizacion != nil { NotaDeVentas(texto: "Su alcance se copia al proyecto.") }
        }
    }

    private static func texto(_ c: CotizacionResumen) -> String {
        [c.folio, c.projectName, c.estadoEtiqueta].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
    }

    private func elegir(_ c: Reglas.Cliente) {
        if !(clientes ?? []).contains(where: { $0.id == c.id }) { clientes = (clientes ?? []) + [c] }
        if b.cliente?.id != c.id { b.cotizacion = nil }
        b.cliente = c
        eligiendo = false
    }

    private func cargarClientes() async {
        errorClientes = nil
        do {
            let lista = try await NuevoProyectoRepository.clientes()
            clientes = lista
            if b.cliente == nil, let clienteServicioId { b.cliente = lista.first { $0.servicioId == clienteServicioId } }
        } catch {
            errorClientes = error.toUserMessage(fallback: "No se pudieron cargar los clientes")
        }
    }

    private func cargarPersonas() async {
        let leidas = await CoreRepository.shared.personasDeApoyo()
        personasNoCargaron = leidas == nil
        let visibles = leidas ?? []
        guard let yo = SessionStore.shared.currentUser, let id = Int(yo.id) else {
            personas = visibles
            return
        }
        personas = visibles.contains { $0.id == id } ? visibles : [PersonaAsignable(id: id, nombre: yo.nombre)] + visibles
        // Solo el arquitecto sale propuesto: cuando captura dirección o finanzas, el proyecto lo lleva alguien más.
        if b.responsable == nil, yo.roleKey == RolePanelMatrix.arquitecto { b.responsable = id }
    }

    private func crear() {
        guard !guardando else { return }
        guardando = true
        error = nil
        Task {
            do {
                let id = try await NuevoProyectoRepository.crear(b)
                dismiss()
                onCreado(id)
            } catch let falla as NuevoProyectoRepository.Falla {
                error = falla.errorDescription
            } catch {
                self.error = error.toUserMessage(fallback: "No se pudo crear el proyecto")
            }
            guardando = false
        }
    }
}

/// Un campo que abre un menú de opciones, con la misma caja que los demás campos de la hoja.
struct ElegirEnMenu<Opciones: View>: View {
    let etiqueta: String
    let valor: String?
    let vacio: String
    var fondoEtiqueta: Color = NxColors.elevada
    @ViewBuilder let opciones: () -> Opciones

    /// Sin elegir, la etiqueta descansa dentro de la caja, como en los campos de texto y en Android.
    private var descansa: Bool { valor == nil && ElegirEnMenuReglas.descansa(vacio) }

    var body: some View {
        ZStack(alignment: .topLeading) {
            Menu(content: opciones) {
                HStack {
                    Text(descansa ? etiqueta : valor ?? vacio).font(NxType.bodyLarge).foregroundStyle(valor == nil ? NxColors.muted : NxColors.fg).lineLimit(1)
                    Spacer(minLength: 8)
                    Image(systemName: "chevron.down").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                }
                .padding(.horizontal, 16)
                .padding(.top, descansa ? 0 : 17)
                .frame(maxWidth: .infinity, minHeight: 56)
                .modifier(NxFondoDeCampo())
                .contentShape(Rectangle())
            }
            .accessibilityLabel("\(etiqueta): \(valor ?? vacio)")
            // Con algo elegido, la etiqueta sube en chico dentro del campo, como en los demás.
            if !descansa {
                Text(etiqueta)
                    .font(NxFont.fijo(size: 12))
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(1)
                    .padding(.leading, 16)
                    .offset(y: 8)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
        }
    }
}

enum ElegirEnMenuReglas {
    /// «Elige el vehículo» o «Sin actividad» no dicen más que la etiqueta; «Cargando…», «Agregar actividad» o «Sin cambio» sí.
    static func descansa(_ vacio: String) -> Bool {
        vacio != "Sin cambio" && ["Elige", "Elegir", "Sin ", "Del 1"].contains { vacio.hasPrefix($0) }
    }
}

/// Elegir al cliente o darlo de alta con solo el nombre; si se parece a otro, primero se enseña.
struct ElegirClienteDeProyecto: View {
    typealias Reglas = NuevoProyectoReglas

    let clientes: [Reglas.Cliente]?
    let error: String?
    let onReintentar: () -> Void
    let onElegir: (Reglas.Cliente) -> Void
    let onVolver: () -> Void

    @State private var consulta = ""
    @State private var parecidos: [NuevoProyectoRepository.Parecido] = []
    @State private var ocupado = false
    @State private var errorDeAlta: String?
    @State private var sinRespuesta: String?

    var body: some View {
        let nuevo = Reglas.nombreDeAlta(clientes ?? [], consulta)
        NxSheet(title: "Elegir cliente", cancelLabel: "Volver", size: .completa, dismissDisabled: ocupado, onCancel: onVolver) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxSearchField(text: $consulta, placeholder: "Nombre o razón social", enabled: !ocupado)
                ErrorEnHoja(texto: errorDeAlta)
                if let nuevo, !parecidos.isEmpty {
                    iguales(nuevo)
                } else {
                    if let nuevo {
                        NxFormGroup {
                            NxFila(
                                titulo: "Dar de alta «\(nuevo)»",
                                subtitulo: ocupado ? "Revisando que no exista…" : "Solo con el nombre; sus datos se completan después en Clientes.",
                                onClick: { alta(nuevo) }
                            )
                        }
                    }
                    lista
                }
            }
        }
        .onChange(of: consulta) { _, _ in
            parecidos = []
            errorDeAlta = nil
        }
    }

    private func iguales(_ nuevo: String) -> some View {
        NxFormGroup(header: "¿Es alguno de estos?") {
            ForEach(parecidos) { p in
                let nombre = p.nombre ?? "Cliente \(p.id)"
                NxFila(titulo: nombre, chevron: true, onClick: { alta(nombre, usar: p.id) })
                NxInsetDivider()
            }
            NxFila(titulo: "No, dar de alta «\(nuevo)»", onClick: { alta(nuevo, esOtro: true) })
        }
        .disabled(ocupado)
    }

    @ViewBuilder
    private var lista: some View {
        if let clientes {
            let visibles = Reglas.filtrar(clientes, consulta)
            if visibles.isEmpty {
                NotaDeVentas(
                    texto: consulta.trimmingCharacters(in: .whitespaces).isEmpty
                        ? "Todavía no hay clientes de proyecto. Escribe el nombre para dar de alta al primero." : "Nadie se llama así."
                )
            } else {
                NxAgrupadaLista(visibles) { c in
                    NxFila(titulo: c.nombre, subtitulo: razon(c), chevron: true, onClick: { if !ocupado { onElegir(c) } })
                }
            }
        } else if let error {
            NxErrorBlock(message: error, onRetry: onReintentar)
        } else {
            NxSkeletonList(itemCount: 4, itemHeight: 56)
        }
    }

    private func razon(_ c: Reglas.Cliente) -> String? {
        guard let r = c.razonSocial?.trimmingCharacters(in: .whitespaces), !r.isEmpty,
              r.caseInsensitiveCompare(c.nombre) != .orderedSame else { return nil }
        return r
    }

    // `sinRespuesta`: se mandó y no se supo si quedó; al repetirla no se revisa, o saldría como «parecido» el que acaba de guardar.
    private func alta(_ nombre: String, usar: Int? = nil, esOtro: Bool = false) {
        guard !ocupado else { return }
        ocupado = true
        errorDeAlta = nil
        Task {
            defer { ocupado = false }
            if usar == nil, !esOtro, nombre != sinRespuesta {
                // Si la revisión falla no se detiene a nadie: el servidor rechaza lo casi seguro repetido.
                parecidos = (try? await NuevoProyectoRepository.parecidos(nombre)) ?? []
                if !parecidos.isEmpty { return }
            }
            if usar == nil, !esOtro { sinRespuesta = nombre }
            do {
                onElegir(try await NuevoProyectoRepository.altaDeCliente(nombre, usar: usar, esOtro: esOtro))
            } catch {
                errorDeAlta = error.toUserMessage(fallback: "No se pudo dar de alta al cliente")
            }
        }
    }
}
