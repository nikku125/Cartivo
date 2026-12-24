"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { ImagePlus, Loader2, Trash2, UploadCloud } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

const BUCKET_NAME = "product-images";
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

interface ProductImageUploaderProps {
  sellerId: string;
  images: string[];
  onChange: (nextImages: string[]) => void;
}

export function ProductImageUploader({
  sellerId,
  images,
  onChange,
}: ProductImageUploaderProps) {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const handleFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    setError("");

    for (const file of files) {
      if (!ALLOWED_TYPES.includes(file.type)) {
        setError("Only JPG, PNG, WebP, or GIF images are allowed.");
        e.target.value = "";
        return;
      }
      if (file.size > MAX_FILE_SIZE_BYTES) {
        setError("Each image must be 5 MB or smaller.");
        e.target.value = "";
        return;
      }
    }

    setUploading(true);
    try {
      const supabase = createClient();
      const uploadedUrls: string[] = [];

      for (const file of files) {
        const ext = file.name.split(".").pop()?.toLowerCase() || "png";
        const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const filePath = `${sellerId}/${safeName}`;

        const { error: uploadError } = await supabase.storage
          .from(BUCKET_NAME)
          .upload(filePath, file, {
            cacheControl: "3600",
            upsert: false,
            contentType: file.type,
          });

        if (uploadError) {
          throw new Error(uploadError.message);
        }

        const { data: urlData } = supabase.storage
          .from(BUCKET_NAME)
          .getPublicUrl(filePath);

        uploadedUrls.push(urlData.publicUrl);
      }

      onChange([...images, ...uploadedUrls]);
      showToast(
        uploadedUrls.length === 1
          ? "Image uploaded to Supabase Storage"
          : `${uploadedUrls.length} images uploaded to Supabase Storage`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Image upload failed.";
      setError(msg);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleRemove = async (urlToRemove: string) => {
    const next = images.filter((url) => url !== urlToRemove);
    onChange(next);

    // Best-effort cleanup of the file inside the seller's own Storage folder
    try {
      const marker = `/storage/v1/object/public/${BUCKET_NAME}/`;
      const idx = urlToRemove.indexOf(marker);
      if (idx !== -1) {
        const objectPath = decodeURIComponent(
          urlToRemove.slice(idx + marker.length)
        );
        if (objectPath.startsWith(`${sellerId}/`)) {
          const supabase = createClient();
          await supabase.storage.from(BUCKET_NAME).remove([objectPath]);
        }
      }
    } catch {
      // Ignore storage cleanup error; URL is already removed from product
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-slate-800">
          Product Images
        </span>
        <span className="text-[11px] text-slate-400">
          JPG, PNG, WebP · Max 5 MB each
        </span>
      </div>

      {/* Existing images grid */}
      {images.length > 0 && (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {images.map((url, idx) => (
            <div
              key={`${url}-${idx}`}
              className="group relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-[#f4f4f2]"
            >
              <img
                src={url}
                alt={`Product image ${idx + 1}`}
                className="h-full w-full object-cover"
              />
              {idx === 0 && (
                <span className="absolute top-1.5 left-1.5 rounded-md bg-slate-950/85 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  Cover
                </span>
              )}
              <button
                type="button"
                aria-label="Remove image"
                onClick={() => handleRemove(url)}
                className="absolute top-1.5 right-1.5 flex h-7 w-7 items-center justify-center rounded-lg bg-white/95 text-rose-600 shadow-xs transition-opacity hover:bg-rose-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Upload Dropzone */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        multiple
        className="hidden"
        onChange={handleFiles}
      />
      <button
        type="button"
        disabled={uploading}
        onClick={() => fileInputRef.current?.click()}
        className={cn(
          "flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-200 bg-[#f7f7f5]/70 px-4 py-6 text-center transition-colors hover:border-blue-400 hover:bg-blue-50/40",
          uploading && "cursor-not-allowed opacity-70"
        )}
      >
        {uploading ? (
          <>
            <Loader2 className="h-6 w-6 animate-spin text-blue-700" />
            <span className="text-xs font-semibold text-slate-700">
              Uploading to Supabase Storage...
            </span>
          </>
        ) : (
          <>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-slate-700 shadow-xs">
              {images.length > 0 ? (
                <ImagePlus className="h-5 w-5" />
              ) : (
                <UploadCloud className="h-5 w-5" />
              )}
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-900">
                Click to upload product images
              </p>
              <p className="text-[11px] text-slate-500">
                Stored securely in Supabase Storage under your seller folder
              </p>
            </div>
          </>
        )}
      </button>

      {error && (
        <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}
