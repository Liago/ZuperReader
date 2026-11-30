import Foundation
import Combine

// MARK: - All Articles ViewModel
//
// "All articles" (CategoryArticlesView, scope `.all`): the whole Library,
// newest save first, loaded from Supabase in pages of `pageSize` items as the
// user scrolls (infinite scroll). The reading-status filter is applied on the
// server, so every page is already filtered and the header shows the exact
// server-side total.

@MainActor
final class AllArticlesViewModel: ObservableObject {
    /// Articles per request.
    static let pageSize = 15
    /// How many rows before the end the next page starts loading.
    static let prefetchThreshold = 5

    @Published private(set) var articles: [Article] = []
    /// Matching rows on the server (nil until the first page answers).
    @Published private(set) var totalCount: Int?
    @Published private(set) var hasMore = true
    @Published private(set) var isLoadingPage = false
    @Published private(set) var hasLoadedFirstPage = false
    @Published private(set) var pageError: String?

    private var userId: String?
    private var readingStatus: ReadingStatus?
    /// Bumped on every reset: answers of an older query are dropped.
    private var generation = 0
    private var loadTask: Task<Void, Never>?

    // MARK: Loading

    /// Starts over from the first page (first appearance, filter change).
    /// No-op when the same query is already loaded, so returning from the
    /// reader keeps the scroll position and the pages fetched so far.
    func start(userId: String, readingStatus: ReadingStatus?) async {
        if userId == self.userId, readingStatus == self.readingStatus, hasLoadedFirstPage || isLoadingPage {
            return
        }
        await reset(userId: userId, readingStatus: readingStatus)
    }

    /// Pull-to-refresh: reloads the first page with the current query.
    func refresh() async {
        guard let userId else { return }
        await reset(userId: userId, readingStatus: readingStatus)
    }

    /// Call from each row's `onAppear`: loads the next page when the row is
    /// among the last `prefetchThreshold` loaded ones.
    func loadMoreIfNeeded(currentArticle article: Article) {
        guard hasMore, !isLoadingPage, pageError == nil else { return }
        guard let index = articles.firstIndex(where: { $0.id == article.id }),
              index >= articles.count - Self.prefetchThreshold else { return }
        loadTask = Task { await loadNextPage() }
    }

    /// "Try again" after a failed page.
    func retry() {
        guard !isLoadingPage else { return }
        pageError = nil
        loadTask = Task { await loadNextPage() }
    }

    private func reset(userId: String, readingStatus: ReadingStatus?) async {
        loadTask?.cancel()
        generation += 1
        self.userId = userId
        self.readingStatus = readingStatus
        hasMore = true
        pageError = nil
        isLoadingPage = false
        await loadNextPage(replacing: true)
    }

    private func loadNextPage(replacing: Bool = false) async {
        guard let userId, hasMore || replacing, !isLoadingPage else { return }

        let requestGeneration = generation
        let offset = replacing ? 0 : articles.count
        isLoadingPage = true
        pageError = nil

        do {
            let page = try await SupabaseService.shared.getLibraryArticlesPage(
                userId: userId,
                readingStatus: readingStatus,
                offset: offset,
                limit: Self.pageSize
            )
            guard requestGeneration == generation else { return }

            if replacing {
                articles = page.articles
            } else {
                // Rows saved meanwhile shift the offsets: skip any duplicate.
                let known = Set(articles.map(\.id))
                articles.append(contentsOf: page.articles.filter { !known.contains($0.id) })
            }
            totalCount = page.totalCount
            if let total = page.totalCount {
                hasMore = articles.count < total && !page.articles.isEmpty
            } else {
                hasMore = page.articles.count == Self.pageSize
            }
            hasLoadedFirstPage = true
        } catch {
            guard requestGeneration == generation else { return }
            let nsError = error as NSError
            let cancelled = error is CancellationError || nsError.code == URLError.cancelled.rawValue
            if !cancelled {
                print("Failed to load Library page (offset \(offset)): \(error)")
                pageError = error.localizedDescription
                if replacing { hasLoadedFirstPage = true }
            }
            // Cancelled (the view went away mid-request): `hasLoadedFirstPage`
            // stays false, so the next `start` loads page 1 again.
        }

        if requestGeneration == generation {
            isLoadingPage = false
        }
    }

    // MARK: Local updates
    //
    // Actions run through `LibraryHomeViewModel` (server call + home shelves);
    // these keep the loaded pages in step without refetching.

    func setFavorite(_ isFavorite: Bool, for articleId: String) {
        guard let index = articles.firstIndex(where: { $0.id == articleId }) else { return }
        articles[index].isFavorite = isFavorite
    }

    func remove(articleId: String) {
        let before = articles.count
        articles.removeAll { $0.id == articleId }
        if articles.count < before, let total = totalCount {
            totalCount = max(0, total - 1)
        }
    }
}
