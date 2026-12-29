import SwiftUI

// MARK: - Ficha de cotización v2: las piezas que se pintan
//
// La pantalla (`CotizacionDetalleView`) decide qué vista enseña (Etapas · Partidas · Historial) y qué botones del flujo
// ofrece; aquí viven las piezas: la cabecera con el monto como protagonista, el esqueleto con la forma real, la línea
// de etapas, «lo que falta», los datos para decidir, las partidas con «cantidad × precio» y el historial compacto.
// Todo lo que se decide está en `CotizacionEtapasRules` (probado sin pantalla). Colores solo de `NxColors`, tinta del
// módulo de `ModulosRules.tintaDe`, letra del sistema con Dynamic Type y, con letra muy grande (AX), una sola columna.

// MARK: - Cabecera

/// De quién es, cuánto es y en qué va: el cliente arriba con el chip de estado, el monto grande y tabular (la tarjeta
/// con borde es del protagonista de la pantalla) y, si urge, «Vence en 2 días». VoiceOver la lee como una sola frase.
struct FichaCotizacionCabecera: View {
    let cotizacion: CotizacionDetalle
    /// `false` = la cabecera queda en tres líneas (cliente y estado, folio, avisos) porque el monto vive en el dock fijo de
    /// abajo (`CotizacionDetalleView`, Ola 2, 19-12-2026). VoiceOver sigue leyendo el total en la cabecera.
    var conMonto: Bool = true

    @Environment(\.dynamicTypeSize) private var tamano

    var body: some View {
        let hoy = CotizacionesRules.hoyEnMexico()
        let avisos = CotizacionEtapasRules.avisosDeCabecera(cotizacion, hoy: hoy)
        MoreTarjeta {
            quien
            if conMonto {
                monto
            }
            if !avisos.isEmpty {
                avisosDe(avisos)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(CotizacionEtapasRules.cabeceraHablada(cotizacion, hoy: hoy))
        .accessibilityIdentifier("cotizacion-cabecera")
    }

    private var chipDeEstado: some View {
        NxStatusChip(
            text: CotizacionesRules.etiquetaEstado(cotizacion),
            tone: CotizacionesRules.estado(cotizacion.estado).tono
        )
        .fixedSize()
    }

    @ViewBuilder
    private var quien: some View {
        if tamano.isAccessibilitySize {
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                textosDeQuien
                chipDeEstado
            }
        } else {
            HStack(alignment: .top, spacing: NxSpacing.m) {
                textosDeQuien
                    .frame(maxWidth: .infinity, alignment: .leading)
                chipDeEstado
            }
        }
    }

    private var textosDeQuien: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(CotizacionEtapasRules.clienteTexto(cotizacion))
                .font(NxV2Type.titulo)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
            Text(CotizacionEtapasRules.folioTexto(cotizacion))
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.muted)
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    /// El protagonista: el monto en columna tabular, los centavos más chicos, y debajo moneda e IVA.
    private var monto: some View {
        VStack(alignment: .leading, spacing: 2) {
            montoGrande
            Text(CotizacionEtapasRules.notaDelMonto(cotizacion))
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.top, NxSpacing.xs)
    }

    @ViewBuilder
    private var montoGrande: some View {
        if let total = CotizacionEtapasRules.totalCentavos(cotizacion) {
            let partes = CotizacionesRules.partesDeImporte(total)
            HStack(alignment: .lastTextBaseline, spacing: 0) {
                Text(partes.entero)
                    .font(NxV2Type.cifraGrande)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg)
                Text(partes.decimales)
                    .font(NxV2Type.secundarioFuerte)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.muted)
            }
            .lineLimit(1)
            .minimumScaleFactor(0.6)
        } else {
            Text("—")
                .font(NxV2Type.cifraGrande)
                .foregroundStyle(NxColors.muted)
        }
    }

    @ViewBuilder
    private func avisosDe(_ avisos: [CotizacionEtapasRules.AvisoDeCabecera]) -> some View {
        if tamano.isAccessibilitySize {
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                ForEach(avisos) { aviso in
                    chipDeAviso(aviso)
                }
            }
        } else {
            HStack(spacing: NxSpacing.s) {
                ForEach(avisos) { aviso in
                    chipDeAviso(aviso)
                }
            }
        }
    }

    private func chipDeAviso(_ aviso: CotizacionEtapasRules.AvisoDeCabecera) -> some View {
        NxStatusChip(
            text: aviso.texto,
            tone: aviso.tono == .peligro ? .danger : .warning,
            systemImage: aviso.icono
        )
        .fixedSize()
    }
}

// MARK: - Esqueleto

/// Lo que se ve mientras llega la ficha: la cabecera (cliente, estado, monto), el selector y la línea de etapas, con la
/// forma real de cada cosa.
struct FichaCotizacionEsqueleto: View {
    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            MoreTarjeta {
                HStack(alignment: .top, spacing: NxSpacing.m) {
                    VStack(alignment: .leading, spacing: 8) {
                        NxSkeletonBlock(height: 22, cornerRadius: NxRadius.s)
                            .frame(maxWidth: 200, alignment: .leading)
                        NxSkeletonBlock(height: 13, cornerRadius: NxRadius.s)
                            .frame(maxWidth: 140, alignment: .leading)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    NxSkeletonBlock(height: 22, cornerRadius: 11)
                        .frame(width: 72)
                }
                NxSkeletonBlock(height: 34, cornerRadius: NxRadius.s)
                    .frame(maxWidth: 180, alignment: .leading)
                    .padding(.top, NxSpacing.xs)
                NxSkeletonBlock(height: 12, cornerRadius: NxRadius.s)
                    .frame(maxWidth: 150, alignment: .leading)
            }
            NxSkeletonBlock(height: 44, cornerRadius: NxRadius.m)
            NxAgrupada {
                Color.clear.frame(height: NxSpacing.s)
                ForEach(0..<4, id: \.self) { _ in
                    HStack(alignment: .top, spacing: NxSpacing.m) {
                        NxSkeletonBlock(height: 24, cornerRadius: 12)
                            .frame(width: 24)
                        VStack(alignment: .leading, spacing: 8) {
                            NxSkeletonBlock(height: 15, cornerRadius: NxRadius.s)
                                .frame(maxWidth: 120, alignment: .leading)
                            NxSkeletonBlock(height: 13, cornerRadius: NxRadius.s)
                                .frame(maxWidth: 220, alignment: .leading)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.bottom, NxSpacing.m)
                }
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Cargando la cotización")
    }
}

// MARK: - Lo que falta

/// «Siguiente paso»: qué falta para que la cotización avance. Ámbar si pide algo hoy; azul si solo informa.
struct FichaSiguientePaso: View {
    let paso: CotizacionEtapasRules.SiguientePaso

    var body: some View {
        HStack(alignment: .top, spacing: NxSpacing.s) {
            Image(systemName: paso.urgente ? "exclamationmark.triangle.fill" : "arrow.right.circle.fill")
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(paso.urgente ? NxColors.warningText : NxColors.infoText)
                .frame(width: 22, height: 22)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text("Siguiente paso")
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.fg2)
                Text(paso.titulo)
                    .font(NxV2Type.cuerpoFuerte)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                Text(paso.texto)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            paso.urgente ? NxColors.warningSoft : NxColors.infoSoft,
            in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
        )
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("cotizacion-siguiente-paso")
    }
}

// MARK: - Línea de etapas

/// Las etapas reales de la cotización en vertical (se leen de arriba abajo y crecen con la letra): la hecha lleva su
/// paloma con la tinta del módulo, la actual un anillo y las que faltan van huecas. El final malo (perdida, descartada,
/// vencida) cierra la línea en rojo o ámbar. Cada etapa se lee entera para VoiceOver.
struct FichaLineaDeEtapas: View {
    let etapas: [CotizacionEtapasRules.Etapa]
    let tinta: NxTinta

    var body: some View {
        NxAgrupada {
            Color.clear.frame(height: NxSpacing.s)
            ForEach(Array(etapas.enumerated()), id: \.element.id) { indice, etapa in
                FichaFilaDeEtapa(
                    etapa: etapa,
                    tinta: tinta,
                    posicion: indice + 1,
                    total: etapas.count,
                    esUltima: indice == etapas.count - 1
                )
            }
            Color.clear.frame(height: NxSpacing.xs)
        }
        .accessibilityIdentifier("cotizacion-etapas")
    }
}

private struct FichaFilaDeEtapa: View {
    let etapa: CotizacionEtapasRules.Etapa
    let tinta: NxTinta
    let posicion: Int
    let total: Int
    let esUltima: Bool

    @ScaledMetric(relativeTo: .body) private var ladoDelNodo: CGFloat = 24

    var body: some View {
        HStack(alignment: .top, spacing: NxSpacing.m) {
            FichaNodoDeEtapa(estado: etapa.estado, tono: etapa.tono, tinta: tinta, lado: ladoDelNodo)
            textos
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.bottom, esUltima ? NxSpacing.xs : NxSpacing.m)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .background(alignment: .topLeading) {
            if !esUltima {
                // El hilo que une este nodo con el siguiente: de la tinta si esta etapa ya se hizo.
                Rectangle()
                    .fill(etapa.estado == .hecha ? tinta.relleno : NxColors.borderStrong)
                    .frame(width: 2)
                    .padding(.leading, NxSpacing.screenH + ladoDelNodo / 2 - 1)
                    .padding(.top, ladoDelNodo + 2)
                    .accessibilityHidden(true)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(CotizacionEtapasRules.hablado(etapa, posicion: posicion, de: total))
        .accessibilityAddTraits(etapa.estado == .actual ? AccessibilityTraits.isSelected : [])
    }

    private var textos: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(etapa.titulo)
                .font(etapa.estado == .actual ? NxV2Type.cuerpoFuerte : NxV2Type.cuerpo)
                .foregroundStyle(etapa.estado == .pendiente ? NxColors.muted : NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
            if let detalle = etapa.detalle {
                Text(detalle)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.muted)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}

/// El círculo de una etapa. El color solo acompaña: la forma (paloma, anillo, hueco, equis) y el texto lo dicen.
private struct FichaNodoDeEtapa: View {
    let estado: CotizacionEtapasRules.EstadoDeEtapa
    let tono: CotizacionEtapasRules.Tono?
    let tinta: NxTinta
    let lado: CGFloat

    var body: some View {
        ZStack {
            switch estado {
            case .hecha:
                Circle().fill(tinta.relleno)
                Image(systemName: "checkmark")
                    .font(.system(size: lado * 0.46, weight: .bold))
                    .foregroundStyle(Color.white)
            case .actual:
                Circle().fill(tinta.suave)
                Circle().strokeBorder(tinta.relleno, lineWidth: 2)
                Circle()
                    .fill(tinta.relleno)
                    .frame(width: lado * 0.36, height: lado * 0.36)
            case .pendiente:
                // Una etapa que aun no llega: anillo a 3:1 (borderStrong medía 1.5:1 y parecía un control apagado).
                Circle().strokeBorder(NxColors.muted.opacity(0.7), lineWidth: 2)
            case .mala:
                Circle().fill(tono == .aviso ? NxColors.warningSoft : NxColors.dangerSoft)
                Circle().strokeBorder(tono == .aviso ? NxColors.warning : NxColors.danger, lineWidth: 2)
                Image(systemName: tono == .aviso ? "exclamationmark" : "xmark")
                    .font(.system(size: lado * 0.46, weight: .bold))
                    .foregroundStyle(tono == .aviso ? NxColors.warningText : NxColors.dangerText)
            }
        }
        .frame(width: lado, height: lado)
        .accessibilityHidden(true)
    }
}

// MARK: - Datos

/// Un grupo de datos «etiqueta — valor» en una lista agrupada (Para decidir · La cotización).
struct FichaGrupoDeDatos: View {
    let titulo: String
    let datos: [CotizacionEtapasRules.Dato]

    var body: some View {
        NxAgrupada(titulo: titulo) {
            ForEach(Array(datos.enumerated()), id: \.element.id) { indice, dato in
                if indice > 0 { NxAgrupadaDivisor() }
                FichaFilaDeDato(dato: dato)
            }
        }
    }
}

/// «Margen — 12 %»: etiqueta a la izquierda y valor a la derecha; si el valor es largo (una forma de pago, un tiempo de
/// entrega) o la letra es muy grande, el valor va debajo de la etiqueta.
private struct FichaFilaDeDato: View {
    let dato: CotizacionEtapasRules.Dato

    @Environment(\.dynamicTypeSize) private var tamano

    private var colorDelValor: Color {
        switch dato.tono {
        case .some(.peligro): return NxColors.dangerText
        case .some(.aviso): return NxColors.warningText
        case .none: return NxColors.fg
        }
    }

    private var colorDeLaNota: Color {
        dato.tono == nil ? NxColors.muted : colorDelValor
    }

    private var apilada: Bool {
        tamano.isAccessibilitySize || dato.valor.count > 26
    }

    var body: some View {
        Group {
            if apilada {
                VStack(alignment: .leading, spacing: 2) {
                    etiqueta
                    valor
                    nota
                }
            } else {
                HStack(alignment: .firstTextBaseline, spacing: NxSpacing.m) {
                    etiqueta
                    Spacer(minLength: NxSpacing.s)
                    VStack(alignment: .trailing, spacing: 2) {
                        valor
                        nota
                    }
                }
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, NxSpacing.s)
        .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(hablado)
    }

    private var etiqueta: some View {
        Text(dato.etiqueta)
            .font(NxV2Type.secundario)
            .foregroundStyle(NxColors.muted)
            .fixedSize(horizontal: false, vertical: true)
    }

    private var valor: some View {
        Text(dato.valor)
            .font(NxV2Type.cuerpoFuerte)
            .foregroundStyle(colorDelValor)
            .multilineTextAlignment(apilada ? .leading : .trailing)
            .fixedSize(horizontal: false, vertical: true)
    }

    @ViewBuilder
    private var nota: some View {
        if let nota = dato.nota {
            Text(nota)
                .font(NxV2Type.nota)
                .foregroundStyle(colorDeLaNota)
                .multilineTextAlignment(apilada ? .leading : .trailing)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var hablado: String {
        var texto = "\(dato.etiqueta): \(dato.valor)"
        if let nota = dato.nota { texto += ". \(nota)" }
        return texto
    }
}

// MARK: - Partidas

/// Las partidas con su «cantidad × precio» debajo del concepto y el importe a la derecha, agrupadas como en la propuesta
/// (Equipos, Materiales, Mano de obra; la cabecera de cada grupo abre y cierra) y, al final, subtotal, IVA y total.
struct FichaPartidasContenido: View {
    let cotizacion: CotizacionDetalle
    @Binding var gruposCerrados: Set<String>

    var body: some View {
        let grupos = CotizacionEtapasRules.gruposDeRenglones(cotizacion)
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            if grupos.isEmpty {
                NxEmptyState(
                    title: "Sin partidas",
                    subtitle: cotizacion.margenReservado == true ? "Quien la lleva todavía no captura conceptos." : "Esta cotización todavía no tiene conceptos capturados; agrégalos en «Editar».",
                    systemImage: "list.bullet.rectangle"
                )
            } else {
                if let nota = CotizacionEtapasRules.notaDeImportes(CotizacionEtapasRules.desglose(cotizacion)) {
                    Text(nota)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                ForEach(grupos) { grupo in
                    FichaGrupoDePartidas(
                        grupo: grupo,
                        abierto: !gruposCerrados.contains(grupo.id),
                        onAlternar: {
                            NxHaptics.tick()
                            if gruposCerrados.contains(grupo.id) {
                                gruposCerrados.remove(grupo.id)
                            } else {
                                gruposCerrados.insert(grupo.id)
                            }
                        }
                    )
                }
                FichaTotales(
                    desglose: CotizacionEtapasRules.desglose(cotizacion),
                    soloSuministro: cotizacion.incluyeInstalacion == false
                )
            }
        }
        .accessibilityIdentifier("cotizacion-partidas")
    }
}

/// Un grupo de partidas. Solo la cabecera abre y cierra: si toda la tarjeta fuera el interruptor, intentar leer una
/// partida larga la cerraría de un dedazo.
private struct FichaGrupoDePartidas: View {
    let grupo: CotizacionEtapasRules.GrupoDeRenglones
    let abierto: Bool
    let onAlternar: () -> Void

    @Environment(\.dynamicTypeSize) private var tamano

    var body: some View {
        NxAgrupada {
            Button(action: onAlternar) {
                cabecera
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(grupo.titulo), \(grupo.conceptosTexto), subtotal \(grupo.subtotalTexto)")
            .accessibilityHint(abierto ? "Cierra el grupo" : "Abre el grupo")
            if abierto {
                ForEach(grupo.renglones) { renglon in
                    NxAgrupadaDivisor()
                    FichaFilaDePartida(renglon: renglon)
                }
            }
        }
    }

    @ViewBuilder
    private var cabecera: some View {
        if tamano.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 4) {
                titulos
                HStack(spacing: NxSpacing.s) {
                    subtotal
                    Spacer(minLength: 0)
                    chevron
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.s)
            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
            .contentShape(Rectangle())
        } else {
            HStack(alignment: .center, spacing: NxSpacing.s) {
                titulos
                    .frame(maxWidth: .infinity, alignment: .leading)
                subtotal
                chevron
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.s)
            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
            .contentShape(Rectangle())
        }
    }

    private var titulos: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(grupo.titulo)
                .font(NxV2Type.cuerpoFuerte)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
            Text(grupo.conceptosTexto)
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.muted)
        }
    }

    private var subtotal: some View {
        Text(grupo.subtotalTexto)
            .font(NxV2Type.cuerpoFuerte)
            .monospacedDigit()
            .foregroundStyle(NxColors.fg)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
    }

    private var chevron: some View {
        Image(systemName: abierto ? "chevron.up" : "chevron.down")
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(NxColors.muted)
            .accessibilityHidden(true)
    }
}

/// Una partida: concepto, marca y modelo, «6 pza × $14,850.00» y, a la derecha, el importe (columna tabular).
private struct FichaFilaDePartida: View {
    let renglon: CotizacionEtapasRules.RenglonDePartida

    @Environment(\.dynamicTypeSize) private var tamano

    var body: some View {
        Group {
            if tamano.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 4) {
                    textos
                    importe
                }
            } else {
                HStack(alignment: .top, spacing: NxSpacing.m) {
                    textos
                        .frame(maxWidth: .infinity, alignment: .leading)
                    importe
                }
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, NxSpacing.s)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(renglon.hablado)
    }

    private var textos: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(renglon.concepto)
                .font(NxV2Type.cuerpo)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
            if let detalle = renglon.detalle {
                Text(detalle)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let descripcion = renglon.descripcion {
                Text(descripcion)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(3)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let cantidad = renglon.cantidadTexto {
                Text(cantidad)
                    .font(NxV2Type.secundario)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let manoDeObra = renglon.manoDeObraTexto {
                Text(manoDeObra)
                    .font(NxV2Type.nota)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let descuento = renglon.descuentoTexto {
                Text(descuento)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
            }
        }
    }

    private var importe: some View {
        Text(renglon.importeTexto)
            .font(NxV2Type.cuerpoFuerte)
            .monospacedDigit()
            .foregroundStyle(NxColors.fg)
            .multilineTextAlignment(.trailing)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
    }
}

/// Las filas de los totales que decide `CotizacionEtapasRules.Desglose.filas` (después del IVA: subtotal, IVA, ajuste y
/// total; antes del IVA: subtotal con margen, descuento, IVA, IEPS, retenciones y total), con el total destacado. La
/// moneda se dice una vez, en la cabecera. Con el margen antes del IVA, una línea tenue al pie dice cuánto incluye.
private struct FichaTotales: View {
    let desglose: CotizacionEtapasRules.Desglose
    let soloSuministro: Bool

    @Environment(\.dynamicTypeSize) private var tamano

    /// El pie de la lista: lo que incluye el margen y, si es solo suministro, que no cobra instalación.
    private var pie: String? {
        var lineas: [String] = []
        if let nota = desglose.notaDeMargen { lineas.append(nota) }
        if soloSuministro { lineas.append("Solo suministro: esta propuesta no cobra instalación.") }
        return lineas.isEmpty ? nil : lineas.joined(separator: "\n")
    }

    var body: some View {
        NxAgrupada(pie: pie) {
            ForEach(Array(desglose.filas.enumerated()), id: \.offset) { indice, renglon in
                if indice > 0 { NxAgrupadaDivisor() }
                fila(renglon.etiqueta, valor: renglon.valor, destacado: renglon.destacada)
            }
        }
        .accessibilityIdentifier("cotizacion-totales")
    }

    @ViewBuilder
    private func fila(_ etiqueta: String, valor: String, destacado: Bool = false) -> some View {
        Group {
            if tamano.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 2) {
                    Text(etiqueta)
                        .font(destacado ? NxV2Type.cuerpoFuerte : NxV2Type.secundario)
                        .foregroundStyle(destacado ? NxColors.fg : NxColors.muted)
                    Text(valor)
                        .font(destacado ? NxV2Type.titulo : NxV2Type.cuerpoFuerte)
                        .monospacedDigit()
                        .foregroundStyle(NxColors.fg)
                }
            } else {
                HStack(alignment: .firstTextBaseline, spacing: NxSpacing.s) {
                    Text(etiqueta)
                        .font(destacado ? NxV2Type.cuerpoFuerte : NxV2Type.secundario)
                        .foregroundStyle(destacado ? NxColors.fg : NxColors.muted)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Text(valor)
                        .font(destacado ? NxV2Type.seccion : NxV2Type.cuerpoFuerte)
                        .monospacedDigit()
                        .foregroundStyle(NxColors.fg)
                        .multilineTextAlignment(.trailing)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                }
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, NxSpacing.s)
        .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(etiqueta): \(valor)")
    }
}

// MARK: - Historial compacto

/// Cómo va la carga del historial de la ficha.
enum FichaHistorialEstado {
    case cargando
    case listo(ExpedienteHistorial)
    case fallo(HistorialFallo)
}

/// Lo último que pasó con la cotización (quién cambió qué, notas y lo que Nexara hace sola) y la puerta a la pantalla
/// completa del Historial, donde también se escriben notas. Es el mismo historial de la web (`expediente/Cotizacion/:id`).
struct FichaHistorialContenido: View {
    let cotizacionId: Int
    let folio: String?
    let estado: FichaHistorialEstado
    let onReintentar: () -> Void

    /// Cuántos movimientos caben en la ficha; el resto está en la pantalla completa.
    private static let maximoDeMovimientos = 6

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            switch estado {
            case .cargando:
                esqueleto
            case .fallo(let fallo):
                fallido(fallo)
            case .listo(let historial):
                movimientos(historial)
                enlaceAlHistorialCompleto
            }
        }
        .accessibilityIdentifier("cotizacion-historial")
    }

    private var esqueleto: some View {
        NxAgrupada {
            ForEach(0..<3, id: \.self) { indice in
                if indice > 0 { NxAgrupadaDivisor() }
                HStack(alignment: .top, spacing: NxSpacing.m) {
                    NxSkeletonBlock(height: 32, cornerRadius: 16)
                        .frame(width: 32)
                    VStack(alignment: .leading, spacing: 8) {
                        NxSkeletonBlock(height: 15, cornerRadius: NxRadius.s)
                            .frame(maxWidth: 220, alignment: .leading)
                        NxSkeletonBlock(height: 13, cornerRadius: NxRadius.s)
                            .frame(maxWidth: 140, alignment: .leading)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, NxSpacing.m)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Cargando el historial")
    }

    @ViewBuilder
    private func fallido(_ fallo: HistorialFallo) -> some View {
        switch fallo {
        case .sinPermiso:
            MoreNotaDeAlcance(texto: "No tienes permiso para ver el historial de esta cotización.")
        case .sinConexion:
            NxErrorBlock(message: "Sin conexión. Vuelve a intentarlo cuando tengas señal.", onRetry: onReintentar)
        case .sesionVencida:
            NxErrorBlock(message: "Tu sesión venció. Inicia sesión de nuevo.", onRetry: nil)
        case .otro(let mensaje):
            NxErrorBlock(message: mensaje, onRetry: onReintentar)
        }
    }

    @ViewBuilder
    private func movimientos(_ historial: ExpedienteHistorial) -> some View {
        let secciones = HistorialReglas.secciones(
            entradas: historial.entradas,
            enCola: [],
            filtro: .todo,
            autorActual: "Tú",
            ahora: NxClock.now
        )
        let ultimos = CotizacionEtapasRules.recortar(secciones, maximo: Self.maximoDeMovimientos)
        if ultimos.isEmpty {
            NxAgrupada {
                Text("Todavía no hay movimientos en esta cotización.")
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.vertical, NxSpacing.m)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        } else {
            NxAgrupada {
                ForEach(ultimos) { seccion in
                    HistorialDiaCabecera(titulo: seccion.titulo)
                    ForEach(Array(seccion.filas.enumerated()), id: \.element.id) { indice, fila in
                        if indice > 0 { NxAgrupadaDivisor() }
                        HistorialEntradaView(fila: fila)
                    }
                }
            }
        }
    }

    private var enlaceAlHistorialCompleto: some View {
        NavigationLink {
            ExpedienteHistorialView(
                tipo: "Cotizacion",
                registroId: cotizacionId,
                encabezado: folio,
                etiquetaRegistro: "esta cotización"
            )
            .nxBrandNavBar(title: "Historial")
        } label: {
            HistorialEnlaceTarjeta()
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("cotizacion-historial-completo")
    }
}
