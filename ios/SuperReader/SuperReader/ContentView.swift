import SwiftUI
import Auth

struct ContentView: View {
    @StateObject private var authManager = AuthManager.shared
    @StateObject private var themeManager = ThemeManager.shared
    @Environment(\.scenePhase) var scenePhase
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.colorSchemeContrast) private var colorSchemeContrast
    @State private var isProcessingSharedURLs = false

    var body: some View {
        Group {
            if authManager.isLoading {
                FullScreenLoadingView(message: "Starting up...")
                    .environmentObject(themeManager)
            } else if authManager.isAuthenticated {
                MainTabView()
            } else {
                LoginView()
                    .environmentObject(themeManager)
            }
        }
        .onChange(of: colorScheme) { _, newValue in
            themeManager.updateSystemColorScheme(newValue)
        }
        .onChange(of: colorSchemeContrast) { _, newValue in
            themeManager.updateColorSchemeContrast(newValue)
        }
        .onAppear {
            themeManager.updateSystemColorScheme(colorScheme)
            themeManager.updateColorSchemeContrast(colorSchemeContrast)
        }
        .onOpenURL { url in
            Task {
                if await authManager.handleDeepLink(url: url) {
                    print("Magic Link verified successfully via deep link")
                }
            }
        }
        .onChange(of: authManager.isAuthenticated) { _, isAuthenticated in
            if isAuthenticated {
                Task {
                    await ReadingPreferencesManager.shared.loadFromSupabase()
                    await processSharedURLs()
                }
            }
        }
        .onChange(of: scenePhase) { _, newPhase in
            if newPhase == .active && authManager.isAuthenticated {
                Task {
                    await processSharedURLs()
                }
            }
        }
    }
    
    private func processSharedURLs() async {
        guard !isProcessingSharedURLs,
              let user = await SupabaseService.shared.currentUser else { return }
        
        isProcessingSharedURLs = true
        defer { isProcessingSharedURLs = false }
        
        let appGroupIdentifier = "group.liagosoft.SuperReader"
        guard let sharedDefaults = UserDefaults(suiteName: appGroupIdentifier) else { return }
        
        let pendingUrls = sharedDefaults.stringArray(forKey: "PendingSharedURLs") ?? []
        guard !pendingUrls.isEmpty else { return }
        
        // Page HTML handed over by Safari (URL → file in the App Group, written by
        // the share extension). Lets sites that block automated readers be saved in full.
        let pendingPages = sharedDefaults.dictionary(forKey: "PendingSharedHTML") as? [String: String] ?? [:]
        let pagesDirectory = FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: appGroupIdentifier)?
            .appendingPathComponent("SharedPages", isDirectory: true)

        // Clear the queue before processing to avoid duplicates if more are shared while parsing
        sharedDefaults.removeObject(forKey: "PendingSharedURLs")
        sharedDefaults.removeObject(forKey: "PendingSharedHTML")

        print("Processing \(pendingUrls.count) shared URLs...")

        for urlString in pendingUrls {
            var pageHTML: String?
            var pageFile: URL?
            if let fileName = pendingPages[urlString], let pagesDirectory {
                pageFile = pagesDirectory.appendingPathComponent(fileName)
                pageHTML = pageFile.flatMap { try? String(contentsOf: $0, encoding: .utf8) }
            }
            defer {
                if let pageFile { try? FileManager.default.removeItem(at: pageFile) }
            }

            do {
                let parsedData = try await SupabaseService.shared.parseArticleUrl(urlString, html: pageHTML)
                _ = try await SupabaseService.shared.saveArticle(parsedData: parsedData, userId: user.id.uuidString)
                print("Successfully saved shared article: \(urlString)")
                
                // Notify the reading list to refresh
                NotificationCenter.default.post(name: NSNotification.Name("RefreshArticles"), object: nil)
            } catch {
                print("Failed to save shared article \(urlString): \(error)")
                // Optionally put the failed URL back in the queue
            }
        }
    }
}

#Preview {
    ContentView()
}
