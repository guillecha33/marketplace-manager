# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.kts.

# Keep Service classes
-keep class com.disfracesmary.floatingpublisher.FloatingBubbleService { *; }
-keep class com.disfracesmary.floatingpublisher.MainActivity { *; }

# Kotlin coroutines
-keepnames class kotlinx.coroutines.internal.MainDispatcherFactory {}
-keepnames class kotlinx.coroutines.CoroutineExceptionHandler {}
