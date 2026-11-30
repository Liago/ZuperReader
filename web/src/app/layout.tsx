import type { Metadata, Viewport } from "next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Geist_Mono, Inter, Lora, Figtree } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "../contexts/AuthContext";
import { ThemeProvider } from "../contexts/ThemeContext";
import { ReadingPreferencesProvider } from "../contexts/ReadingPreferencesContext";
import { FriendsProvider } from "../contexts/FriendsContext";
import { ArticlesProvider } from "../contexts/ArticlesContext";
import { ArticleFiltersProvider } from "../contexts/ArticleFiltersContext";
import { QueryProvider } from "../contexts/QueryProvider";

// Editorial Teal (shared with iOS): one interface face — Inter on the web,
// SF Pro on iOS — plus the reader body faces bundled in the iOS app
// (Lora = default serif, Figtree = sans) and a monospaced cut.
const inter = Inter({
	variable: "--font-inter",
	subsets: ["latin"],
	display: "swap",
});

const lora = Lora({
	weight: ['400', '700'],
	style: ['normal', 'italic'],
	variable: "--font-lora",
	subsets: ["latin"],
	display: "swap",
});

const figtree = Figtree({
	weight: ['400', '500', '600', '700'],
	variable: "--font-figtree",
	subsets: ["latin"],
	display: "swap",
});

const geistMono = Geist_Mono({
	variable: "--font-geist-mono",
	subsets: ["latin"],
});

export const viewport: Viewport = {
	themeColor: [
		{ media: "(prefers-color-scheme: light)", color: "#ffffff" },
		{ media: "(prefers-color-scheme: dark)", color: "#0f1213" },
	],
};

export const metadata: Metadata = {
	title: "SuperReader",
	description: "Save and read your favorite articles",
	manifest: "/manifest.json",
	appleWebApp: {
		capable: true,
		statusBarStyle: "default",
		title: "SuperReader",
	},
	formatDetection: {
		telephone: false,
	},
	other: {
		"mobile-web-app-capable": "yes",
	},
};

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html lang="en">
			<body
				className={`${inter.variable} ${lora.variable} ${figtree.variable} ${geistMono.variable} font-sans antialiased`}
			>
				<QueryProvider>
					<AuthProvider>
						<ThemeProvider>
							<FriendsProvider>
								<ReadingPreferencesProvider>
									<ArticleFiltersProvider>
										<ArticlesProvider>
											{children}
										</ArticlesProvider>
									</ArticleFiltersProvider>
								</ReadingPreferencesProvider>
							</FriendsProvider>
						</ThemeProvider>
					</AuthProvider>
				</QueryProvider>
				<SpeedInsights />
			</body>
		</html>
	);
}
