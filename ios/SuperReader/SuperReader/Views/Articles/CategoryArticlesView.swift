import SwiftUI

// MARK: - Library Articles Scope

/// What a `CategoryArticlesView` page lists.
enum LibraryArticlesScope: Hashable {
    /// "See all" of a home shelf: one category, Up next items excluded.
    case category(ArticleCategory)
    /// "All articles": the whole Library, Up next included, newest save first,
    /// grouped by when it was saved.
    case all
}

// MARK: - Category Articles ("See all" of a home shelf / "All articles")
//
// The Library articles of one scope, honouring the home's reading-status
// filter and list/grid mode. Category pages slice the home's in-memory
// Library; "All articles" loads from Supabase in pages of 15 as the user
// scrolls (infinite scroll, `AllArticlesViewModel`).

struct CategoryArticlesView: View {
    let scope: LibraryArticlesScope
    @ObservedObject var viewModel: LibraryHomeViewModel
    /// Server-side pages behind the `.all` scope.
    @StateObject private var pager = AllArticlesViewModel()
    /// `false` when this page is a root (iPad sidebar), where there is
    /// nothing to go back to.
    var showsBackButton: Bool = true

    @EnvironmentObject var themeManager: ThemeManager
    /// Source / destination of the App Store–style article zoom.
    @Namespace private var articleZoom
    @ObservedObject private var queueStore = ReadingQueueStore.shared
    @ObservedObject private var categoryStore = ArticleCategoryStore.shared
    @Environment(\.dismiss) private var dismiss

    @AppStorage("savedReadingStatusFilter") private var savedStatusFilter: String = ""

    private let gridColumns = [GridItem(.flexible(), spacing: Spacing.md)]

    init(category: ArticleCategory, viewModel: LibraryHomeViewModel) {
        self.init(scope: .category(category), viewModel: viewModel)
    }

    init(scope: LibraryArticlesScope, viewModel: LibraryHomeViewModel, showsBackButton: Bool = true) {
        self.scope = scope
        self.viewModel = viewModel
        self.showsBackButton = showsBackButton
    }

    private var readingStatus: ReadingStatus? {
        ReadingStatus(rawValue: savedStatusFilter)
    }

    private var articles: [Article] {
        switch scope {
        case .category(let category):
            return viewModel.articles(
                in: category,
                readingStatus: readingStatus,
                excluding: queueStore.queuedArticleIds,
                categories: categoryStore
            )
        case .all:
            // Already filtered by reading status on the server.
            return pager.articles
        }
    }

    private var isAllScope: Bool {
        if case .all = scope { return true }
        return false
    }

    /// Signed-in user: the home's last load, else the auth session.
    private var userId: String? {
        viewModel.userId ?? AuthManager.shared.user?.id.uuidString
    }

    /// First page of "All articles" still on its way.
    private var isLoadingFirstPage: Bool {
        isAllScope && !pager.hasLoadedFirstPage
    }

    /// Category pages are one untitled block; "All articles" is split by save date.
    private var groups: [SavedDateGroup] {
        switch scope {
        case .category:
            return [SavedDateGroup(title: nil, articles: articles)]
        case .all:
            return SavedDateGroup.grouping(articles)
        }
    }

    private var title: String {
        switch scope {
        case .category(let category): return category.displayName
        case .all: return "All articles"
        }
    }

    private var icon: String {
        switch scope {
        case .category(let category): return category.icon
        case .all: return "tray.full"
        }
    }

    var body: some View {
        ZStack {
            themeManager.colors.page
                .ignoresSafeArea()

            VStack(spacing: 0) {
                header

                if isLoadingFirstPage {
                    loadingView
                } else if articles.isEmpty {
                    if isAllScope, let error = pager.pageError {
                        errorView(error)
                    } else {
                        emptyView
                    }
                } else if themeManager.viewMode == .grid {
                    gridView
                } else {
                    listView
                }
            }
        }
        .navigationBarBackButtonHidden(true)
        .toolbar(.hidden, for: .navigationBar)
        // "All articles": (re)start from page 1 on appear and whenever the
        // reading-status filter changes.
        .task(id: savedStatusFilter) {
            guard isAllScope, let userId else { return }
            await pager.start(userId: userId, readingStatus: readingStatus)
        }
    }

    // MARK: - Header

    private var header: some View {
        VStack(alignment: .leading, spacing: Spacing.md) {
            HStack {
                if showsBackButton {
                    IconCircleButton(systemImage: "chevron.backward", label: "Back", style: .outline) {
                        dismiss()
                    }
                }
                Spacer()

                // Same toggle as the home header: the glyph shows the mode a tap switches to.
                IconCircleButton(
                    systemImage: themeManager.viewMode == .list ? "square.grid.2x2.fill" : "list.bullet",
                    label: themeManager.viewMode == .list ? "Switch to grid view" : "Switch to list view"
                ) {
                    themeManager.toggleViewMode()
                }
            }

            VStack(alignment: .leading, spacing: 6) {
                Text(countLabel)
                    .font(Typography.ui(11, weight: .bold))
                    .tracking(1.3)
                    .textCase(.uppercase)
                    .foregroundColor(themeManager.colors.muted)

                HStack(spacing: 10) {
                    Image(systemName: icon)
                        .font(Typography.symbol(20, weight: .bold))
                        .foregroundColor(themeManager.colors.accent800)
                        .accessibilityHidden(true)
                    Text(title)
                        .font(Typography.largeTitle)
                        .foregroundColor(themeManager.colors.text)
                }

                Text(subtitle)
                    .font(Typography.ui(13.5))
                    .lineSpacing(3)
                    .foregroundColor(themeManager.colors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(.horizontal, Spacing.screenHorizontal)
        .padding(.top, Spacing.md)
        .padding(.bottom, Spacing.sm)
    }

    private var subtitle: String {
        switch scope {
        case .category:
            return "Sorted automatically by topic. Long-press an article and choose “Move to…” to change it."
        case .all:
            return "Everything you saved, newest first — Up next included."
        }
    }

    private var countLabel: String {
        // "All articles" shows the server total, not just the loaded pages.
        let n = isAllScope ? (pager.totalCount ?? articles.count) : articles.count
        var label = "\(n) \(n == 1 ? "article" : "articles")"
        if let readingStatus {
            label += " · \(readingStatus.displayName)"
        }
        return label
    }

    private func groupHeader(_ title: String) -> some View {
        Text(title)
            .font(Typography.ui(11, weight: .bold))
            .tracking(1.3)
            .textCase(.uppercase)
            .foregroundColor(themeManager.colors.muted)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityAddTraits(.isHeader)
    }

    // MARK: - List

    private var listView: some View {
        List {
            ForEach(groups) { group in
                Section {
                    ForEach(group.articles) { article in
                        listRow(for: article)
                            .onAppear { loadMoreIfNeeded(after: article) }
                    }
                } header: {
                    if let title = group.title {
                        groupHeader(title)
                            .padding(.top, Spacing.sm)
                            .listRowInsets(EdgeInsets(
                                top: 0,
                                leading: Spacing.screenHorizontal,
                                bottom: 6,
                                trailing: Spacing.screenHorizontal
                            ))
                    }
                }
            }

            if isAllScope {
                pageFooter
                    .listRowInsets(EdgeInsets())
                    .listRowSeparator(.hidden)
                    .listRowBackground(Color.clear)
            }

            Color.clear
                .frame(height: Spacing.scrollBottomInset)
                .listRowSeparator(.hidden)
                .listRowBackground(Color.clear)
        }
        .listStyle(.plain)
        .listSectionSpacing(0)
        .scrollContentBackground(.hidden)
        .background(themeManager.colors.page)
        .refreshable { await refresh() }
    }

    private func listRow(for article: Article) -> some View {
        ZStack {
            NavigationLink(destination: ArticleReaderView(articleId: article.id)
                .articleZoomDestination(id: article.id, in: articleZoom)) {
                EmptyView()
            }
            .opacity(0)

            ArticleRowView(article: article, queueState: queueState(for: article))
        }
        .articleZoomSource(id: article.id, in: articleZoom)
        .listRowInsets(EdgeInsets(
            top: 0,
            leading: Spacing.screenHorizontal,
            bottom: 0,
            trailing: Spacing.screenHorizontal
        ))
        .listRowSeparatorTint(themeManager.colors.line)
        .listRowBackground(themeManager.colors.page)
        .swipeActions(edge: .leading, allowsFullSwipe: true) {
            if queueState(for: article) == nil {
                Button {
                    Task { await viewModel.addToQueue(article) }
                } label: {
                    Label("Up next", systemImage: "text.badge.plus")
                }
                .tint(themeManager.colors.accent2)
            }
        }
        .swipeActions(edge: .trailing, allowsFullSwipe: true) {
            Button(role: .destructive) {
                delete(article)
            } label: {
                Label("Delete", systemImage: "trash")
            }
        }
        .contextMenu { menuItems(for: article) }
    }

    // MARK: - Grid

    private var gridView: some View {
        ScrollView {
            LazyVGrid(columns: gridColumns, spacing: Spacing.md) {
                ForEach(groups) { group in
                    Section {
                        ForEach(group.articles) { article in
                            NavigationLink(destination: ArticleReaderView(articleId: article.id)
                                .articleZoomDestination(id: article.id, in: articleZoom)) {
                                ArticleCardView(
                                    article: article,
                                    queueState: queueState(for: article),
                                    onFavorite: { toggleFavorite(article) },
                                    onAddToQueue: { Task { await viewModel.addToQueue(article) } },
                                    onDelete: { delete(article) },
                                    currentCategory: categoryStore.category(for: article),
                                    onMoveToCategory: { viewModel.move(article, to: $0) }
                                )
                            }
                            .buttonStyle(.plain)
                            .articleZoomSource(id: article.id, in: articleZoom)
                            .onAppear { loadMoreIfNeeded(after: article) }
                        }
                    } header: {
                        if let title = group.title {
                            groupHeader(title)
                                .padding(.top, Spacing.sm)
                        }
                    }
                }
            }
            .padding(.horizontal, Spacing.screenHorizontal)
            .padding(.top, Spacing.md)

            if isAllScope {
                pageFooter
                    .padding(.horizontal, Spacing.screenHorizontal)
            }

            Color.clear
                .frame(height: Spacing.scrollBottomInset)
        }
        .refreshable { await refresh() }
    }

    @ViewBuilder
    private func menuItems(for article: Article) -> some View {
        LibraryArticleMenuItems(
            article: article,
            currentCategory: categoryStore.category(for: article),
            queueState: queueState(for: article),
            onFavorite: { toggleFavorite(article) },
            onAddToQueue: { Task { await viewModel.addToQueue(article) } },
            onMove: { viewModel.move(article, to: $0) },
            onDelete: { delete(article) }
        )
    }

    // MARK: - Paging

    private func loadMoreIfNeeded(after article: Article) {
        guard isAllScope else { return }
        pager.loadMoreIfNeeded(currentArticle: article)
    }

    private func refresh() async {
        if isAllScope {
            // The home shelves stay in step too (counts, Up next, categories).
            async let home: Void = viewModel.refresh()
            async let pages: Void = pager.refresh()
            _ = await (home, pages)
        } else {
            await viewModel.refresh()
        }
    }

    /// Bottom of "All articles": spinner while a page loads, "Try again" after
    /// a failure, a quiet end marker once every page is in.
    @ViewBuilder
    private var pageFooter: some View {
        Group {
            if pager.isLoadingPage {
                ProgressView()
                    .tint(themeManager.colors.muted)
                    .accessibilityLabel("Loading more articles")
            } else if pager.pageError != nil {
                VStack(spacing: Spacing.sm) {
                    Text("Couldn't load more articles.")
                        .font(Typography.meta)
                        .foregroundColor(themeManager.colors.muted)
                    Button("Try again") { pager.retry() }
                        .font(Typography.ui(14, weight: .semibold))
                        .foregroundColor(themeManager.colors.accent)
                        .frame(minHeight: Spacing.minTapTarget)
                }
            } else if !pager.hasMore && articles.count > AllArticlesViewModel.pageSize {
                Text("You're all caught up")
                    .font(Typography.meta)
                    .foregroundColor(themeManager.colors.muted)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, Spacing.lg)
    }

    private var loadingView: some View {
        ScrollView {
            VStack(spacing: themeManager.viewMode == .grid ? Spacing.md : 0) {
                ForEach(0..<6, id: \.self) { _ in
                    if themeManager.viewMode == .grid {
                        ArticleCardSkeleton()
                    } else {
                        ArticleRowSkeleton()
                    }
                }
            }
            .padding(.horizontal, Spacing.screenHorizontal)
            .padding(.top, Spacing.md)
        }
        .scrollDisabled(true)
        .accessibilityLabel("Loading articles")
    }

    private func errorView(_ message: String) -> some View {
        VStack(spacing: Spacing.md) {
            Image(systemName: "wifi.exclamationmark")
                .font(.system(size: 40))
                .foregroundColor(themeManager.colors.text.opacity(0.35))
                .accessibilityHidden(true)

            Text("Couldn't load your articles")
                .font(Typography.sheetTitle)
                .foregroundColor(themeManager.colors.text)

            Text(message)
                .font(Typography.ui(15))
                .foregroundColor(themeManager.colors.muted)
                .multilineTextAlignment(.center)

            Button {
                Task { await pager.refresh() }
            } label: {
                Text("Try again")
                    .font(Typography.ui(15, weight: .semibold))
                    .foregroundColor(themeManager.colors.page)
                    .padding(.horizontal, Spacing.lg)
                    .frame(minHeight: Spacing.minTapTarget)
                    .background(Capsule().fill(themeManager.colors.accent))
            }
        }
        .padding(Spacing.xl)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    // MARK: - Actions

    private func toggleFavorite(_ article: Article) {
        guard isAllScope else {
            Task { await viewModel.toggleFavorite(article) }
            return
        }
        let current = pager.articles.first(where: { $0.id == article.id })?.isFavorite ?? article.isFavorite
        pager.setFavorite(!current, for: article.id)
        Task {
            let saved = await viewModel.setFavorite(article, to: !current)
            if !saved { pager.setFavorite(current, for: article.id) }
        }
    }

    private func delete(_ article: Article) {
        guard isAllScope else {
            Task { await viewModel.delete(article) }
            return
        }
        pager.remove(articleId: article.id)
        Task {
            let deleted = await viewModel.delete(article)
            if !deleted { await pager.refresh() }
        }
    }

    // MARK: - Empty

    private var emptyView: some View {
        VStack(spacing: Spacing.md) {
            ZStack {
                Circle()
                    .fill(themeManager.colors.sink)
                    .frame(width: 96, height: 96)
                Image(systemName: icon)
                    .font(.system(size: 40))
                    .foregroundColor(themeManager.colors.text.opacity(0.35))
            }

            Text("Nothing here right now")
                .font(Typography.sheetTitle)
                .foregroundColor(themeManager.colors.text)

            Text(emptyMessage)
                .font(Typography.ui(15))
                .foregroundColor(themeManager.colors.muted)
                .multilineTextAlignment(.center)
        }
        .padding(Spacing.xl)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var emptyMessage: String {
        switch scope {
        case .category:
            return "Articles of this topic moved elsewhere, went to Up next or don't match the current filter."
        case .all:
            return readingStatus == nil
                ? "Save your first link with the + button on the Library."
                : "No articles match the current filter."
        }
    }

    private func queueState(for article: Article) -> QueueActionState? {
        if queueStore.isPending(article.id) { return .saving }
        if queueStore.isQueued(article.id) { return .done }
        return nil
    }
}

// MARK: - Saved Date Group

/// A run of articles saved in the same period ("Today", "This week", "March 2026"…).
private struct SavedDateGroup: Identifiable {
    let title: String?
    let articles: [Article]

    var id: String { title ?? "all" }

    private static let monthFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.setLocalizedDateFormatFromTemplate("MMMM yyyy")
        return formatter
    }()

    private static let fallbackParser = ISO8601DateFormatter()

    /// Keeps the incoming order (newest first) and starts a new group whenever the period changes.
    static func grouping(_ articles: [Article], now: Date = Date()) -> [SavedDateGroup] {
        var groups: [SavedDateGroup] = []
        var currentTitle: String?
        var current: [Article] = []

        for article in articles {
            let title = periodTitle(for: savedDate(of: article), now: now)
            if title != currentTitle, !current.isEmpty {
                groups.append(SavedDateGroup(title: currentTitle, articles: current))
                current = []
            }
            currentTitle = title
            current.append(article)
        }
        if !current.isEmpty {
            groups.append(SavedDateGroup(title: currentTitle, articles: current))
        }
        return groups
    }

    private static func savedDate(of article: Article) -> Date? {
        article.createdAtDate ?? fallbackParser.date(from: article.createdAt)
    }

    private static func periodTitle(for date: Date?, now: Date) -> String {
        guard let date else { return "Earlier" }
        let calendar = Calendar.current
        if calendar.isDateInToday(date) { return "Today" }
        if calendar.isDateInYesterday(date) { return "Yesterday" }
        if calendar.isDate(date, equalTo: now, toGranularity: .weekOfYear) { return "This week" }
        if calendar.isDate(date, equalTo: now, toGranularity: .month) { return "This month" }
        return monthFormatter.string(from: date)
    }
}
