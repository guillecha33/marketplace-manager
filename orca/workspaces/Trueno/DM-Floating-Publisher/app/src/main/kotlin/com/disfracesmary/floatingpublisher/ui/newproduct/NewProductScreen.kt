package com.disfracesmary.floatingpublisher.ui.newproduct

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.disfracesmary.floatingpublisher.ColorDMGold

private const val NEW_PRODUCT_URL = "https://manager.disfracesmary.com/catalog/quick-add"

fun openNewProductInChrome(context: Context) {
    val uri = Uri.parse(NEW_PRODUCT_URL)
    try {
        val customTab = CustomTabsIntent.Builder()
            .setShowTitle(true)
            .setUrlBarHidingEnabled(true)
            .build()
        customTab.intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        customTab.launchUrl(context, uri)
    } catch (_: Exception) {
        // Fallback: abrir en cualquier navegador disponible
        val intent = Intent(Intent.ACTION_VIEW, uri)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
    }
}

@Composable
fun NewProductScreen(onBack: () -> Unit) {
    val context = LocalContext.current

    // Abrir Chrome Custom Tabs automáticamente al entrar a esta pantalla
    LaunchedEffect(Unit) {
        openNewProductInChrome(context)
    }

    // Pantalla de espera mientras Chrome está abierto
    Column(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text("🌐", fontSize = 48.sp)
        Spacer(Modifier.height(16.dp))
        Text(
            text = "Formulario abierto en Chrome",
            fontSize = 15.sp,
            fontWeight = FontWeight.SemiBold,
            color = Color(0xFF333333),
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(8.dp))
        Text(
            text = "Registra el producto y al terminar\npresiona Atrás para regresar al catálogo.",
            fontSize = 13.sp,
            color = Color(0xFF777777),
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(24.dp))
        Button(
            onClick = { openNewProductInChrome(context) },
            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF4CAF50)),
        ) {
            Text("Volver a abrir", color = Color.White, fontSize = 13.sp)
        }
        Spacer(Modifier.height(12.dp))
        TextButton(onClick = onBack) {
            Text("← Volver al catálogo", color = ColorDMGold, fontSize = 13.sp)
        }
    }
}
