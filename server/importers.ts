import mammoth from "mammoth";
import { marked } from "marked";
import path from "node:path";

export const SUPPORTED_EXTENSIONS = [".txt", ".md", ".docx"];

export class ImportError extends Error {
  status = 400;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Converts an uploaded file to HTML the editor understands. The editor's schema drops anything it
// doesn't support (scripts, styles, event attributes), so this HTML is never rendered raw.
export async function fileToHtml(filename: string, buf: Buffer): Promise<{ title: string; html: string }> {
  const ext = path.extname(filename).toLowerCase();
  const title = path.basename(filename, ext).replace(/[_-]+/g, " ").trim() || "Imported document";
  if (!SUPPORTED_EXTENSIONS.includes(ext)) {
    throw new ImportError(`Unsupported file type "${ext || "none"}". Use ${SUPPORTED_EXTENSIONS.join(", ")}.`);
  }
  if (ext === ".docx") {
    try {
      const { value } = await mammoth.convertToHtml({ buffer: buf });
      return { title, html: value };
    } catch {
      throw new ImportError("Couldn't read that .docx file. Is it a valid Word document?");
    }
  }
  const text = buf.toString("utf8");
  if (text.includes("\u0000")) throw new ImportError("That file doesn't look like text.");
  if (ext === ".md") return { title, html: await marked.parse(text) };
  const html = text.split(/\r?\n\s*\r?\n/).map((p) => `<p>${escapeHtml(p).replace(/\r?\n/g, "<br>")}</p>`).join("");
  return { title, html };
}
