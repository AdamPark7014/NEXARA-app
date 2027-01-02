import SwiftUI

/// «Administrar la flotilla», al final: revisar daños y el mantenimiento en un solo grupo con su título. Eran dos tarjetas
/// sueltas, y entre lo prestado y lo disponible parecían un vehículo más. Espejo: `AdministrarFlotilla` en `PrestamosGestion.kt`.
struct AdministrarFlotilla: View {
    /// «Revisión» va aquí mientras no urge; con daños por revisar está arriba, sola.
    let conRevision: Bool
    let porRevisar: Int?
    /// Las unidades de quien lleva el inventario; vacío = sin «Mantenimiento y papeles».
    let filas: [FilaVehiculo]
    let onListo: (String) -> Void

    @State private var mantenimiento = false

    var body: some View {
        if conRevision || !filas.isEmpty {
            NxAgrupada(titulo: "Administrar la flotilla") {
                if conRevision { RevisionVehiculosFila(porRevisar: porRevisar) }
                if conRevision, !filas.isEmpty { NxAgrupadaDivisor() }
                if !filas.isEmpty {
                    NxFila(
                        titulo: "Mantenimiento y papeles",
                        subtitulo: "Servicios, seguro, verificación y datos de la unidad",
                        chevron: true,
                        onClick: { mantenimiento = true },
                        leading: { NxIconoColorCuadro(clave: "herramientas", lado: 40) },
                        trailing: { EmptyView() }
                    )
                    .conAviso(PrestamosReglas.papelesPorRenovar(filas))
                }
            }
            .sheet(isPresented: $mantenimiento) { HojaMantenimiento(filas: filas, onCambio: onListo) }
        }
    }
}

/// «Prestados» para quien gestiona vehículos: quién trae cada unidad, hasta cuándo y quién pide más tiempo. De ahí se asigna, se extiende,
/// se contesta, se cancela lo que nadie recogió y se registra la salida o el regreso por la persona. Espejo: `PrestamosGestion.kt`.
struct PrestamosDeQuienGestiona: View {
    typealias Reglas = PrestamosReglas

    let filas: [FilaVehiculo]
    let error: String?
    /// Registrar servicios, papeles y corregir unidades.
    let inventario: Bool
    /// Las que alguien ya pidió y nadie ha autorizado: no cuentan como libres.
    var pedidas: Set<Int> = []
    /// Cuántas hay libres; donde la lista de disponibles va abajo sería decirlo dos veces.
    var conLibres = true
    let onReintentar: () -> Void
    /// Abre «Asignar vehículo».
    let onAsignar: () -> Void
    /// Abre un préstamo (`HojaDelPrestamo`): la hoja en el iPhone, el panel derecho en el iPad acostado.
    let onAbrir: (FilaVehiculo) -> Void

    var body: some View {
        let prestados = Reglas.prestados(filas)
        let sePuedeAsignar = !Reglas.asignables(filas).isEmpty
        NxPilaDeSecciones {
            if let error { NxRefreshErrorBanner(message: error, onRetry: onReintentar) }
            if !prestados.isEmpty || sePuedeAsignar {
                VStack(alignment: .leading, spacing: 8) {
                    NxSectionHeader(title: "Prestados y apartados") {
                        if sePuedeAsignar { NxTextButton("Asignar", action: onAsignar).padding(.vertical, -10) }
                    }
                    // «1 de 3 libre ahora» va al pie del grupo: suelta era una tarjeta más, y lo que abría ya lo abre «Asignar».
                    NxAgrupada(pie: inventario && conLibres ? Reglas.pieDeLibres(filas, pedidas: pedidas) : nil) {
                        if prestados.isEmpty { NxFila(titulo: "Nadie trae vehículo") }
                        ForEach(Array(prestados.enumerated()), id: \.element.id) { i, v in
                            if i > 0 { NxAgrupadaDivisor() }
                            renglon(v)
                        }
                    }
                }
            }
        }
    }

    /// Con el mismo ícono que las disponibles: es la misma lista de unidades.
    private func renglon(_ v: FilaVehiculo) -> some View {
        let estado = Reglas.estado(v)
        return NxFila(
            titulo: Reglas.nombre(v),
            subtitulo: Reglas.resumen(v, ahora: NxClock.now),
            onClick: { onAbrir(v) },
            leading: { MosaicoDeVehiculo() },
            trailing: {
                // La que sale hoy lleva su paso; «sale hoy…» o «debía salir…» ya dice cómo va.
                if Reglas.tocaEntregar(v) {
                    NxBotonDeFila(titulo: "Entregar") { onAbrir(v) }
                } else {
                    NxStatusChip(text: estado.texto, tone: estado.tono).fixedSize()
                }
            }
        )
        .conAviso(Reglas.tardeDeSalida(v))
        .nxRenglonAbierto(v.id)
    }
}

/// Un préstamo de cerca: quién lo trae, cómo hablarle y lo que sigue.
struct HojaDelPrestamo: View {
    typealias Reglas = PrestamosReglas

    let v: FilaVehiculo
    let onChecklist: (ChecklistRequest) -> Void
    let onListo: (String) -> Void

    private enum Hoja: String, Identifiable {
        case extender, negar, cancelar, reportar
        var id: String { rawValue }
    }

    @Environment(\.dismiss) private var dismiss
    @State private var hoja: Hoja?

    private var nombre: String { Reglas.nombre(v) }
    private var prestamoId: Int { v.prestamoId ?? 0 }
    private var salida: ChecklistVehiculoAccion? { Reglas.accion(v, devolucion: false) }
    private var regreso: ChecklistVehiculoAccion? { Reglas.accion(v, devolucion: true) }

    var body: some View {
        // Lo que sigue es un botón, no un renglón más entre «Extender» y «Cancelar».
        NxSheet(
            title: nombre,
            cancelLabel: "Cerrar",
            actionLabel: regreso != nil ? "Registrar regreso" : salida != nil ? "Entregar" : nil,
            size: .alta,
            onCancel: { dismiss() },
            onAction: { if let paso = regreso ?? salida { abrir(paso) } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(Reglas.resumen(v, ahora: NxClock.now)).font(NxV2Type.cuerpo).foregroundStyle(NxColors.fg)
                    // La lista ya dice el atraso; la ficha no lo calla.
                    if let tarde = Reglas.tardeDeSalida(v) {
                        Text(tarde).font(NxV2Type.secundario).foregroundStyle(NxColors.warningText)
                    }
                    Text([Reglas.placas(v) ?? "Sin placas", v.destinoNombre?.nilSiVacio].compactMap { $0 }.joined(separator: " · "))
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                }
                .fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 8) {
                    EscribirBoton(userId: v.conQuien?.id)
                    LlamarBoton(telefono: v.conQuien?.telefono)
                }
                if let pedida = v.extension { masTiempo(pedida) }
                acciones
            }
        }
        .sheet(item: $hoja, content: contenido)
    }

    private func masTiempo(_ pedida: ExtensionPedida) -> some View {
        NxFormGroup(header: "Pide más tiempo") {
            NxFila(
                titulo: Reglas.instante(pedida.hasta).map { "Hasta \(Reglas.momento($0, ahora: NxClock.now))" } ?? "Sin fecha",
                subtitulo: pedida.motivo
            )
            NxInsetDivider()
            NxFila(titulo: "Dar más tiempo", chevron: true, onClick: { hoja = .extender })
            NxInsetDivider()
            NxFila(titulo: "No extender", chevron: true, onClick: { hoja = .negar })
        }
    }

    private var acciones: some View {
        NxFormGroup {
            if prestamoId > 0, v.extension == nil {
                NxFila(titulo: "Extender préstamo", chevron: true, onClick: { hoja = .extender })
                NxInsetDivider()
            }
            NxFila(titulo: "Reportar problema", chevron: true, onClick: { hoja = .reportar })
            // Lo que no se quiere tocar por error va al final y en rojo.
            if salida != nil {
                NxInsetDivider()
                NxFila(titulo: "Cancelar el préstamo", tituloColor: NxColors.dangerText, chevron: true, onClick: { hoja = .cancelar })
            }
        }
    }

    private func abrir(_ accion: ChecklistVehiculoAccion) {
        onChecklist(ChecklistRequest(
            accion: accion,
            vehiculo: [nombre, Reglas.placas(v)].compactMap { $0 }.joined(separator: " · "),
            odometroInicio: nil,
            vehiculoId: v.id
        ))
    }

    @ViewBuilder
    private func contenido(_ hoja: Hoja) -> some View {
        switch hoja {
        case .extender:
            HojaMasTiempo(
                prestamoId: prestamoId, nombre: nombre, hasta: v.hasta, pedido: v.extension?.hasta, gestiona: true, onListo: onListo
            )
        case .negar:
            HojaConNotaOpcional(
                titulo: "No extender",
                texto: "\(v.conQuien?.nombre?.nilSiVacio ?? "Quien lo trae") regresa \(nombre) como estaba acordado. Se le avisa.",
                accion: "No extender",
                fallo: "No se pudo guardar la respuesta",
                onAccion: { try await VehiculosRepository.shared.negarExtension(prestamoId: prestamoId, nota: $0) },
                onListo: { onListo("Listo, ya se le avisó.") }
            )
        case .cancelar:
            HojaConNotaOpcional(
                titulo: "Cancelar el préstamo",
                texto: "\(v.conQuien?.nombre?.nilSiVacio ?? "Quien lo pidió") no ha pasado por \(nombre). Queda libre y se le avisa.",
                accion: "Cancelar préstamo",
                fallo: "No se pudo cancelar el préstamo",
                onAccion: { try await VehiculosRepository.shared.liberar(prestamoId: prestamoId, nota: $0) },
                onListo: { onListo("\(nombre) quedó libre.") }
            )
        case .reportar:
            HojaReportarVehiculo(vehiculoId: v.id, nombre: nombre) { onListo("Reporte enviado. Quedó en Revisión.") }
        }
    }
}
