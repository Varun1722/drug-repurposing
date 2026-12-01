import { Source_Serif_4 } from "next/font/google";

/**
 * Answer typography of the conversation view: the source sets assistant
 * markdown (`article.research-content`) in "Source Serif 4". Declared here, not
 * in app/layout.tsx, so the shared root layout stays untouched; the variable
 * class is applied on the `.chat-app` wrapper by ChatShellProvider.
 */
export const sourceSerif = Source_Serif_4({
  variable: "--font-source-serif",
  subsets: ["latin"],
});
