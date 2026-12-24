import SwiftUI

/// Las tarjetas de quien mira toda la empresa: lo que espera aprobación, los préstamos
/// de los demás y el inventario. Aquí no se decide nada: `HerramientasReglas` ya lo resolvió.
///
/// Jerarquía de la tarjeta (SISTEMA-APPS): título de 15 seminegrita (la herramienta), dato de 15 (la
/// persona), secundario de 13 (modelo y serie) y UNA línea de chips con el estado.

// MARK: - Por aprobar

/// Lo que se hace con algo por aprobar. Lo propio no se decide: lo aprueba dirección.
private struct BotonesPorAprobar: View {
    let titulo: String
    let esMio: Bool
    let opera: Bool
    let enviando: Bool
    let onRevisar: () -> Void
    var onOtraFecha: (() -> Void)? = nil

    var body: some View {
        if esMio {
            Text("La pediste tú: la aprueba dirección.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
        } else if opera {
            HStack(spacing: NxSpacing.s) {
                NxSecondaryButton("Revisar ›", enabled: !enviando, fullWidth: true, action: onRevisar)
                    .accessibilityLabel("Revisar \(titulo)")
                if let onOtraFecha {
                    BotonDeSeguimiento(texto: "Otra fecha", habilitado: !enviando, onClick: onOtraFecha)
                }
            }
        }
    }
}

/// Acción de texto de 44 pt: «Otra fecha», «Avisarle».
struct BotonDeSeguimiento: View {
    let texto: String
    var habilitado: Bool = true
    let onClick: () -> Void

    var body: some View {
        Button(texto, action: onClick)
            .font(NxType.labelLarge)
            .foregroundStyle(habilitado ? NxColors.brandText : NxColors.muted)
            .buttonStyle(.plain)
            .frame(minWidth: NxMetrics.minTap, minHeight: NxMetrics.minTap)
            .padding(.horizontal, NxSpacing.xs)
            .contentShape(Rectangle())
            .disabled(!habilitado)
    }
}

/// Un préstamo pendiente: quién, qué, para qué y hasta cuándo. La tarjeta solo lleva «Revisar ›» y «Otra fecha»:
/// aprobar y rechazar viven en la hoja de revisión.
struct TarjetaPorAprobar: View {
    let prestamo: PrestamoHerramienta
    var para: String? = nil
    /// Por qué no se podría entregar hoy: se dice antes de aprobar, no en la ventanilla.
    var estorbo: String? = nil
    var esMio: Bool = false
    var opera: Bool = true
    let enviando: Bool
    let onRevisar: () -> Void
    let onOtraFecha: () -> Void

    var body: some View {
        let renglones = HerramientasReglas.renglonesPrestamo(prestamo)
        let devolver = HerramientasReglas.fechaCorta(prestamo.expectedReturnDate)

        MoreTarjeta {
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                HStack(alignment: .firstTextBaseline, spacing: NxSpacing.s) {
                    Text(HerramientasReglas.tituloPrestamo(prestamo))
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    NxStatusChip(text: "Por aprobar", tone: .warning)
                }
                Text(HerramientasReglas.nombreDe(prestamo))
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                if !renglones.isEmpty {
                    Text(renglones.joined(separator: " · "))
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(2)
                }
                if !devolver.isEmpty {
                    Text("La regresaría el \(devolver)")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
                if let para {
                    Text(para)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(2)
                }
                if let motivo = prestamo.reason?.nilSiVacio {
                    Text(motivo)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(2)
                }
                if let estorbo = estorbo?.nilSiVacio {
                    Text("\(estorbo).")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.warningText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .combine)

            BotonesPorAprobar(
                titulo: HerramientasReglas.tituloPrestamo(prestamo),
                esMio: esMio, opera: opera, enviando: enviando,
                onRevisar: onRevisar, onOtraFecha: onOtraFecha
            )
        }
    }
}

/// Una prórroga pendiente: de cuándo a cuándo se corre la fecha. Igual que el préstamo, solo «Revisar ›».
struct TarjetaRenovacion: View {
    let renovacion: RenovacionHerramienta
    var esMio: Bool = false
    var opera: Bool = true
    let enviando: Bool
    let onRevisar: () -> Void

    var body: some View {
        let antes = HerramientasReglas.fechaCorta(renovacion.previousReturnDate)
        let despues = HerramientasReglas.fechaCorta(renovacion.newReturnDate)

        MoreTarjeta {
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                HStack(alignment: .firstTextBaseline, spacing: NxSpacing.s) {
                    Text(HerramientasReglas.tituloRenovacion(renovacion))
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    NxStatusChip(text: "Prórroga por aprobar", tone: .warning)
                }
                Text(HerramientasReglas.nombreDe(renovacion))
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                if !despues.isEmpty {
                    Text(antes.isEmpty ? "Hasta el \(despues)" : "Del \(antes) al \(despues)")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
                if let motivo = renovacion.renewalReason?.nilSiVacio {
                    Text(motivo)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(2)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .combine)

            BotonesPorAprobar(
                titulo: "la prórroga de \(HerramientasReglas.tituloRenovacion(renovacion))",
                esMio: esMio, opera: opera, enviando: enviando, onRevisar: onRevisar
            )
        }
    }
}

// MARK: - Préstamos de la empresa

/// Un préstamo de alguien: quién lo trae, su estado y su plazo. Con `accion`, el botón
/// de la ventanilla (entregar o recibir); sin ella, solo consulta.
struct TarjetaPrestamoEmpresa: View {
    let prestamo: PrestamoHerramienta
    let hoy: HerramientasReglas.Dia
    let accion: HerramientasReglas.AccionDePrestamo?
    var para: String? = nil
    var esMio: Bool = false
    var avisado: Bool = false
    let enviando: Bool
    let onAccion: (HerramientasReglas.AccionDePrestamo) -> Void
    var onAvisar: (() -> Void)? = nil
    var onOtraFecha: (() -> Void)? = nil
    var onCorregido: (() -> Void)? = nil

    var body: some View {
        let renglones = HerramientasReglas.renglonesPrestamo(prestamo)
        let abierto = HerramientasReglas.estaAbierto(prestamo)
        let plazo = abierto ? HerramientasReglas.textoPlazo(prestamo.expectedReturnDate, hoy: hoy) : nil
        let notas = [prestamo.damageDescription?.nilSiVacio, prestamo.adminNotes?.nilSiVacio].compactMap { $0 }

        MoreTarjeta {
            // Dos líneas, igual que en Android: la pieza con su plazo a la derecha, y quién la trae con su identificación.
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 12) {
                    Text(HerramientasReglas.tituloPrestamo(prestamo))
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    if let plazo {
                        NxStatusChip(text: plazo, tone: HerramientasReglas.tonoPlazo(prestamo.expectedReturnDate, hoy: hoy).nx).fixedSize()
                    } else {
                        NxStatusChip(
                            text: HerramientasReglas.etiquetaEstadoEmpresa(prestamo.status),
                            tone: HerramientasReglas.tonoEstado(prestamo.status).nx
                        )
                        .fixedSize()
                    }
                }
                Text(([HerramientasReglas.nombreDe(prestamo)] + renglones).joined(separator: " · "))
                    .font(.system(size: 13))
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(1)
                // Con plazo a la derecha, el estado se dice aquí junto al proyecto.
                let abajo = [plazo == nil ? nil : HerramientasReglas.etiquetaEstadoEmpresa(prestamo.status), para].compactMap { $0 }
                if !abajo.isEmpty {
                    Text(abajo.joined(separator: " · "))
                        .font(.system(size: 13))
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(1)
                }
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
            .accessibilityElement(children: .combine)

            EvidenciaDelPrestamo(prestamo: prestamo)

            if accion == .nuevoCodigo {
                Text("El código para recogerla ya venció.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.dangerText)
            }
            if accion != nil || onAvisar != nil || onOtraFecha != nil {
                HStack(spacing: 14) {
                    Spacer(minLength: 0)
                    if let onOtraFecha {
                        BotonDeSeguimiento(texto: "Otra fecha", habilitado: !enviando, onClick: onOtraFecha)
                    }
                    if let onAvisar {
                        BotonDeSeguimiento(texto: avisado ? "Ya se le avisó" : "Avisarle", habilitado: !enviando && !avisado, onClick: onAvisar)
                    }
                    if let accion {
                        NxBotonDeFila(titulo: accion.etiqueta, habilitado: !enviando) { onAccion(accion) }
                    }
                }
            }
            if esMio {
                Text("Es tuya: la fecha te la mueve dirección.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
            if let onCorregido, HerramientasReglas.esCorregible(prestamo) {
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
}

// MARK: - Inventario

/// Una pieza del inventario: su identificación, su estado y quién la trae.
struct TarjetaInventario: View {
    let pieza: PiezaDeInventario
    let quien: String?
    /// «Borrar para siempre»: solo nivel alto (Christian, Getzemani, Adam).
    var onBorrar: (() -> Void)? = nil
    /// Solo quien administra.
    var onEditar: (() -> Void)? = nil

    var body: some View {
        let renglones = HerramientasReglas.renglonesPieza(pieza)
        let chip = HerramientasReglas.chipDePieza(pieza, quien: quien)

        MoreTarjeta {
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                HStack(alignment: .firstTextBaseline, spacing: NxSpacing.s) {
                    Text(HerramientasReglas.tituloPieza(pieza))
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    NxStatusChip(text: chip.texto, tone: chip.tono.nx)
                }
                if !renglones.isEmpty {
                    Text(renglones.joined(separator: " · "))
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(2)
                }
                if let quien {
                    Text(quien)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg)
                }
                if let para = SeguimientoHerramientas.paraQue(pieza.poseedor?.para) {
                    Text(para)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(1)
                }
                if let onEditar {
                    Button("Editar", action: onEditar)
                        .font(NxType.bodySmall.weight(.semibold))
                        .foregroundStyle(NxColors.brandText)
                        .frame(minHeight: 44)
                        .accessibilityLabel("Editar \(HerramientasReglas.tituloPieza(pieza))")
                }
                if let onBorrar {
                    Button("Borrar para siempre", role: .destructive, action: onBorrar)
                        .font(NxType.bodySmall.weight(.semibold))
                        .foregroundStyle(NxColors.dangerText)
                        .frame(minHeight: 44)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .accessibilityElement(children: onBorrar == nil && onEditar == nil ? .combine : .contain)
    }
}
