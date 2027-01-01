import SwiftUI

/// Facturación (`/erp/invoicing`) — espejo de `FacturasScreen.kt`: cuánto falta por cobrar, qué falta por timbrar y cada
/// factura a un toque.
struct FacturasView: View {
    /// Una liga o un aviso trae el id: abre ESA factura.
    var abrirId: Int? = nil

    private typealias R = FacturasReglas

    @StateObject private var modelo = FacturasModelo()
    @ObservedObject private var session = SessionStore.shared
    @State private var arrancado = false
    @State private var destino: Int?
    @State private var nueva = false

    private var edita: Bool { R.puedeFacturar(session.currentUser) }

    var body: some View {
        let todas = modelo.facturas ?? []
        let visibles = R.aplicar(todas, modelo.filtro, modelo.consulta)
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                encabezado(todas)
                if let aviso = modelo.aviso { MoreAvisoDesactualizado(mensaje: aviso, onCerrar: { modelo.aviso = nil }) }
                if let conexion = modelo.conexion { avisoDeTimbrado(conexion) }
                if modelo.facturas == nil {
                    if let error = modelo.error {
                        NxErrorBlock(message: error, onRetry: { Task { await modelo.cargar() } })
                    } else {
                        NxSkeletonList(itemCount: 6, itemHeight: 64)
                    }
                } else if visibles.isEmpty {
                    vacio(sinRegistros: todas.isEmpty)
                } else {
                    lista(visibles)
                }
                if modelo.hayMas { cargarMas(todas.count) }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.m)
            .padding(.bottom, NxSpacing.sectionGap)
        }
        .nxScreenBackground()
        .nxRecargable { await modelo.cargar() }
        .task {
            // La primera carga, una sola vez: volver de la ficha no lo pide todo otra vez.
            guard !arrancado else { return }
            arrancado = true
            if R.nuevaAlAbrir {
                R.nuevaAlAbrir = false
                if edita { nueva = true }
            }
            if let abrirId { destino = abrirId }
            await modelo.cargar()
        }
        .nxDetalle(item: $destino, id: { $0 }, activo: modelo.facturas?.isEmpty != true, vacio: "Elige una factura", "Aquí ves su detalle sin perder la lista.") { id in
            FacturaDetalleView(facturaId: id, onCambio: { Task { await modelo.cargar() } })
                .nxBrandNavBar(title: "Factura")
        }
        .nxAddButton("Nueva factura", visible: edita) {
            NxHaptics.tick()
            nueva = true
        }
        .sheet(isPresented: $nueva) {
            NuevaFacturaView(
                onGuardada: { id in
                    nueva = false
                    Task { await modelo.cargar() }
                    // De la hoja se sale a la ficha recién creada, cuando la hoja ya bajó.
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) {
                        if id > 0 { destino = id }
                    }
                },
                onSalir: { nueva = false }
            )
        }
    }

    /// La cifra enseña de qué facturas sale; otro toque vuelve a todas.
    private func filtrar(_ suyo: R.Filtro) { modelo.filtro = modelo.filtro == suyo ? .todas : suyo }

    private func cifras(_ r: FacturasResumen) -> [NxCifraCompacta] {
        // Lo vencido va primero y en rojo: es lo que hay que reclamar hoy. En cero no se pinta. Si es todo lo que se debe, una sola cifra lo dice.
        let todo = R.todoVencido(r)
        var salida: [NxCifraCompacta] = [
            NxCifraCompacta(
                id: "vencido", valor: R.pesos(r.vencido), etiqueta: todo ? "Por cobrar, ya vencido" : "Vencido",
                color: NxColors.dangerText, onTap: { filtrar(.vencidas) }
            ),
        ]
        if !todo {
            salida.append(NxCifraCompacta(id: "por-cobrar", valor: R.pesos(r.porCobrar), etiqueta: "Por cobrar", onTap: { filtrar(.porCobrar) }))
        }
        salida.append(NxCifraCompacta(id: "facturado", valor: R.pesos(r.facturado), etiqueta: "Facturado en total", onTap: { filtrar(.todas) }))
        salida.append(NxCifraCompacta(id: "cobrado", valor: R.pesos(r.cobrado), etiqueta: "Cobrado", onTap: { filtrar(.pagadas) }))
        for otra in r.otrasMonedas ?? [] {
            salida.append(
                NxCifraCompacta(
                    id: "por-cobrar-\(otra.moneda ?? "")",
                    valor: R.pesos(otra.porCobrar),
                    etiqueta: "Por cobrar · \(otra.moneda ?? "")",
                    onTap: { filtrar(.porCobrar) }
                )
            )
        }
        return salida
    }

    private func encabezado(_ todas: [Factura]) -> some View {
        NxEncabezadoDeModulo(
            cifras: modelo.resumen.map { cifras($0) } ?? [],
            pastillas: R.Filtro.allCases.map { opcion in
                PastillaDeConsulta(
                    etiqueta: opcion.rawValue,
                    // Con más páginas en el servidor, contar las cargadas engañaría.
                    conteo: modelo.hayMas || modelo.facturas == nil ? nil : todas.filter { R.cumple($0, opcion) }.count,
                    seleccionada: opcion == modelo.filtro,
                    onClick: {
                        NxHaptics.tick()
                        modelo.filtro = opcion
                    }
                )
            },
            consulta: todas.isEmpty ? nil : $modelo.consulta,
            placeholder: "Folio, cliente, RFC o UUID"
        )
    }

    /// Si se puede timbrar o no, dicho antes de intentarlo. Conectado en producción no dice nada: no hay de qué avisar.
    @ViewBuilder
    private func avisoDeTimbrado(_ c: FacturasConexion) -> some View {
        if c.estado != "conectado" {
            TarjetaDeFactura {
                Text(R.timbradoBloqueado(c) ? "Por ahora no se puede timbrar" : "El servicio de timbrado no contesta")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.warningText)
                    .fixedSize(horizontal: false, vertical: true)
                if let mensaje = R.limpio(c.mensaje) { NotaDeFactura(texto: mensaje) }
                HStack(spacing: NxSpacing.s) {
                    NxTextButton(modelo.revisando ? "Revisando…" : "Revisar otra vez") { modelo.revisarTimbrado() }
                    if c.puedeCrearSeries == true && R.puedeCrearSeries(session.currentUser) && !(c.seriesFaltantes ?? []).isEmpty {
                        NxTextButton("Crear series") { modelo.crearSeries() }
                    }
                }
                .disabled(modelo.revisando)
            }
        } else if c.proveedor == "mock" || c.ambiente == "pruebas" {
            Text(R.textoDeTimbrado(c))
                .font(NxType.titleSmall)
                .foregroundStyle(NxColors.warningText)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, NxSpacing.xs)
        }
    }

    private func lista(_ visibles: [Factura]) -> some View {
        NxAgrupada {
            ForEach(Array(visibles.enumerated()), id: \.offset) { i, f in
                if i > 0 { NxAgrupadaDivisor() }
                FilaDeFactura(factura: f) {
                    NxHaptics.tick()
                    destino = f.id
                }
                .nxRenglonAbierto(f.id ?? 0)
            }
        }
        .nxAbrirPrimero(visibles.first?.id) { destino = $0 }
    }

    private func cargarMas(_ cuantas: Int) -> some View {
        VStack(spacing: NxSpacing.xs) {
            Text("\(cuantas) de \(modelo.total) facturas cargadas")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
            NxTextButton(modelo.cargandoMas ? "Cargando…" : "Cargar más") { modelo.cargarMas() }
                .disabled(modelo.cargandoMas)
        }
        .frame(maxWidth: .infinity)
    }

    @ViewBuilder
    private func vacio(sinRegistros: Bool) -> some View {
        let consulta = modelo.consulta.trimmingCharacters(in: .whitespacesAndNewlines)
        if sinRegistros {
            NxEmptyState(
                title: "Sin facturas",
                subtitle: edita ? "Crea la primera: queda en borrador hasta que la timbres." : "Todavía no hay ninguna.",
                systemImage: CoreExtraModule.facturas.systemImage,
                actionLabel: edita ? "Nueva factura" : nil,
                onAction: edita ? { nueva = true } : nil
            )
        } else if !consulta.isEmpty {
            NxEmptyState(
                title: "Sin coincidencias",
                subtitle: modelo.hayMas
                    ? "Ninguna de las cargadas coincide con «\(consulta)». Carga más para seguir buscando."
                    : "Ninguna factura coincide con «\(consulta)».",
                systemImage: "magnifyingglass",
                actionLabel: "Limpiar búsqueda",
                onAction: { modelo.consulta = "" }
            )
        } else {
            NxEmptyState(
                title: "Nada en «\(modelo.filtro.rawValue.lowercased())»",
                subtitle: "No hay facturas en este filtro.",
                systemImage: CoreExtraModule.facturas.systemImage,
                actionLabel: "Ver todas",
                onAction: { modelo.filtro = .todas }
            )
        }
    }
}

/// Quién, folio y fecha; a la derecha, cuánto y en qué va.
struct FilaDeFactura: View {
    let factura: Factura
    let onAbrir: () -> Void

    var body: some View {
        let estado = FacturasReglas.estadoDeFila(factura)
        NxFila(
            titulo: FacturasReglas.quien(factura),
            subtitulo: FacturasReglas.secundario(factura),
            onClick: onAbrir,
            trailing: {
                VStack(alignment: .trailing, spacing: 4) {
                    ImporteDeFactura(texto: FacturasReglas.importe(factura))
                    NxStatusChip(text: estado.texto, tone: estado.tono)
                }
            }
        )
    }
}

struct ImporteDeFactura: View {
    let texto: String

    var body: some View {
        Text(texto)
            .font(NxType.titleSmall)
            .monospacedDigit()
            .foregroundStyle(NxColors.fg)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
    }
}

struct NotaDeFactura: View {
    let texto: String

    var body: some View {
        Text(texto)
            .font(NxType.bodyMedium)
            .foregroundStyle(NxColors.fg2)
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// Una tarjeta con sus renglones a 8 de distancia.
struct TarjetaDeFactura<Contenido: View>: View {
    let contenido: Contenido

    init(@ViewBuilder contenido: () -> Contenido) { self.contenido = contenido() }

    var body: some View {
        NxAgrupada {
            VStack(alignment: .leading, spacing: 8) { contenido }
                .padding(NxSpacing.screenH)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}
