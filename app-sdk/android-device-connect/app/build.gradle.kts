plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }
val localSdk = providers.gradleProperty("botaLocalMaven").isPresent
android {
    namespace = "dev.bota.examples.connect"
    compileSdk = 36
    defaultConfig {
        applicationId = "dev.bota.examples.kotlinconnect"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
    sourceSets.getByName("main") {
        java.srcDir(if (localSdk) "src/preview/java" else "src/published/java")
    }
    if (localSdk) {
        sourceSets.getByName("debug").manifest.srcFile("src/preview/AndroidManifest.xml")
        sourceSets.getByName("test").java.srcDir("src/previewTest/java")
    }
}
androidComponents {
    beforeVariants(selector().withBuildType("release")) { if (localSdk) it.enable = false }
}
dependencyLocking { lockAllConfigurations() }
dependencies {
    implementation("dev.bota:bota-app-sdk:2.0.0-beta.28")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    testImplementation("junit:junit:4.13.2")
}
