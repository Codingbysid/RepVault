"use client";

import { RefObject } from "react";
import { Link2, Upload, Loader2 } from "lucide-react";

interface Props {
  urlInput: string;
  onUrlChange: (value: string) => void;
  loading: boolean;
  extractStage: string | null;
  failedUrlError: string | null;
  onDismissError: () => void;
  showCaptionFallback: boolean;
  onToggleCaptionFallback: () => void;
  captionText: string;
  onCaptionChange: (value: string) => void;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onSubmitUrl: (e: React.FormEvent) => void;
  onImageUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onExtractCaption: () => void;
}

export default function ExtractionBar({
  urlInput,
  onUrlChange,
  loading,
  extractStage,
  failedUrlError,
  onDismissError,
  showCaptionFallback,
  onToggleCaptionFallback,
  captionText,
  onCaptionChange,
  fileInputRef,
  onSubmitUrl,
  onImageUpload,
  onExtractCaption,
}: Props) {
  return (
    <section className="mb-5 rounded-2xl border border-stone-200 bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
      <form
        onSubmit={onSubmitUrl}
        className="flex flex-col sm:flex-row gap-2.5"
      >
        <div className="relative flex-1">
          <Link2 className="absolute left-3.5 top-3 h-4 w-4 text-[#78716C]" />
          <input
            type="url"
            value={urlInput}
            onChange={(e) => onUrlChange(e.target.value)}
            placeholder="Paste Reel or Short URL..."
            className="w-full rounded-xl border border-stone-200 bg-[#FAF9F6] py-2.5 pl-10 pr-4 text-sm text-[#1C1917] placeholder:text-stone-400 focus:border-[#1C1917] focus:bg-white focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="flex items-center justify-center gap-2 rounded-xl bg-[#1C1917] px-5 py-2.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60 active:scale-[0.98] transition"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{extractStage || "Extracting..."}</span>
            </>
          ) : (
            "Extract"
          )}
        </button>
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm font-medium text-[#1C1917] hover:bg-stone-50 active:scale-[0.98] transition">
          <Upload className="h-4 w-4 text-[#78716C]" />
          Screenshot
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={onImageUpload}
            className="hidden"
          />
        </label>
      </form>

      {failedUrlError && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-xs text-amber-900 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <p className="font-medium">
              Couldn&apos;t pull that link automatically ({failedUrlError}).
            </p>
            <button
              type="button"
              onClick={onDismissError}
              className="text-amber-700 hover:text-amber-950"
            >
              Dismiss
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-lg bg-[#1C1917] px-3 py-1.5 text-xs font-medium text-white hover:bg-stone-800 active:scale-[0.98] transition"
            >
              Upload Screenshot Instead
            </button>
            <button
              type="button"
              onClick={onToggleCaptionFallback}
              className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100/60 active:scale-[0.98] transition"
            >
              {showCaptionFallback
                ? "Hide Caption Box"
                : "Paste Caption Text"}
            </button>
          </div>

          {showCaptionFallback && (
            <div className="space-y-2 pt-1">
              <textarea
                rows={4}
                value={captionText}
                onChange={(e) => onCaptionChange(e.target.value)}
                placeholder="Paste the Instagram caption or workout list here..."
                className="w-full rounded-xl border border-amber-200 bg-white p-2.5 text-xs text-[#1C1917] focus:border-[#1C1917] focus:outline-none"
              />
              <button
                type="button"
                disabled={loading || captionText.trim().length < 10}
                onClick={onExtractCaption}
                className="rounded-xl bg-[#1C1917] px-4 py-2 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-40"
              >
                Extract from Caption
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
