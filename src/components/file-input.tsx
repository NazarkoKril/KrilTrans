"use client";

import { useState, type InputHTMLAttributes } from "react";

/**
 * Вибір файлу українською: замість системного «Choose File / No file chosen» —
 * велика кнопка «📷 Сфотографувати» чи «📎 Вибрати файл» і назва вибраного.
 */
export function FileInput({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  const [picked, setPicked] = useState<string | null>(null);
  const photo = typeof props.accept === "string" && props.accept.startsWith("image") && !props.accept.includes("pdf");
  const cta = props.capture ? (photo ? "📷 Сфотографувати" : "📷 Фото або файл") : props.multiple ? "📎 Вибрати файли" : "📎 Вибрати файл";
  return (
    <label data-file className={`field relative flex cursor-pointer items-center gap-3 py-1.5 ${className}`}>
      <input
        {...props}
        type="file"
        className="absolute inset-0 size-full cursor-pointer opacity-0"
        onChange={(e) => {
          const f = e.currentTarget.files;
          setPicked(!f?.length ? null : f.length === 1 ? f[0].name : `${f.length} файли`);
          props.onChange?.(e);
        }}
      />
      <span className="pointer-events-none shrink-0 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-semibold text-white">{cta}</span>
      <span data-file-name className={`pointer-events-none truncate text-sm ${picked ? "text-zinc-900" : "text-zinc-400"}`}>
        {picked ?? (props.required ? "обов'язково" : "можна без цього")}
      </span>
    </label>
  );
}
