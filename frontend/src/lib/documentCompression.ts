const MAX_IMAGE_EDGE_PX = 1600;
const PRIMARY_WEBP_QUALITY = 0.78;
const FALLBACK_WEBP_QUALITY = 0.62;
const MAX_COMPRESSED_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_PDF_BYTES = 5 * 1024 * 1024;

export interface PreparedDocument {
  blob: Blob;
  mimeType: "image/webp" | "image/jpeg" | "application/pdf";
  originalFileName: string;
  originalSizeBytes: number;
  compressedSizeBytes: number;
  sha256Hash: string;
}

/**
 * Compresses images to WebP (<=1600px) and validates PDFs directly inside the browser
 * before computing SHA-256 for zero-egress, content-addressed Cloudflare R2 uploads.
 */
export async function prepareDocumentForUpload(file: File): Promise<PreparedDocument> {
  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    return preparePDFDocument(file);
  }

  if (file.type.startsWith("image/")) {
    return prepareCompressedImage(file);
  }

  throw new Error("Only image files (JPG, PNG, WebP) and PDFs are supported.");
}

async function preparePDFDocument(file: File): Promise<PreparedDocument> {
  if (file.size <= 0) {
    throw new Error("The selected PDF file is empty.");
  }
  if (file.size > MAX_PDF_BYTES) {
    throw new Error(
      `PDF is ${formatCompactBytes(file.size)}, which exceeds the 5 MB limit. Please compress the PDF before uploading.`,
    );
  }

  const buffer = await file.arrayBuffer();
  const header = new Uint8Array(buffer.slice(0, 5));
  const isValidPDFHeader =
    header.length === 5 &&
    header[0] === 0x25 && // %
    header[1] === 0x50 && // P
    header[2] === 0x44 && // D
    header[3] === 0x46 && // F
    header[4] === 0x2d; // -
  if (!isValidPDFHeader) {
    throw new Error("The selected file is not a valid PDF document.");
  }

  const sha256Hash = await computeSHA256Hex(buffer);
  return {
    blob: new Blob([buffer], { type: "application/pdf" }),
    mimeType: "application/pdf",
    originalFileName: file.name,
    originalSizeBytes: file.size,
    compressedSizeBytes: buffer.byteLength,
    sha256Hash,
  };
}

async function prepareCompressedImage(file: File): Promise<PreparedDocument> {
  const bitmap = await createImageBitmap(file);
  try {
    const longestEdge = Math.max(bitmap.width, bitmap.height);
    const scale = longestEdge > MAX_IMAGE_EDGE_PX ? MAX_IMAGE_EDGE_PX / longestEdge : 1;
    const targetWidth = Math.max(1, Math.round(bitmap.width * scale));
    const targetHeight = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Browser canvas is unavailable for image compression.");
    }
    context.drawImage(bitmap, 0, 0, targetWidth, targetHeight);

    let encoded = await encodeCanvas(canvas, "image/webp", PRIMARY_WEBP_QUALITY);
    let finalMime: "image/webp" | "image/jpeg" = "image/webp";

    // Older browsers that cannot encode WebP fall back to PNG; switch cleanly to JPEG.
    if (!encoded || encoded.type !== "image/webp") {
      encoded = await encodeCanvas(canvas, "image/jpeg", 0.8);
      finalMime = "image/jpeg";
    }

    if (encoded && encoded.size > MAX_COMPRESSED_IMAGE_BYTES) {
      encoded = await encodeCanvas(canvas, finalMime, FALLBACK_WEBP_QUALITY);
    }

    if (!encoded || encoded.size === 0) {
      throw new Error("Failed to compress image.");
    }
    if (encoded.size > MAX_COMPRESSED_IMAGE_BYTES) {
      throw new Error(
        `Compressed image is still ${formatCompactBytes(encoded.size)} (max 2 MB). Try cropping or taking a clearer closer photo.`,
      );
    }

    const buffer = await encoded.arrayBuffer();
    const sha256Hash = await computeSHA256Hex(buffer);
    const normalizedName = replaceFileExtension(file.name, finalMime === "image/webp" ? "webp" : "jpg");

    return {
      blob: encoded,
      mimeType: finalMime,
      originalFileName: normalizedName,
      originalSizeBytes: file.size,
      compressedSizeBytes: encoded.size,
      sha256Hash,
    };
  } finally {
    bitmap.close();
  }
}

function encodeCanvas(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function computeSHA256Hex(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

function replaceFileExtension(fileName: string, nextExt: string): string {
  const trimmed = fileName.trim() || "document";
  const dotIndex = trimmed.lastIndexOf(".");
  const baseName = dotIndex > 0 ? trimmed.slice(0, dotIndex) : trimmed;
  return `${baseName}.${nextExt}`;
}

export function formatCompactBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
