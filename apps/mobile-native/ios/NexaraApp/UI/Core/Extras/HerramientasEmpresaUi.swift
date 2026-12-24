import SwiftUI

/// Las tarjetas de quien mira toda la empresa: lo que espera aprobación, los préstamos
/// de los demás y el inventario. Aquí no se decide nada: `HerramientasReglas` ya lo resolvió.
///
/// Jerarquía de la tarjeta (SISTEMA-APPS): título de 15 seminegrita (la herramienta), dato de 15 (la
/// persona), secundario de 13 (modelo y serie) y UNA línea de chips con el estado.

// MARK: - Por aprobar

/// Un préstamo pendiente: quién, qué, para qué y hasta cuándo. La tarjeta solo lleva «Revisar ›»:
/// aprobar y rechazar viven en la hoja de revisión.
struct TarjetaPorAprobar: View {
    let prestamo: PrestamoHerramienta
    let enviando: Bool
    let onRevisar: () -> Void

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
                if let motivo = prestamo.reason?.nilSiVacio {
                    Text(motivo)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(2)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .combine)

            NxSecondaryButton("Revisar ›", enabled: !enviando, fullWidth: true, action: onRevisar)
                .accessibilityLabel("Revisar \(HerramientasReglas.tituloPrestamo(prestamo))")
        }
    }
}

/// Una prórroga pendiente: de cuándo a cuándo se corre la fecha. Igual que el préstamo, solo «Revisar ›».
struct TarjetaRenovacion: View {
    let renovacion: RenovacionHerramienta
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

            NxSecondaryButton("Revisar ›", enabled: !enviando, fullWidth: true, action: onRevisar)
                .accessibilityLabel("Revisar la prórroga de \(HerramientasReglas.tituloRenovacion(renovacion))")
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
    let enviando: Bool
    let onAccion: (HerramientasReglas.AccionDePrestamo) -> Void
    var onCorregido: (() -> Void)? = nil

    var body: some View {
        let renglones = HerramientasReglas.renglonesPrestamo(prestamo)
        let abierto = HerramientasReglas.estaAbierto(prestamo)
        let plazo = abierto ? HerramientasReglas.textoPlazo(prestamo.expectedReturnDate, hoy: hoy) : nil
        let notas = [prestamo.damageDescription?.nilSiVacio, prestamo.adminNotes?.nilSiVacio].compactMap { $0 }

        MoreTarjeta {
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                // Ronda 3 (19-12-2026): pieza, quién y plazo en una línea cada uno (antes hasta 2 + 1 + 2: filas de 5 líneas con
                // sus chips). VoiceOver sigue leyendo el texto completo (`.combine`).
                Text(HerramientasReglas.tituloPrestamo(prestamo))
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                Text(HerramientasReglas.nombreDe(prestamo))
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                if !renglones.isEmpty {
                    Text(renglones.joined(separator: " · "))
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(1)
                }
                HerrChips {
                    NxStatusChip(
                        text: HerramientasReglas.etiquetaEstadoEmpresa(prestamo.status),
                        tone: HerramientasReglas.tonoEstado(prestamo.status).nx
                    )
                    if let plazo {
                        NxStatusChip(
                            text: plazo,
                            tone: HerramientasReglas.tonoPlazo(prestamo.expectedReturnDate, hoy: hoy).nx
                        )
                    }
                }
                .padding(.top, NxSpacing.xs)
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
            if let accion {
                NxSecondaryButton(accion.etiqueta, enabled: !enviando, fullWidth: true) { onAccion(accion) }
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
                if let onBorrar {
                    Button("Borrar para siempre", role: .destructive, action: onBorrar)
                        .font(NxType.bodySmall.weight(.semibold))
                        .foregroundStyle(NxColors.dangerText)
                        .frame(minHeight: 44)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .accessibilityElement(children: onBorrar == nil ? .combine : .contain)
    }
}
