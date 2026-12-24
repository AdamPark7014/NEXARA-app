import SwiftUI

/// Corregir un gasto propio (tanda 2 de «funciones que faltan», 20-12-2026). Quien CREÓ el gasto puede cambiar concepto,
/// importe, categoría, fecha, si se repite y —con una foto nueva— el comprobante, mientras siga «Por aprobar» y nadie lo
/// haya tocado (`PATCH expenses/:id`). Antes la ficha decía «Corregir, borrar y sacar reportes: en la computadora».
///
/// Las reglas son puras (se prueban en `GastosEdicionTests`); la hoja es una `NxSheet` como la del alta.
enum GastosEdicionRules {

    /// Lo que se ve y se teclea en la hoja. El importe va como texto crudo («1250.00»), igual que en el alta.
    struct Borrador: Equatable {
        var concepto: String
        var importe: String
        var categoria: String
        var recurrente: Bool
        /// `YYYY-MM-DD` del día del gasto; vacío si la fila no trae una fecha legible.
        var fecha: String
    }

    private static func limpio(_ texto: String?) -> String {
        (texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// La categoría de la lista que acepta el servidor; lo que no reconoce cae en «Otro», como hace `normalizeCategory`.
    static func categoriaVigente(_ valor: String?) -> String {
        let buscada = limpio(valor)
        if let igual = GastosRules.categorias.first(where: { $0.caseInsensitiveCompare(buscada) == .orderedSame }) {
            return igual
        }
        return "Otro"
    }

    /// El gasto tal como está guardado, listo para editarse.
    static func borrador(de gasto: Gasto) -> Borrador {
        let concepto = limpio(gasto.concepto).isEmpty ? limpio(gasto.razonGasto) : limpio(gasto.concepto)
        let importe = GastosRules.centavos(gasto.montoSolicitado).map { Dinero.textoApi($0) } ?? ""
        return Borrador(
            concepto: concepto,
            importe: importe,
            categoria: categoriaVigente(gasto.categoria),
            recurrente: gasto.esRecurrente ?? false,
            fecha: GastosRules.fechaDelGasto(gasto)?.valorApi ?? ""
        )
    }

    /// Los días que ofrece la hoja: los del alta (hoy y tres atrás) y, si el gasto es de más atrás, su día actual al
    /// principio para poder dejarlo como está. Cualquier otro se elige en «Otra fecha».
    static func opcionesDeFecha(original: Borrador, hoy: Date? = nil) -> [GastosRules.OpcionFecha] {
        let dias = GastosRules.opcionesDeFecha(hoy: hoy)
        guard let actual = GastosRules.fecha(original.fecha), !dias.contains(where: { $0.dia == actual }) else { return dias }
        let etiqueta = GastosRules.corta(actual, ahora: hoy) + " · la actual"
        return [GastosRules.OpcionFecha(dia: actual, etiqueta: etiqueta)] + dias
    }

    /// Lo que cuenta para saber si hubo cambios: texto recortado e importe en centavos («1250» = «1,250.00»).
    private struct Huella: Equatable {
        let concepto: String
        let centavos: Int?
        let categoria: String
        let recurrente: Bool
        let fecha: String
    }

    private static func huella(_ borrador: Borrador) -> Huella {
        Huella(
            concepto: limpio(borrador.concepto),
            centavos: Dinero.parsearCentavos(borrador.importe),
            categoria: borrador.categoria,
            recurrente: borrador.recurrente,
            fecha: borrador.fecha
        )
    }

    static func hayCambios(_ nuevo: Borrador, original: Borrador, fotoNueva: Bool) -> Bool {
        fotoNueva || huella(nuevo) != huella(original)
    }

    /// Lo que le falta a la hoja para poder guardar, en el orden del formulario; `nil` = lista. Son las mismas condiciones
    /// del alta (importe mayor que cero y concepto) y, además, que algo haya cambiado.
    static func falta(_ nuevo: Borrador, original: Borrador, fotoNueva: Bool) -> String? {
        if let falta = GastosRules.faltaParaRegistrar(concepto: nuevo.concepto, importe: nuevo.importe, tieneTicket: true) {
            return falta
        }
        if !hayCambios(nuevo, original: original, fotoNueva: fotoNueva) { return "Cambia algún dato para guardar" }
        return nil
    }

    /// La fecha que viaja: solo si cambió (`nil` = no se manda y el servidor conserva la que tiene).
    static func fechaParaEnviar(_ nuevo: Borrador, original: Borrador) -> String? {
        let dia = nuevo.fecha.trimmingCharacters(in: .whitespaces)
        guard !dia.isEmpty, dia != original.fecha else { return nil }
        return dia
    }

    static let pieFoto = "Opcional: toma otra foto solo si la que subiste está mal."
    static let avisoSenal = "Corregir necesita señal: el servidor revisa que nadie lo haya aprobado todavía."
}

/// La hoja «Editar gasto». Recibe el gasto, lo que hay que hacer al guardar (que lanza el API) y cómo cerrarse; el éxito
/// lo cuenta la pantalla de gastos (cinta y relectura) y el fallo, esta hoja con las palabras del servidor.
struct HojaEditarGasto: View {
    let onGuardar: (GastosEdicionRules.Borrador, CapturedGeoPhoto?) async throws -> Void
    let onCerrar: () -> Void

    private let original: GastosEdicionRules.Borrador

    @State private var concepto: String
    @State private var importe: String
    @State private var categoria: String
    @State private var recurrente: Bool
    @State private var diaElegido: String
    @State private var dias: [GastosRules.OpcionFecha]
    @State private var ticket: CapturedGeoPhoto?
    @State private var camaraAbierta = false
    @State private var enviando = false
    @State private var error: String?

    /// Cualquier día de antes, sin ir a la computadora.
    private var otraFecha: Binding<Date> {
        Binding(get: { NxHoraMexico.fecha(diaElegido) ?? NxClock.now }, set: { diaElegido = NxHoraMexico.dia($0) })
    }

    init(
        gasto: Gasto,
        onGuardar: @escaping (GastosEdicionRules.Borrador, CapturedGeoPhoto?) async throws -> Void,
        onCerrar: @escaping () -> Void
    ) {
        let inicial = GastosEdicionRules.borrador(de: gasto)
        self.original = inicial
        self.onGuardar = onGuardar
        self.onCerrar = onCerrar
        _concepto = State(initialValue: inicial.concepto)
        _importe = State(initialValue: inicial.importe)
        _categoria = State(initialValue: inicial.categoria)
        _recurrente = State(initialValue: inicial.recurrente)
        _diaElegido = State(initialValue: inicial.fecha)
        _dias = State(initialValue: GastosEdicionRules.opcionesDeFecha(original: inicial))
    }

    private var actual: GastosEdicionRules.Borrador {
        GastosEdicionRules.Borrador(
            concepto: concepto,
            importe: importe,
            categoria: categoria,
            recurrente: recurrente,
            fecha: diaElegido
        )
    }

    private var falta: String? {
        GastosEdicionRules.falta(actual, original: original, fotoNueva: ticket != nil)
    }

    var body: some View {
        NxSheet(
            title: "Editar gasto",
            actionLabel: "Guardar",
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: onCerrar,
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                VStack(alignment: .leading, spacing: NxSpacing.m) {
                    FinanzasCampoImporte(
                        etiqueta: "¿Cuánto?",
                        crudo: $importe,
                        ayuda: "Pesos, con IVA incluido.",
                        habilitado: !enviando,
                        fondo: NxColors.surface
                    )
                    FinanzasCampoContorno(
                        etiqueta: "¿En qué se gastó?",
                        texto: $concepto,
                        multilinea: true,
                        lineasMinimas: 2,
                        habilitado: !enviando,
                        fondo: NxColors.surface
                    )
                }

                NxFormGroup(header: "Categoría") {
                    NxChoiceList(
                        opciones: GastosRules.categorias.map { NxOpcion(id: $0, titulo: $0) },
                        seleccion: categoria,
                        habilitado: !enviando
                    ) { categoria = $0 }
                }

                NxFormGroup(header: "¿Cuándo?") {
                    NxChoiceList(
                        opciones: dias.map { NxOpcion(id: $0.id, titulo: $0.etiqueta) },
                        seleccion: diaElegido,
                        habilitado: !enviando
                    ) { diaElegido = $0 }
                    NxInsetDivider()
                    NxFormRow("Otra fecha", trailing: {
                        DatePicker("Otra fecha", selection: otraFecha, in: ...NxClock.now, displayedComponents: .date)
                            .labelsHidden()
                            .tint(NxColors.brand)
                            .environment(\.timeZone, NxHoraMexico.zona)
                            .environment(\.locale, Locale(identifier: "es_MX"))
                            .disabled(enviando)
                    })
                }

                NxFormGroup {
                    NxFormRow("Se repite cada mes", trailing: {
                        Toggle("Se repite cada mes", isOn: $recurrente)
                            .labelsHidden()
                            .tint(NxColors.brand)
                            .disabled(enviando)
                    })
                }

                GrupoDeFotoViatico(
                    titulo: "Foto del ticket",
                    pie: GastosEdicionRules.pieFoto,
                    foto: ticket,
                    textoTomar: "Cambiar la foto del ticket",
                    habilitado: !enviando,
                    onTomar: { camaraAbierta = true }
                )

                if let error {
                    NxStatusDot(text: error, color: NxColors.dangerText, fontSize: 13, fontWeight: .semibold, maxLines: 4)
                }

                Text(GastosEdicionRules.avisoSenal)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .fullScreenCover(isPresented: $camaraAbierta) {
            GeoPhotoCaptureView(
                title: "Foto del ticket",
                confirmLabel: "Usar esta foto",
                // Un ticket se fotografía donde caiga: la ubicación viaja si la hay, pero no bloquea el cambio.
                requireLocation: false,
                onConfirm: { foto in
                    ticket = foto
                    camaraAbierta = false
                    return nil
                },
                onCancel: { camaraAbierta = false }
            )
        }
        .accessibilityIdentifier("hoja-editar-gasto")
    }

    private func guardar() {
        guard falta == nil, !enviando else { return }
        enviando = true
        error = nil
        let borrador = actual
        let foto = ticket
        Task {
            do {
                try await onGuardar(borrador, foto)
                enviando = false
                onCerrar()
            } catch {
                enviando = false
                self.error = SolicitudPropiaRules.mensajeDeError(error, fallback: "No se pudo guardar el gasto")
            }
        }
    }
}
