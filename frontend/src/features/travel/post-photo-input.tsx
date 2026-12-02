"use client";

import { useId, useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import styles from "./post-photo-input.module.css";

const formats = ["image/jpeg", "image/png", "image/webp"];
const maxBytes = 5 * 1024 * 1024;

export function PostPhotoInput({ disabled, hasPhoto, onPhoto }: {
    disabled: boolean; hasPhoto: boolean; onPhoto: (photo: File) => void;
}) {
    const input = useRef<HTMLInputElement>(null);
    const hintId = useId();
    const [dragging, setDragging] = useState(false);
    const [error, setError] = useState("");

    function select(files: FileList | null) {
        if (disabled || !files?.length) return;
        if (files.length !== 1) {
            setError("Choose one photo at a time.");
            return;
        }
        const photo = files[0];
        if (!formats.includes(photo.type) || !photo.size || photo.size > maxBytes) {
            setError("Choose a JPEG, PNG or WebP photo up to 5 MiB.");
            return;
        }
        setError("");
        onPhoto(photo);
    }

    return <div className="field">
        <span>Photo</span>
        <button className={styles.zone} type="button" disabled={disabled} data-dragging={dragging || undefined}
            aria-label={hasPhoto ? "Replace photo" : "Choose photo"}
            aria-describedby={error ? `${hintId} ${hintId}-error` : hintId}
            onClick={() => input.current?.click()}
            onDragOver={event => {
                if (!event.dataTransfer.types.includes("Files")) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = disabled ? "none" : "copy";
                if (!disabled) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={event => {
                event.preventDefault();
                setDragging(false);
                select(event.dataTransfer.files);
            }}>
            <ImagePlus size={21} aria-hidden="true" />
            <span>{dragging ? "Drop photo here" : hasPhoto ? "Drop a photo or choose a replacement" : "Drop a photo here or choose a file"}</span>
        </button>
        <input ref={input} type="file" accept={formats.join(",")} disabled={disabled} hidden onChange={event => {
            select(event.currentTarget.files);
            event.currentTarget.value = "";
        }} />
        <small id={hintId}>Optional. JPEG, PNG or WebP up to 5 MiB.</small>
        {error && <small id={`${hintId}-error`} className="field-error" role="alert">{error}</small>}
    </div>;
}
