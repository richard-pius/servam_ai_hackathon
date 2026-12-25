export interface CompressResult {
  file: File;
  originalBytes: number;
  compressedBytes: number;
  wasCompressed: boolean;
}

const DEFAULT_MAX_DIMENSION = 1400;
const DEFAULT_JPEG_QUALITY = 0.82;

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not decode image"));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality);
  });
}

export async function compressScreenshot(
  file: File,
  maxDimension = DEFAULT_MAX_DIMENSION,
  quality = DEFAULT_JPEG_QUALITY
): Promise<CompressResult> {
  const originalBytes = file.size;

  if (
    typeof window === "undefined" ||
    (file.type !== "image/png" && file.type !== "image/jpeg")
  ) {
    return {
      file,
      originalBytes,
      compressedBytes: originalBytes,
      wasCompressed: false,
    };
  }

  let bitmap: ImageBitmap | null = null;
  try {
    let sourceWidth = 0;
    let sourceHeight = 0;
    let drawSource: CanvasImageSource;

    if (typeof createImageBitmap === "function") {
      bitmap = await createImageBitmap(file);
      sourceWidth = bitmap.width;
      sourceHeight = bitmap.height;
      drawSource = bitmap;
    } else {
      const img = await loadImageElement(file);
      sourceWidth = img.naturalWidth;
      sourceHeight = img.naturalHeight;
      drawSource = img;
    }

    if (sourceWidth <= 0 || sourceHeight <= 0) {
      return { file, originalBytes, compressedBytes: originalBytes, wasCompressed: false };
    }

    const longestEdge = Math.max(sourceWidth, sourceHeight);
    const scale = longestEdge > maxDimension ? maxDimension / longestEdge : 1;
    const targetWidth = Math.max(1, Math.round(sourceWidth * scale));
    const targetHeight = Math.max(1, Math.round(sourceHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { file, originalBytes, compressedBytes: originalBytes, wasCompressed: false };
    }

    // White fill keeps transparent PNG screenshots readable for Document AI OCR.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(drawSource, 0, 0, targetWidth, targetHeight);

    const blob = await canvasToBlob(canvas, quality);
    if (!blob || blob.size >= originalBytes) {
      return { file, originalBytes, compressedBytes: originalBytes, wasCompressed: false };
    }

    const baseName = file.name.replace(/\.[^.]+$/, "") || "cart-screenshot";
    const compressedFile = new File([blob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });

    return {
      file: compressedFile,
      originalBytes,
      compressedBytes: compressedFile.size,
      wasCompressed: true,
    };
  } catch {
    return { file, originalBytes, compressedBytes: originalBytes, wasCompressed: false };
  } finally {
    bitmap?.close();
  }
}
