import Foundation

// MARK: - Article Parser Service

actor ArticleParser {
    static let shared = ArticleParser()

    private init() {}

    /// Parses an article through the parser API.
    /// - Parameter html: HTML of the page as the user's own browser rendered it
    ///   (e.g. shared from Safari). When present the API parses it instead of
    ///   fetching the URL, so sites that block automated readers still work.
    func parseUrl(_ urlString: String, html: String? = nil) async throws -> ParseResult {
        guard let url = URL(string: SupabaseConfig.parseFunctionUrl) else {
            throw ParserError.invalidUrl
        }

        var payload: [String: String] = ["url": urlString]
        if let html, !html.isEmpty {
            payload["html"] = html
        }

        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: payload)

        let (data, response) = try await URLSession.shared.data(for: request)

        guard let httpResponse = response as? HTTPURLResponse else {
            throw ParserError.invalidResponse
        }

        guard httpResponse.statusCode == 200 else {
            let apiError = try? JSONDecoder().decode(ParserAPIError.self, from: data)
            if apiError?.code == "SITE_BLOCKED" {
                throw ParserError.siteBlocked(message: apiError?.error)
            }
            throw ParserError.serverError(statusCode: httpResponse.statusCode)
        }

        return try JSONDecoder().decode(ParseResult.self, from: data)
    }
}

private struct ParserAPIError: Decodable {
    let error: String?
    let code: String?
}

// MARK: - Parser Errors

enum ParserError: LocalizedError {
    case invalidUrl
    case invalidResponse
    case serverError(statusCode: Int)
    case parsingFailed
    /// The site answers automated readers with an anti-bot check.
    case siteBlocked(message: String?)

    var errorDescription: String? {
        switch self {
        case .invalidUrl:
            return "Invalid URL"
        case .invalidResponse:
            return "Invalid response from server"
        case .serverError(let statusCode):
            return "Server error: \(statusCode)"
        case .parsingFailed:
            return "Failed to parse article"
        case .siteBlocked(let message):
            return message ?? "This site blocks automated readers. Open it in Safari and share it to SuperReader to save the full text."
        }
    }
}
