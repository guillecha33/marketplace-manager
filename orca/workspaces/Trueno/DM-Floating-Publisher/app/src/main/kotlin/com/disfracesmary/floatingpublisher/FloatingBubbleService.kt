package com.disfracesmary.floatingpublisher

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.graphics.PixelFormat
import android.os.Build
import android.os.IBinder
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.ImageView
import androidx.compose.runtime.Recomposer
import androidx.compose.ui.platform.AndroidUiDispatcher
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.compositionContext
import androidx.core.app.NotificationCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.setViewTreeLifecycleOwner
import androidx.lifecycle.setViewTreeViewModelStoreOwner
import androidx.savedstate.SavedStateRegistry
import androidx.savedstate.SavedStateRegistryController
import androidx.savedstate.SavedStateRegistryOwner
import androidx.savedstate.setViewTreeSavedStateRegistryOwner
import com.disfracesmary.floatingpublisher.ui.overlay.OverlayContainer
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlin.math.abs

class FloatingBubbleService : Service(),
    LifecycleOwner,
    ViewModelStoreOwner,
    SavedStateRegistryOwner {

    companion object {
        private const val NOTIFICATION_ID = 1001
        private const val DRAG_THRESHOLD_DP = 10f
    }

    // ── Lifecycle y ViewModel para Compose en overlay ─────────────────────────
    private val lifecycleRegistry = LifecycleRegistry(this)
    override val lifecycle: Lifecycle get() = lifecycleRegistry

    override val viewModelStore = ViewModelStore()

    private val savedStateRegistryController = SavedStateRegistryController.create(this)
    override val savedStateRegistry: SavedStateRegistry
        get() = savedStateRegistryController.savedStateRegistry

    private lateinit var composeScope: CoroutineScope

    // ── WindowManager ─────────────────────────────────────────────────────────
    private lateinit var windowManager: WindowManager
    private var bubbleView: View? = null
    private var panelView: ComposeView? = null
    private var isPanelVisible = false
    private lateinit var bubbleParams: WindowManager.LayoutParams
    private var panelLayoutParams: WindowManager.LayoutParams? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        savedStateRegistryController.performAttach()
        savedStateRegistryController.performRestore(null)
        lifecycleRegistry.currentState = Lifecycle.State.CREATED

        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        startForegroundWithNotification()
        createBubble()

        lifecycleRegistry.currentState = Lifecycle.State.STARTED
        lifecycleRegistry.currentState = Lifecycle.State.RESUMED
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == "STOP_SERVICE") stopSelf()
        return START_STICKY
    }

    override fun onDestroy() {
        lifecycleRegistry.currentState = Lifecycle.State.DESTROYED
        if (::composeScope.isInitialized) composeScope.cancel()
        viewModelStore.clear()
        removeBubble()
        removePanel()
        super.onDestroy()
    }

    // ── Notificación persistente ──────────────────────────────────────────────

    private fun startForegroundWithNotification() {
        val openAppIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            this, 0, openAppIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val stopIntent = Intent(this, FloatingBubbleService::class.java).apply {
            action = "STOP_SERVICE"
        }
        val stopPending = PendingIntent.getService(
            this, 1, stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification: Notification = NotificationCompat.Builder(this, MainActivity.CHANNEL_ID)
            .setContentTitle("Burbuja DM activa")
            .setContentText("Toca para abrir la app • Toca Detener para cerrar la burbuja")
            .setSmallIcon(android.R.drawable.ic_menu_share)
            .setContentIntent(pendingIntent)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Detener", stopPending)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()

        startForeground(NOTIFICATION_ID, notification)
    }

    // ── Burbuja flotante ──────────────────────────────────────────────────────

    private fun createBubble() {
        val density = resources.displayMetrics.density
        val bubbleSizePx = (60 * density).toInt()
        val dragThresholdPx = DRAG_THRESHOLD_DP * density

        val bubble = ImageView(this).apply {
            setImageResource(R.drawable.logo_dm_bubble)
            scaleType = ImageView.ScaleType.FIT_CENTER
            setPadding(4, 4, 4, 4)
        }

        val prefs = getSharedPreferences("panel_prefs", MODE_PRIVATE)
        val savedBubbleX = prefs.getInt("bubble_x", 100)
        val savedBubbleY = prefs.getInt("bubble_y", 300)

        bubbleParams = WindowManager.LayoutParams(
            bubbleSizePx,
            bubbleSizePx,
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            else
                @Suppress("DEPRECATION")
                WindowManager.LayoutParams.TYPE_PHONE,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = savedBubbleX
            y = savedBubbleY
        }

        var initialX = 0
        var initialY = 0
        var initialTouchX = 0f
        var initialTouchY = 0f
        var isDragging = false

        bubble.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = bubbleParams.x
                    initialY = bubbleParams.y
                    initialTouchX = event.rawX
                    initialTouchY = event.rawY
                    isDragging = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = event.rawX - initialTouchX
                    val dy = event.rawY - initialTouchY
                    if (!isDragging && (abs(dx) > dragThresholdPx || abs(dy) > dragThresholdPx)) {
                        isDragging = true
                        if (isPanelVisible) removePanel()
                    }
                    if (isDragging) {
                        bubbleParams.x = (initialX + dx).toInt()
                        bubbleParams.y = (initialY + dy).toInt()
                        try { windowManager.updateViewLayout(bubble, bubbleParams) } catch (_: Exception) {}
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (isDragging) {
                        // Guardar posición de la burbuja
                        getSharedPreferences("panel_prefs", MODE_PRIVATE).edit()
                            .putInt("bubble_x", bubbleParams.x)
                            .putInt("bubble_y", bubbleParams.y)
                            .apply()
                    } else {
                        if (isPanelVisible) removePanel() else showPanel()
                    }
                    true
                }
                else -> false
            }
        }

        bubbleView = bubble
        windowManager.addView(bubble, bubbleParams)
    }

    private fun removeBubble() {
        bubbleView?.let {
            try { windowManager.removeView(it) } catch (_: Exception) {}
            bubbleView = null
        }
    }

    // ── Tamaño del panel (persistido) ─────────────────────────────────────────

    private fun getSavedPanelSize(): Pair<Int, Int> {
        val density = resources.displayMetrics.density
        val defW = (320 * density).toInt()
        val defH = (560 * density).toInt()
        val prefs = getSharedPreferences("panel_prefs", MODE_PRIVATE)
        return Pair(
            prefs.getInt("panel_width_px", defW),
            prefs.getInt("panel_height_px", defH),
        )
    }

    private fun savePanelSize(widthPx: Int, heightPx: Int) {
        getSharedPreferences("panel_prefs", MODE_PRIVATE).edit()
            .putInt("panel_width_px", widthPx)
            .putInt("panel_height_px", heightPx)
            .apply()
    }

    // ── Panel Compose flotante ────────────────────────────────────────────────

    private fun showPanel() {
        if (isPanelVisible) return
        val density = resources.displayMetrics.density
        val screenWidth = resources.displayMetrics.widthPixels
        val screenHeight = resources.displayMetrics.heightPixels

        val minWPx = (200 * density).toInt()
        val maxWPx = screenWidth - (16 * density).toInt()
        val minHPx = (280 * density).toInt()
        val maxHPx = screenHeight - (80 * density).toInt()

        val (savedW, savedH) = getSavedPanelSize()
        val panelWidth = savedW.coerceIn(minWPx, maxWPx)
        val panelHeight = savedH.coerceIn(minHPx, maxHPx)

        val panelX = if (bubbleParams.x + (60 * density).toInt() + (8 * density).toInt() + panelWidth < screenWidth) {
            bubbleParams.x + (60 * density).toInt() + (8 * density).toInt()
        } else {
            bubbleParams.x - panelWidth - (8 * density).toInt()
        }

        val params = WindowManager.LayoutParams(
            panelWidth,
            panelHeight,
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            else
                @Suppress("DEPRECATION")
                WindowManager.LayoutParams.TYPE_PHONE,
            WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                    WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = maxOf(0, panelX)
            y = maxOf(0, bubbleParams.y)
        }
        panelLayoutParams = params

        val composeView = ComposeView(this).apply {
            // Registrar owners para que Compose funcione en el overlay
            setViewTreeLifecycleOwner(this@FloatingBubbleService)
            setViewTreeViewModelStoreOwner(this@FloatingBubbleService)
            setViewTreeSavedStateRegistryOwner(this@FloatingBubbleService)

            setContent {
                DMFloatingPublisherTheme {
                    OverlayContainer(
                        context = this@FloatingBubbleService,
                        onClose = { removePanel() },
                        onResizeDrag = { dx, dy ->
                            val lp = panelLayoutParams ?: return@OverlayContainer
                            val newW = (lp.width + dx.toInt()).coerceIn(minWPx, maxWPx)
                            val newH = (lp.height + dy.toInt()).coerceIn(minHPx, maxHPx)
                            lp.width = newW
                            lp.height = newH
                            try { windowManager.updateViewLayout(panelView, lp) } catch (_: Exception) {}
                            savePanelSize(newW, newH)
                        },
                    )
                }
            }
        }

        // Recomposer para el scope del overlay
        composeScope = CoroutineScope(AndroidUiDispatcher.CurrentThread)
        val recomposer = Recomposer(composeScope.coroutineContext)
        composeView.compositionContext = recomposer
        composeScope.launch { recomposer.runRecomposeAndApplyChanges() }

        panelView = composeView
        windowManager.addView(composeView, params)
        isPanelVisible = true
    }

    private fun removePanel() {
        panelView?.let {
            try { windowManager.removeView(it) } catch (_: Exception) {}
            panelView = null
        }
        if (::composeScope.isInitialized) {
            composeScope.cancel()
        }
        isPanelVisible = false
    }
}
