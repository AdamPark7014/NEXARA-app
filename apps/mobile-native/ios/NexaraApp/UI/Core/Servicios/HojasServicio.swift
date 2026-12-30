import SwiftUI

// Las hojas de Servicios para quien gestiona — Android `HojasServicio.kt`: ticket nuevo, cliente, sucursal, acceso al portal, viático y
// estancia. Cada una manda lo suyo, enseña su error sin cerrarse y no pierde lo llenado.

/// Estado común de una hoja que manda algo: una vez a la vez y con su error a la vista.
@MainActor
final class EnvioDeHoja: ObservableObject {
    @Published private(set) var ocupado = false
    @Published var error: String?

    func enviar(_ porDefecto: String, _ accion: @escaping () async throws -> Void, alTerminar: @escaping () -> Void) {
        guard !ocupado else { return }
        ocupado = true
        error = nil
        Task {
            do {
                try await accion()
                NxHaptics.tick()
                ocupado = false
                alTerminar()
            } catch {
                ocupado = false
                self.error = error.toUserMessage(fallback: porDefecto)
            }
        }
    }
}

/// Un formulario: el error arriba, los campos y la acción con su porqué cuando todavía no se puede.
private struct HojaDeForma<Campos: View>: View {
    let titulo: String
    let accion: String
    let falta: String?
    @ObservedObject var envio: EnvioDeHoja
    let onCerrar: () -> Void
    let onEnviar: () -> Void
    @ViewBuilder let campos: () -> Campos

    var body: some View {
        NxSheet(
            title: titulo, actionLabel: accion, actionEnabled: falta == nil && !envio.ocupado, actionLoading: envio.ocupado,
            disabledReason: falta, size: .completa, dismissDisabled: envio.ocupado, onCancel: onCerrar, onAction: onEnviar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                ErrorEnHoja(texto: envio.error)
                campos()
            }
        }
    }
}

struct ElegirPersonaDeServicio: View {
    let etiqueta: String
    let vacio: String
    let personas: [ServicioPersona]
    @Binding var elegida: Int?
    var conNadie = true

    var body: some View {
        ElegirEnMenu(etiqueta: etiqueta, valor: elegida.map { id in personas.first { $0.id == id }?.nombre ?? "Otra persona" }, vacio: vacio) {
            if conNadie, elegida != nil { Button(vacio) { elegida = nil } }
            ForEach(personas) { p in Button(p.nombre ?? "Sin nombre") { elegida = p.id } }
        }
    }
}

struct ElegirOpcionDeServicio: View {
    let etiqueta: String
    let vacio: String
    let opciones: [ServiciosGestionRules.Opcion]
    @Binding var elegida: String?
    var conNada = true

    var body: some View {
        ElegirEnMenu(etiqueta: etiqueta, valor: opciones.first { $0.id == elegida }?.texto, vacio: vacio) {
            if conNada, elegida != nil { Button(vacio) { elegida = nil } }
            ForEach(opciones) { o in Button(o.texto) { elegida = o.id } }
        }
    }
}

/// La sucursal del ticket. Un cliente puede tener cientos: con más de unas cuantas se busca por número o nombre.
struct ElegirSucursalDeServicio: View {
    let sucursales: [ServicioSucursalFicha]
    @Binding var elegida: Int?

    @State private var eligiendo = false

    private var actual: ServicioSucursalFicha? { sucursales.first { $0.id == elegida } }

    var body: some View {
        if ServiciosGestionRules.conBuscador(sucursales.count) {
            CampoQueAbre(
                etiqueta: "Sucursal (opcional)", mostrado: actual.map(ServiciosGestionRules.nombre) ?? "", icono: "magnifyingglass", vacio: "Sin sucursal",
                onLimpiar: actual == nil ? nil : { elegida = nil }, onAbrir: { eligiendo = true }
            )
            .sheet(isPresented: $eligiendo) { HojaElegirSucursal(sucursales: sucursales, elegida: $elegida) }
        } else {
            ElegirEnMenu(etiqueta: "Sucursal (opcional)", valor: actual?.nombre, vacio: "Sin sucursal") {
                if elegida != nil { Button("Sin sucursal") { elegida = nil } }
                ForEach(sucursales) { s in Button(ServiciosGestionRules.nombre(s)) { elegida = s.id } }
            }
        }
    }
}

private struct HojaElegirSucursal: View {
    let sucursales: [ServicioSucursalFicha]
    @Binding var elegida: Int?

    @Environment(\.dismiss) private var dismiss
    @State private var consulta = ""
    @State private var tope = ServiciosGestionRules.sucursalesPorTanda

    var body: some View {
        let halladas = ServiciosGestionRules.buscarSucursales(sucursales, consulta)
        NxSheet(title: "¿Qué sucursal?", size: .completa, onCancel: { dismiss() }) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxSearchField(text: $consulta, placeholder: "Número o nombre", tomaFoco: true)
                if halladas.isEmpty {
                    SinNada(texto: "Ninguna sucursal coincide con «\(consulta.trimmingCharacters(in: .whitespacesAndNewlines))».")
                } else {
                    NxFormGroup {
                        ForEach(Array(halladas.prefix(tope).enumerated()), id: \.element.id) { i, s in
                            if i > 0 { NxInsetDivider() }
                            NxFila(
                                titulo: ServiciosGestionRules.nombre(s),
                                subtitulo: ServiciosGestionRules.datos(s),
                                onClick: {
                                    elegida = s.id
                                    dismiss()
                                },
                                trailing: { if s.id == elegida { PalomaDeElegida() } }
                            )
                        }
                    }
                    if halladas.count > tope {
                        NxTextButton("Ver más (\(halladas.count - tope))") { tope += ServiciosGestionRules.sucursalesPorTanda }
                    }
                }
            }
        }
        .onChange(of: consulta) { tope = ServiciosGestionRules.sucursalesPorTanda }
    }
}

/// Campos del viático: los usan el ticket y la ficha del cliente.
struct CamposDeViatico: View {
    struct Datos: Equatable {
        var usuarioId: Int?
        var categoria: String? = "COMBUSTIBLE"
        var monto = ""
        var motivo = ""
        var actividad: [ActividadAsignable] = []

        var falta: String? { ServiciosGestionRules.faltaActividad(actividad.count) ?? ServiciosGestionRules.faltaViatico(monto) }
    }

    let personas: [ServicioPersona]
    @Binding var datos: Datos

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.m) {
            CampoActividadDelGasto(elegidas: $datos.actividad, habilitado: true, terminadas: true)
            ElegirPersonaDeServicio(etiqueta: "Para quién", vacio: "Para mí", personas: personas, elegida: $datos.usuarioId)
            ElegirOpcionDeServicio(etiqueta: "Concepto", vacio: "", opciones: ServiciosGestionRules.categoriasDeViatico, elegida: $datos.categoria, conNada: false)
            CampoDelineado(etiqueta: "Monto en pesos", texto: $datos.monto, teclado: .decimalPad, maxLargo: 12)
            CampoDelineado(etiqueta: "Para qué (opcional)", texto: $datos.motivo, multilinea: true, minLineas: 2, maxLargo: 300)
            NotaDeVentas(texto: "Queda pendiente de aprobar, como cualquier viático.")
        }
    }

    /// Lo que se manda, o `nil` si el monto todavía no vale.
    static func cuerpo(_ d: Datos, clienteId: Int? = nil, ticketId: Int? = nil) -> ServicioViaticoBody? {
        guard d.falta == nil, let monto = ServiciosGestionRules.monto(d.monto) else { return nil }
        return ServicioViaticoBody(
            clienteId: clienteId, ticketId: ticketId, usuarioId: d.usuarioId, categoria: d.categoria ?? "OTROS", monto: monto,
            motivo: d.motivo.trimmingCharacters(in: .whitespacesAndNewlines), actividadId: d.actividad.first?.id
        )
    }
}

/// Ticket nuevo. Con `clienteFijo` se levanta desde la ficha de ese cliente.
struct NuevoTicketDeServicioView: View {
    var clientes: [ServiciosPanel.ClienteDelPanel] = []
    var clienteFijo: Int?
    var nombreDelFijo: String?
    /// La sucursal desde la que se levanta: ya va elegida.
    var sucursalInicial: Int?
    let personas: [ServicioPersona]
    let onCreado: (Int?) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioDeHoja()
    @State private var clienteId: Int?
    @State private var sucursalId: Int?
    @State private var titulo = ""
    @State private var descripcion = ""
    @State private var categoria: String?
    @State private var prioridad: String?
    @State private var atiendeId: Int?
    @State private var sucursales: [ServicioSucursalFicha] = []
    @State private var errorSucursales: String?

    private var cliente: Int? { clienteFijo ?? clienteId }

    private var falta: String? {
        if cliente == nil { return "Elige el cliente." }
        return titulo.nilSiVacio == nil ? "Escribe qué pasa." : nil
    }

    var body: some View {
        HojaDeForma(titulo: "Nuevo ticket", accion: "Levantar ticket", falta: falta, envio: envio, onCerrar: { dismiss() }, onEnviar: levantar) {
            if clienteFijo == nil {
                ElegirEnMenu(etiqueta: "Cliente", valor: clientes.first { $0.id == clienteId }?.nombre, vacio: "Elige el cliente") {
                    ForEach(clientes, id: \.self) { c in
                        Button(c.nombre ?? "Sin nombre") {
                            clienteId = c.id
                            sucursalId = nil
                        }
                    }
                }
            } else if let nombreDelFijo {
                NotaDeVentas(texto: "Para \(nombreDelFijo)")
            }
            if !sucursales.isEmpty {
                ElegirSucursalDeServicio(sucursales: sucursales, elegida: $sucursalId)
            }
            if let errorSucursales { NotaDeVentas(texto: errorSucursales) }
            CampoDelineado(etiqueta: "Qué pasa", texto: $titulo, maxLargo: 200)
            CampoDelineado(etiqueta: "Detalles (opcional)", texto: $descripcion, multilinea: true, minLineas: 3, maxLargo: 4000)
            ElegirOpcionDeServicio(etiqueta: "Tipo", vacio: "Que lo decida el sistema", opciones: ServiciosGestionRules.categorias, elegida: $categoria)
            ElegirOpcionDeServicio(etiqueta: "Prioridad", vacio: "Que la decida el sistema", opciones: ServiciosGestionRules.prioridades, elegida: $prioridad)
            ElegirPersonaDeServicio(etiqueta: "Quién lo atiende", vacio: "Sin asignar", personas: personas.filter { $0.atiende != false }, elegida: $atiendeId)
        }
        .onAppear { if sucursalId == nil { sucursalId = sucursalInicial } }
        .task(id: cliente) { await cargarSucursales() }
    }

    private func cargarSucursales() async {
        sucursales = []
        errorSucursales = nil
        guard let cliente else { return }
        do {
            sucursales = (try await ServiciosRepository.shared.cliente(cliente).sucursales ?? []).filter { $0.activa != false }
        } catch is CancellationError {
            return
        } catch {
            errorSucursales = error.toUserMessage(fallback: "No se pudieron cargar las sucursales")
        }
    }

    private func levantar() {
        guard let cliente else { return }
        let body = ServicioTicketNuevo(
            clienteId: cliente, sucursalId: sucursalId, titulo: titulo.nilSiVacio ?? "", descripcion: descripcion.nilSiVacio ?? "",
            categoria: categoria, prioridad: prioridad, atiendeId: atiendeId
        )
        var id: Int?
        envio.enviar("No se pudo levantar el ticket", { id = try await ServiciosRepository.shared.crearTicket(body) }, alTerminar: {
            dismiss()
            onCreado(id)
        })
    }
}

/// Alta y corrección de un cliente: los mismos campos.
struct ClienteDeServicioForm: View {
    let existente: ServicioClienteFicha?
    let personas: [ServicioPersona]
    /// El id del cliente guardado.
    let onHecho: (Int?) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioDeHoja()
    @State private var f: ServiciosGestionRules.ClienteForm

    init(existente: ServicioClienteFicha?, personas: [ServicioPersona], onHecho: @escaping (Int?) -> Void) {
        self.existente = existente
        self.personas = personas
        self.onHecho = onHecho
        _f = State(initialValue: existente.map(ServiciosGestionRules.formDe) ?? ServiciosGestionRules.ClienteForm())
    }

    private var prefijo: Binding<String> {
        Binding(get: { f.prefijoFinal }, set: { f.prefijo = ServiciosGestionRules.limpiarPrefijo($0) })
    }

    var body: some View {
        HojaDeForma(
            titulo: existente == nil ? "Nuevo cliente" : "Datos del cliente", accion: existente == nil ? "Dar de alta" : "Guardar",
            falta: ServiciosGestionRules.falta(f), envio: envio, onCerrar: { dismiss() }, onEnviar: guardar
        ) {
            CampoDelineado(etiqueta: "Nombre del cliente", texto: $f.nombre, maxLargo: 160)
            CampoDelineado(etiqueta: "Prefijo de los folios", texto: prefijo, mayusculas: true)
            NotaDeVentas(texto: "Sus tickets se numeran con él: \(f.prefijoFinal.isEmpty ? "ABC" : f.prefijoFinal)-0001.")
            ElegirPersonaDeServicio(etiqueta: "Encargado", vacio: "Sin encargado", personas: personas, elegida: $f.encargadoId)
            CampoDelineado(etiqueta: "Contacto (opcional)", texto: $f.contactoNombre, maxLargo: 160)
            CampoDelineado(etiqueta: "Teléfono (opcional)", texto: $f.contactoTelefono, teclado: .phonePad, maxLargo: 40)
            CampoDelineado(etiqueta: "Correo (opcional)", texto: $f.contactoCorreo, teclado: .emailAddress, maxLargo: 160)
            CampoDelineado(etiqueta: "Razón social (opcional)", texto: $f.razonSocial, maxLargo: 200)
            CampoDelineado(etiqueta: "RFC (opcional)", texto: $f.rfc, mayusculas: true, maxLargo: 13)
        }
    }

    private func guardar() {
        let body = ServiciosGestionRules.cuerpo(f)
        var id = existente?.id
        envio.enviar(existente == nil ? "No se pudo dar de alta el cliente" : "No se pudieron guardar los datos", {
            if let existente {
                try await ServiciosRepository.shared.editarCliente(existente.id, body)
            } else {
                id = try await ServiciosRepository.shared.crearCliente(body)
            }
        }, alTerminar: {
            dismiss()
            onHecho(id)
        })
    }
}

/// Sucursal nueva, o corregir una y marcarla sin servicio.
struct SucursalDeServicioForm: View {
    let clienteId: Int
    let existente: ServicioSucursalFicha?
    /// Abre el acceso al portal de esta sucursal; `nil` si es nueva o quien la ve no administra accesos.
    let onAcceso: (() -> Void)?
    /// Levanta un ticket con esta sucursal ya elegida; `nil` si es nueva o no se puede.
    let onTicket: (() -> Void)?
    let onHecho: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioDeHoja()
    @State private var f: ServicioSucursalBody

    init(clienteId: Int, existente: ServicioSucursalFicha?, onAcceso: (() -> Void)?, onTicket: (() -> Void)?, onHecho: @escaping (String) -> Void) {
        self.clienteId = clienteId
        self.existente = existente
        self.onAcceso = onAcceso
        self.onTicket = onTicket
        self.onHecho = onHecho
        _f = State(initialValue: existente.map(ServiciosGestionRules.sucursal) ?? ServicioSucursalBody())
    }

    var body: some View {
        HojaDeForma(
            titulo: existente == nil ? "Nueva sucursal" : "Sucursal", accion: existente == nil ? "Agregar" : "Guardar",
            falta: f.nombre.nilSiVacio == nil ? "Escribe el nombre de la sucursal." : nil, envio: envio, onCerrar: { dismiss() }, onEnviar: guardar
        ) {
            if let existente {
                ContactoBarra(datos: ContactoDatos(telefono: existente.contactoTelefono, direccion: ServiciosGestionRules.paraMapa(existente)))
                if let onTicket, existente.activa != false {
                    // Con cambios sin guardar no abre: esta hoja se cierra y se perderían.
                    let sinCambios = f == ServiciosGestionRules.sucursal(existente)
                    NxFormGroup {
                        NxFila(
                            titulo: "Levantar ticket aquí", subtitulo: sinCambios ? nil : "Guarda primero los cambios.",
                            chevron: sinCambios, onClick: sinCambios && !envio.ocupado ? onTicket : nil
                        )
                    }
                }
            }
            CampoDelineado(etiqueta: "Nombre", texto: $f.nombre, maxLargo: 160)
            CampoDelineado(etiqueta: "Número, como la llama el cliente (opcional)", texto: $f.clave, maxLargo: 40)
            CampoDelineado(etiqueta: "Dirección (opcional)", texto: $f.direccion, multilinea: true, maxLargo: 260)
            CampoDelineado(etiqueta: "Ciudad (opcional)", texto: $f.ciudad, maxLargo: 120)
            CampoDelineado(etiqueta: "Estado (opcional)", texto: $f.estado, maxLargo: 80)
            CampoDelineado(etiqueta: "Contacto (opcional)", texto: $f.contactoNombre, maxLargo: 160)
            CampoDelineado(etiqueta: "Teléfono (opcional)", texto: $f.contactoTelefono, teclado: .phonePad, maxLargo: 40)
            if existente != nil {
                Toggle("Con servicio", isOn: Binding(get: { f.activa != false }, set: { f.activa = $0 }))
                    .font(NxType.bodyMedium)
                    .tint(NxColors.brand)
                NotaDeVentas(texto: "Apagada ya no se puede elegir al levantar un ticket y su acceso al portal se cierra. Lo anterior se conserva.")
            }
            if let existente, let onAcceso {
                // Con cambios sin guardar no abre: esta hoja se cierra y se perderían.
                let sinCambios = f == ServiciosGestionRules.sucursal(existente)
                NxFormGroup {
                    NxFila(
                        titulo: ServiciosGestionRules.estadoDeAcceso(existente.acceso, ahora: NxClock.now),
                        subtitulo: sinCambios ? "Toca para dar, cambiar o quitar el acceso." : "Guarda primero los cambios.",
                        chevron: sinCambios, onClick: sinCambios && !envio.ocupado ? onAcceso : nil
                    )
                }
            }
        }
    }

    private func guardar() {
        var body = f
        body.nombre = f.nombre.nilSiVacio ?? ""
        envio.enviar("No se pudo guardar la sucursal", {
            try await ServiciosRepository.shared.guardarSucursal(cliente: clienteId, sucursalId: existente?.id, body)
        }, alTerminar: {
            dismiss()
            onHecho("Sucursal \(body.nombre) \(existente == nil ? "agregada" : "guardada").")
        })
    }
}

/// Correo y contraseña del portal, de todo el cliente o de una sucursal.
struct AccesoAlPortalView: View {
    let clienteId: Int
    let sucursalId: Int?
    let deQuien: String
    /// `nil` = todavía no tiene acceso.
    let correoActual: String?
    let onHecho: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioDeHoja()
    @State private var correo = ""
    @State private var contrasena = ""
    @State private var confirmar = false

    var body: some View {
        HojaDeForma(
            titulo: "Acceso al portal", accion: correoActual == nil ? "Dar acceso" : "Guardar",
            falta: ServiciosGestionRules.faltaAcceso(correo: correo, contrasena: contrasena), envio: envio, onCerrar: { dismiss() }, onEnviar: guardar
        ) {
            NotaDeVentas(texto: "\(deQuien) entra al portal con este correo y esta contraseña. Pásaselos tú: la contraseña no se vuelve a mostrar.")
            CampoDelineado(etiqueta: "Correo", texto: $correo, teclado: .emailAddress, maxLargo: 160)
            CampoDelineado(etiqueta: "Contraseña nueva", texto: $contrasena, teclado: .asciiCapable, maxLargo: 120)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .privacySensitive()
            if correoActual != nil {
                NxTextButton(confirmar ? "Confirmar: ya no podrá entrar" : "Quitar acceso", tint: NxColors.dangerText) {
                    if confirmar { quitar() } else { confirmar = true }
                }
                .disabled(envio.ocupado)
            }
        }
        .onAppear { if correo.isEmpty { correo = correoActual ?? "" } }
    }

    private func guardar() {
        envio.enviar("No se pudo dar el acceso", {
            try await ServiciosRepository.shared.darAcceso(
                cliente: clienteId, sucursalId: sucursalId, correo: correo.trimmingCharacters(in: .whitespacesAndNewlines), contrasena: contrasena
            )
        }, alTerminar: {
            dismiss()
            onHecho("Acceso al portal listo.")
        })
    }

    private func quitar() {
        envio.enviar("No se pudo quitar el acceso", {
            try await ServiciosRepository.shared.quitarAcceso(cliente: clienteId, sucursalId: sucursalId)
        }, alTerminar: {
            dismiss()
            onHecho("Acceso quitado.")
        })
    }
}

struct ViaticoDeServicioView: View {
    let clienteId: Int
    let personas: [ServicioPersona]
    let onHecho: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioDeHoja()
    @State private var datos = CamposDeViatico.Datos()

    var body: some View {
        HojaDeForma(
            titulo: "Pedir viático", accion: "Pedir viático", falta: datos.falta, envio: envio,
            onCerrar: { dismiss() }, onEnviar: pedir
        ) {
            CamposDeViatico(personas: personas, datos: $datos)
        }
    }

    private func pedir() {
        guard let body = CamposDeViatico.cuerpo(datos, clienteId: clienteId) else { return }
        envio.enviar("No se pudo pedir el viático", { try await ServiciosRepository.shared.crearViatico(body) }, alTerminar: {
            dismiss()
            onHecho("Viático pedido; queda pendiente de aprobar.")
        })
    }
}

struct EstanciaDeServicioView: View {
    let clienteId: Int
    let personas: [ServicioPersona]
    let onHecho: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioDeHoja()
    @State private var f = ServiciosGestionRules.EstanciaForm()
    @State private var actividad: [ActividadAsignable] = []

    var body: some View {
        HojaDeForma(
            titulo: "Nueva estancia", accion: "Guardar", falta: ServiciosGestionRules.faltaActividad(actividad.count) ?? ServiciosGestionRules.falta(f), envio: envio,
            onCerrar: { dismiss() }, onEnviar: guardar
        ) {
            CampoActividadDelGasto(elegidas: $actividad, habilitado: true, terminadas: true)
            CampoDelineado(etiqueta: "Nombre (opcional)", texto: $f.nombre, maxLargo: 160)
            CampoDelineado(etiqueta: "Ciudad (opcional)", texto: $f.ciudad, maxLargo: 120)
            NxFechaCampo(label: "Desde", value: $f.desde)
            NxFechaCampo(label: "Hasta", value: $f.hasta)
            OpcionesEnChips(opciones: [(false, "Por día"), (true, "Por semana")], elegida: f.semanal) { f.semanal = $0 }
            CampoDelineado(etiqueta: f.semanal ? "Monto por semana y persona" : "Monto por día y persona", texto: $f.monto, teclado: .decimalPad, maxLargo: 12)
            Text("Quién va").font(NxType.titleSmall).foregroundStyle(NxColors.fg)
            CoreFlowLayout(spacing: 8) {
                ForEach(personas) { p in
                    NxFilterPill(label: p.nombre ?? "Sin nombre", selected: f.personas.contains(p.id)) {
                        if f.personas.contains(p.id) { f.personas.remove(p.id) } else { f.personas.insert(p.id) }
                    }
                }
            }
            if let cuenta = ServiciosGestionRules.cuenta(f) { Text(cuenta).font(NxType.bodyMedium).foregroundStyle(NxColors.fg) }
            NotaDeVentas(texto: "Se crea un viático por persona, pendiente de aprobar.")
        }
    }

    private func guardar() {
        let body = ServicioEstanciaBody(
            nombre: f.nombre.nilSiVacio ?? "", ciudad: f.ciudad.nilSiVacio ?? "", desde: f.desde, hasta: f.hasta,
            periodicidad: f.semanal ? "SEMANAL" : "DIARIO", montoPorPeriodo: ServiciosGestionRules.monto(f.monto) ?? 0, personas: Array(f.personas),
            actividadId: actividad.first?.id
        )
        envio.enviar("No se pudo guardar la estancia", { try await ServiciosRepository.shared.crearEstancia(cliente: clienteId, body) }, alTerminar: {
            dismiss()
            onHecho("Estancia guardada; los viáticos quedan pendientes de aprobar.")
        })
    }
}
