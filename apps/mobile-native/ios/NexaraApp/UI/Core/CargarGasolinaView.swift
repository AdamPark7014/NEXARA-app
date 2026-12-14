import SwiftUI
import UIKit

/// «Cargar gasolina» (Android `CargarGasolinaFlow`, mockup `AppGasolina`): dos fotos, lo que se
/// pudo leer de ellas y la persona confirma. La app solo habla con la API de NEXARA: quien
/// llama a la IA es el servidor.
///
/// Es una hoja (`NxSheet`): «Cancelar» arriba a la izquierda y «Guardar» arriba a la derecha, apagado con su
/// motivo mientras falten datos. Con fotos o datos puestos, salir pregunta antes.
struct CargarGasolinaView: View {
    let vehicleId: Int
    /// «Nissan Frontier · TXA-12-34».
    let vehiculo: String
    /// El préstamo en uso (reestructura 14-12): la carga va a él y pide la foto del ticket o, si no dieron, la de
    /// la bomba. `nil` para un vehículo de inventario: va a la ficha como antes.
    var prestamoId: Int? = nil
    /// Se llama cuando el API guardó la carga.
    var onDone: () -> Void

    @Environment(\.dismiss) private var dismiss

    /// Qué foto está abierta en la cámara.
    private enum FotoCarga: String, Identifiable {
        case ticket = "Foto del ticket"
        case tablero = "Foto del tablero"
        var id: String { rawValue }
    }

    @State private var ficha: FichaVehiculo?
    @State private var cargandoFicha = true
    @State private var errorFicha: String?
    @State private var form = GasolinaRules.FormCarga()
    @State private var ticket: CapturedGeoPhoto?
    @State private var tablero: CapturedGeoPhoto?
    @State private var camara: FotoCarga?
    @State private var fotoPorPreguntar: FotoCarga?
    @State private var aMano = false
    @State private var leyendoTicket = false
    @State private var leyendoTablero = false
    @State private var leido = false
    @State private var aviso: String?
    @State private var error: String?
    @State private var enviando = false
    @State private var confirmaSalir = false
    /// Sin ticket: la primera foto es la de la bomba, y no se lee.
    @State private var bomba = false

    private var veCostos: Bool { ficha?.veCostos == true }
    private var leyendo: Bool { leyendoTicket || leyendoTablero }
    private var puedeLeer: Bool { PermisoLecturaIa.concedido && !aMano }

    private var preguntandoIA: Binding<Bool> {
        Binding(
            get: { fotoPorPreguntar != nil },
            set: { if !$0 { fotoPorPreguntar = nil } }
        )
    }
    private var tieneAvance: Bool { form.tieneDatos || ticket != nil || tablero != nil }

    private var rendimiento: GasolinaRules.Rendimiento? {
        GasolinaRules.rendimientoDelForm(form, cargas: ficha?.cargas ?? [])
    }

    private var rotulo: String {
        if leyendo { return "Leyendo la foto…" }
        if leido { return "Esto leímos en las fotos" }
        if ticket != nil || tablero != nil { return "Escribe los datos de la carga" }
        return "Toma las fotos o escribe los datos"
    }

    /// Por qué «Guardar» está apagado, en una frase (nada deshabilitado sin decir por qué).
    private var motivoApagado: String? {
        if leyendo { return "Espera un momento: estamos leyendo la foto." }
        if ficha == nil { return cargandoFicha ? "Cargando los datos del vehículo…" : "No se pudieron cargar los datos del vehículo." }
        return GasolinaRules.faltaFotoDelPrestamo(pideFoto: prestamoId != nil, hayFoto: ticket != nil)
            ?? GasolinaRules.faltaEnCarga(form)
    }

    var body: some View {
        NxSheet(
            title: "Cargar gasolina",
            actionLabel: enviando ? "Guardando…" : "Guardar",
            actionEnabled: motivoApagado == nil && !enviando,
            actionLoading: enviando,
            disabledReason: motivoApagado,
            size: .alta,
            dismissDisabled: enviando,
            swipeDisabled: tieneAvance,
            onCancel: { if tieneAvance { confirmaSalir = true } else { dismiss() } },
            onAction: guardar
        ) {
            contenido
        }
        // Con fotos o datos puestos, un jalón hacia abajo no tira la carga sin preguntar (`swipeDisabled`).
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button("Listo") { cerrarTeclado() }
            }
        }
        .task { if ficha == nil { await cargarFicha() } }
        .fullScreenCover(item: $camara) { foto in
            GeoPhotoCaptureView(
                title: foto == .ticket && bomba ? "Foto de la bomba" : foto.rawValue,
                confirmLabel: "Usar esta foto",
                // La carga no guarda ubicación: una foto sin GPS sirve igual.
                requireLocation: false,
                onConfirm: { capturada in
                    camara = nil
                    if foto == .ticket { tomoTicket(capturada) } else { tomoTablero(capturada) }
                    return nil
                },
                onCancel: { camara = nil }
            )
        }
        .alert(PermisoLecturaIa.titulo, isPresented: preguntandoIA, presenting: fotoPorPreguntar) { foto in
            Button(PermisoLecturaIa.permitir) {
                PermisoLecturaIa.conceder()
                abrirCamara(foto)
            }
            Button(PermisoLecturaIa.aMano) {
                aMano = true
                abrirCamara(foto)
            }
            Button("Cancelar", role: .cancel) {}
        } message: { _ in
            Text(PermisoLecturaIa.mensaje)
        }
        .alert("¿Salir sin guardar?", isPresented: $confirmaSalir) {
            Button("Seguir aquí", role: .cancel) {}
            Button("Salir sin guardar", role: .destructive) { dismiss() }
        } message: {
            Text("La carga y sus fotos solo viven en esta pantalla hasta que la guardas.")
        }
    }

    @ViewBuilder
    private var contenido: some View {
        if ficha != nil {
            formulario
        } else if cargandoFicha {
            NxSkeletonList(itemCount: 3, itemHeight: 120)
        } else {
            // Sin ficha no se sabe si la persona ve costos: se reintenta, no se adivina.
            NxErrorBlock(message: errorFicha, onRetry: { Task { await cargarFicha() } })
        }
    }

    private var formulario: some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            Text(vehiculo)
                .font(NxType.titleSmall)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
            HStack(spacing: NxSpacing.listGap) {
                CasillaFotoVehiculo(
                    etiqueta: bomba ? "Foto de la bomba" : FotoCarga.ticket.rawValue,
                    icono: "receipt",
                    foto: ticket?.image,
                    leyendo: leyendoTicket,
                    alto: 132,
                    habilitada: !enviando,
                    onTomar: { pedirFoto(.ticket) }
                )
                CasillaFotoVehiculo(
                    etiqueta: FotoCarga.tablero.rawValue,
                    icono: "camera",
                    foto: tablero?.image,
                    leyendo: leyendoTablero,
                    alto: 132,
                    habilitada: !enviando,
                    onTomar: { pedirFoto(.tablero) }
                )
            }
            if prestamoId != nil {
                Button(bomba ? "Sí me dieron ticket" : "¿No te dieron ticket? Toma la de la bomba") {
                    bomba.toggle()
                    ticket = nil
                }
                .font(NxType.titleSmall)
                .foregroundStyle(NxColors.brandText)
                .frame(minHeight: NxMetrics.minTap)
                .disabled(enviando)
            }
            datos
            tanqueLleno
            if let rendimiento { tarjeta(rendimiento) }
            if let aviso { AvisoLectura(texto: aviso) }
            if let error {
                NxAlertBanner(alert: NxAlert(id: "carga", title: error, tone: .danger))
            }
        }
    }

    private var datos: some View {
        TarjetaVehiculo {
            RotuloLectura(texto: rotulo, leyendo: leyendo)
            HStack(alignment: .top, spacing: NxSpacing.listGap) {
                CampoVehiculo(
                    etiqueta: "Litros",
                    texto: Binding(
                        get: { form.litros },
                        set: { nuevo in
                            let limpio = GasolinaRules.soloDecimal(nuevo, maximo: 6)
                            guard limpio != form.litros else { return }
                            form.litros = limpio
                            form.litrosEscritos = true
                        }
                    ),
                    teclado: .decimalPad,
                    habilitado: !enviando
                )
                if GasolinaRules.totalLeidoOculto(veCostos: veCostos, form: form) {
                    CampoSinImporte(etiqueta: "Total", texto: "Leído del ticket")
                } else {
                    CampoVehiculo(
                        etiqueta: "Total",
                        texto: Binding(
                            get: { GasolinaRules.agrupado(form.total) },
                            set: { nuevo in
                                let limpio = GasolinaRules.soloDecimal(nuevo)
                                guard limpio != form.total else { return }
                                form.total = limpio
                                form.totalEscrito = true
                            }
                        ),
                        teclado: .decimalPad,
                        prefijo: "$",
                        habilitado: !enviando
                    )
                }
            }
            CampoVehiculo(
                etiqueta: "Odómetro",
                texto: Binding(
                    get: { GasolinaRules.agrupado(form.odometro) },
                    set: { nuevo in
                        let limpio = GasolinaRules.soloDigitos(nuevo)
                        guard limpio != form.odometro else { return }
                        form.odometro = limpio
                        form.odometroEscrito = true
                    }
                ),
                habilitado: !enviando
            )
        }
    }

    private var tanqueLleno: some View {
        HStack(spacing: 12) {
            Text("¿Llenaste el tanque?")
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg)
            Spacer(minLength: 0)
            // Elegir entre dos es un segmentado, no dos botones con relleno (el relleno es del primario).
            NxSegmented(
                options: ["Sí", "No"],
                selectedIndex: form.lleno ? 0 : 1,
                fullWidth: false,
                onSelect: { indice in if !enviando { form.lleno = indice == 0 } }
            )
            .frame(width: 128)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity)
        .nxCardSurface(elevation: 0)
    }

    private func tarjeta(_ r: GasolinaRules.Rendimiento) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(GasolinaRules.tituloRendimiento(r))
                .font(NxType.headlineSmall)
            Text(GasolinaRules.detalleRendimiento(r))
                .font(NxType.bodySmall)
                .fixedSize(horizontal: false, vertical: true)
        }
        .foregroundStyle(NxColors.brandText)
        .padding(.horizontal, 16)
        .padding(.vertical, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.brandSoft, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
    }

    // MARK: Acciones

    @MainActor
    private func cargarFicha() async {
        cargandoFicha = true
        errorFicha = nil
        do {
            ficha = try await VehiculosRepository.shared.ficha(vehicleId: vehicleId)
        } catch {
            errorFicha = error.toUserMessage(fallback: "No se pudo abrir la ficha del vehículo")
        }
        cargandoFicha = false
    }

    /// Sin permiso no se manda la foto a nadie: por eso se pregunta antes de tomarla.
    private func pedirFoto(_ foto: FotoCarga) {
        if PermisoLecturaIa.concedido || aMano {
            camara = foto
        } else {
            fotoPorPreguntar = foto
        }
    }

    /// Tras cerrar el aviso: una pantalla completa no se presenta mientras el aviso sigue saliendo.
    private func abrirCamara(_ foto: FotoCarga) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { camara = foto }
    }

    private func tomoTicket(_ foto: CapturedGeoPhoto) {
        ticket = foto
        guard puedeLeer, !bomba else { return }
        leyendoTicket = true
        aviso = nil
        Task { @MainActor in
            let r = try? await VehiculosRepository.shared.leerTicket(foto: foto)
            if let r {
                form = GasolinaRules.conTicket(form, litros: r.litros, total: r.importe, revisar: r.revisar, veCostos: veCostos)
                if r.litros != nil || r.importe != nil { leido = true }
            }
            aviso = GasolinaRules.avisoTicket(legible: r?.legible == true, revisar: r?.revisar == true, veCostos: veCostos)
            leyendoTicket = false
        }
    }

    private func tomoTablero(_ foto: CapturedGeoPhoto) {
        tablero = foto
        guard puedeLeer else { return }
        leyendoTablero = true
        Task { @MainActor in
            let r = try? await VehiculosRepository.shared.leerTablero(foto: foto, odometroPrevio: ficha?.odometroKm)
            form = GasolinaRules.conTablero(form, odometroKm: r?.odometroKm)
            if r?.odometroKm != nil {
                leido = true
            } else {
                aviso = GasolinaRules.avisoTablero
            }
            leyendoTablero = false
        }
    }

    private func guardar() {
        cerrarTeclado()
        if let falta = GasolinaRules.faltaFotoDelPrestamo(pideFoto: prestamoId != nil, hayFoto: ticket != nil)
            ?? GasolinaRules.faltaEnCarga(form) {
            aviso = falta
            return
        }
        guard let odometro = GasolinaRules.aNumero(form.odometro),
              let litros = GasolinaRules.aNumero(form.litros),
              let total = GasolinaRules.aNumero(form.total)
        else { return }
        enviando = true
        error = nil
        aviso = nil
        Task { @MainActor in
            do {
                if let prestamoId, let ticket {
                    try await VehiculosRepository.shared.gasolinaDelPrestamo(
                        prestamoId: prestamoId,
                        odometro: Int(odometro),
                        litros: litros,
                        importe: total,
                        tanqueLleno: form.lleno,
                        foto: ticket,
                        evidencia: GasolinaRules.evidencia(bomba: bomba)
                    )
                } else {
                    try await VehiculosRepository.shared.registrarCarga(
                        vehicleId: vehicleId,
                        odometro: Int(odometro),
                        litros: litros,
                        importe: total,
                        tanqueLleno: form.lleno,
                        ticket: ticket,
                        tablero: tablero
                    )
                }
                enviando = false
                onDone()
                dismiss()
            } catch {
                enviando = false
                // 400 del servidor: «El odómetro no puede ser menor…». Se enseña igual.
                self.error = error.toUserMessage(fallback: "No se pudo guardar la carga")
            }
        }
    }
}
