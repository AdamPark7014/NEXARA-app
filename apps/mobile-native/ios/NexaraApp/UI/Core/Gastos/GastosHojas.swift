import SwiftUI

/// Las dos hojas de Gastos (`GastosHojas.kt`): la ficha de uno y el alta de
/// otro nuevo. Van en hojas porque ninguna es un sitio donde uno se quede: se
/// abren, se resuelve una cosa y se cierran volviendo a la lista.
///
/// Las dos son `NxSheet` (SISTEMA-APPS, ronda 2: una sola hoja modal): «Cancelar» o «Cerrar» arriba a la
/// izquierda, la acción única arriba a la derecha y, si está apagada, la hoja dice por qué. Dentro, grupos
/// blancos con filas separadas por una línea y selección visible; nada de recuadros dentro de recuadros ni
/// chips para elegir.

// MARK: - Ficha de un gasto

/// Una acción de la barra de la hoja (la única primaria de la hoja).
private struct AccionDeHoja {
    let etiqueta: String
    let habilitada: Bool
    let motivo: String?
    let ejecutar: () -> Void
}

/// La ficha de un gasto y lo que se puede decidir sobre él: **qué se compró y
/// cuánto**, **en qué va**, **dónde está el papel** y **qué puedo hacer**. El
/// comprobante se enseña aquí mismo: quien aprueba necesita mirar el ticket
/// antes de decir que sí.
///
/// La acción de arriba a la derecha es la que el estado permite: «Aprobar» sobre un pendiente,
/// «Marcar pagado» sobre uno aprobado, «Rechazar» cuando se está escribiendo el motivo. Rechazar es un
/// botón secundario dentro de la ficha. La autoridad sigue siendo el 403 del servidor.
struct HojaDeGasto: View {
    let clave: String
    @ObservedObject var modelo: GastosModelo
    let onCerrar: () -> Void

    /// El rechazo pide motivo, y se teclea aquí mismo.
    @State private var pidiendoMotivo = false
    @State private var motivo = ""
    /// Quien creó el gasto lo corrige o lo cancela desde su ficha (tanda 2, 20-12-2026).
    @State private var editando = false
    @State private var cancelando = false
    /// Contabilidad o dirección regresan la decisión (20-12-2026), si la API dice que sí.
    @State private var regresando = false
    @State private var confirmandoBorrar = false
    @State private var viendoHistorial = false
    /// «Marcar pagado» puede llevar el comprobante del pago (el PDF o la imagen de la transferencia): opcional.
    @State private var comprobante: ComprobanteAdjunto?
    @State private var camaraComprobante = false
    /// Pagar abre su paso: con un solo toque quedaba pagado sin decir cuándo ni con qué.
    @State private var pagando = false
    @State private var formaPago: GastosRules.FormaDePago?
    @State private var diasPago = GastosRules.opcionesDeFecha()
    @State private var diaPago = GastosRules.opcionesDeFecha().first?.id ?? ""
    @State private var referenciaPago = ""

    var body: some View {
        Group {
            if let gasto = modelo.gasto(clave: clave) {
                hoja(gasto)
            } else {
                // El gasto ya no está en la lista (otro lo borró): nada que enseñar.
                Color.clear.onAppear { onCerrar() }
            }
        }
    }

    private var motivoVacio: Bool {
        motivo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    /// La acción de la barra según el estado y lo que se esté haciendo; `nil` = solo se puede cerrar.
    private func accionPrincipal(_ gasto: Gasto) -> AccionDeHoja? {
        guard let id = gasto.idServidor, modelo.puedeDecidir else { return nil }
        if pidiendoMotivo {
            return AccionDeHoja(
                etiqueta: "Rechazar",
                habilitada: !motivoVacio && !modelo.enviando,
                motivo: "Escribe por qué se rechaza",
                ejecutar: { modelo.rechazar(id, motivo: motivo) }
            )
        }
        if GastosRules.puedeAutorizar(gasto) {
            // Un gasto mío o de más de $5,000 sin ser dirección: no se ofrece «Aprobar» (la hoja dice por qué).
            if modelo.motivoNoAprobar(gasto) != nil { return nil }
            return AccionDeHoja(etiqueta: "Aprobar", habilitada: !modelo.enviando, motivo: nil, ejecutar: { modelo.autorizar(id) })
        }
        if GastosRules.puedePagar(gasto) {
            guard pagando else {
                return AccionDeHoja(etiqueta: "Marcar pagado", habilitada: !modelo.enviando, motivo: nil, ejecutar: { pagando = true })
            }
            return AccionDeHoja(
                etiqueta: "Confirmar pago",
                habilitada: formaPago != nil && !modelo.enviando,
                motivo: formaPago == nil ? "Elige con qué se pagó" : nil,
                ejecutar: { confirmarPago(id) }
            )
        }
        return nil
    }

    private func confirmarPago(_ id: Int) {
        guard let formaPago else { return }
        let referencia = referenciaPago.trimmingCharacters(in: .whitespacesAndNewlines)
        let pago = PagoDeGasto(
            fechaPago: diaPago,
            formaPago: formaPago.rawValue,
            referenciaPago: referencia.isEmpty ? nil : String(referencia.prefix(GastosRules.referenciaMax))
        )
        modelo.marcarPagado(id, pago: pago, comprobante: comprobante)
    }

    /// Se está registrando el pago de este gasto (deja de valer en cuanto queda pagado).
    private func enPago(_ gasto: Gasto) -> Bool {
        gasto.idServidor != nil && modelo.puedeDecidir && pagando && !pidiendoMotivo && GastosRules.puedePagar(gasto)
    }

    private func tituloDeHoja(_ gasto: Gasto) -> String {
        if pidiendoMotivo { return "Rechazar gasto" }
        return enPago(gasto) ? "Registrar el pago" : "Gasto"
    }

    /// «Otra fecha» queda vacía mientras el día elegido ya sale en los botones de arriba.
    private var otraFechaPago: Binding<String> {
        Binding(
            get: { diasPago.contains { $0.id == diaPago } ? "" : diaPago },
            set: { diaPago = $0 }
        )
    }

    private func rechazable(_ gasto: Gasto) -> Bool {
        gasto.idServidor != nil && modelo.puedeDecidir && !pidiendoMotivo && GastosRules.puedeAutorizar(gasto)
    }

    @ViewBuilder
    private func hoja(_ gasto: Gasto) -> some View {
        let accion = accionPrincipal(gasto)
        NxSheet(
            title: tituloDeHoja(gasto),
            // «Cancelar» junto a «Aprobar» se leía como cancelar el gasto; solo se cancela lo que se está escribiendo.
            cancelLabel: pidiendoMotivo ? "Cancelar" : "Cerrar",
            actionLabel: accion?.etiqueta,
            actionEnabled: accion?.habilitada ?? false,
            actionLoading: modelo.enviando,
            disabledReason: accion?.motivo,
            // Fijo abajo: dentro de la ficha quedaba escondido bajo el comprobante.
            destructiveLabel: rechazable(gasto) ? "Rechazar" : nil,
            onDestructive: { pidiendoMotivo = true },
            size: .alta,
            dismissDisabled: modelo.enviando,
            onCancel: onCerrar,
            onAction: accion?.ejecutar
        ) {
            ficha(gasto)
        }
        .fullScreenCover(isPresented: $camaraComprobante) {
            GeoPhotoCaptureView(
                title: "Comprobante del pago",
                confirmLabel: "Usar esta foto",
                // El comprobante se fotografía donde sea: la ubicación no bloquea el pago.
                requireLocation: false,
                onConfirm: { foto in
                    comprobante = ComprobanteReglas.desde(foto: foto)
                    camaraComprobante = false
                    return nil
                },
                onCancel: { camaraComprobante = false }
            )
        }
        .sheet(isPresented: $editando) {
            if let id = gasto.idServidor {
                HojaEditarGasto(
                    gasto: gasto,
                    onGuardar: { borrador, foto in
                        let original = GastosEdicionRules.borrador(de: gasto)
                        try await modelo.corregirPropio(
                            id,
                            borrador: borrador,
                            fecha: GastosEdicionRules.fechaParaEnviar(borrador, original: original),
                            ticket: foto
                        )
                    },
                    onCerrar: { editando = false }
                )
            }
        }
        .sheet(isPresented: $regresando) {
            if let id = gasto.idServidor {
                let reabrir = gasto.puedeRegresar?.reabrirPago == true
                HojaRegresarDecision(
                    reabrirPago: reabrir,
                    sujeto: "El gasto",
                    onConfirmar: { motivo in try await modelo.regresarDecision(id, motivo: motivo, reabrirPago: reabrir) },
                    onListo: { regresando = false },
                    onCerrar: { regresando = false }
                )
            }
        }
        .sheet(isPresented: $cancelando) {
            if let id = gasto.idServidor {
                HojaCancelarSolicitud(
                    titulo: "Cancelar gasto",
                    resumen: GastosRules.conceptoTexto(gasto) + " · " + GastosRules.montoTexto(gasto),
                    onConfirmar: { motivo in try await modelo.cancelarPropio(id, motivo: motivo) },
                    onListo: { cancelando = false },
                    onCerrar: { cancelando = false }
                )
            }
        }
    }

    @ViewBuilder
    private func ficha(_ gasto: Gasto) -> some View {
        let estado = GastosRules.estadoDe(gasto)
        let faltaTicket = GastosRules.sinComprobante(gasto)
        let datos = Self.datos(gasto)
        // Mientras se escribe el motivo o el pago, lo demás de la ficha se quita.
        let enPaso = pidiendoMotivo || enPago(gasto)

        VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
            NxPanelShell(spacing: NxSpacing.s) {
                Text(GastosRules.conceptoTexto(gasto))
                    .font(NxType.titleMedium)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(3)
                    .fixedSize(horizontal: false, vertical: true)
                HStack(alignment: .center, spacing: 10) {
                    Text(GastosRules.montoTexto(gasto))
                        .font(NxFont.fijo(size: 28, weight: .bold).monospacedDigit())
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    NxStatusChip(text: GastosRules.etiquetaEstado(gasto), tone: GastosRules.tonoEstado(estado))
                }
            }

            if let actividad = gasto.actividad, let id = actividad.id, !enPaso, !GastosRules.esInterna(actividad.anNumber) {
                let nombre = [actividad.anNumber, actividad.titulo].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
                if !nombre.isEmpty { NxRenglonFicha(etiqueta: "Actividad", valor: nombre, ficha: .actividad(id), enHoja: true) }
            }

            // Al rechazar, el motivo sube junto al importe: el comprobante ya se vio.
            if !datos.isEmpty, !enPaso {
                NxFormGroup {
                    ForEach(Array(datos.enumerated()), id: \.offset) { indice, dato in
                        if indice > 0 { NxInsetDivider() }
                        NxFormRow(dato.etiqueta, trailing: {
                            Text(dato.valor)
                                .font(NxType.titleSmall)
                                .foregroundStyle(NxColors.fg)
                                .multilineTextAlignment(.trailing)
                        })
                    }
                }
            }

            if enPaso {
                EmptyView()
            } else if faltaTicket {
                NxFormGroup(header: "Comprobante", footer: "Para deducirlo hace falta también su factura.") {
                    NxFormRow("Este gasto no tiene comprobante", trailing: {
                        Image(systemName: "exclamationmark.circle")
                            .font(.system(size: 17, weight: .regular))
                            .foregroundStyle(NxColors.dangerText)
                            .accessibilityHidden(true)
                    })
                }
            } else {
                NxFormGroup(header: "Comprobante") {
                    NxFotoQueAbre(url: gasto.ticketEvidenciaUrl, titulo: "Comprobante") {
                        AuthenticatedImage(
                            url: gasto.ticketEvidenciaUrl,
                            contentMode: .fit,
                            background: NxColors.sunken
                        )
                        .frame(maxWidth: .infinity)
                        .frame(height: 240)
                        .accessibilityLabel("Comprobante del gasto")
                    }
                }
            }

            if gasto.idServidor != nil {
                if modelo.puedeDecidir {
                    acciones(gasto)
                } else if let sigue = GastosRules.quienSigue(gasto) {
                    Text(sigue)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
            }

            // Quién lo pidió, lo aprobó y lo pagó, y cuándo.
            if modelo.veHistorial, let id = gasto.idServidor, !enPaso {
                Button { viendoHistorial = true } label: { HistorialEnlaceTarjeta() }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("gasto-historial")
                    .sheet(isPresented: $viendoHistorial) {
                        NavigationStack {
                            ExpedienteHistorialView(
                                tipo: "Expense",
                                registroId: id,
                                encabezado: GastosRules.conceptoTexto(gasto),
                                etiquetaRegistro: "este gasto"
                            )
                            .nxBrandNavBar(title: "Historial")
                            .toolbar {
                                ToolbarItem(placement: .topBarLeading) {
                                    Button("Cerrar") { viendoHistorial = false }
                                        .tint(NxColors.brandText)
                                }
                            }
                        }
                    }
            }

            if gasto.idServidor != nil, !enPaso, gasto.puedeRegresar?.regresar == true {
                NxSecondaryButton(
                    RegresarDecisionRules.boton(reabrirPago: gasto.puedeRegresar?.reabrirPago == true),
                    enabled: !modelo.enviando,
                    fullWidth: true
                ) {
                    regresando = true
                }
                .accessibilityIdentifier("gasto-regresar")
            }

            if let id = gasto.idServidor, !enPago(gasto), !modelo.puedeCorregir(gasto), GastosRules.puedeBorrar(gasto, puedeDecidir: modelo.puedeDecidir) {
                NxTextButton("Eliminar gasto", tint: NxColors.dangerText) { confirmandoBorrar = true }
                    .disabled(modelo.enviando)
                    .confirmationDialog("¿Eliminar este gasto?", isPresented: $confirmandoBorrar, titleVisibility: .visible) {
                        Button("Eliminar gasto", role: .destructive) { modelo.borrar(id) }
                        Button("Cancelar", role: .cancel) {}
                    } message: {
                        Text("Sale de la lista y no se puede deshacer.")
                    }
            }

            // Quien lo creó puede corregirlo o retirarlo mientras siga por aprobar.
            if modelo.puedeCorregir(gasto) {
                accionesPropias
            }
        }
    }

    /// «Editar» y «Cancelar solicitud»: lo que se hace con un gasto propio antes de que lo revisen. El servidor vuelve a
    /// comprobar que sigue pendiente y que es suyo; si ya no, su respuesta se enseña en la hoja que se abre.
    private var accionesPropias: some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            NxSecondaryButton("Editar", systemImage: "pencil", enabled: !modelo.enviando, fullWidth: true) {
                editando = true
            }
            .accessibilityIdentifier("gasto-editar")
            NxSecondaryButton("Cancelar solicitud", enabled: !modelo.enviando, fullWidth: true, tint: NxColors.dangerText) {
                cancelando = true
            }
            .accessibilityIdentifier("gasto-cancelar")
            Text("Mientras esté por aprobar lo corriges o lo retiras; después lo decide contabilidad.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    /// Los datos que sí existen, en orden; con valor vacío **no se dibuja nada**: una ficha llena de «—»
    /// hace creer que faltan datos que no aplican.
    private static func datos(_ gasto: Gasto) -> [(etiqueta: String, valor: String)] {
        let candidatos: [(String, String?)] = [
            ("Fecha del gasto", GastosRules.fechaLarga(gasto.fechaGasto ?? gasto.fechaSolicitud)),
            ("Categoría", GastosRules.categoriaSiAporta(gasto)),
            ("De quién", GastosRules.solicitanteTexto(gasto)),
            ("Se repite cada mes", gasto.esRecurrente == true ? "Sí" : nil),
            ("Se pagó", GastosRules.pagoTexto(gasto)),
            ("Referencia del pago", gasto.referenciaPago),
            ("Lo pagó", gasto.pagadoPor?.nombre),
            (GastosRules.etiquetaDeFolio(gasto), gasto.contabilidadRef),
        ]
        return candidatos.compactMap { (par: (String, String?)) -> (etiqueta: String, valor: String)? in
            guard let texto = par.1?.trimmingCharacters(in: .whitespacesAndNewlines), !texto.isEmpty else { return nil }
            return (etiqueta: par.0, valor: texto)
        }
    }

    /// Lo que se puede hacer ahora mismo con este gasto. La acción primaria vive en la barra de la hoja;
    /// aquí solo va lo secundario (el motivo) y las explicaciones.
    @ViewBuilder
    private func acciones(_ gasto: Gasto) -> some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            errorDeAccion
            if pidiendoMotivo {
                FinanzasCampoContorno(
                    etiqueta: "¿Por qué se rechaza?",
                    texto: $motivo,
                    ayuda: "Sin motivo, quien lo pidió tendrá que preguntarlo.",
                    multilinea: true,
                    lineasMinimas: 2,
                    habilitado: !modelo.enviando,
                    fondo: NxColors.surface
                )
                Button("Mejor no") {
                    pidiendoMotivo = false
                    motivo = ""
                }
                .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText))
                .disabled(modelo.enviando)
            } else if GastosRules.puedeAutorizar(gasto) {
                // El servidor negaría esta aprobación (FIN-08): se dice por qué en vez de ofrecer un botón que falla.
                if let motivoNoAprobar = modelo.motivoNoAprobar(gasto) {
                    Text(motivoNoAprobar)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.warningText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            } else if enPago(gasto) {
                camposDelPago
            } else if GastosRules.puedePagar(gasto) {
                Text("Falta pagarlo. Al marcarlo dices cuándo y con qué, y queda en contabilidad con su folio.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                Text("Este gasto ya está cerrado; no queda nada por aprobar.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
        }
    }

    /// El paso de pagar: con qué, cuándo, la referencia y el papel. Solo la forma es obligatoria; el día ya viene en hoy.
    private var camposDelPago: some View {
        VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
            NxFormChips(
                header: "¿Con qué se pagó?",
                opciones: GastosRules.FormaDePago.allCases.map { NxOpcion(id: $0.rawValue, titulo: $0.etiqueta) },
                seleccion: formaPago?.rawValue ?? "",
                habilitado: !modelo.enviando
            ) { formaPago = GastosRules.FormaDePago(rawValue: $0) }
            NxFormChips(
                header: "¿Cuándo salió el dinero?",
                opciones: diasPago.map { NxOpcion(id: $0.id, titulo: $0.etiqueta) },
                seleccion: diaPago,
                habilitado: !modelo.enviando
            ) { diaPago = $0 }
            NxFechaCampo(
                label: "Otra fecha", value: otraFechaPago,
                permitirLimpiar: false, hasta: NxClock.now, fondoEtiqueta: NxColors.surface
            )
            .disabled(modelo.enviando)
            FinanzasCampoContorno(
                etiqueta: "Referencia o folio (opcional)",
                texto: $referenciaPago,
                habilitado: !modelo.enviando,
                fondo: NxColors.surface
            )
            // Casi siempre el comprobante de la transferencia llega como PDF del banco, no como foto.
            ComprobanteCampo(
                titulo: "Comprobante del pago (opcional)",
                pista: "El PDF o la imagen de la transferencia.",
                adjunto: $comprobante,
                habilitado: !modelo.enviando,
                onTomarFoto: { camaraComprobante = true }
            )
            Text("Queda en contabilidad con su folio. Después, solo el dueño puede reabrirlo.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
            NxTextButton("Volver al gasto") { pagando = false }
                .disabled(modelo.enviando)
        }
    }

    /// Lo que contestó el servidor cuando dijo que no. En Android sale en la
    /// cinta de la pantalla; aquí la hoja la taparía, así que se dice en la hoja.
    @ViewBuilder
    private var errorDeAccion: some View {
        if let error = modelo.errorAccion {
            NxStatusDot(text: error, color: NxColors.dangerText, fontSize: 13, fontWeight: .semibold, maxLines: 4)
        }
    }
}

// MARK: - Alta

/// El alta: cuánto, en qué, de cuándo y la foto del ticket. Es la razón de que
/// este módulo tenga pantalla en el teléfono. La foto se toma con la **misma
/// cámara en vivo de las evidencias** (`GeoPhotoCaptureView`, como en Viáticos);
/// no hay galería, porque el servidor exige comprobante.
///
/// «Registrar» (arriba a la derecha) dice qué falta mientras esté apagado, en vez de quedarse gris y callado.
struct HojaDeAltaDeGasto: View {
    @ObservedObject var modelo: GastosModelo
    let onCerrar: () -> Void

    @State private var importe = ""
    @State private var concepto = ""
    @State private var categoria = ""
    @State private var recurrente = false
    @State private var ticket: CapturedGeoPhoto?
    @State private var camaraAbierta = false
    /// Los días se fijan al abrir: si la hoja sigue abierta a medianoche, «Hoy»
    /// no cambia de significado a media captura.
    @State private var dias: [GastosRules.OpcionFecha]
    @State private var diaElegido: String
    /// «Otra fecha» queda vacía mientras el día elegido ya sale en los botones de arriba, igual que en Android.
    private var otraFecha: Binding<String> {
        Binding(
            get: { dias.contains { $0.id == diaElegido } ? "" : diaElegido },
            set: { diaElegido = $0 }
        )
    }

    init(modelo: GastosModelo, onCerrar: @escaping () -> Void) {
        _modelo = ObservedObject(wrappedValue: modelo)
        self.onCerrar = onCerrar
        let opciones = GastosRules.opcionesDeFecha()
        _dias = State(initialValue: opciones)
        _diaElegido = State(initialValue: opciones.first?.id ?? "")
    }

    private var falta: String? {
        GastosRules.faltaParaRegistrar(concepto: concepto, importe: importe, tieneTicket: ticket != nil)
            ?? (categoria.isEmpty ? "Elige la categoría" : nil)
    }

    var body: some View {
        let enviando = modelo.enviando
        NxSheet(
            title: "Registrar un gasto",
            actionLabel: "Registrar gasto",
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: onCerrar,
            onAction: registrar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                // Va primero: es obligatoria y al final quedaba escondida bajo el botón.
                fotoDelTicket(enviando: enviando)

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

                NxFormChips(
                    header: "Categoría",
                    opciones: GastosRules.categorias.map { NxOpcion(id: $0, titulo: $0) },
                    seleccion: categoria,
                    habilitado: !enviando
                ) { categoria = $0 }

                NxFormChips(
                    header: "¿Cuándo?",
                    opciones: dias.map { NxOpcion(id: $0.id, titulo: $0.etiqueta) },
                    seleccion: diaElegido,
                    habilitado: !enviando
                ) { diaElegido = $0 }

                NxFechaCampo(
                    label: "Otra fecha", value: otraFecha,
                    permitirLimpiar: false, hasta: NxClock.now, fondoEtiqueta: NxColors.surface
                )
                .disabled(enviando)

                NxFormGroup {
                    NxFormRow("Se repite cada mes", trailing: {
                        Toggle("Se repite cada mes", isOn: $recurrente)
                            .labelsHidden()
                            .tint(NxColors.brand)
                            .disabled(enviando)
                    })
                }

                if let error = modelo.errorAccion {
                    NxStatusDot(text: error, color: NxColors.dangerText, fontSize: 13, fontWeight: .semibold, maxLines: 4)
                }

                Text("Sin señal se guarda en la cola con su foto y sale solo al volver la red.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .fullScreenCover(isPresented: $camaraAbierta) {
            GeoPhotoCaptureView(
                title: "Foto del comprobante",
                confirmLabel: "Usar esta foto",
                // Un ticket se fotografía donde caiga —oficina, tienda, sótano—:
                // la ubicación viaja si la hay, pero no bloquea el gasto.
                requireLocation: false,
                onConfirm: { foto in
                    ticket = foto
                    camaraAbierta = false
                    return nil
                },
                onCancel: { camaraAbierta = false }
            )
        }
    }

    /// La foto, si ya hay, y la fila que abre la cámara (la misma de las evidencias).
    private func fotoDelTicket(enviando: Bool) -> some View {
        NxFormGroup(header: "Foto del comprobante", footer: "Obligatoria: el ticket, el recibo o la transferencia. Para deducirlo hace falta, además, su factura.") {
            if let ticket {
                Image(uiImage: ticket.image)
                    .resizable()
                    .scaledToFill()
                    .frame(maxWidth: .infinity)
                    .frame(height: 180)
                    .clipped()
                    .accessibilityLabel("Comprobante fotografiado")
                NxInsetDivider()
            }
            NxFormRow(ticket == nil ? "Tomar foto del comprobante" : "Tomar otra", onClick: { camaraAbierta = true }) {
                Image(systemName: "camera")
                    .font(.system(size: 17, weight: .regular))
                    .foregroundStyle(NxColors.brandText)
                    .accessibilityHidden(true)
            }
            .disabled(enviando)
        }
    }

    /// Cualquier día de antes, sin ir a la computadora.

    private func registrar() {
        guard falta == nil, let foto = ticket else { return }
        let fecha = diaElegido.isEmpty ? NxHoraMexico.hoy() : diaElegido
        modelo.registrar(
            concepto: concepto,
            importe: importe,
            categoria: categoria,
            esRecurrente: recurrente,
            fecha: fecha,
            ticket: foto
        )
    }
}
