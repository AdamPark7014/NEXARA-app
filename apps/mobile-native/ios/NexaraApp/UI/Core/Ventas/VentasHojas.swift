import SwiftUI

// Las hojas de Ventas: dar de alta, la ficha de un prospecto, la de una oportunidad y lo que se hizo hoy. Cada acción es otro
// paso de la MISMA hoja; el error de un guardado sale dentro y no se pierde lo escrito.

struct NotaDeVentas: View {
    let texto: String

    var body: some View {
        Text(texto)
            .font(NxType.bodySmall)
            .foregroundStyle(NxColors.muted)
            .fixedSize(horizontal: false, vertical: true)
    }
}

private struct RotuloDeVentas: View {
    let texto: String

    var body: some View {
        Text(texto).font(NxType.labelLarge).foregroundStyle(NxColors.fg).accessibilityAddTraits(.isHeader)
    }
}

/// Llamar, WhatsApp o correo de un toque: solo lo que la persona dejó.
struct ContactoDeVentas: View {
    let telefono: String?
    let correo: String?
    @Environment(\.openURL) private var openURL

    var body: some View {
        let llamar = OperativoRules.marcar(telefono).flatMap { URL(string: $0) }
        let whatsapp = OperativoRules.whatsapp(telefono).flatMap { URL(string: $0) }
        let escribir = VentasReglas.limpio(correo).flatMap { URL(string: "mailto:\($0)") }
        if llamar == nil && whatsapp == nil && escribir == nil {
            NotaDeVentas(texto: "No dejó teléfono ni correo.")
        } else {
            HStack(spacing: NxSpacing.s) {
                if let llamar { NxSecondaryButton("Llamar", systemImage: "phone", fullWidth: true) { openURL(llamar) } }
                if let whatsapp { NxSecondaryButton("WhatsApp", systemImage: "message", fullWidth: true) { openURL(whatsapp) } }
                if whatsapp == nil, let escribir {
                    NxSecondaryButton("Correo", systemImage: "envelope", fullWidth: true) { openURL(escribir) }
                }
            }
        }
    }
}

struct NuevoProspectoView: View {
    @ObservedObject var modelo: VentasModelo
    @State private var d = NuevoProspecto()

    var body: some View {
        let falta = VentasReglas.faltaEnProspecto(d)
        NxSheet(
            title: "Nuevo prospecto",
            actionLabel: "Guardar",
            actionEnabled: falta == nil && !modelo.guardando,
            actionLoading: modelo.guardando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: modelo.guardando,
            onCancel: { modelo.cerrar() },
            onAction: { modelo.crear(d) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NotaDeVentas(texto: "Queda a tu nombre. Con un teléfono o un correo basta para encontrarlo.")
                CampoDelineado(etiqueta: "Nombre de la persona", texto: $d.nombre, maxLargo: 180)
                CampoDelineado(etiqueta: "Empresa", texto: $d.empresa, maxLargo: 200)
                CampoDelineado(etiqueta: "Teléfono", texto: $d.telefono, teclado: .phonePad, maxLargo: 60)
                CampoDelineado(etiqueta: "Correo", texto: $d.correo, teclado: .emailAddress, maxLargo: 200)
                RotuloDeVentas(texto: "¿Cómo llegó? (opcional)")
                OpcionesEnChips(opciones: VentasReglas.origenes, elegida: d.origen) { d.origen = $0 }
                CampoDelineado(etiqueta: "Lo que busca (opcional)", texto: $d.notas, multilinea: true, minLineas: 3, maxLargo: 4000)
                ErrorEnHoja(texto: modelo.errorHoja)
            }
        }
    }
}

// MARK: - Prospecto

struct FichaDeProspectoView: View {
    @ObservedObject var modelo: VentasModelo
    let p: ProspectoVenta

    private enum Paso { case ficha, convertir, agendar, perder, mandar(ClienteReconocido) }

    @State private var paso = Paso.ficha

    var body: some View {
        let quien = VentasReglas.quienEs(p)
        switch paso {
        case .ficha:
            ficha(quien)
        case .convertir:
            DatosDeOportunidadView(
                modelo: modelo, titulo: "Convertir en oportunidad", boton: "Crear",
                nota: "\(quien) pasa al embudo, en «Primer contacto».",
                que: VentasReglas.tituloSugerido(p.mensaje), valor: "", cierre: "", onVolver: volver,
                onGuardar: { modelo.convertir(p, titulo: $0, valor: $1, cierre: $2) }
            )
        case .agendar:
            AgendarView(modelo: modelo, quien: quien, previo: p.seguimiento, onVolver: volver) {
                modelo.agendar($0, prospectoId: p.id)
            }
        case .perder:
            MotivoDePerdidaView(modelo: modelo, titulo: "Prospecto perdido", quien: quien, onVolver: volver) { modelo.perder(p, motivo: $0) }
        case .mandar(let c):
            MandarProspectoView(
                p: p, c: c, guardando: modelo.guardando, error: modelo.errorHoja, onVolver: volver,
                onMandar: { modelo.mandar(p, a: c, titulo: $0) }
            )
        }
    }

    private func volver() {
        modelo.errorHoja = nil
        paso = .ficha
    }

    private func ficha(_ quien: String) -> some View {
        let a = VentasReglas.acciones(p, veEquipo: modelo.veEquipo, puedes: modelo.prospectos?.puedes)
        return NxSheet(
            title: quien, cancelLabel: "Cerrar", size: .alta, dismissDisabled: modelo.guardando, onCancel: { modelo.cerrar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                CoreFlowLayout(spacing: 8) {
                    NxStatusChip(text: VentasReglas.etiquetaEstado(p.estado), tone: VentasReglas.tonoEstado(p.estado))
                    if !(p.yaEsCliente ?? []).isEmpty { NxStatusChip(text: "Ya es cliente", tone: .success) }
                    ChipDeSeguimiento(s: p.seguimiento, hoy: modelo.hoy)
                }
                ContactoDeVentas(telefono: p.telefono, correo: p.correo)
                LoQueDejo(p: p)
                if let nota = VentasReglas.limpio(p.seguimiento?.nota) { NotaDeVentas(texto: "Para el seguimiento: \(nota)") }
                if let lleva = a.loLleva { NotaDeVentas(texto: "Lo lleva \(lleva).") }
                acciones(a)
                ErrorEnHoja(texto: modelo.errorHoja)
            }
        }
    }

    @ViewBuilder
    private func acciones(_ a: VentasReglas.Acciones) -> some View {
        if a.tomar {
            NxPrimaryButton("Tomar", loading: modelo.guardando) { modelo.tomar(p) }
            NotaDeVentas(texto: "Nadie lo lleva todavía. Si lo tomas queda a tu nombre.")
        }
        if a.convertir { NxPrimaryButton("Convertir en oportunidad") { paso = .convertir } }
        if a.agendar {
            NxSecondaryButton(p.seguimiento == nil ? "Agendar seguimiento" : "Cambiar el seguimiento", fullWidth: true) { paso = .agendar }
        }
        ForEach(a.mandar, id: \.self) { c in
            NxSecondaryButton(VentasReglas.textoMandar(c), fullWidth: true) { paso = .mandar(c) }
        }
        if a.reabrir { NxPrimaryButton("Reabrir", loading: modelo.guardando) { modelo.reabrir(p) } }
        if a.perder {
            NxTextButton("Se perdió", tint: NxColors.dangerText) { paso = .perder }
                .frame(maxWidth: .infinity)
        }
    }
}

struct LoQueDejo: View {
    let p: ProspectoVenta

    private var datos: [(que: String, valor: String)] {
        [
            (que: "Lo que escribió", valor: VentasReglas.limpio(p.mensaje) ?? "No dejó mensaje."),
            (que: "Teléfono", valor: VentasReglas.limpio(p.telefono) ?? ""), (que: "Correo", valor: VentasReglas.limpio(p.correo) ?? ""),
            (que: "Cómo llegó", valor: [VentasReglas.etiquetaOrigen(p.origen), VentasReglas.diaCorto(p.creado)].compactMap { $0 }.joined(separator: ", ")),
        ].filter { !$0.valor.isEmpty }
    }

    var body: some View {
        NxFormGroup {
            ForEach(Array(datos.enumerated()), id: \.element.que) { i, d in
                if i > 0 { NxInsetDivider() }
                NxFila(titulo: d.valor, subtitulo: d.que)
            }
        }
    }
}

/// Mandar a un cliente que ya existe (5.4): abre un proyecto o levanta un ticket con lo que escribió. La usa también Operativo.
struct MandarProspectoView: View {
    let p: ProspectoVenta
    let c: ClienteReconocido
    let guardando: Bool
    let error: String?
    var cancelar = "Volver"
    let onVolver: () -> Void
    let onMandar: (String) -> Void

    @State private var titulo: String

    init(
        p: ProspectoVenta, c: ClienteReconocido, guardando: Bool, error: String?, cancelar: String = "Volver",
        onVolver: @escaping () -> Void, onMandar: @escaping (String) -> Void
    ) {
        self.p = p
        self.c = c
        self.guardando = guardando
        self.error = error
        self.cancelar = cancelar
        self.onVolver = onVolver
        self.onMandar = onMandar
        _titulo = State(initialValue: VentasReglas.tituloSugerido(p.mensaje))
    }

    var body: some View {
        let aProyecto = c.vertiente == "proyecto"
        let falta = VentasReglas.faltaEnMandar(c.vertiente, titulo: titulo)
        NxSheet(
            title: aProyecto ? "Abrir proyecto" : "Levantar ticket",
            cancelLabel: cancelar,
            actionLabel: aProyecto ? "Abrir" : "Levantar",
            actionEnabled: falta == nil && !guardando,
            actionLoading: guardando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: guardando,
            onCancel: onVolver,
            onAction: { onMandar(titulo.trimmingCharacters(in: .whitespacesAndNewlines)) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NotaDeVentas(
                    texto: "\(VentasReglas.quienEs(p)) ya es cliente: \(c.nombre ?? "") (\(VentasReglas.razonEnPalabras(c.por))). No hace falta tratarlo como prospecto nuevo."
                )
                CampoDelineado(etiqueta: aProyecto ? "Nombre del proyecto" : "Qué pide", texto: $titulo, multilinea: true, maxLargo: 200)
                NotaDeVentas(
                    texto: aProyecto ? "Queda planeado y a tu nombre; lo completas en su ficha." : "Queda abierto en los tickets de este cliente."
                )
                LoQueDejo(p: p)
                ErrorEnHoja(texto: error)
            }
        }
    }
}

// MARK: - Oportunidad

struct FichaDeOportunidadView: View {
    @ObservedObject var modelo: VentasModelo
    let o: OportunidadVenta
    let etapa: String

    private enum Paso { case ficha, mover, agendar, corregir, perder }

    @State private var paso = Paso.ficha

    private var quien: String { VentasReglas.limpio(o.quien) ?? "Sin nombre" }

    var body: some View {
        switch paso {
        case .ficha: ficha
        case .mover: mover
        case .agendar:
            AgendarView(modelo: modelo, quien: quien, previo: o.seguimiento, onVolver: volver) {
                modelo.agendar($0, oportunidadId: o.id)
            }
        case .corregir:
            DatosDeOportunidadView(
                modelo: modelo, titulo: "Corregir", boton: "Guardar", nota: nil, que: o.titulo ?? "",
                valor: VentasReglas.montoEditable(o.valor), cierre: String((o.cierre ?? "").prefix(10)), onVolver: volver,
                onGuardar: { modelo.corregir(o, titulo: $0, valor: $1, cierre: $2) }
            )
        case .perder:
            MotivoDePerdidaView(modelo: modelo, titulo: "Oportunidad perdida", quien: o.titulo ?? quien, onVolver: volver) {
                modelo.mover(o, a: "LOST", motivo: $0)
            }
        }
    }

    private func volver() {
        modelo.errorHoja = nil
        paso = .ficha
    }

    private var ficha: some View {
        let cierre = VentasReglas.textoCierre(o.cierre, hoy: modelo.hoy)
        return NxSheet(
            title: o.titulo ?? "Oportunidad", cancelLabel: "Cerrar", size: .alta, dismissDisabled: modelo.guardando,
            onCancel: { modelo.cerrar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                CoreFlowLayout(spacing: 8) {
                    NxStatusChip(text: cierre.texto, tone: cierre.vencida ? .danger : .neutral)
                    ChipDeSeguimiento(s: o.seguimiento, hoy: modelo.hoy)
                }
                ContactoDeVentas(telefono: o.telefono, correo: o.correo)
                NxFormGroup {
                    NxFila(titulo: quien, subtitulo: "De quién es")
                    NxInsetDivider()
                    NxFila(titulo: VentasReglas.pesos(o.valor), subtitulo: "Monto estimado, sin IVA")
                    NxInsetDivider()
                    NxFila(titulo: VentasReglas.etiquetaEtapa(etapa), subtitulo: "Etapa")
                }
                if let nota = VentasReglas.limpio(o.seguimiento?.nota) { NotaDeVentas(texto: "Para el seguimiento: \(nota)") }
                if o.mia != true, let lleva = VentasReglas.limpio(o.lleva?.nombre) { NotaDeVentas(texto: "La lleva \(lleva).") }
                NxPrimaryButton("Mover de etapa") { paso = .mover }
                NxSecondaryButton(o.seguimiento == nil ? "Agendar seguimiento" : "Cambiar el seguimiento", fullWidth: true) { paso = .agendar }
                NxSecondaryButton("Corregir monto, fecha o nombre", fullWidth: true) { paso = .corregir }
            }
        }
    }

    private var mover: some View {
        NxSheet(title: "Mover de etapa", cancelLabel: "Volver", size: .alta, dismissDisabled: modelo.guardando, onCancel: volver) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxFormGroup {
                    ForEach(Array(VentasReglas.etapas.enumerated()), id: \.element.valor) { i, e in
                        if i > 0 { NxInsetDivider() }
                        NxFila(
                            titulo: e.texto,
                            subtitulo: detalle(e.valor),
                            onClick: { elegir(e.valor) },
                            trailing: { if e.valor == etapa { Image(systemName: "checkmark").foregroundStyle(NxColors.brand) } }
                        )
                    }
                }
                .disabled(modelo.guardando)
                ErrorEnHoja(texto: modelo.errorHoja)
            }
        }
    }

    private func detalle(_ destino: String) -> String? {
        if destino == etapa { return "Aquí está ahora" }
        if destino == "WON" { return "La cierra y sale del embudo" }
        return destino == "LOST" ? "Pide el motivo y sale del embudo" : nil
    }

    private func elegir(_ destino: String) {
        if destino == "LOST" {
            paso = .perder
        } else if destino == etapa {
            volver()
        } else {
            modelo.mover(o, a: destino)
        }
    }
}

/// De qué es, cuánto y para cuándo: al crear la oportunidad y al corregirla.
private struct DatosDeOportunidadView: View {
    @ObservedObject var modelo: VentasModelo
    let titulo: String
    let boton: String
    let nota: String?
    @State var que: String
    @State var valor: String
    @State var cierre: String
    let onVolver: () -> Void
    let onGuardar: (String, String, String) -> Void

    var body: some View {
        let falta = VentasReglas.faltaEnOportunidad(titulo: que, valor: valor)
        NxSheet(
            title: titulo,
            cancelLabel: "Volver",
            actionLabel: boton,
            actionEnabled: falta == nil && !modelo.guardando,
            actionLoading: modelo.guardando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: modelo.guardando,
            onCancel: onVolver,
            onAction: { onGuardar(que.trimmingCharacters(in: .whitespacesAndNewlines), valor, cierre) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let nota { NotaDeVentas(texto: nota) }
                CampoDelineado(etiqueta: "De qué es", texto: $que, multilinea: true, maxLargo: 220)
                CampoDelineado(etiqueta: "Monto estimado, en pesos sin IVA (opcional)", texto: $valor, teclado: .decimalPad, maxLargo: 16)
                NxFechaCampo(label: "Cierre esperado (opcional)", value: $cierre)
                ErrorEnHoja(texto: modelo.errorHoja)
            }
        }
    }
}

/// Perder siempre pide el motivo: sirve para vender mejor.
private struct MotivoDePerdidaView: View {
    @ObservedObject var modelo: VentasModelo
    let titulo: String
    let quien: String
    let onVolver: () -> Void
    let onGuardar: (String) -> Void
    @State private var motivo = ""

    var body: some View {
        let listo = VentasReglas.limpio(motivo)
        NxSheet(
            title: titulo,
            cancelLabel: "Volver",
            actionLabel: "Guardar",
            actionEnabled: listo != nil && !modelo.guardando,
            actionLoading: modelo.guardando,
            disabledReason: listo == nil ? "Di por qué se perdió" : nil,
            size: .alta,
            dismissDisabled: modelo.guardando,
            onCancel: onVolver,
            onAction: { if let listo { onGuardar(listo) } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NotaDeVentas(texto: quien)
                CampoDelineado(etiqueta: "Por qué se perdió", texto: $motivo, multilinea: true, minLineas: 3, maxLargo: 300)
                NotaDeVentas(texto: "Precio, tiempo, ya compró con otro… Lo ve dirección para vender mejor.")
                ErrorEnHoja(texto: modelo.errorHoja)
            }
        }
    }
}

// MARK: - Seguimientos

/// Cómo y cuándo sigue: atajos de un toque; el día y la hora exactos, si hacen falta.
private struct CamposDeSeguimiento: View {
    @Binding var tipo: String
    @Binding var dia: String
    @Binding var hora: String
    @Binding var nota: String
    let hoy: String

    var body: some View {
        RotuloDeVentas(texto: "Cómo")
        OpcionesEnChips(opciones: VentasReglas.tipos, elegida: tipo) { tipo = $0 }
        RotuloDeVentas(texto: "Cuándo")
        OpcionesEnChips(
            opciones: VentasReglas.atajos.map { (valor: VentasReglas.diaEn($0.valor, hoy: hoy), texto: $0.texto) }, elegida: dia
        ) { dia = $0 }
        HStack(spacing: NxSpacing.s) {
            NxFechaCampo(label: "Día", value: $dia, permitirLimpiar: false, fondoEtiqueta: NxColors.elevada)
            NxHoraCampo(label: "Hora", value: $hora, fondoEtiqueta: NxColors.elevada)
        }
        CampoDelineado(etiqueta: "Qué hay que hablar (opcional)", texto: $nota, multilinea: true, maxLargo: 1000)
    }
}

private struct AgendarView: View {
    @ObservedObject var modelo: VentasModelo
    let quien: String
    let previo: SeguimientoVenta?
    let onVolver: () -> Void
    let onGuardar: (NuevoSeguimiento) -> Void

    @State private var tipo: String
    @State private var dia: String
    @State private var hora = "12:00"
    @State private var nota: String

    init(
        modelo: VentasModelo, quien: String, previo: SeguimientoVenta?, onVolver: @escaping () -> Void,
        onGuardar: @escaping (NuevoSeguimiento) -> Void
    ) {
        self.modelo = modelo
        self.quien = quien
        self.previo = previo
        self.onVolver = onVolver
        self.onGuardar = onGuardar
        _tipo = State(initialValue: previo?.tipo ?? "llamada")
        _dia = State(initialValue: VentasReglas.diaEn(1, hoy: modelo.hoy))
        _nota = State(initialValue: previo?.nota ?? "")
    }

    var body: some View {
        let falta = VentasReglas.faltaEnDia(dia, hoy: modelo.hoy)
        NxSheet(
            title: "Agendar seguimiento",
            cancelLabel: "Volver",
            actionLabel: "Agendar",
            actionEnabled: falta == nil && !modelo.guardando,
            actionLoading: modelo.guardando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: modelo.guardando,
            onCancel: onVolver,
            onAction: { onGuardar(NuevoSeguimiento(tipo: tipo, cuando: VentasReglas.instante(dia: dia, hora: hora), nota: nota)) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NotaDeVentas(texto: previo == nil ? quien : "\(quien). Ya había uno pendiente: el nuevo lo reemplaza.")
                CamposDeSeguimiento(tipo: $tipo, dia: $dia, hora: $hora, nota: $nota, hoy: modelo.hoy)
                ErrorEnHoja(texto: modelo.errorHoja)
            }
        }
    }
}

/// Se buscó a la persona: qué dijo y cuándo sigue. Sin siguiente paso el prospecto se enfría; por eso viene puesto.
struct SeguimientoHechoView: View {
    @ObservedObject var modelo: VentasModelo
    let s: SeguimientoPendiente

    @State private var resultado = ""
    @State private var conSiguiente = true
    @State private var tipo: String
    @State private var dia: String
    @State private var hora = "12:00"
    @State private var nota = ""

    init(modelo: VentasModelo, s: SeguimientoPendiente) {
        self.modelo = modelo
        self.s = s
        _tipo = State(initialValue: s.tipo ?? "llamada")
        _dia = State(initialValue: VentasReglas.diaEn(3, hoy: modelo.hoy))
    }

    private var falta: String? {
        if VentasReglas.limpio(resultado) == nil { return "Anota en una línea qué te dijo" }
        return conSiguiente ? VentasReglas.faltaEnDia(dia, hoy: modelo.hoy) : nil
    }

    var body: some View {
        NxSheet(
            title: s.quien ?? "Seguimiento",
            cancelLabel: "Cerrar",
            actionLabel: "Hecho",
            actionEnabled: falta == nil && !modelo.guardando,
            actionLoading: modelo.guardando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: modelo.guardando,
            onCancel: { modelo.cerrar() },
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let que = VentasReglas.limpio(s.nota) ?? VentasReglas.limpio(s.de) { NotaDeVentas(texto: que) }
                ContactoDeVentas(telefono: s.telefono, correo: s.correo)
                RotuloDeVentas(texto: "¿Qué te dijo?")
                OpcionesEnChips(opciones: VentasReglas.respuestas.map { (valor: $0, texto: $0) }, elegida: resultado) { resultado = $0 }
                CampoDelineado(etiqueta: "Resultado", texto: $resultado, multilinea: true, minLineas: 2, maxLargo: 1000)
                RotuloDeVentas(texto: "Qué sigue")
                OpcionesEnChips(
                    opciones: [(valor: true, texto: "Agendar el siguiente"), (valor: false, texto: "Nada por ahora")], elegida: conSiguiente
                ) { conSiguiente = $0 }
                if conSiguiente { CamposDeSeguimiento(tipo: $tipo, dia: $dia, hora: $hora, nota: $nota, hoy: modelo.hoy) }
                ErrorEnHoja(texto: modelo.errorHoja)
            }
        }
    }

    private func guardar() {
        let siguiente = conSiguiente
            ? NuevoSeguimiento(tipo: tipo, cuando: VentasReglas.instante(dia: dia, hora: hora), nota: nota)
            : nil
        modelo.hecho(s, resultado: resultado.trimmingCharacters(in: .whitespacesAndNewlines), siguiente: siguiente)
    }
}
