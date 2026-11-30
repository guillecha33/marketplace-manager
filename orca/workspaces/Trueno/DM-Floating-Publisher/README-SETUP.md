# DM Floating Publisher — Setup

Proyecto Android nativo en Kotlin para Disfraces Mary.
Burbuja flotante que permite copiar datos de productos y abrir el publicador web.

## Requisitos

- Android Studio AI-262 (Rabbit 2) o superior
- JDK: JBR de Android Studio (OpenJDK 25.0.4)
  - Ruta: `C:\Program Files\Android\Android Studio\jbr`
- Android SDK: `C:\Users\Trueno\AppData\Local\Android\Sdk`
- Build Tools 36.0.0 y Platform android-37.0 instalados

## Compilar desde terminal

```bat
set JAVA_HOME=C:\Program Files\Android\Android Studio\jbr
set ANDROID_HOME=C:\Users\Trueno\AppData\Local\Android\Sdk
cd C:\Users\Trueno\orca\workspaces\Trueno\DM-Floating-Publisher
gradlew.bat assembleDebug
```

El APK se genera en:
```
app\build\outputs\apk\debug\app-debug.apk
```

## Instalar en el dispositivo (ADB)

```bat
set ANDROID_HOME=C:\Users\Trueno\AppData\Local\Android\Sdk
%ANDROID_HOME%\platform-tools\adb install app\build\outputs\apk\debug\app-debug.apk
```

## Notas sobre el gradle-wrapper.jar

El archivo `gradle/wrapper/gradle-wrapper.jar` está incluido en este repositorio.
Si necesitas regenerarlo:

```bat
set JAVA_HOME=C:\Program Files\Android\Android Studio\jbr
gradlew.bat wrapper --gradle-version=8.9
```

O simplemente abre el proyecto en Android Studio — lo descarga automáticamente.

## Permisos requeridos en el dispositivo

Al primer uso, la app solicita:
1. **Superposición sobre otras apps** (SYSTEM_ALERT_WINDOW) — requerido para la burbuja
2. **Notificaciones** (Android 13+) — para la notificación persistente del servicio

## Estructura del proyecto

```
DM-Floating-Publisher/
├── app/
│   ├── src/main/
│   │   ├── kotlin/com/disfracesmary/floatingpublisher/
│   │   │   ├── MainActivity.kt        — UI Compose + control del servicio
│   │   │   └── FloatingBubbleService.kt — Servicio burbuja + panel flotante
│   │   ├── res/
│   │   │   ├── values/strings.xml
│   │   │   ├── values/colors.xml
│   │   │   ├── values/themes.xml
│   │   │   ├── drawable/ic_launcher_foreground.xml
│   │   │   ├── drawable/ic_launcher_background.xml
│   │   │   └── mipmap-anydpi-v26/ic_launcher.xml
│   │   └── AndroidManifest.xml
│   ├── build.gradle.kts
│   └── proguard-rules.pro
├── gradle/
│   ├── libs.versions.toml             — Version catalog
│   └── wrapper/
│       ├── gradle-wrapper.jar
│       └── gradle-wrapper.properties  — Gradle 8.9
├── build.gradle.kts
├── settings.gradle.kts
└── gradlew.bat
```

## Versiones

| Componente | Versión |
|---|---|
| AGP | 8.7.0 |
| Gradle Wrapper | 8.9 |
| Kotlin | 2.0.21 |
| Compose BOM | 2024.10.00 |
| Min SDK | 29 (Android 10) |
| Target/Compile SDK | 37 (Android 15) |
