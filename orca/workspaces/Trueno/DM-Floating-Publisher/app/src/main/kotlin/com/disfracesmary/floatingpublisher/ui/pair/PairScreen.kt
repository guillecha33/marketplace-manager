package com.disfracesmary.floatingpublisher.ui.pair

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.disfracesmary.floatingpublisher.ColorDMGold
import com.disfracesmary.floatingpublisher.ColorDMGoldDark
import com.disfracesmary.floatingpublisher.ColorDMText

/**
 * Pantalla de emparejamiento — se muestra en el overlay cuando el dispositivo
 * no está vinculado o cuando el token fue revocado.
 *
 * El ADMIN genera un código de 8 dígitos en Publicador (válido 10 min).
 * El usuario lo introduce aquí para vincular el dispositivo.
 */
@Composable
fun PairScreen(
    viewModel: PairViewModel,
    onPaired: () -> Unit,
) {
    val state by viewModel.state.collectAsState()

    LaunchedEffect(state.isPaired) {
        if (state.isPaired) onPaired()
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(Color.White, RoundedCornerShape(16.dp))
            .padding(20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        // Encabezado
        Box(
            modifier = Modifier
                .size(56.dp)
                .background(ColorDMGold, RoundedCornerShape(28.dp)),
            contentAlignment = Alignment.Center,
        ) {
            Text("DM", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
        }

        Text(
            text = "Vincular dispositivo",
            fontSize = 18.sp,
            fontWeight = FontWeight.Bold,
            color = ColorDMText,
        )
        Text(
            text = "Genera un código en Publicador\n(Ajustes → Dispositivos móviles)\ne introdúcelo aquí.",
            fontSize = 13.sp,
            color = Color(0xFF757575),
            textAlign = TextAlign.Center,
            lineHeight = 18.sp,
        )

        HorizontalDivider(color = Color(0xFFEEEEEE))

        // Campo de código
        OutlinedTextField(
            value = state.code,
            onValueChange = viewModel::onCodeChange,
            label = { Text("Código de 8 dígitos") },
            placeholder = { Text("12345678") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = ColorDMGold,
                focusedLabelColor = ColorDMGold,
                cursorColor = ColorDMGold,
            ),
        )

        // Nombre del dispositivo
        OutlinedTextField(
            value = state.deviceName,
            onValueChange = viewModel::onDeviceNameChange,
            label = { Text("Nombre del dispositivo") },
            placeholder = { Text("Samsung de Mary") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = ColorDMGold,
                focusedLabelColor = ColorDMGold,
                cursorColor = ColorDMGold,
            ),
        )

        // Error
        if (state.error != null) {
            Text(
                text = state.error!!,
                color = MaterialTheme.colorScheme.error,
                fontSize = 13.sp,
                textAlign = TextAlign.Center,
            )
        }

        // Botón vincular
        Button(
            onClick = viewModel::pair,
            enabled = state.code.length == 8 && !state.isLoading,
            modifier = Modifier
                .fillMaxWidth()
                .height(48.dp),
            shape = RoundedCornerShape(12.dp),
            colors = ButtonDefaults.buttonColors(containerColor = ColorDMGold),
        ) {
            if (state.isLoading) {
                CircularProgressIndicator(
                    color = Color.White,
                    modifier = Modifier.size(20.dp),
                    strokeWidth = 2.dp,
                )
            } else {
                Text("Vincular dispositivo", fontWeight = FontWeight.SemiBold)
            }
        }
    }
}
