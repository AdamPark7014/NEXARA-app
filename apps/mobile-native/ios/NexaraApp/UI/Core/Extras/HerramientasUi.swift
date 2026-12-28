import SwiftUI
import UIKit

/// Las piezas visuales de Herramientas: la tarjeta del kit, la del préstamo, el
/// código de recolección, el diálogo «MÁS PLAZO» y los controles de Material 3
/// que Android usa tal cual (`FilterChip`, `OutlinedTextField`, `Button`,
/// `OutlinedButton`, `TextButton`, `Snackbar`). Espejo de `HerramientasUi.kt`.
///
/// Aquí no se decide nada: solo se dibuja lo que `HerramientasReglas` ya resolvió.

// MARK: - Controles de Material 3

/// Divisor de Material 3 (`HorizontalDivider`): 1 de alto en `outlineVariant`.
struct HerrDivisor: View {
    var body: some View {
        Rectangle()
            .fill(NxColors.border)
            .frame(height: 1)
            .frame(maxWidth: .infinity)
            .accessibilityHidden(true)
    }
}

/// Una pastilla de filtro con su cuenta: «Mi kit 4» (la cuenta va sin paréntesis ni punto).
struct HerrPastilla: Identifiable {
    let id: String
    let etiqueta: String
    var conteo: Int? = nil
    var seleccionada: Bool = false
    let onClick: () -> Void
}

/// Fila de filtros ÚNICA de la app (`NxFilterBar` + `NxFilterPill`): píldoras de 36 pt con 44 de
/// toque, la elegida en `brandSoft`, y un degradado de 24 pt en el borde derecho.
///
/// Va a todo el ancho de la pantalla aunque quien la contiene tenga margen de 16: `NxFilterBar`
/// ya pone su propio margen a la izquierda, así que aquí se le resta al contenedor y el primer
/// chip queda alineado con lo demás.
struct HerrFilaDePastillas: View {
    let pastillas: [HerrPastilla]

    var body: some View {
        NxFilterBar {
            ForEach(pastillas) { pastilla in
                NxFilterPill(
                    label: pastilla.etiqueta,
                    count: pastilla.conteo,
                    selected: pastilla.seleccionada,
                    onClick: pastilla.onClick
                )
            }
        }
        .padding(.horizontal, -NxSpacing.screenH)
    }
}

/// `OutlinedTextField` de Material 3: contorno de 1 (2 de marca con foco), radio 6,
/// etiqueta que sube al borde al escribir, `placeholder` solo con foco y texto de
/// apoyo debajo. `fondo` es el color de lo que hay detrás (tapa el filo bajo la
/// etiqueta, como el hueco que deja Android).
struct HerrCampoContorno: View {
    let etiqueta: String
    @Binding var texto: String
    var placeholder: String?
    var soporte: String?
    var mayusculas: Bool
    /// `false` = una sola línea (Android `singleLine = true`).
    var multilinea: Bool
    var lineasMinimas: Int
    var limite: Int
    var habilitado: Bool
    var fondo: Color
    var alEnviar: (() -> Void)?

    @FocusState private var enfocado: Bool

    init(
        etiqueta: String,
        texto: Binding<String>,
        placeholder: String? = nil,
        soporte: String? = nil,
        mayusculas: Bool = false,
        multilinea: Bool = false,
        lineasMinimas: Int = 1,
        limite: Int = 500,
        habilitado: Bool = true,
        fondo: Color = NxColors.card,
        alEnviar: (() -> Void)? = nil
    ) {
        self.etiqueta = etiqueta
        self._texto = texto
        self.placeholder = placeholder
        self.soporte = soporte
        self.mayusculas = mayusculas
        self.multilinea = multilinea
        self.lineasMinimas = lineasMinimas
        self.limite = limite
        self.habilitado = habilitado
        self.fondo = fondo
        self.alEnviar = alEnviar
    }

    private var flotando: Bool { enfocado || !texto.isEmpty }

    private var borde: Color {
        if !habilitado { return NxColors.fg.opacity(0.12) }
        return enfocado ? NxColors.brand : NxColors.campo
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            ZStack(alignment: .topLeading) {
                campo
                    .font(NxType.bodyLarge)
                    .foregroundStyle(NxColors.fg)
                    .tint(NxColors.brand)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 16)
                    .frame(maxWidth: .infinity, minHeight: 56, alignment: .topLeading)
                    .overlay(
                        RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous)
                            .strokeBorder(borde, lineWidth: enfocado ? 2 : 1)
                    )
                Text(etiqueta)
                    .font(flotando ? NxType.bodySmall : NxType.bodyLarge)
                    .foregroundStyle(enfocado ? NxColors.brandText : NxColors.muted)
                    .lineLimit(1)
                    .padding(.horizontal, 4)
                    .background(flotando ? fondo : Color.clear)
                    .padding(.leading, 12)
                    .padding(.trailing, 12)
                    .offset(y: flotando ? -8 : 16)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
            .contentShape(Rectangle())
            .onTapGesture { if habilitado { enfocado = true } }
            .animation(.easeOut(duration: 0.15), value: flotando)

            if let soporte, !soporte.isEmpty {
                Text(soporte)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .padding(.horizontal, 16)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .disabled(!habilitado)
    }

    @ViewBuilder
    private var campo: some View {
        let prompt = Text(enfocado ? (placeholder ?? "") : "").foregroundColor(NxColors.muted)
        if multilinea {
            TextField("", text: limitado, prompt: prompt, axis: .vertical)
                .lineLimit(max(lineasMinimas, 1)...max(lineasMinimas, 6))
                .textInputAutocapitalization(capitalizacion)
                .focused($enfocado)
                .accessibilityLabel(etiqueta)
        } else {
            TextField("", text: limitado, prompt: prompt)
                .textInputAutocapitalization(capitalizacion)
                .autocorrectionDisabled(mayusculas)
                .submitLabel(alEnviar == nil ? .done : .search)
                .onSubmit { alEnviar?() }
                .focused($enfocado)
                .accessibilityLabel(etiqueta)
        }
    }

    private var capitalizacion: TextInputAutocapitalization {
        mayusculas ? TextInputAutocapitalization.characters : TextInputAutocapitalization.sentences
    }

    /// Recorta como el `take(n)` de Android en `onValueChange`.
    private var limitado: Binding<String> {
        Binding(
            get: { texto },
            set: { nuevo in texto = nuevo.count > limite ? String(nuevo.prefix(limite)) : nuevo }
        )
    }
}

/// Botón lleno de marca (el único verde de la app): radio 12, letra 15 SemiBold blanca sobre `brand`.
/// Deshabilitado: relleno `border` y letra `muted`, legible.
struct HerrBotonLlenoStyle: ButtonStyle {
    var alto: CGFloat = NxMetrics.primaryButtonHeight
    var anchoCompleto: Bool = false

    func makeBody(configuration: Configuration) -> some View {
        HerrBotonLlenoCuerpo(configuration: configuration, alto: alto, anchoCompleto: anchoCompleto)
    }
}

private struct HerrBotonLlenoCuerpo: View {
    let configuration: ButtonStyleConfiguration
    let alto: CGFloat
    let anchoCompleto: Bool
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        configuration.label
            .font(NxType.labelLarge)
            .lineLimit(1)
            .foregroundStyle(isEnabled ? Color.white : NxColors.muted)
            .padding(.horizontal, 20)
            .frame(maxWidth: anchoCompleto ? .infinity : nil, minHeight: max(alto, NxMetrics.minTap))
            .background(
                isEnabled ? NxColors.brand : NxColors.border,
                in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
            )
            .opacity(configuration.isPressed ? 0.85 : 1)
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
    }
}

/// Botón de contorno (acción secundaria): radio 12, filo `border-strong` y letra `brand-text`.
/// La acción secundaria siempre tiene forma de botón, nunca de texto suelto.
struct HerrBotonContornoStyle: ButtonStyle {
    var alto: CGFloat = NxMetrics.minTap
    var anchoCompleto: Bool = false

    func makeBody(configuration: Configuration) -> some View {
        HerrBotonContornoCuerpo(configuration: configuration, alto: alto, anchoCompleto: anchoCompleto)
    }
}

private struct HerrBotonContornoCuerpo: View {
    let configuration: ButtonStyleConfiguration
    let alto: CGFloat
    let anchoCompleto: Bool
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        configuration.label
            .font(NxType.labelLarge)
            .lineLimit(1)
            .foregroundStyle(isEnabled ? NxColors.brandText : NxColors.muted)
            .padding(.horizontal, 20)
            .frame(maxWidth: anchoCompleto ? .infinity : nil, minHeight: max(alto, NxMetrics.minTap))
            // El mismo secundario neutro que `NxSecondaryButtonStyle`: el color va en la letra, no en el fondo.
            .background(
                configuration.isPressed ? NxColors.border : NxColors.sunken,
                in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
            )
            .overlay(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous).strokeBorder(NxColors.border, lineWidth: 0.75))
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
    }
}

/// Aviso pasajero al pie: pizarra (`fg`) con letra de tarjeta, radio 16.
struct HerrSnackbar: View {
    let texto: String
    var onCerrar: (() -> Void)? = nil

    var body: some View {
        Text(texto)
            .font(NxType.bodyMedium)
            .foregroundStyle(NxColors.card)
            .frame(maxWidth: .infinity, alignment: .leading)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
            .frame(minHeight: 48)
            .background {
                RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                    .fill(NxColors.fg)
            }
            .contentShape(Rectangle())
            .onTapGesture { onCerrar?() }
            .accessibilityAddTraits(.isStaticText)
    }
}

// MARK: - Chips en fila

/// Chips en una fila; si no caben, uno debajo del otro: nunca se cortan.
struct HerrChips<Contenido: View>: View {
    let contenido: () -> Contenido

    init(@ViewBuilder contenido: @escaping () -> Contenido) {
        self.contenido = contenido
    }

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) { contenido() }
            VStack(alignment: .leading, spacing: 8) { contenido() }
        }
    }
}

// MARK: - Tarjeta del kit

/// Una herramienta del kit. Lo que manda es la identificación de la pieza —el código
/// interno es el que lleva pegado en la etiqueta— y lo que reclama atención: un daño
/// que nadie ha dictaminado o una revisión pasada de fecha.
///
/// Una sola señal por tarjeta: el estado «Asignada» no se repite (todo lo de «Mi kit» está
/// asignado); solo salen los chips de lo que pide atención.
struct TarjetaKit: View {
    let asignacion: KitAsignacion
    let hoy: HerramientasReglas.Dia
    /// «Reportar daño»: `nil` = quien mira no reporta esta pieza.
    var onReportar: (() -> Void)? = nil

    var body: some View {
        let titulo = HerramientasReglas.tituloPieza(asignacion)
        let identificacion = HerramientasReglas.identificacionPieza(asignacion)
        let estatus = asignacion.inventoryItem?.status
        let abiertos = HerramientasReglas.eventosAbiertos(asignacion)
        let revisionVencida = HerramientasReglas.revisionVencida(asignacion, hoy: hoy)
        let estadoPieza = HerramientasReglas.etiquetaEstadoPieza(estatus)
        let mostrarEstado = HerramientasReglas.estadoPiezaMerecePalabra(estatus)
        let desdeCuando = HerramientasReglas.fechaCorta(asignacion.assignedAt)
        let plazoRevision = HerramientasReglas.textoPlazo(asignacion.proximaInspeccion, hoy: hoy)
        let parteAbierto = asignacion.events.first { $0.resolvedAt == nil }?.description?.nilSiVacio
        let nota = asignacion.notes?.nilSiVacio

        MoreTarjeta {
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                Text(titulo)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                // Código, modelo y serie en una línea (si no cabe, baja a la segunda).
                Text(identificacion)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(2)
                if !desdeCuando.isEmpty {
                    Text("Asignada desde el \(desdeCuando)")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }

                // Toda tarjeta con estado lleva su chip: lo que pide atención o, si no hay nada, «Sin pendientes».
                HerrChips {
                    if mostrarEstado {
                        NxStatusChip(text: estadoPieza, tone: HerramientasReglas.tonoEstadoPieza(estatus).nx)
                    }
                    if abiertos > 0 {
                        NxStatusChip(text: abiertos == 1 ? "1 daño sin cerrar" : "\(abiertos) daños sin cerrar", tone: .warning)
                    }
                    if revisionVencida {
                        NxStatusChip(text: "Revisión vencida", tone: .danger)
                    }
                    if !mostrarEstado && abiertos == 0 && !revisionVencida {
                        NxStatusChip(text: "Sin pendientes", tone: .success)
                    }
                }
                .padding(.top, NxSpacing.xs)

                // El plazo de revisión solo se enseña cuando hay revisión programada:
                // recordar una fecha que nadie fijó sería inventarse una obligación.
                if !revisionVencida, let plazoRevision {
                    Text("Próxima revisión: \(HerramientasReglas.fechaCorta(asignacion.proximaInspeccion)) · \(plazoRevision)")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }

                // El último parte abierto, con sus palabras: un «1 daño sin cerrar» sin decir
                // cuál obliga a llamar a alguien para saber de qué se trata.
                if let parteAbierto {
                    Text(parteAbierto)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(3)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 8)
                        .background(NxTone.warning.bg, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
                        .padding(.top, NxSpacing.xs)
                }

                if let nota {
                    Text(nota)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(3)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            // La tarjeta se lee de una sola vez con VoiceOver: los chips sueltos sonarían
            // a lista de palabras sin sujeto. El botón va aparte para que se pueda tocar.
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(descripcion(
                titulo: titulo, identificacion: identificacion, estado: estadoPieza,
                desde: desdeCuando, abiertos: abiertos, plazo: plazoRevision
            ))

            if let onReportar {
                Button("Reportar daño", action: onReportar)
                    .buttonStyle(HerrBotonContornoStyle(anchoCompleto: true))
            }
        }
    }

    private func descripcion(
        titulo: String, identificacion: String, estado: String,
        desde: String, abiertos: Int, plazo: String?
    ) -> String {
        var texto = "\(titulo). \(identificacion). \(estado). "
        if !desde.isEmpty { texto += "Asignada desde el \(desde). " }
        if abiertos > 0 { texto += "\(abiertos) daños sin resolver. " }
        if let plazo { texto += "Revisión: \(plazo). " }
        return texto
    }
}

// MARK: - Tarjeta del préstamo

/// Un préstamo. Lo primero que busca quien abre esto parado en la ventanilla del
/// almacén es el código de recolección, así que cuando sirve se enseña grande y aparte.
struct TarjetaPrestamo: View {
    let prestamo: PrestamoHerramienta
    let hoy: HerramientasReglas.Dia
    let ahora: Date
    let onRenovar: () -> Void
    let onComprobar: () -> Void
    let onCancelar: () -> Void
    var onCorregido: (() -> Void)? = nil

    @State private var preguntando = false

    var body: some View {
        let cancelada = HerramientasReglas.esCancelada(prestamo)
        let titulo = HerramientasReglas.tituloPrestamo(prestamo)
        let identificacion = HerramientasReglas.identificacionPrestamo(prestamo)
        let estado = cancelada ? "Cancelada" : HerramientasReglas.etiquetaEstado(prestamo.status)
        let abierto = HerramientasReglas.estaAbierto(prestamo)
        let plazo = HerramientasReglas.correPlazo(prestamo) ? HerramientasReglas.textoPlazo(prestamo.expectedReturnDate, hoy: hoy) : nil
        let codigo = prestamo.pickupCode?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let codigoVigente = HerramientasReglas.codigoVigente(prestamo, ahora: ahora)
        let devolver = HerramientasReglas.fechaCorta(prestamo.expectedReturnDate)
        let renovaciones = prestamo.renewalCount ?? 0
        let notas = [prestamo.damageDescription?.nilSiVacio, cancelada ? nil : prestamo.adminNotes?.nilSiVacio].compactMap { $0 }

        MoreTarjeta {
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                Text(titulo)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                // Modelo y serie en una línea (si no cabe, baja a la segunda).
                Text(identificacion)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(2)

                HerrChips {
                    NxStatusChip(text: estado, tone: cancelada ? .neutral : HerramientasReglas.tonoEstado(prestamo.status).nx)
                    if let plazo {
                        NxStatusChip(
                            text: plazo,
                            tone: HerramientasReglas.tonoPlazo(prestamo.expectedReturnDate, hoy: hoy).nx
                        )
                    }
                    if renovaciones > 0 {
                        NxStatusChip(text: renovaciones == 1 ? "1 prórroga" : "\(renovaciones) prórrogas", tone: .info)
                    }
                }
                .padding(.top, NxSpacing.xs)

                if !devolver.isEmpty && abierto {
                    Text("Devolver el \(devolver)")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }

                if codigoVigente {
                    CodigoDeRecoleccion(codigo: codigo, caduca: HerramientasReglas.fechaCorta(prestamo.pickupExpiresAt))
                        .padding(.top, NxSpacing.xs)
                }

                if let quien = HerramientasReglas.quienAsigno(prestamo) {
                    Text("Te la asignó \(quien)")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }

                if let motivo = prestamo.reason?.nilSiVacio {
                    Text(motivo)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(3)
                }

                // Lo que dijo quien decidió: si te la rechazaron o la recibieron con
                // daño, el porqué importa más que el estado.
                ForEach(Array(notas.enumerated()), id: \.offset) { _, nota in
                    Text(nota)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.fg)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 8)
                        .background(NxTone.neutral.bg, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(descripcion(
                titulo: titulo, identificacion: identificacion, estado: estado,
                devolver: devolver, plazo: plazo, codigo: codigoVigente ? codigo : nil
            ))

            // Fuera del bloque de arriba: ese se lee de corrido y aquí cada foto se abre con un toque.
            EvidenciaDelPrestamo(prestamo: prestamo)

            if HerramientasReglas.sePuedeComprobar(prestamo) {
                Button(HerramientasReglas.fotosDeUso(prestamo).isEmpty ? "Comprobar uso" : "Agregar foto", action: onComprobar)
                    .buttonStyle(HerrBotonContornoStyle(anchoCompleto: true))
            }
            if HerramientasReglas.sePuedeRenovar(prestamo) {
                Button("Pedir más plazo", action: onRenovar)
                    .buttonStyle(HerrBotonContornoStyle(anchoCompleto: true))
            }
            if HerramientasReglas.sePuedeCancelar(prestamo) {
                // Lo raro no va con el mismo peso que lo de diario.
                NxTextButton("Cancelar solicitud", tint: NxColors.dangerText) { preguntando = true }
                    .frame(maxWidth: .infinity)
                    .alert("¿Cancelar la solicitud?", isPresented: $preguntando) {
                        Button("Sí, cancelarla", role: .destructive, action: onCancelar)
                        Button("No", role: .cancel) {}
                    } message: {
                        Text("\(titulo) deja de estar pedida. Si la vuelves a necesitar, la pides otra vez.")
                    }
            }
            if let onCorregido, !cancelada, HerramientasReglas.esCorregible(prestamo) {
                CorregirBoton(
                    modulo: .herramienta,
                    registro: String(prestamo.id),
                    version: prestamo.status ?? "",
                    alAbrir: true,
                    onHecho: onCorregido
                )
            }
        }
    }

    private func descripcion(
        titulo: String, identificacion: String, estado: String,
        devolver: String, plazo: String?, codigo: String?
    ) -> String {
        var texto = "\(titulo). \(identificacion). \(estado). "
        if !devolver.isEmpty { texto += "Devolver el \(devolver). " }
        if let plazo { texto += "\(plazo). " }
        if let quien = HerramientasReglas.quienAsigno(prestamo) { texto += "Te la asignó \(quien). " }
        if let codigo { texto += "Código de recolección \(codigo). " }
        return texto
    }
}

/// El código que el almacén teclea al entregar: con espacios cada tres caracteres y
/// en cuerpo grande, porque se lee en voz alta a través de una ventanilla.
struct CodigoDeRecoleccion: View {
    let codigo: String
    let caduca: String

    private var agrupado: String {
        var grupos: [String] = []
        var actual = ""
        for caracter in codigo {
            actual.append(caracter)
            if actual.count == 3 {
                grupos.append(actual)
                actual = ""
            }
        }
        if !actual.isEmpty { grupos.append(actual) }
        return grupos.joined(separator: " ")
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("Código para recoger en almacén")
                .font(NxType.labelSmall)
                .foregroundStyle(NxColors.muted)
            Text(agrupado)
                .font(.system(size: 22, weight: .bold))
                .foregroundStyle(NxTone.info.fg)
            if !caduca.isEmpty {
                Text("Sirve hasta el \(caduca)")
                    .font(NxType.labelSmall)
                    .foregroundStyle(NxColors.muted)
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxTone.info.bg, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
    }
}

// MARK: - Hoja «Pedir más plazo»

/// Pedir más plazo (Android `DialogoRenovar`, un `AlertDialog`; en iPhone es la hoja única de la app).
///
/// Sin selector de calendario a propósito: en campo se piensa en «una semana más». Las tres opciones
/// salen de `HerramientasReglas.fechasSugeridas` y cada una dice la fecha exacta que se va a mandar.
/// «Cancelar» arriba a la izquierda y «Pedir» arriba a la derecha, apagado con su motivo.
struct DialogoRenovar: View {
    let prestamo: PrestamoHerramienta
    let hoy: HerramientasReglas.Dia
    let enviando: Bool
    let error: String?
    let onCerrar: () -> Void
    let onConfirmar: (HerramientasReglas.Dia, String?) -> Void

    @State private var elegida = 0
    @State private var motivo = ""

    private var opciones: [HerramientasReglas.OpcionPlazo] {
        HerramientasReglas.fechasSugeridas(prestamo, hoy: hoy)
    }

    private var fecha: HerramientasReglas.Dia? {
        opciones.indices.contains(elegida) ? opciones[elegida].fecha : nil
    }

    var body: some View {
        NxSheet(
            title: "Pedir más plazo",
            actionLabel: enviando ? "Enviando…" : "Pedir",
            actionEnabled: !enviando && fecha != nil,
            actionLoading: enviando,
            disabledReason: "Elige hasta cuándo necesitas la herramienta.",
            dismissDisabled: enviando,
            onCancel: { if !enviando { onCerrar() } },
            onAction: {
                guard let fecha else { return }
                onConfirmar(fecha, motivo.nilSiVacio)
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(HerramientasReglas.tituloPrestamo(prestamo))
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                    if let plazo = HerramientasReglas.textoPlazo(prestamo.expectedReturnDate, hoy: hoy) {
                        Text("Ahora la devuelves el \(HerramientasReglas.fechaCorta(prestamo.expectedReturnDate, hoy: hoy)) · \(plazo)")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .accessibilityElement(children: .combine)

                NxFormGroup(header: "¿Hasta cuándo?") {
                    NxChoiceList(
                        opciones: opciones.enumerated().map { indice, opcion in
                            NxOpcion(
                                id: indice,
                                titulo: opcion.etiqueta,
                                detalle: "Hasta el \(HerramientasReglas.fechaCorta(opcion.fecha, hoy: hoy))"
                            )
                        },
                        seleccion: elegida,
                        habilitado: !enviando,
                        onSelect: { elegida = $0 }
                    )
                }

                CampoDelineado(
                    etiqueta: "¿Por qué? (opcional)",
                    texto: $motivo,
                    ayuda: "Queda pendiente: quien opera el almacén tiene que aprobarla.",
                    multilinea: true,
                    minLineas: 2,
                    habilitado: !enviando,
                    maxLargo: 500
                )

                if let error {
                    Text(error).nxSeVe(error)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }
}
