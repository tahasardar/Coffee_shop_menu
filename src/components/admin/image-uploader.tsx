"use client";

import { Camera, ImageIcon, LoaderCircle, UploadCloud, X } from "lucide-react";
import { useLocale } from "@/lib/i18n/context";
import { useRef, useState } from "react";
import { Button, IconButton } from "./ui";

const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_SOURCE_BYTES = 12 * 1024 * 1024;
const MAX_REQUEST_BYTES = 3_800_000;

async function canvasBlob(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error("The browser could not compress this image.")),
      "image/webp",
      quality,
    );
  });
}

async function prepareUpload(file: File): Promise<File> {
  if (file.size <= MAX_REQUEST_BYTES) return file;

  const bitmap = await createImageBitmap(file);
  try {
    let scale = Math.min(1, 2_400 / Math.max(bitmap.width, bitmap.height));
    for (const quality of [0.84, 0.74, 0.64]) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) {
        throw new Error("The browser could not prepare this image.");
      }
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const compressed = await canvasBlob(canvas, quality);
      if (compressed.size <= MAX_REQUEST_BYTES) {
        const baseName =
          file.name.replace(/\.(?:jpe?g|png|webp)$/i, "") || "menu-image";
        return new File([compressed], `${baseName}.webp`, {
          type: "image/webp",
          lastModified: Date.now(),
        });
      }
      scale *= 0.8;
    }
  } finally {
    bitmap.close();
  }

  throw new Error(
    "This image is still too large after compression. Choose a smaller image.",
  );
}

export function ImageUploader({
  label,
  description,
  value,
  fileId,
  kind,
  square = false,
  onChange,
}: {
  label: string;
  description: string;
  value?: string | null;
  fileId?: string | null;
  kind: "logo" | "cover" | "category" | "item";
  square?: boolean;
  onChange: (image: { fileId?: string | null; url?: string | null }) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const { t } = useLocale();
  const [temporaryPreview, setTemporaryPreview] = useState<{
    url: string;
    baseline: string;
  } | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const sourceKey = fileId || value || "";
  const storedPreview =
    value ||
    (fileId ? `/api/drive/assets/${encodeURIComponent(fileId)}` : null);
  const preview =
    temporaryPreview?.baseline === sourceKey
      ? temporaryPreview.url
      : storedPreview;

  async function upload(file: File) {
    setError(null);
    if (!ACCEPTED_TYPES.has(file.type)) {
      setError("Choose a JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size > MAX_SOURCE_BYTES) {
      setError("Images must be smaller than 12 MB.");
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setTemporaryPreview({ url: objectUrl, baseline: sourceKey });
    setProgress(12);
    const timer = window.setInterval(
      () => setProgress((current) => Math.min(88, current + 9)),
      130,
    );

    try {
      const uploadFile = await prepareUpload(file);
      const body = new FormData();
      body.append("file", uploadFile);
      body.append("kind", kind);
      const response = await fetch("/api/drive/assets", {
        method: "POST",
        body,
      });
      if (response.status === 404 || response.status === 405) {
        throw new Error(
          "Connect Google Drive in Settings before uploading a new image.",
        );
      }
      if (!response.ok) {
        const message = await response
          .json()
          .then(
            (result: { error?: string | { message?: string } }) =>
              typeof result.error === "string"
                ? result.error
                : result.error?.message,
          )
          .catch(() => null);
        throw new Error(message || "Image upload failed. Please try again.");
      }
      const result = (await response.json()) as {
        fileId?: string;
        url?: string;
      };
      if (!result.fileId && !result.url) {
        throw new Error("The upload finished without a usable image reference.");
      }
      setProgress(100);
      onChange({
        fileId: result.fileId ?? null,
        // Drive-backed images resolve through the authenticated preview route in
        // admin and the controlled public asset route after sanitization.
        url: result.fileId ? null : result.url ?? null,
      });
      window.setTimeout(() => setProgress(0), 500);
    } catch (uploadError) {
      setProgress(0);
      setTemporaryPreview(null);
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "Image upload failed. Please try again.",
      );
    } finally {
      window.clearInterval(timer);
      URL.revokeObjectURL(objectUrl);
      if (inputRef.current) inputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
    }
  }

  return (
    <div className="admin-image-field">
      <div
        className={`admin-image-preview ${square ? "admin-image-preview--square" : ""}`}
      >
        {preview ? (
          // The source can be an authenticated Drive proxy or a temporary local preview.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" />
        ) : square ? (
          <Camera size={23} aria-hidden="true" />
        ) : (
          <ImageIcon size={25} aria-hidden="true" />
        )}
        {progress > 0 ? (
          <span className="admin-upload-overlay" aria-live="polite">
            <LoaderCircle size={18} className="admin-upload-spinner" />
            {progress}%
          </span>
        ) : null}
      </div>
      <div className="admin-image-field__copy">
        <h3>{label}</h3>
        <p>{description}</p>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
          }}
        />
        {/*
          A second input carrying `capture`, because the attribute makes a
          phone open the camera directly and drop the gallery option — useful
          as a deliberate "take a photo" action, wrong as the only way to pick
          an image. Desktop browsers ignore `capture` and fall back to the file
          picker, so the control is only offered on coarse-pointer devices.
        */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
          }}
        />
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <Button
            size="small"
            variant="secondary"
            onClick={() => inputRef.current?.click()}
            disabled={progress > 0}
          >
            <UploadCloud size={14} />
            {preview ? t("images", "replace") : t("images", "upload")}
          </Button>
          <Button
            className="admin-camera-button"
            size="small"
            variant="secondary"
            onClick={() => cameraInputRef.current?.click()}
            disabled={progress > 0}
          >
            <Camera size={14} />
            {t("images", "takePhoto")}
          </Button>
          {value || fileId ? (
            <IconButton
              label={t("images", "remove", { label: label.toLowerCase() })}
              onClick={() => {
                setTemporaryPreview(null);
                onChange({ fileId: null, url: null });
              }}
            >
              <X size={15} />
            </IconButton>
          ) : null}
        </div>
        {error ? (
          <p className="admin-field__error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
