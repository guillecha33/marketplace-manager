package com.disfracesmary.floatingpublisher

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.app.NotificationManagerCompat

// Colores DM
val ColorDMGold = Color(0xFFB88A44)
val ColorDMBackground = Color(0xFFFAF9F6)
val ColorDMGoldDark = Color(0xFF8C6530)
val ColorDMText = Color(0xFF2C2C2C)

class MainActivity : ComponentActivity() {

    companion object {
        const val CHANNEL_ID = "dm_floating_bubble_channel"
        const val CHANNEL_NAME = "Burbuja DM"
    }

    private var serviceRunning by mutableStateOf(false)

    // Launcher para el resultado de la pantalla de permisos de overlay
    private val overlayPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) {
        // Cuando el usuario regresa, comprobamos si ya tiene el permiso
        if (Settings.canDrawOverlays(this)) {
            startBubbleService()
        }
    }

    // Launcher para el permiso de notificaciones (Android 13+)
    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) {
        // Continuamos independientemente — la notificación es secundaria
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        createNotificationChannel()
        requestNotificationPermissionIfNeeded()

        setContent {
            DMFloatingPublisherTheme {
                MainScreen(
                    serviceRunning = serviceRunning,
                    onActivate = { handleActivate() },
                    onDeactivate = { handleDeactivate() }
                )
            }
        }
    }

    private fun handleActivate() {
        if (!Settings.canDrawOverlays(this)) {
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:$packageName")
            )
            overlayPermissionLauncher.launch(intent)
        } else {
            startBubbleService()
        }
    }

    private fun handleDeactivate() {
        stopService(Intent(this, FloatingBubbleService::class.java))
        serviceRunning = false
    }

    private fun startBubbleService() {
        val intent = Intent(this, FloatingBubbleService::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(intent)
        } else {
            startService(intent)
        }
        serviceRunning = true
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                CHANNEL_NAME,
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Canal para la burbuja flotante de Disfraces Mary"
                setShowBadge(false)
            }
            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(channel)
        }
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (!NotificationManagerCompat.from(this).areNotificationsEnabled()) {
                notificationPermissionLauncher.launch(android.Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }
}

// ─── Tema ────────────────────────────────────────────────────────────────────

@Composable
fun DMFloatingPublisherTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = lightColorScheme(
            primary = ColorDMGold,
            onPrimary = Color.White,
            background = ColorDMBackground,
            onBackground = ColorDMText,
            surface = Color.White,
            onSurface = ColorDMText
        ),
        content = content
    )
}

// ─── Pantalla principal ───────────────────────────────────────────────────────

@Composable
fun MainScreen(
    serviceRunning: Boolean,
    onActivate: () -> Unit,
    onDeactivate: () -> Unit
) {
    Surface(
        modifier = Modifier.fillMaxSize(),
        color = ColorDMBackground
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            // Logo / título
            DMLogoHeader()

            Spacer(modifier = Modifier.height(40.dp))

            // Tarjeta de estado
            StatusCard(isRunning = serviceRunning)

            Spacer(modifier = Modifier.height(32.dp))

            // Botones de control
            ControlButtons(
                isRunning = serviceRunning,
                onActivate = onActivate,
                onDeactivate = onDeactivate
            )

            Spacer(modifier = Modifier.height(40.dp))

            // Instrucciones
            InstructionsCard()
        }
    }
}

@Composable
fun DMLogoHeader() {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        // Círculo dorado con "DM"
        Box(
            modifier = Modifier
                .size(80.dp)
                .background(
                    color = ColorDMGold,
                    shape = RoundedCornerShape(40.dp)
                ),
            contentAlignment = Alignment.Center
        ) {
            Text(
                text = "DM",
                color = Color.White,
                fontSize = 28.sp,
                fontWeight = FontWeight.Bold
            )
        }

        Spacer(modifier = Modifier.height(16.dp))

        Text(
            text = "DM Floating Publisher",
            fontSize = 22.sp,
            fontWeight = FontWeight.Bold,
            color = ColorDMText
        )

        Spacer(modifier = Modifier.height(4.dp))

        Text(
            text = "Disfraces Mary",
            fontSize = 14.sp,
            color = ColorDMGoldDark
        )
    }
}

@Composable
fun StatusCard(isRunning: Boolean) {
    val statusColor = if (isRunning) Color(0xFF4CAF50) else Color(0xFF9E9E9E)
    val statusText = if (isRunning) "Burbuja activa" else "Burbuja inactiva"
    val statusDescription = if (isRunning)
        "La burbuja DM está visible en pantalla"
    else
        "Activa la burbuja para usarla sobre otras apps"

    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(20.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            // Indicador de estado
            Box(
                modifier = Modifier
                    .size(14.dp)
                    .background(color = statusColor, shape = RoundedCornerShape(7.dp))
            )

            Spacer(modifier = Modifier.width(16.dp))

            Column {
                Text(
                    text = statusText,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 16.sp,
                    color = ColorDMText
                )
                Text(
                    text = statusDescription,
                    fontSize = 13.sp,
                    color = Color(0xFF757575)
                )
            }
        }
    }
}

@Composable
fun ControlButtons(
    isRunning: Boolean,
    onActivate: () -> Unit,
    onDeactivate: () -> Unit
) {
    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Button(
            onClick = onActivate,
            modifier = Modifier
                .fillMaxWidth()
                .height(52.dp),
            shape = RoundedCornerShape(12.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = ColorDMGold,
                contentColor = Color.White,
                disabledContainerColor = ColorDMGold.copy(alpha = 0.4f)
            ),
            enabled = !isRunning
        ) {
            Text(
                text = "Activar burbuja DM",
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold
            )
        }

        OutlinedButton(
            onClick = onDeactivate,
            modifier = Modifier
                .fillMaxWidth()
                .height(52.dp),
            shape = RoundedCornerShape(12.dp),
            colors = ButtonDefaults.outlinedButtonColors(
                contentColor = ColorDMGoldDark,
                disabledContentColor = Color(0xFF9E9E9E)
            ),
            enabled = isRunning
        ) {
            Text(
                text = "Desactivar burbuja",
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold
            )
        }
    }
}

@Composable
fun InstructionsCard() {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = Color(0xFFFFF8E7)),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Text(
                text = "Cómo usar",
                fontWeight = FontWeight.SemiBold,
                fontSize = 14.sp,
                color = ColorDMGoldDark
            )
            Spacer(modifier = Modifier.height(8.dp))
            listOf(
                "1. Toca \"Activar burbuja DM\"",
                "2. Concede el permiso de superposición si se solicita",
                "3. La burbuja DM aparecerá sobre cualquier app",
                "4. Toca la burbuja para ver el panel de publicación",
                "5. Arrastra la burbuja para reposicionarla"
            ).forEach { step ->
                Text(
                    text = step,
                    fontSize = 13.sp,
                    color = ColorDMText,
                    modifier = Modifier.padding(vertical = 2.dp),
                    textAlign = TextAlign.Start
                )
            }
        }
    }
}
