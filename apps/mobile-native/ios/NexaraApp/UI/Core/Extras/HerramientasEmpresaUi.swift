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
                if let onOtraFecha {
                    BotonDeSeguimiento(texto: "Otra fecha", habilitado: !enviando, onClick: onOtraFecha)
                }
                // Abre la misma hoja: ahí se escribe el motivo.
                Button("Rechazar", action: onRevisar)
                    .font(NxType.labelLarge)
                    .foregroundStyle(enviando ? NxColors.muted : NxColors.dangerText)
                    .buttonStyle(.plain)
                    .frame(minWidth: NxMetrics.minTap, minHeight: NxMetrics.minTap)
                    .padding(.horizontal, NxSpacing.xs)
                    .contentShape(Rectangle())
                    .disabled(enviando)
                    .accessibilityLabel("Rechazar \(titulo)")
                // El mismo verbo que en Aprobaciones, Gastos y Vehículos; abre la hoja, donde se confirma o se rechaza.
                NxBotonDeFila(titulo: "Aprobar", habilitado: !enviando, accion: onRevisar)
                    .accessibilityLabel("Aprobar o rechazar \(titulo)")
            }
            .frame(maxWidth: .infinity, alignment: .trailing)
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

/// Un préstamo pendiente: quién, qué, para qué y hasta cuándo. La tarjeta solo lleva «Aprobar» y «Otra fecha»:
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
            // Lo que decide, en tres líneas, igual que en Android: la pieza, quién la pide y para cuándo.
            VStack(alignment: .leading, spacing: 2) {
                Text(HerramientasReglas.tituloPrestamo(prestamo))
                    .font(NxFont.fijo(size: 15, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                Text(HerramientasReglas.nombreDe(prestamo))
                    .font(NxFont.fijo(size: 13))
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                let detalle: [String] = renglones + (devolver.isEmpty ? [] : ["La regresaría el \(devolver)"]) + [para].compactMap { $0 }
                if !detalle.isEmpty {
                    Text(detalle.joined(separator: " · "))
                        .font(NxFont.fijo(size: 13))
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(2)
                }
                if let motivo = prestamo.reason?.nilSiVacio {
                    Text("«\(motivo)»")
                        .font(NxFont.fijo(size: 13))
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
            VStack(alignment: .leading, spacing: 2) {
                Text(HerramientasReglas.tituloRenovacion(renovacion))
                    .font(NxFont.fijo(size: 15, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                Text("\(HerramientasReglas.nombreDe(renovacion)) · Prórroga por aprobar")
                    .font(NxFont.fijo(size: 13))
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                if !despues.isEmpty {
                    Text(antes.isEmpty ? "Hasta el \(despues)" : "Del \(antes) al \(despues)")
                        .font(NxFont.fijo(size: 13))
                        .foregroundStyle(NxColors.muted)
                }
                if let motivo = renovacion.renewalReason?.nilSiVacio {
                    Text("«\(motivo)»")
                        .font(NxFont.fijo(size: 13))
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
        let plazo = HerramientasReglas.correPlazo(prestamo) ? HerramientasReglas.textoPlazo(prestamo.expectedReturnDate, hoy: hoy) : nil
        let notas = [prestamo.damageDescription?.nilSiVacio, prestamo.adminNotes?.nilSiVacio].compactMap { $0 }

        MoreTarjeta {
            // Dos líneas, igual que en Android: la pieza con su plazo a la derecha, y quién la trae con su identificación.
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 12) {
                    Text(HerramientasReglas.tituloPrestamo(prestamo))
                        .font(NxFont.fijo(size: 15, weight: .semibold))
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
                    .font(NxFont.fijo(size: 13))
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(1)
                // Ventas y finanzas solo abren sus actividades: en la de otro el toque acababa en «Esta actividad no es tuya».
                let abreActividad = !SoloSusTareasRules.aplica(SessionStore.shared.currentUser)
                    && (prestamo.activityId.map { NxFicha.actividad($0).seAbre } ?? false)
                if abreActividad, let id = prestamo.activityId {
                    NxRenglonFicha(etiqueta: "Para", valor: para ?? prestamo.actividadTitulo?.nilSiVacio ?? "Ver la actividad", ficha: .actividad(id))
                }
                // Con plazo a la derecha, el estado se dice aquí junto al proyecto.
                let abajo = [plazo == nil ? nil : HerramientasReglas.etiquetaEstadoEmpresa(prestamo.status), abreActividad ? nil : para].compactMap { $0 }
                if !abajo.isEmpty {
                    Text(abajo.joined(separator: " · "))
                        .font(NxFont.fijo(size: 13))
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
    /// Pedirla desde su ficha; nil si no está libre o quien mira no pide.
    var onPedir: (() -> Void)? = nil

    @State private var abierta = false
    /// Una hoja no abre otra encima: se pide al terminar de cerrarse la ficha.
    @State private var pideAlCerrar = false

    var body: some View {
        let renglones = HerramientasReglas.renglonesPieza(pieza)
        let chip = HerramientasReglas.chipDePieza(pieza, quien: quien)

        MoreTarjeta(onClick: { abierta = true }) {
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
                    NxMasDeFila(de: HerramientasReglas.tituloPieza(pieza), titulo: "Borrar para siempre", accion: onBorrar)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .accessibilityElement(children: onBorrar == nil && onEditar == nil ? .combine : .contain)
        .sheet(isPresented: $abierta, onDismiss: pedirSiToca) {
            HojaDeHerramienta(
                pieza: pieza,
                quien: quien,
                onPedir: onPedir == nil ? nil : { pideAlCerrar = true; abierta = false },
                onCerrar: { abierta = false }
            )
        }
    }

    private func pedirSiToca() {
        guard pideAlCerrar else { return }
        pideAlCerrar = false
        onPedir?()
    }
}

/// La herramienta por dentro: sus fotos (se ven en grande), con qué se identifica, quién la trae y para qué.
private struct HojaDeHerramienta: View {
    let pieza: PiezaDeInventario
    let quien: String?
    var onPedir: (() -> Void)?
    let onCerrar: () -> Void

    private struct Dato: Identifiable {
        let id: String
        let valor: String
    }

    private var fotos: [Dato] {
        dato("La herramienta", pieza.panoramicPhotoUrl) + dato("Número de serie", pieza.serialPhotoUrl)
    }

    private var datos: [Dato] {
        dato("Código", pieza.codigoInterno) + dato("Modelo", pieza.model) + dato("Serie", pieza.serialNumber)
            + deQuien + dato("Para", SeguimientoHerramientas.paraQue(pieza.poseedor?.para))
    }

    /// «La trae» · «Ana»; «Pedida» · «Pablo, 30 dic»; lo demás, «Está» · «En el kit de Luis». Antes salía «La trae: Pedida: Pablo».
    private var deQuien: [Dato] {
        guard let quien else { return [] }
        for (prefijo, nombre) in [("La trae ", "La trae"), ("Pedida: ", "Pedida")] where quien.hasPrefix(prefijo) {
            return dato(nombre, String(quien.dropFirst(prefijo.count)))
        }
        return dato("Está", quien)
    }

    private func dato(_ nombre: String, _ valor: String?) -> [Dato] {
        let limpio = (valor ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return limpio.isEmpty ? [] : [Dato(id: nombre, valor: limpio)]
    }

    var body: some View {
        let chip = HerramientasReglas.chipDePieza(pieza, quien: quien)
        NxSheet(title: HerramientasReglas.tituloPieza(pieza), cancelLabel: "Cerrar", onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                NxStatusChip(text: chip.texto, tone: chip.tono.nx)
                if !fotos.isEmpty {
                    HStack(alignment: .top, spacing: 12) {
                        ForEach(fotos) { foto in
                            NxFotoQueAbre(url: foto.valor, titulo: foto.id) {
                                VStack(alignment: .leading, spacing: 4) {
                                    AuthenticatedImage(url: foto.valor, contentMode: .fill, background: NxColors.sunken)
                                        .frame(maxWidth: .infinity)
                                        .frame(height: 150)
                                        .clipShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                                    Text(foto.id).font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                                }
                            }
                        }
                    }
                }
                ForEach(datos) { d in NxRenglonFicha(etiqueta: d.id, valor: d.valor, ficha: nil) }
                if let onPedir { NxPrimaryButton("Pedir esta herramienta", action: onPedir) }
            }
        }
    }
}
