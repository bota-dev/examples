pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        providers.gradleProperty("botaLocalMaven").orNull?.let { path ->
            val directory = file(path)
            require(directory.isDirectory) { "botaLocalMaven must point to the local SDK Maven repository" }
            exclusiveContent {
                forRepository { maven { url = directory.toURI() } }
                filter { includeModule("dev.bota", "bota-app-sdk") }
            }
        }
        google()
        mavenCentral()
    }
}
rootProject.name = "BotaConnect"
include(":app")
