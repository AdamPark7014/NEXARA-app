import SwiftUI

// Las hojas de Operativo: la ficha de un cliente final, su alta o edición, y una venta o tarea nueva. El error de un envío sale
// dentro de la hoja abierta, que no se cierra ni pierde lo escrito. Android `ClientesFinalesHojas.kt`.

private struct Nota: View {
    let texto: String

    var body: some View {
        Text(texto)
            .font(NxType.bodySmall)
            .foregroundStyle(NxColors.muted)
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// Un renglón de la ficha, ya en palabras.
private struct Renglon {
    let titulo: String
    let detalle: String?
    let marca: OperativoRules.Marca?
    let onClick: (() -> Void)?
}

/// Un cliente final con todo lo suyo: llamarle, sus datos, ventas, cotizaciones y documentos.
struct ClienteFinalHoja: View {
    @ObservedObject var modelo: OperativoModelo
    let id: Int
    let onActividad: (Int) -> Void
    /// nil = quien mira no abre Cotizaciones.
    let onCotizacion: ((Int) -> Void)?
    let onDocumentos: (() -> Void)?

    var body: some View {
        NxSheet(title: modelo.cliente?.nombre?.nilSiVacio ?? "Cliente final", cancelLabel: "Cerrar", size: .alta, onCancel: { modelo.cerrarHoja() }) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                if let c = modelo.cliente {
                    detalle(c)
                } else if let error = modelo.errorCliente {
                    NxErrorState(message: error, retry: { Task { await modelo.cargarCliente(id) } })
                } else {
                    NxSkeletonList(itemCount: 4, itemHeight: 64)
                }
            }
        }
    }

    @ViewBuilder
    private func detalle(_ c: ClienteFinal) -> some View {
        let archivado = c.archivadoAt != nil
        Nota(texto: OperativoRules.desdeCuando(c.createdAt, hoy: modelo.hoy) + (archivado ? " · Archivado" : ""))
        ErrorEnHoja(texto: modelo.errorHoja)
        ContactoBarra(datos: ContactoDatos(telefono: c.telefono, correo: c.correo))
        datos(c)
        if archivado {
            Nota(texto: "Está archivado. Reactívalo para venderle otra vez.")
            NxPrimaryButton("Reactivar", loading: modelo.guardando) { modelo.archivar(c, false) }
        } else {
            NxPrimaryButton("Nueva venta", enabled: !modelo.guardando) { modelo.nueva(comercial: true, cliente: c) }
        }
        SeccionDeFicha(titulo: "Ventas", cuantas: OperativoRules.ventasQueCuentan(c), vacio: "Todavía no hay ventas.", renglones: ventas(c))
        SeccionDeFicha(
            titulo: "Cotizaciones", cuantas: (c.cotizaciones ?? []).count,
            vacio: "Aquí aparecen las que mandes a este cliente final.", renglones: cotizaciones(c)
        )
        if !(c.documentos ?? []).isEmpty {
            SeccionDeFicha(titulo: "Documentos", cuantas: (c.documentos ?? []).count, vacio: "", renglones: documentos(c))
        }
        NxSecondaryButton("Editar datos", enabled: !modelo.guardando, fullWidth: true) { modelo.editar(c) }
        if !archivado {
            NxTextButton("Archivar") { modelo.archivar(c, true) }
                .disabled(modelo.guardando)
                .frame(maxWidth: .infinity)
        }
    }

    @ViewBuilder
    private func datos(_ c: ClienteFinal) -> some View {
        let pares: [(que: String, valor: String?)] = [
            (que: "Contacto", valor: c.contacto), (que: "Teléfono", valor: c.telefono), (que: "Correo", valor: c.correo),
            (que: "RFC", valor: c.rfc), (que: "Notas", valor: c.notas),
        ]
        let hay = pares.filter { $0.valor?.nilSiVacio != nil }
        if hay.isEmpty {
            Nota(texto: "Sin contacto, teléfono ni correo. Agrégalos en «Editar datos».")
        } else {
            NxFormGroup {
                ForEach(Array(hay.enumerated()), id: \.offset) { i, d in
                    if i > 0 { NxInsetDivider() }
                    NxFila(titulo: d.que, subtitulo: d.valor)
                }
            }
        }
    }

    private func ventas(_ c: ClienteFinal) -> [Renglon] {
        (c.actividades ?? []).map { a in
            Renglon(
                titulo: a.titulo ?? "",
                detalle: OperativoRules.detalleVenta(a),
                marca: OperativoRules.marcaDeVenta(abierta: a.abierta, estatus: a.estatus, entrega: a.fechaEntregaEsperada, hoy: modelo.hoy),
                onClick: { onActividad(a.id) }
            )
        }
    }

    private func cotizaciones(_ c: ClienteFinal) -> [Renglon] {
        (c.cotizaciones ?? []).map { q in
            Renglon(
                titulo: [q.quoteNumber, q.projectName?.nilSiVacio].compactMap { $0 }.joined(separator: " · "),
                detalle: OperativoRules.detalleCotizacion(q),
                marca: OperativoRules.estadoCotizacion(q.status),
                onClick: onCotizacion.map { abrir in { abrir(q.id) } }
            )
        }
    }

    private func documentos(_ c: ClienteFinal) -> [Renglon] {
        (c.documentos ?? []).map { d in
            Renglon(
                titulo: d.titulo ?? "",
                detalle: [d.folio, OperativoRules.diaCorto(d.emitidoAt ?? d.createdAt).nilSiVacio].compactMap { $0 }.joined(separator: " · "),
                marca: OperativoRules.estadoDocumento(d.estado),
                onClick: onDocumentos
            )
        }
    }
}

private struct SeccionDeFicha: View {
    let titulo: String
    let cuantas: Int
    let vacio: String
    let renglones: [Renglon]
    @State private var todas = false

    /// Cuántos renglones se ven antes de «Ver las 12».
    private static let deUnVistazo = 4

    var body: some View {
        let visibles = todas ? renglones : Array(renglones.prefix(Self.deUnVistazo))
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            NxFormGroup(header: "\(titulo) · \(cuantas)") {
                if renglones.isEmpty { NxFila(titulo: vacio) }
                ForEach(Array(visibles.enumerated()), id: \.offset) { i, r in
                    if i > 0 { NxInsetDivider() }
                    NxFila(
                        titulo: r.titulo,
                        subtitulo: r.detalle,
                        chevron: r.onClick != nil,
                        onClick: r.onClick,
                        trailing: { if let m = r.marca { NxStatusChip(text: m.texto, tone: m.tono) } }
                    )
                }
            }
            if renglones.count > visibles.count {
                NxTextButton("Ver las \(renglones.count)") { todas = true }
            }
        }
    }
}

/// Alta y edición. En el alta primero se revisa si ya existe: usar el que está evita partir sus ventas en dos.
struct DatosDeClienteHoja: View {
    @ObservedObject var modelo: OperativoModelo
    let cliente: ClienteFinal?
    let paraVenta: Bool
    @State private var datos: DatosDeClienteFinal

    init(modelo: OperativoModelo, cliente: ClienteFinal?, paraVenta: Bool) {
        self.modelo = modelo
        self.cliente = cliente
        self.paraVenta = paraVenta
        _datos = State(initialValue: cliente.map { OperativoRules.datos(de: $0) } ?? DatosDeClienteFinal())
    }

    var body: some View {
        let hayParecidos = !modelo.parecidos.isEmpty
        let falta = hayParecidos ? "Di primero si es alguno de estos" : OperativoRules.faltaCliente(datos)
        NxSheet(
            title: cliente == nil ? "Nuevo cliente final" : "Editar datos",
            cancelLabel: cliente != nil || paraVenta ? "Volver" : "Cancelar",
            actionLabel: "Guardar",
            actionEnabled: falta == nil && !modelo.guardando,
            actionLoading: modelo.guardando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: modelo.guardando,
            onCancel: { modelo.cerrarHoja() },
            onAction: { modelo.guardarCliente(datos) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: modelo.errorHoja)
                if hayParecidos { avisoDeParecidos }
                CampoDelineado(etiqueta: "Nombre o razón social", texto: $datos.nombre, maxLargo: 200)
                CampoDelineado(etiqueta: "Contacto (opcional)", texto: $datos.contacto, maxLargo: 160)
                CampoDelineado(etiqueta: "Teléfono (opcional)", texto: $datos.telefono, teclado: .phonePad, maxLargo: 40)
                CampoDelineado(etiqueta: "Correo (opcional)", texto: $datos.correo, teclado: .emailAddress, maxLargo: 200)
                CampoDelineado(etiqueta: "RFC, solo si pide factura (opcional)", texto: $datos.rfc, mayusculas: true, maxLargo: 13)
                CampoDelineado(etiqueta: "Notas (opcional)", texto: $datos.notas, multilinea: true, minLineas: 3, maxLargo: 2000)
            }
        }
        // Cambiar el nombre o el RFC vuelve a revisar.
        .onChange(of: datos.nombre) { _, _ in modelo.olvidarParecidos() }
        .onChange(of: datos.rfc) { _, _ in modelo.olvidarParecidos() }
    }

    @ViewBuilder
    private var avisoDeParecidos: some View {
        let lista = modelo.parecidos
        NxFormGroup(header: lista.count == 1 ? "¿Es este cliente?" : "¿Es alguno de estos?") {
            ForEach(Array(lista.enumerated()), id: \.element.id) { i, p in
                if i > 0 { NxInsetDivider() }
                NxFila(
                    titulo: p.nombre ?? "",
                    subtitulo: OperativoRules.detalle(parecido: p),
                    trailing: {
                        NxTextButton(p.archivado == true ? "Reactivar y usar" : "Usar este") { modelo.usar(p) }.disabled(modelo.guardando)
                    }
                )
            }
        }
        if !OperativoRules.esElMismo(lista) {
            NxSecondaryButton("No, es otro: crearlo", enabled: !modelo.guardando, fullWidth: true) { modelo.guardarCliente(datos, aunque: true) }
        }
    }
}

/// Una venta suelta o una tarea: lo indispensable. Lo demás se llena en la actividad.
struct NuevaOperativaHoja: View {
    @ObservedObject var modelo: OperativoModelo
    @State private var eligiendo = false
    @State private var buscar = ""

    private var nueva: OperativoRules.Nueva { modelo.nueva ?? OperativoRules.Nueva(comercial: false, fecha: modelo.hoy) }

    private func campo<V>(_ ruta: WritableKeyPath<OperativoRules.Nueva, V>) -> Binding<V> {
        Binding(get: { nueva[keyPath: ruta] }, set: { modelo.nueva?[keyPath: ruta] = $0 })
    }

    var body: some View {
        if eligiendo { elegirCliente } else { formulario }
    }

    private var formulario: some View {
        let falta = OperativoRules.falta(en: nueva, gente: modelo.gente)
        let gente = modelo.gente.map { OperativoRules.quienLaLleva($0, yo: modelo.yo) }
        return NxSheet(
            title: nueva.comercial ? "Nueva venta" : "Nueva tarea",
            actionLabel: "Crear",
            actionEnabled: falta == nil && !modelo.guardando,
            actionLoading: modelo.guardando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: modelo.guardando,
            onCancel: { modelo.cerrarHoja() },
            onAction: { modelo.crear() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                Nota(texto: nueva.comercial ? "Venta suelta a un cliente final." : "Trabajo interno, sin proyecto ni servicio.")
                ErrorEnHoja(texto: modelo.errorHoja)
                CampoDelineado(etiqueta: nueva.comercial ? "¿Qué se vende?" : "¿Qué hay que hacer?", texto: campo(\.titulo), maxLargo: 200)
                if nueva.comercial {
                    NxFormGroup {
                        NxFila(
                            titulo: nueva.clienteNombre ?? "Elige el cliente final",
                            subtitulo: nueva.clienteId == nil ? nil : "Cliente final",
                            chevron: true,
                            onClick: { eligiendo = true }
                        )
                    }
                }
                NxAvisoDeApoyo(modelo.genteNoCargo ? [ListaDeApoyoRules.personas] : []) { modelo.cargarGente() }
                if !modelo.soloMia {
                    ElegirEnMenu(
                        etiqueta: "Quién la lleva",
                        valor: gente?.first { $0.id == nueva.responsableId }?.nombre,
                        vacio: gente == nil ? "Cargando…" : "Elige"
                    ) {
                        ForEach(gente ?? []) { p in Button(p.nombre) { modelo.nueva?.responsableId = p.id } }
                    }
                }
                NxFechaCampo(label: "Para cuándo", value: campo(\.fecha), permitirLimpiar: false)
                CampoDelineado(etiqueta: "Nota (opcional)", texto: campo(\.nota), multilinea: true, minLineas: 3, maxLargo: 4000)
            }
        }
    }

    private var elegirCliente: some View {
        NxSheet(title: "¿A quién se le vende?", cancelLabel: "Volver", size: .alta, onCancel: { eligiendo = false }) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxSecondaryButton("Nuevo cliente final", systemImage: "plus", fullWidth: true) { modelo.altaDeCliente(paraVenta: true) }
                if let vigentes = modelo.vigentes {
                    NxSearchField(text: $buscar, placeholder: "Cliente, contacto, teléfono o RFC")
                    hallados(OperativoRules.filtrar(vigentes, buscar), sinNadie: vigentes.isEmpty)
                } else if let error = modelo.errorHoja {
                    NxErrorState(message: error, retry: { modelo.cargarVigentes() })
                } else {
                    NxSkeletonList(itemCount: 5, itemHeight: 56)
                }
            }
        }
    }

    @ViewBuilder
    private func hallados(_ lista: [ClienteFinalFila], sinNadie: Bool) -> some View {
        if lista.isEmpty {
            Nota(texto: sinNadie ? "Todavía no hay clientes finales." : "Nadie con esa búsqueda.")
        } else {
            NxFormGroup {
                ForEach(Array(lista.enumerated()), id: \.element.id) { i, c in
                    if i > 0 { NxInsetDivider() }
                    NxFila(titulo: c.nombre ?? "", subtitulo: c.contacto?.nilSiVacio ?? c.telefono, onClick: {
                        modelo.nueva?.clienteId = c.id
                        modelo.nueva?.clienteNombre = c.nombre
                        eligiendo = false
                    })
                }
            }
        }
    }
}
