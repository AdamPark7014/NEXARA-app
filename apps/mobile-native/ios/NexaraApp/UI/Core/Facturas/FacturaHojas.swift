import SwiftUI

// Las hojas de una factura — espejo de `FacturaHojas.kt`. El error de un envío sale dentro de la hoja abierta, que no se cierra
// ni pierde lo llenado.

/// Una pregunta con sus opciones a la vista: con una mano es más rápido que un menú.
struct OpcionesDeFactura: View {
    let titulo: String
    let opciones: [FacturasReglas.Opcion]
    let elegida: String
    var conClave = false
    let onElegir: (String) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(titulo)
                .font(NxType.labelLarge)
                .foregroundStyle(NxColors.fg2)
            OpcionesEnChips(
                opciones: opciones.map { (valor: $0.valor, texto: conClave ? "\($0.valor) · \($0.texto)" : $0.texto) },
                elegida: elegida,
                onElegir: onElegir
            )
        }
    }
}

struct HojaTimbrarFactura: View {
    @ObservedObject var modelo: FacturaModelo
    let factura: Factura

    var body: some View {
        let c = modelo.conexion
        let retoma = factura.timbradoAtorado == true
        NxSheet(
            title: retoma ? "Retomar timbrado" : "¿Timbrar esta factura?",
            actionLabel: retoma ? "Retomar timbrado" : "Timbrar CFDI",
            actionEnabled: !FacturasReglas.timbradoBloqueado(c),
            actionLoading: modelo.ocupado,
            dismissDisabled: modelo.ocupado,
            onCancel: { modelo.cerrar() },
            onAction: { modelo.timbrar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text("\(FacturasReglas.folio(factura)) · \(FacturasReglas.pesos(factura.totalAmount))")
                    .font(NxType.titleMedium)
                    .foregroundStyle(NxColors.fg)
                NotaDeFactura(texto: "Se emite a nombre de \(FacturasReglas.quien(factura)). Ya timbrada no se edita: para corregirla hay que cancelarla ante el SAT.")
                if let c, c.estado == "conectado" { NotaDeFactura(texto: FacturasReglas.textoDeTimbrado(c)) }
                if modelo.ocupado { NotaDeFactura(texto: "Puede tardar hasta un minuto. No cierres la app.") }
                ErrorEnHoja(texto: modelo.errorAccion ?? (c?.estado == "conectado" ? nil : c?.mensaje))
            }
        }
    }
}

struct HojaPagarFactura: View {
    @ObservedObject var modelo: FacturaModelo
    let factura: Factura

    @State private var monto: String
    @State private var fecha = NxHoraMexico.hoy()
    @State private var metodo = "SPEI"
    @State private var referencia = ""
    @State private var notas = ""
    @State private var cuenta = ""
    @State private var complemento = true

    init(modelo: FacturaModelo, factura: Factura) {
        self.modelo = modelo
        self.factura = factura
        _monto = State(initialValue: Dinero.textoApi(FacturasReglas.saldo(factura)))
    }

    private var saldo: Int { FacturasReglas.saldo(factura) }
    private var centavos: Int { Dinero.parsearCentavos(monto) ?? 0 }
    private var conComplemento: Bool {
        FacturasReglas.esIngreso(factura) && factura.satPaymentMethod == "PPD" && FacturasReglas.timbrada(factura)
    }
    private var problema: String? {
        if centavos <= 0 { return "Escribe cuánto se pagó" }
        return centavos > saldo ? "Falta por pagar \(Dinero.pesos(saldo))" : nil
    }
    private var cuentas: [FacturasReglas.Opcion] {
        modelo.cuentas.compactMap { c in
            guard let id = c.id else { return nil }
            var partes: [String] = []
            for parte in [c.name, c.bankName].compactMap({ FacturasReglas.limpio($0) }) where !partes.contains(parte) { partes.append(parte) }
            return (valor: String(id), texto: partes.joined(separator: " · "))
        }
    }

    var body: some View {
        NxSheet(
            title: "Registrar pago",
            actionLabel: "Registrar pago",
            actionEnabled: problema == nil,
            actionLoading: modelo.ocupado,
            disabledReason: problema,
            size: .alta,
            dismissDisabled: modelo.ocupado,
            onCancel: { modelo.cerrar() },
            onAction: { registrar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                CampoImporte(titulo: "Monto", crudo: $monto, ayuda: "Pendiente \(Dinero.pesos(saldo))", error: problema)
                NxFechaCampo(label: "Fecha del pago", value: $fecha, permitirLimpiar: false, fondoEtiqueta: NxColors.surface)
                OpcionesDeFactura(titulo: "Cómo se pagó", opciones: FacturasReglas.metodosDePago, elegida: metodo) { metodo = $0 }
                // Quien no ve bancos recibe la lista vacía: el campo no sale.
                if !cuentas.isEmpty {
                    OpcionesDeFactura(titulo: "Cuenta (opcional)", opciones: cuentas, elegida: cuenta) { cuenta = cuenta == $0 ? "" : $0 }
                }
                CampoDelineado(etiqueta: "Referencia (opcional)", texto: $referencia, maxLargo: 100)
                CampoDelineado(etiqueta: "Notas (opcional)", texto: $notas, multilinea: true, maxLargo: 500)
                if conComplemento {
                    Toggle(isOn: $complemento) {
                        Text("Timbrar el complemento de pago")
                            .font(NxType.bodyLarge)
                            .foregroundStyle(NxColors.fg)
                    }
                    .tint(NxColors.brand)
                }
                ErrorEnHoja(texto: modelo.errorAccion)
            }
        }
        .task { await modelo.cargarCuentas() }
    }

    private func registrar() {
        modelo.pagar(FacturaPagoCuerpo(
            amount: Dinero.aApi(centavos),
            paymentDate: fecha,
            method: metodo,
            reference: FacturasReglas.limpio(referencia),
            notes: FacturasReglas.limpio(notas),
            bankAccountId: Int(cuenta),
            stampComplement: conComplemento ? complemento : nil
        ))
    }
}

struct HojaEnviarFactura: View {
    @ObservedObject var modelo: FacturaModelo
    let pago: FacturaPago?

    @State private var correo: String
    @State private var copias = ""
    @State private var mensaje = ""

    init(modelo: FacturaModelo, factura: Factura, pago: FacturaPago?) {
        self.modelo = modelo
        self.pago = pago
        let ultimo = factura.emailSentTo ?? ""
        _correo = State(initialValue: FacturasReglas.correoValido(ultimo) ? ultimo : (factura.correoSugerido ?? ""))
    }

    var body: some View {
        let correoMalo = FacturasReglas.limpio(correo) != nil && !FacturasReglas.correoValido(correo)
        let copiaMala = FacturasReglas.correos(copias).first { !FacturasReglas.correoValido($0) }
        NxSheet(
            title: pago == nil ? "Enviar factura" : "Enviar complemento",
            actionLabel: "Enviar",
            actionEnabled: FacturasReglas.correoValido(correo) && copiaMala == nil,
            actionLoading: modelo.ocupado,
            size: .alta,
            dismissDisabled: modelo.ocupado,
            onCancel: { modelo.cerrar() },
            onAction: { modelo.enviar(pagoId: pago?.id, correo: correo, copias: copias, mensaje: mensaje) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                CampoDelineado(
                    etiqueta: "Correo", texto: $correo, error: correoMalo ? "Revisa el correo" : nil,
                    ayuda: "Van adjuntos el PDF y el XML", teclado: .emailAddress
                )
                CampoDelineado(
                    etiqueta: "Con copia (opcional)", texto: $copias, error: copiaMala.map { "Revisa «\($0)»" }, teclado: .emailAddress
                )
                CampoDelineado(etiqueta: "Mensaje (opcional)", texto: $mensaje, multilinea: true, minLineas: 3, maxLargo: 1_000)
                ErrorEnHoja(texto: modelo.errorAccion)
            }
        }
    }
}

struct HojaCancelarFactura: View {
    @ObservedObject var modelo: FacturaModelo
    let factura: Factura
    let pago: FacturaPago?

    @State private var motivo = "02"
    @State private var sustituto = ""

    var body: some View {
        let problema = FacturasReglas.problemaDeCancelacion(motivo, sustituto)
        NxSheet(
            title: pago == nil ? "Cancelar ante el SAT" : "Cancelar complemento",
            cancelLabel: "Volver",
            actionLabel: pago == nil ? "Cancelar factura" : "Cancelar complemento",
            actionEnabled: problema == nil,
            actionLoading: modelo.ocupado,
            disabledReason: problema,
            size: .alta,
            dismissDisabled: modelo.ocupado,
            onCancel: { modelo.cerrar() },
            onAction: { modelo.cancelar(pagoId: pago?.id, motivo: motivo, sustituto: sustituto) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text(pago.map { "Pago de \(FacturasReglas.pesos($0.amount))" } ?? FacturasReglas.folio(factura))
                    .font(NxType.titleMedium)
                    .foregroundStyle(NxColors.fg)
                NotaDeFactura(texto: pago == nil
                    ? "No se puede deshacer. Si el SAT pide la aceptación del cliente, la factura sigue vigente hasta que conteste."
                    : "No se puede deshacer. El pago sigue registrado y podrás timbrar otro complemento.")
                OpcionesDeFactura(titulo: "Motivo", opciones: FacturasReglas.motivos, elegida: motivo, conClave: true) { motivo = $0 }
                if motivo == "01" {
                    CampoDelineado(
                        etiqueta: "Folio fiscal que la sustituye", texto: $sustituto,
                        ayuda: "Primero timbra la factura correcta y pega aquí su folio fiscal."
                    )
                }
                ErrorEnHoja(texto: modelo.errorAccion)
            }
        }
    }
}

struct HojaNotaDeCredito: View {
    @ObservedObject var modelo: FacturaModelo
    let factura: Factura

    @State private var cuanto = "total"
    @State private var monto = ""
    @State private var motivo = ""

    var body: some View {
        let total = FacturasReglas.centavos(factura.totalAmount)
        let centavos = Dinero.parsearCentavos(monto) ?? 0
        let deMas = cuanto == "parte" && centavos > total
        NxSheet(
            title: "Nota de crédito",
            actionLabel: "Crear borrador",
            actionEnabled: cuanto == "total" || (centavos > 0 && centavos <= total),
            actionLoading: modelo.ocupado,
            size: .alta,
            dismissDisabled: modelo.ocupado,
            onCancel: { modelo.cerrar() },
            onAction: { modelo.acreditar(importe: cuanto == "total" ? nil : Dinero.aApi(centavos), motivo: motivo) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                NotaDeFactura(texto: "Queda en borrador, relacionada con \(FacturasReglas.folio(factura)). Se aplica cuando la timbres.")
                OpcionesDeFactura(titulo: "¿Por cuánto?", opciones: [("total", "Toda la factura"), ("parte", "Una parte")], elegida: cuanto) {
                    cuanto = $0
                }
                if cuanto == "parte" {
                    CampoImporte(titulo: "Importe con IVA", crudo: $monto, ayuda: nil, error: deMas ? "La factura es de \(Dinero.pesos(total))" : nil)
                }
                CampoDelineado(etiqueta: "Motivo (opcional)", texto: $motivo, maxLargo: 200)
                ErrorEnHoja(texto: modelo.errorAccion)
            }
        }
    }
}

/// Eliminar el borrador o eximir el cotejo: qué va a pasar y un botón.
struct HojaConfirmarFactura: View {
    @ObservedObject var modelo: FacturaModelo
    let titulo: String
    let cancelar: String
    let accion: String
    let nota: String
    let onAccion: () -> Void

    var body: some View {
        NxSheet(
            title: titulo,
            cancelLabel: cancelar,
            actionLabel: accion,
            actionLoading: modelo.ocupado,
            dismissDisabled: modelo.ocupado,
            onCancel: { modelo.cerrar() },
            onAction: onAccion
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                NotaDeFactura(texto: nota)
                ErrorEnHoja(texto: modelo.errorAccion)
            }
        }
    }
}

/// Un pago con su complemento: verlo, mandarlo, timbrarlo si falta o cancelarlo.
struct HojaDePagoDeFactura: View {
    @ObservedObject var modelo: FacturaModelo
    let factura: Factura
    let pago: FacturaPago
    let edita: Bool

    var body: some View {
        // Se relee tras cada acción: la hoja enseña el pago de ahora, no el de cuando se abrió.
        let p = (modelo.factura?.payments ?? []).first { $0.id == pago.id } ?? pago
        let falta = edita && FacturasReglas.faltaComplemento(modelo.factura ?? factura, p)
        let filas = RenglonDeFactura.conValor([
            ("Pago", "\(FacturasReglas.fechaLarga(p.paymentDate)) · \(FacturasReglas.metodoDePago(p.method))"),
            ("Referencia", p.reference),
            ("Notas", p.notes),
            ("Folio fiscal del complemento", p.cfdiPaymentUuid),
        ])
        NxSheet(
            title: FacturasReglas.pesos(p.amount),
            cancelLabel: "Cerrar",
            actionLabel: falta ? "Timbrar complemento" : nil,
            actionEnabled: !FacturasReglas.timbradoBloqueado(modelo.conexion),
            actionLoading: modelo.ocupado,
            dismissDisabled: modelo.ocupado,
            onCancel: { modelo.cerrar() },
            onAction: {
                if let id = p.id { modelo.timbrarComplemento(id) }
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                GrupoDeDatos(filas: filas)
                if falta {
                    NotaDeFactura(texto: "Esta factura es a parcialidades: cada pago lleva su complemento ante el SAT.")
                } else if FacturasReglas.limpio(p.cfdiPaymentUuid) != nil {
                    GrupoDeAcciones(acciones: acciones(p), habilitado: !modelo.ocupado && !modelo.bajando)
                }
                ErrorEnHoja(texto: modelo.errorAccion)
            }
        }
    }

    private func acciones(_ p: FacturaPago) -> [AccionDeFactura] {
        var lista = [
            AccionDeFactura("Ver PDF") { modelo.bajar("pdf", pagoId: p.id) },
            AccionDeFactura("Compartir XML") { modelo.bajar("xml", pagoId: p.id) },
        ]
        if edita {
            lista.append(AccionDeFactura("Enviar al cliente") { modelo.abrir(.enviar(p)) })
            lista.append(AccionDeFactura("Cancelar complemento", peligro: true) { modelo.abrir(.cancelar(p)) })
        }
        return lista
    }
}

/// El XML no se lee en el teléfono: se comparte o se guarda con su nombre.
struct HojaXmlDeFactura: View {
    let documento: DocumentoDeFactura
    let onCerrar: () -> Void

    @State private var archivo: URL?
    @State private var fallo = false

    var body: some View {
        NxSheet(title: "XML", cancelLabel: "Cerrar", onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                NotaDeFactura(texto: "\(documento.titulo).xml es el archivo con validez fiscal. Mándalo o guárdalo en Archivos.")
                if let archivo {
                    ShareLink(item: archivo) { Label("Compartir XML", systemImage: "square.and.arrow.up") }
                        .buttonStyle(NxPrimaryButtonStyle())
                }
                ErrorEnHoja(texto: fallo ? "No se pudo preparar el archivo para compartir." : nil)
            }
        }
        .task {
            archivo = try? NxArchivoTemporal.escribir(documento.data, nombre: documento.titulo, extensionPorOmision: "xml")
            fallo = archivo == nil
        }
    }
}
