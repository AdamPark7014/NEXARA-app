package mx.nexara.mobile.nativeapp

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.content.Intent
import android.os.Bundle
import android.util.Log
import androidx.activity.enableEdgeToEdge
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.core.content.ContextCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.fragment.app.FragmentActivity
import com.google.firebase.messaging.FirebaseMessaging
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.session.SessionRefreshPolicy
import mx.nexara.mobile.nativeapp.data.session.SessionRefresher
import mx.nexara.mobile.nativeapp.data.offline.NexaraOffline
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.DevicesApi
import mx.nexara.mobile.nativeapp.data.api.RegisterFcmTokenRequest
import mx.nexara.mobile.nativeapp.push.NexaraNotifications
import mx.nexara.mobile.nativeapp.access.DeepLinkParser
import mx.nexara.mobile.nativeapp.access.NotificationDeepLinkResolver
import mx.nexara.mobile.nativeapp.navigation.PendingDeepLink
import mx.nexara.mobile.nativeapp.security.AppLock
import mx.nexara.mobile.nativeapp.security.AppLockScreen
import mx.nexara.mobile.nativeapp.ui.NexaraScaffold
import mx.nexara.mobile.nativeapp.ui.NexaraApp
import mx.nexara.mobile.nativeapp.screenshots.ScreenshotAutomation
import mx.nexara.mobile.nativeapp.ui.theme.NexaraTheme

class MainActivity : FragmentActivity() {
    private val requestPostNotifications =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { /* respuesta opcional */ }

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)

        NexaraNotifications.ensureChannels(this)
        NexaraOffline.install(applicationContext)
        // «Recordarme» apagado: la sesión no sobrevive a cerrar la app. Antes de dibujar nada.
        mx.nexara.mobile.nativeapp.data.RememberMe.endSessionOnColdStartIfNeeded(applicationContext)
        SessionRefresher.install(applicationContext)
        handleDeepLink(intent)
        refreshFcmToken()
        startSessionKeepAlive()

        setContent {
            NexaraTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    var locked by remember { mutableStateOf(false) }
                    var isUnlocking by remember { mutableStateOf(false) }
                    var unlockAttempt by remember { mutableStateOf(0) }
                    // «Usar código del teléfono»: la siguiente verificación pide directo el PIN, patrón o contraseña.
                    var pedirCodigo by remember { mutableStateOf(false) }
                    val authRepo = remember { AuthRepository(this@MainActivity) }
                    val activity = this@MainActivity

                    LaunchedEffect(locked, unlockAttempt) {
                        if (!locked) return@LaunchedEffect
                        // El candado se decide en onStart, pero el aviso de huella/PIN solo se puede mostrar con la
                        // Activity al frente (RESUMED). Pedirlo antes, justo al desbloquear el teléfono, a veces lo
                        // cancelaba el sistema y la app se quedaba en el candado sin aviso: «trabada».
                        activity.lifecycle.currentStateFlow.first { it.isAtLeast(Lifecycle.State.RESUMED) }
                        isUnlocking = true
                        // Si el efecto se cancela a media huella, el botón «Desbloquear» no se queda muerto.
                        val soloCodigo = pedirCodigo
                        pedirCodigo = false
                        val ok = try {
                            AppLock.authenticate(activity, soloCodigo = soloCodigo)
                        } finally {
                            isUnlocking = false
                        }
                        if (ok) {
                            AppLock.clearBackground(activity)
                            locked = false
                        }
                    }

                    DisposableEffect(Unit) {
                        val callbacks = object : android.app.Application.ActivityLifecycleCallbacks {
                            override fun onActivityStopped(a: android.app.Activity) {
                                if (a !== activity) return
                                if (activity.isChangingConfigurations) return
                                if (authRepo.loadSession() != null && AppLock.shouldLock(activity)) {
                                    AppLock.recordBackground(activity)
                                }
                            }
                            override fun onActivityStarted(a: android.app.Activity) {
                                if (a !== activity) return
                                if (authRepo.loadSession() == null) return
                                if (locked) {
                                    // Ya estaba con candado (salió mientras se lo pedía y el sistema canceló la huella):
                                    // al volver se vuelve a pedir solo, sin dejar el candado esperando un toque.
                                    if (!isUnlocking) unlockAttempt++
                                } else if (AppLock.shouldLockAfterBackground(activity)) {
                                    locked = true
                                }
                            }
                            override fun onActivityCreated(a: android.app.Activity, b: Bundle?) {}
                            override fun onActivityResumed(a: android.app.Activity) {}
                            override fun onActivityPaused(a: android.app.Activity) {}
                            override fun onActivitySaveInstanceState(a: android.app.Activity, b: Bundle) {}
                            override fun onActivityDestroyed(a: android.app.Activity) {}
                        }
                        application.registerActivityLifecycleCallbacks(callbacks)
                        onDispose { application.unregisterActivityLifecycleCallbacks(callbacks) }
                    }

                    // La app se queda montada DEBAJO del candado. Antes el candado la reemplazaba: al desbloquear se
                    // armaba todo desde cero (navegación, pantallas y sus datos), Inicio volvía a cargar y la app se
                    // veía en blanco o trabada un buen rato. El candado es opaco y se come los toques: no se ve ni se
                    // toca nada de abajo mientras está puesto.
                    Box(Modifier.fillMaxSize()) {
                        // Con candado, TalkBack tampoco lee lo de abajo (cambiar el modificador no vuelve a montar la app).
                        Box(Modifier.fillMaxSize().then(if (locked) Modifier.clearAndSetSemantics { } else Modifier)) {
                            NexaraScaffold {
                                NexaraApp()
                            }
                        }
                        if (locked) {
                            // «Atrás» con candado no navega la app de abajo: la manda a segundo plano.
                            BackHandler { activity.moveTaskToBack(true) }
                            // Quién es: el saludo y la cara del candado salen de la sesión guardada.
                            val usuario = remember { authRepo.loadSession() }
                            val hayCodigo = remember { AppLock.hasDeviceCredential(activity) }
                            AppLockScreen(
                                isUnlocking = isUnlocking,
                                onUnlock = { if (!isUnlocking) unlockAttempt++ },
                                nombre = usuario?.nombre,
                                correo = usuario?.email,
                                fotoUrl = usuario?.avatarUrl,
                                onUsarCodigo = if (hayCodigo) {
                                    {
                                        if (!isUnlocking) {
                                            pedirCodigo = true
                                            unlockAttempt++
                                        }
                                    }
                                } else {
                                    null
                                },
                                // Cerrar sesión desde el candado: la sesión se borra y la actividad se rehace; sin sesión la app
                                // arranca en el inicio de sesión (el candado, al ser estado de esta composición, desaparece).
                                onCerrarSesion = {
                                    authRepo.logout()
                                    AppLock.clearBackground(activity)
                                    locked = false
                                    activity.recreate()
                                },
                                modifier = Modifier.pointerInput(Unit) {
                                    awaitPointerEventScope { while (true) awaitPointerEvent().changes.forEach { it.consume() } }
                                },
                            )
                        }
                    }
                }
            }
        }
    }

    /**
     * La sesión no se cierra sola. Cada vez que la Activity entra en STARTED
     * (arranque en frío con sesión guardada y cada vuelta desde segundo plano) y
     * luego cada 30 min mientras siga en primer plano:
     * renueva el token si faltan < 60 min o se desconoce el vencimiento, y
     * arranca/reanuda realtime con la sesión guardada. Se cancela en onStop.
     *
     * En las mismas vueltas relee el menú (`me/navigation`), como máximo cada
     * 5 min ([SessionRefreshPolicy.shouldRefreshNavigation]): a quien le dan o
     * quitan un módulo le aparece sin cerrar sesión. Guardar la sesión sube
     * `SessionRevision`, y «Más» y la barra de abajo se recomponen con eso.
     */
    private fun startSessionKeepAlive() {
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                val repo = withContext(Dispatchers.IO) { AuthRepository(applicationContext) }
                while (true) {
                    try {
                        repo.ensureSessionFresh()
                        val ahora = System.currentTimeMillis()
                        if (SessionRefreshPolicy.shouldRefreshNavigation(lastNavigationRefreshAtMs, ahora)) {
                            // Se anota antes de pedir: sin red no se reintenta en cada vistazo.
                            lastNavigationRefreshAtMs = ahora
                            withContext(Dispatchers.IO) { repo.refreshNavigation() }
                        }
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        Log.w("MainActivity", "keep-alive de sesión: ${e.javaClass.simpleName}")
                    }
                    delay(SessionRefreshPolicy.FOREGROUND_CHECK_INTERVAL_MS)
                }
            }
        }
    }

    override fun onStart() {
        super.onStart()
        // Jornada abierta y Android cerró el GPS de jornada (ahorro de batería, actualización,
        // reinicio): con la app al frente se puede volver a encender, en cualquier pantalla.
        mx.nexara.mobile.nativeapp.util.JornadaGps.reanudarSiHaceFalta(this)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleDeepLink(intent)
    }

    private fun handleDeepLink(intent: Intent?) {
        if (intent == null) return

        val uri = intent.data
        if (ScreenshotAutomation.isDebugAutomationUri(uri) && uri != null) {
            val action = uri.pathSegments.firstOrNull()?.lowercase()
            val emailExtra = intent.getStringExtra(ScreenshotAutomation.EXTRA_EMAIL)
            val passwordExtra = intent.getStringExtra(ScreenshotAutomation.EXTRA_PASSWORD)
            // `recreate()` vuelve a entregar ESTE mismo intent, así que si no lo
            // consumimos antes, el auto-login se dispara otra vez en onCreate y
            // la app entra en un bucle de logins que agota el límite de `/auth`
            // en segundos: a partir de ahí todo login legítimo recibe un 429.
            setIntent(Intent(this, MainActivity::class.java))
            lifecycleScope.launch {
                ScreenshotAutomation.handle(
                    context = applicationContext,
                    uri = uri,
                    emailExtra = emailExtra,
                    passwordExtra = passwordExtra,
                )
                if (action == "auto-login") {
                    recreate()
                }
            }
            return
        }

        if (uri != null) {
            DeepLinkParser.parse(uri)?.let { PendingDeepLink.publish(it) }
            return
        }

        val pushData = pushDataFromIntent(intent)
        NotificationDeepLinkResolver.resolveFromPushData(pushData)?.let { PendingDeepLink.publish(it) }
    }

    private fun pushDataFromIntent(intent: Intent): Map<String, String> {
        val extras = intent.extras ?: return emptyMap()
        val deepLinkKeys = setOf(
            "entityType",
            "relatedEntityId",
            "entityId",
            "relatedUrl",
            "url",
            "category",
            "channelId",
            "channel",
            "notificationId",
            "nexara_notification_id",
        )
        val result = linkedMapOf<String, String>()
        for (key in deepLinkKeys) {
            extras.getString(key)?.trim()?.takeIf { it.isNotEmpty() }?.let { result[key] = it }
        }
        for (key in extras.keySet()) {
            if (!key.startsWith("nexara_")) continue
            extras.getString(key)?.trim()?.takeIf { it.isNotEmpty() }?.let {
                result[key.removePrefix("nexara_")] = it
            }
        }
        return NexaraNotifications.deepLinkDataFrom(result)
    }

    private var notificationPermissionAsked = false

    override fun onResume() {
        super.onResume()
        // Después de entrar (la primera vez que la app vuelve al frente con sesión) se pide el permiso.
        askNotificationPermissionIfNeeded()
    }

    /**
     * Pide el permiso de notificaciones solo con sesión: pedirlo en la pantalla de entrada, antes de saber quién es,
     * es lo que Material y Apple piden evitar (capataz 03-12-2026). Una vez por proceso.
     */
    private fun askNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
        if (notificationPermissionAsked) return
        if (AuthRepository(this).loadSession() == null) return
        notificationPermissionAsked = true
        val granted = ContextCompat.checkSelfPermission(
            this, Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED
        if (!granted) requestPostNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    /** Obtiene el token actual de FCM y lo reenvía al backend si hay sesión. */
    private fun refreshFcmToken() {
        val mensajeria = runCatching { FirebaseMessaging.getInstance() }.getOrNull() ?: return
        mensajeria.token.addOnCompleteListener { task ->
            if (!task.isSuccessful) {
                Log.w("MainActivity", "FCM getToken falló: ${task.exception?.message}")
                return@addOnCompleteListener
            }
            val token = task.result ?: return@addOnCompleteListener
            CoroutineScope(Dispatchers.IO).launch {
                runCatching {
                    val auth = AuthRepository(applicationContext)
                    if (auth.token().isNullOrBlank()) return@runCatching
                    if (mx.nexara.mobile.nativeapp.ui.servicioportal.ServicioPortalRules.esSesion(auth.loadSession())) return@runCatching
                    val api = ApiClient.authed(
                        tokenProvider = { auth.token() },
                        companyIdProvider = { auth.companyId() },
                    ).create(DevicesApi::class.java)
                    api.registerPushToken(RegisterFcmTokenRequest(token, "android"))
                }.onFailure { Log.w("MainActivity", "registerPushToken: ${it.message}") }
            }
        }
    }

    private companion object {
        /**
         * Hora de la última lectura de `me/navigation`. Del proceso, no de la
         * Activity: girar el teléfono recrea la Activity y no debe volver a pedirla.
         */
        @Volatile
        var lastNavigationRefreshAtMs: Long? = null
    }
}
