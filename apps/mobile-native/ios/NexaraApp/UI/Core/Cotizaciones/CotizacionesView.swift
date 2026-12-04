import SwiftUI

/// El estado de la cotización con el tono del design system (Android `Estado.tono()`).
extension CotizacionesRules.Estado {
    var tono: NxTone {
        switch self {
        case .borrador: return .neutral
        case .enviada: return .info
        case .aprobada: return .success
        case .rechazada: return .danger
        case .vencida: return .warning
        case .desconocido: return .neutral
        }
    }
}

/// Cotizaciones (`/erp/cotizaciones`) en el teléfono — espejo de
/// `CotizacionesScreen.kt`.
///
/// La web trae una tabla de nueve columnas y el editor completo de la propuesta.
/// Aquí no se cotiza: se consulta. Cada cotización es una tarjeta que contesta,
/// en este orden, **de quién es y cuánto** (folio, cliente y monto), **en qué
/// va** (el estado) y **si urge** (una enviada a punto de vencer).
///
/// Un fallo al refrescar no borra lo que ya se veía: la primera carga fallida
/// es un bloque de error; un refresco fallido deja los datos y avisa en una cinta.
/// El filtro y la búsqueda no vuelven a pedir nada al servidor.
///
/// Va dentro del `NavigationStack` del hub «Más» (o de la cubierta del shell):
/// aquí no se crea otro. La barra teal la pone quien abre la pantalla; el
/// detalle que se apila desde aquí la recibe en `navigationDestination`.
struct CotizacionesView: View {
    @State private var datos: [CotizacionResumen]?
    @State private var cargando = true
    @State private var error: String?
    @State private var avisoRefresco: String?
    @State private var filtro: CotizacionesRules.Filtro = .todas
    @State private var consulta = ""
    @State private var arrancado = false
    @State private var destino: CotizacionDestino?

    private var hayDatos: Bool { datos != nil }
    private var todas: [CotizacionResumen] { datos ?? [] }

    var body: some View {
        let todas = self.todas
        let visibles = CotizacionesRules.aplicar(todas, filtro: filtro, consulta: consulta)
        let conteos = CotizacionesRules.conteos(todas)
        // El aviso de vigencia se calcula contra el día de hoy (en México); se
        // fija una vez por dibujo para que todas las tarjetas cuenten igual.
        let hoy = CotizacionesRules.hoyEnMexico()

        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                // De borde a borde: el primer chip al margen de 16 y el último se desvanece, no se corta.
                FilaDePastillasDeCotizacion(
                    conteos: conteos,
                    seleccion: filtro,
                    onSelect: { filtro = $0 }
                )
                .nxSangradoHorizontal()

                if let aviso = avisoRefresco {
                    MoreAvisoDesactualizado(mensaje: aviso, onCerrar: { avisoRefresco = nil })
                }

                if cargando && !hayDatos {
                    NxSkeletonList(itemCount: 4, itemHeight: 132)
                }

                // Error y vacío nunca coinciden: el error solo existe cuando no
                // hay nada cargado, y el vacío solo cuando la carga sí llegó.
                if let error, !hayDatos {
                    NxErrorBlock(message: error, onRetry: { Task { await cargar(refresco: hayDatos) } })
                }

                if hayDatos {
                    if !todas.isEmpty {
                        CifrasDeCotizaciones(cifras: CotizacionesRules.cifras(todas))
                    }

                    if todas.count > 6 {
                        NxSearchField(text: $consulta, placeholder: "Buscar por folio, cliente o quien la hizo")
                    }

                    if visibles.isEmpty {
                        vacio(sinRegistros: todas.isEmpty)
                    } else {
                        MoreCabecera(
                            titulo: filtro.etiqueta,
                            subtitulo: "De la más reciente a la más vieja",
                            trailing: "\(visibles.count)"
                        )
                        ForEach(visibles, id: \.claveLista) { cotizacion in
                            TarjetaDeCotizacion(cotizacion: cotizacion, hoy: hoy) {
                                if let id = cotizacion.id { destino = CotizacionDestino(id: id) }
                            }
                        }
                    }
                }

                MoreNotaDeAlcance(texto: CotizacionesRules.limite)
            }
            .padding(NxSpacing.screenH)
        }
        .nxScreenBackground()
        .refreshable { await cargar(refresco: true) }
        .task {
            // La primera carga, una sola vez: volver del detalle no lo pide todo otra vez.
            guard !arrancado else { return }
            arrancado = true
            await cargar(refresco: false)
        }
        .navigationDestination(item: $destino) { item in
            CotizacionDetalleView(
                cotizacionId: item.id,
                onCambio: { Task { await cargar(refresco: true) } }
            )
            .nxBrandNavBar(title: "Cotización")
        }
    }

    /// El vacío, que es distinto según por qué está vacío.
    ///
    /// Sin registros es una empresa que todavía no cotiza; con registros pero sin
    /// coincidencias es un filtro o una búsqueda, y lo útil es el botón que lo
    /// deshace. Decir «no hay cotizaciones» con treinta detrás de un filtro sería mentir.
    @ViewBuilder
    private func vacio(sinRegistros: Bool) -> some View {
        if sinRegistros {
            NxEmptyState(
                title: "Sin cotizaciones",
                subtitle: CotizacionesRules.vacioSinRegistros(
                    esDireccion: CoreOrg.esDireccion(
                        email: SessionStore.shared.currentUser?.email,
                        roleKey: SessionStore.shared.currentUser?.roleKey
                    )
                ),
                systemImage: "doc.text"
            )
        } else if !consulta.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            NxEmptyState(
                title: "Sin coincidencias",
                subtitle: "Ninguna cotización coincide con «\(consulta)».",
                systemImage: "magnifyingglass",
                actionLabel: "Limpiar búsqueda",
                onAction: { consulta = "" }
            )
        } else {
            NxEmptyState(
                title: "Nada en «\(filtro.etiqueta.lowercased())»",
                subtitle: Self.subtituloVacio(filtro),
                systemImage: "doc.text",
                actionLabel: "Ver todas",
                onAction: { filtro = .todas }
            )
        }
    }

    private static func subtituloVacio(_ filtro: CotizacionesRules.Filtro) -> String {
        switch filtro {
        case .porCerrar: return "No hay cotizaciones enviadas esperando respuesta del cliente."
        case .borradores: return "No queda ningún borrador por terminar."
        case .aprobadas: return "Todavía no hay ninguna aprobada."
        case .perdidas: return "Ninguna se rechazó ni se venció. Buena señal."
        case .todas: return "No hay cotizaciones en este filtro."
        }
    }

    @MainActor
    private func cargar(refresco: Bool) async {
        if refresco {
            avisoRefresco = nil
        } else {
            cargando = true
            error = nil
            avisoRefresco = nil
        }
        do {
            let filas = try await CotizacionesRepository.shared.lista()
            datos = filas
            cargando = false
            error = nil
            avisoRefresco = nil
        } catch {
            cargando = false
            // Una carga cancelada (la pantalla se fue a medias) no es un error:
            // se vuelve a intentar la próxima vez que aparezca.
            if Task.isCancelled || error is CancellationError || (error as? URLError)?.code == .cancelled {
                if datos == nil { arrancado = false }
                return
            }
            let mensaje = error.toUserMessage(fallback: "No se pudieron cargar las cotizaciones")
            if datos != nil {
                avisoRefresco = mensaje
            } else {
                self.error = mensaje
            }
        }
    }
}

/// `Int` no es `Identifiable`, y `navigationDestination(item:)` lo exige.
struct CotizacionDestino: Identifiable, Hashable {
    let id: Int
}

// MARK: - Pastillas de filtro

/// El carrusel de filtros ÚNICO del sistema (`NxFilterBar` + `NxFilterPill`): chip de 36 pt con 44 de
/// toque, «Todas 8» sin paréntesis ni punto, elegida en `brandSoft` con letra y borde de marca, fade de
/// 24 al borde derecho y primer chip a 16.
private struct FilaDePastillasDeCotizacion: View {
    let conteos: [CotizacionesRules.Filtro: Int]
    let seleccion: CotizacionesRules.Filtro
    let onSelect: (CotizacionesRules.Filtro) -> Void

    var body: some View {
        NxFilterBar {
            ForEach(CotizacionesRules.Filtro.allCases, id: \.self) { opcion in
                NxFilterPill(
                    label: opcion.etiqueta,
                    count: conteos[opcion],
                    selected: opcion == seleccion,
                    onClick: { onSelect(opcion) }
                )
            }
        }
    }
}

// MARK: - Cifras

/// Lo que está en la mesa y lo que ya se ganó, en UNA tira (dos celdas): cifra neutra en `fg`, que el
/// color se reserva para lo que pide acción.
private struct CifrasDeCotizaciones: View {
    let cifras: CotizacionesRules.Cifras

    var body: some View {
        NxMetricStrip(items: [
            NxMetric(
                clave: "porCerrar",
                etiqueta: "Por cerrar",
                valor: Dinero.pesos(cifras.porCerrarCentavos),
                pista: cifras.porCerrar == 1 ? "1 enviada" : "\(cifras.porCerrar) enviadas"
            ),
            NxMetric(
                clave: "aprobadas",
                etiqueta: "Aprobadas",
                valor: Dinero.pesos(cifras.aprobadoCentavos),
                pista: cifras.aprobadas == 1 ? "1 aprobada" : "\(cifras.aprobadas) aprobadas"
            ),
        ])
    }
}

// MARK: - Tarjeta

/// Una cotización con jerarquía de lectura: folio y cliente (15 semibold) con el chip de estado, el
/// concepto en 13 `muted`, el monto con su moneda («$51,063.20 MXN») y la fecha, y quién la elaboró en
/// una línea. Sin siglas de iniciales: no dicen nada a quien no las conoce.
///
/// El folio va en monoespaciado porque es un código que se compara carácter a carácter contra un
/// correo o un WhatsApp.
private struct TarjetaDeCotizacion: View {
    let cotizacion: CotizacionResumen
    let hoy: CotizacionesRules.Dia
    let onAbrir: () -> Void

    var body: some View {
        let estado = CotizacionesRules.estadoDe(cotizacion)
        let vigencia = CotizacionesRules.vigenciaTexto(cotizacion, hoy: hoy)
        let vigenciaTono: NxTone = CotizacionesRules.vigenciaVencida(cotizacion, hoy: hoy) ? .danger : .warning
        let autoria = CotizacionesRules.autoriaTexto(cotizacion)
        let monto = CotizacionesRules.montoPartes(cotizacion)

        MoreTarjeta(onClick: onAbrir) {
            HStack(alignment: .top, spacing: NxSpacing.s) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(folio)
                        .font(.system(size: 15, weight: .semibold, design: .monospaced))
                        .foregroundStyle(NxColors.fg2)
                        .lineLimit(2)
                    // Empresa si hay; si no, el contacto. El contacto no se repite en la lista (está en el detalle).
                    Text(CotizacionesRules.clientePrincipal(cotizacion))
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                    if let concepto = CotizacionesRules.conceptoTexto(cotizacion) {
                        Text(concepto)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .lineLimit(2)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                NxStatusChip(text: CotizacionesRules.etiquetaEstado(cotizacion), tone: estado.tono)
                    .fixedSize()
            }

            HStack(alignment: .lastTextBaseline, spacing: 6) {
                Text(monto.monto)
                    .font(NxType.titleMedium)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                if let moneda = monto.moneda {
                    Text(moneda)
                        .font(NxType.labelMedium)
                        .foregroundStyle(NxColors.muted)
                }
                Spacer(minLength: 8)
                if let fecha = CotizacionesRules.fechaTexto(cotizacion) {
                    Text(fecha)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .multilineTextAlignment(.trailing)
                }
            }

            // La única alarma de la lista: una enviada que se acaba (o ya se acabó).
            if let vigencia {
                HStack(alignment: .center, spacing: 6) {
                    Image(systemName: "clock.badge.exclamationmark")
                        .font(.system(size: 12, weight: .semibold))
                        .frame(width: 14, height: 14)
                        .accessibilityHidden(true)
                    Text(vigencia)
                        .font(.system(size: 12, weight: .semibold))
                }
                .foregroundStyle(vigenciaTono.fg)
            }

            if let autoria {
                Text(autoria)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(2)
            }
        }
        .accessibilityHint("Abre la cotización")
    }

    private var folio: String {
        let texto = (cotizacion.folio ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return texto.isEmpty ? "Sin folio" : texto
    }
}
