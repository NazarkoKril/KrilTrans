"use client";

import { useState, type InputHTMLAttributes } from "react";
import { Camera, CircleCheck, FileUp, Images } from "lucide-react";

/**
 * Вибір файлу: велика світла плитка з іконкою замість системного «Choose File».
 * Після вибору показує назву файлу і зелену галочку.
 */
export function FileInput({ className = "", label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label?: string }) {
  const [picked, setPicked] = useState<string | null>(null);
  const photo = typeof props.accept === "string" && props.accept.startsWith("image") && !props.accept.includes("pdf");
  const Icon = picked ? CircleCheck : props.capture ? Camera : props.multiple ? Images : FileUp;
  const title = label ?? (props.capture ? (photo ? "Сфотографувати" : "Фото або файл") : props.multiple ? "Вибрати файли" : photo ? "Вибрати фото" : "Вибрати файл");
  return (
    <label
      data-file
      className={`group relative flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed px-3 py-2.5 transition hover:border-zinc-400 hover:bg-zinc-50 active:scale-[.99] ${picked ? "border-emerald-300 bg-emerald-50/60" : "border-zinc-300 bg-white"} ${className}`}
    >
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
      <span className={`pointer-events-none grid size-10 shrink-0 place-items-center rounded-xl transition ${picked ? "bg-emerald-500 text-white" : "bg-zinc-100 text-zinc-600 group-hover:bg-zinc-200"}`}>
        <Icon className="size-5" />
      </span>
      <span className="pointer-events-none min-w-0">
        <span className="block text-sm font-semibold text-zinc-900">{title}</span>
        <span data-file-name className={`block truncate text-xs ${picked ? "text-emerald-700" : "text-zinc-500"}`}>
          {picked ?? (props.required ? "обов'язково" : photo ? "або вибрати з галереї" : "фото чи PDF, можна пропустити")}
        </span>
      </span>
    </label>
  );
}
