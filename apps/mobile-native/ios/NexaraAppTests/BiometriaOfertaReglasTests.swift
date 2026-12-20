import XCTest
@testable import NexaraApp

// MARK: - «Activa Face ID» y el desbloqueo al volver (20-12-2026)
//
// Las reglas de cuándo se enseña el paso, qué queda elegido, el saludo y los textos por método. Sin `LocalAuthentication` ni
// pantalla: números y cadenas. Escritas sin Mac; las corre el trabajo «iOS · pruebas unitarias» del CI. Espejo de
// `ActivaBiometriaReglasTest.kt` de Android.

final class BiometriaOfertaReglasTests: XCTestCase {

    private typealias R = BiometriaOfertaReglas

    // MARK: Cuándo se enseña el paso

    func test_primerInicioConBiometria_seEnsena() {
        XCTAssertTrue(R.debeOfrecer(biometriaDisponible: true, yaSeOfrecio: false, yaEligio: false))
    }

    func test_sinBiometria_noSeEnsena() {
        XCTAssertFalse(R.debeOfrecer(biometriaDisponible: false, yaSeOfrecio: false, yaEligio: false))
    }

    func test_unaSolaVez_siYaSeOfrecio_noVuelve() {
        XCTAssertFalse(R.debeOfrecer(biometriaDisponible: true, yaSeOfrecio: true, yaEligio: false))
    }

    func test_siYaTocoElInterruptorDeBloqueo_seRespetaYNoSePregunta() {
        XCTAssertFalse(R.debeOfrecer(biometriaDisponible: true, yaSeOfrecio: false, yaEligio: true))
    }

    func test_enModoMuestra_nuncaSeEnsena() {
        XCTAssertFalse(R.debeOfrecer(biometriaDisponible: true, yaSeOfrecio: false, yaEligio: false, esMuestra: true))
    }

    func test_tablaCompleta_soloUnaCombinacionLoEnsena() {
        var cuantas = 0
        for bio in [false, true] {
            for visto in [false, true] {
                for eligio in [false, true] {
                    for muestra in [false, true] {
                        let ofrece = R.debeOfrecer(
                            biometriaDisponible: bio, yaSeOfrecio: visto, yaEligio: eligio, esMuestra: muestra
                        )
                        if ofrece {
                            cuantas += 1
                            XCTAssertTrue(bio && !visto && !eligio && !muestra)
                        }
                    }
                }
            }
        }
        XCTAssertEqual(cuantas, 1)
    }

    // MARK: Qué queda elegido

    func test_activarEnciendeElBloqueo_ahoraNoLoApaga() {
        XCTAssertTrue(R.bloqueoTrasElegir(activar: true))
        XCTAssertFalse(R.bloqueoTrasElegir(activar: false))
    }

    // MARK: A dónde se va tras entrar (`AppState.rutaTrasEntrar`)

    private func sesion() -> SessionUser {
        SessionUser(
            id: "u-prueba",
            nombre: "Diego Ramírez",
            email: "diego@nexara.test",
            role: nil,
            department: nil,
            token: "token-de-prueba",
            permissions: [],
            isSuperAdmin: false,
            isClient: false,
            isBranchUser: false,
            clientId: nil,
            branchId: nil
        )
    }

    func test_rutaTrasEntrar_conBiometriaYSinEleccion_vaAlPasoDeActivar() {
        let ruta = AppState.rutaTrasEntrar(
            user: sesion(), biometriaDisponible: true, yaSeOfrecio: false, yaEligio: false, esMuestra: false
        )
        XCTAssertEqual(ruta, .activaBiometria)
    }

    func test_rutaTrasEntrar_sinBiometria_vaDondeLeToca() {
        let user = sesion()
        let ruta = AppState.rutaTrasEntrar(
            user: user, biometriaDisponible: false, yaSeOfrecio: false, yaEligio: false, esMuestra: false
        )
        XCTAssertEqual(ruta, AppState.landing(for: user))
        XCTAssertNotEqual(ruta, .activaBiometria)
    }

    func test_rutaTrasEntrar_siYaSeOfrecioOEligio_noVuelveAPreguntar() {
        let user = sesion()
        XCTAssertNotEqual(
            AppState.rutaTrasEntrar(user: user, biometriaDisponible: true, yaSeOfrecio: true, yaEligio: false, esMuestra: false),
            .activaBiometria
        )
        XCTAssertNotEqual(
            AppState.rutaTrasEntrar(user: user, biometriaDisponible: true, yaSeOfrecio: false, yaEligio: true, esMuestra: false),
            .activaBiometria
        )
    }

    func test_rutaTrasEntrar_enModoMuestraONadie_nuncaPasaPorElPaso() {
        XCTAssertNotEqual(
            AppState.rutaTrasEntrar(user: sesion(), biometriaDisponible: true, yaSeOfrecio: false, yaEligio: false, esMuestra: true),
            .activaBiometria
        )
        XCTAssertEqual(
            AppState.rutaTrasEntrar(user: nil, biometriaDisponible: true, yaSeOfrecio: false, yaEligio: false, esMuestra: false),
            .login
        )
    }

    // MARK: Saludo del desbloqueo

    func test_primerNombre_tomaLaPrimeraPalabra() {
        XCTAssertEqual(R.primerNombre("Diego Ramírez Soto"), "Diego")
        XCTAssertEqual(R.primerNombre("  Valeria   Torres "), "Valeria")
        XCTAssertEqual(R.primerNombre("Ana"), "Ana")
    }

    func test_primerNombre_sinNombreUsaElCorreo_ySiNoHayNada_vacio() {
        XCTAssertEqual(R.primerNombre("", correo: "diego.ramirez@nexara.com.mx"), "diego.ramirez")
        XCTAssertEqual(R.primerNombre(nil, correo: " diego.ramirez@nexara.com.mx "), "diego.ramirez")
        XCTAssertEqual(R.primerNombre(nil, correo: nil), "")
        XCTAssertEqual(R.primerNombre("   ", correo: ""), "")
    }

    func test_saludo_conNombreYSinNombre() {
        XCTAssertEqual(R.saludoDeDesbloqueo(nombre: "Diego Ramírez Soto"), "Hola de nuevo, Diego")
        XCTAssertEqual(R.saludoDeDesbloqueo(nombre: nil, correo: nil), "Hola de nuevo")
        XCTAssertEqual(R.saludoDeDesbloqueo(nombre: "", correo: "valeria@nexara.com.mx"), "Hola de nuevo, valeria")
    }

    // MARK: Textos por método

    func test_titulosYBotones_dicenElNombreDelMetodo() {
        XCTAssertEqual(MetodoBiometrico.faceID.titulo, "Activa Face ID")
        XCTAssertEqual(MetodoBiometrico.faceID.botonActivar, "Activar Face ID")
        XCTAssertEqual(MetodoBiometrico.faceID.botonDesbloquear, "Desbloquear con Face ID")
        XCTAssertEqual(MetodoBiometrico.touchID.titulo, "Activa Touch ID")
        XCTAssertEqual(MetodoBiometrico.opticID.botonActivar, "Activar Optic ID")
    }

    func test_privacidad_dice_quePasaConElRostro() {
        XCTAssertEqual(MetodoBiometrico.faceID.privacidad(), "Tu rostro nunca sale de tu iPhone.")
        XCTAssertEqual(MetodoBiometrico.faceID.privacidad(dispositivo: "iPad"), "Tu rostro nunca sale de tu iPad.")
        XCTAssertEqual(MetodoBiometrico.touchID.privacidad(), "Tu huella nunca sale de tu iPhone.")
    }

    func test_simbolos_sonLosDelSistema() {
        XCTAssertEqual(MetodoBiometrico.faceID.simbolo, "faceid")
        XCTAssertEqual(MetodoBiometrico.touchID.simbolo, "touchid")
        XCTAssertEqual(MetodoBiometrico.opticID.simbolo, "opticid")
        XCTAssertEqual(MetodoBiometrico.ninguno.simbolo, "lock.fill")
    }

    func test_soloLosMetodosConBiometriaEstanDisponibles() {
        XCTAssertTrue(MetodoBiometrico.faceID.disponible)
        XCTAssertTrue(MetodoBiometrico.touchID.disponible)
        XCTAssertTrue(MetodoBiometrico.opticID.disponible)
        XCTAssertFalse(MetodoBiometrico.ninguno.disponible)
    }

    func test_textosEnEspanolSencillo_sinTecnicismos() {
        let textos = [
            MetodoBiometrico.faceID.explicacion,
            MetodoBiometrico.touchID.explicacion,
            R.avisoNoConfirmado,
            R.motivoActivar,
            R.motivoDesbloquear,
            R.motivoCodigo,
        ]
        for texto in textos {
            XCTAssertFalse(texto.lowercased().contains("biometr"), texto)
            XCTAssertFalse(texto.lowercased().contains("autentic"), texto)
        }
        XCTAssertTrue(R.avisoNoConfirmado.contains("Ahora no"))
    }

    // MARK: Contraste del panel de marca (WCAG, sobre cada punto del degradado)

    func test_panelMarino_laLetraBlancaCumpleAAA() {
        for (nombre, fondo) in [("arriba", NxAcceso.panelArriba), ("medio", NxAcceso.panelMedio), ("abajo", NxAcceso.panelAbajo)] {
            XCTAssertGreaterThanOrEqual(NxProfundidad.contraste(0xFFFFFF, fondo), 7.0, "blanco sobre \(nombre)")
        }
    }

    func test_panelMarino_elLemaCumpleAASobreTodoElDegradado() {
        for (nombre, fondo) in [("arriba", NxAcceso.panelArriba), ("medio", NxAcceso.panelMedio), ("abajo", NxAcceso.panelAbajo)] {
            XCTAssertGreaterThanOrEqual(NxProfundidad.contraste(NxAcceso.apoyoPanel, fondo), 4.5, "lema sobre \(nombre)")
        }
    }

    func test_glifo_losDosVerdesSonDistintosEnClaroYOscuro() {
        XCTAssertNotEqual(NxAcceso.g1(oscuro: false), NxAcceso.g2(oscuro: false))
        XCTAssertNotEqual(NxAcceso.g1(oscuro: true), NxAcceso.g2(oscuro: true))
    }

    func test_medidasDelPanel_comoLaMaqueta() {
        // Maqueta: panel de 322 con 54 de barra del iPhone = 268 sin barra; la hoja se mete 70 y tiene radio 34.
        XCTAssertEqual(NxAcceso.altoPanel, 268)
        XCTAssertEqual(NxAcceso.solapeHoja, 70)
        XCTAssertEqual(NxAcceso.radioHoja, 34)
        XCTAssertLessThan(NxAcceso.altoPanelCorto, NxAcceso.altoPanel)
    }

    func test_tamanoDelGlifo_seAchicaEnTelefonosBajos() {
        XCTAssertEqual(NxAcceso.tamanoGlifo(alto: 852, base: 260), 260)
        XCTAssertLessThan(NxAcceso.tamanoGlifo(alto: 700, base: 260), 260)
        XCTAssertLessThan(NxAcceso.tamanoGlifo(alto: 600, base: 260), NxAcceso.tamanoGlifo(alto: 700, base: 260))
        XCTAssertLessThan(NxAcceso.tamanoGlifo(alto: 390, base: 260), NxAcceso.tamanoGlifo(alto: 600, base: 260))
    }
}
