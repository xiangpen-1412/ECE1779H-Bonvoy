"use client";

import { useUnsavedChanges } from "@/lib/forms/use-unsaved-changes";
import { useState, useEffect, useId, useRef, type FormEvent, type KeyboardEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isApiError } from "@/lib/api/api-erros";
import { describeFailure, postKey, refreshPosts, travelApi, type PlaceSuggestion, type Post } from "./travel-api";
import { CardsLoading, FailureNotice, useViewerId } from "./travel-ui";
import { PostPhotoInput } from "./post-photo-input";
import { placeLocality } from "./place-locality";
import { PlaceName } from "./place-name";

const tagOptions = ["nature", "city", "history", "culture", "food", "beach", "hiking"];
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
type PostInput = Parameters<typeof travelApi.savePost>[0];
type Selection = { kind: "local" | "external"; id: string; label?: string; locality?: string | null; attribution?: string | null };
type ComposerProps = { viewerId: string; existing?: Post; preferred?: string };

function Composer({ viewerId, existing, preferred, onCompleted }: ComposerProps & { onCompleted: (post: Post) => void }) {
    const router = useRouter();
    const client = useQueryClient();
    const [selection, setSelection] = useState<Selection | null>(() => {
        if (existing?.destination) {
            const { id, name, attribution } = existing.destination;
            return { kind: "local", id, label: name, locality: placeLocality(existing.destination), attribution };
        }
        return preferred && uuid.test(preferred) ? { kind: "local", id: preferred } : null;
    });
    const [search, setSearch] = useState("");
    const [debounced, setDebounced] = useState("");
    const [searchActive, setSearchActive] = useState(false);
    const [activeSuggestion, setActiveSuggestion] = useState(-1);
    const searchId = useId();
    const suggestionsId = searchId + "-suggestions";
    const [title, setTitle] = useState(existing?.title ?? "");
    const [caption, setCaption] = useState(existing?.caption ?? "");
    // Free-form hashtags are extracted from content by the backend. Only the
    // separately editable categories are sent in the fixed-category tags field.
    const [tags, setTags] = useState(() => {
        const hashtags = new Set(Array.from((existing?.caption ?? "").matchAll(/[#＃]([\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*)/gu),
            match => match[1].normalize("NFC").toLowerCase().normalize("NFC")));
        return existing?.tags.filter(tag => tagOptions.includes(tag) && !hashtags.has(tag)) ?? [];
    });
    const [tagsChanged, setTagsChanged] = useState(false);
    const [photos, setPhotos] = useState<File[]>([]);
    const photo = photos[0] ?? null;
    const [append, setAppend] = useState(false);
    const uploadIds = useRef<string[]>([]);
    const [batchMode, setBatchMode] = useState(false);
    const [preview, setPreview] = useState<string | null>(null);
    const [fieldError, setFieldError] = useState("");
    const [savedPost, setSavedPost] = useState<Post | null>(null);
    const storedCount = Number(Boolean((savedPost ?? existing)?.image)) + ((savedPost ?? existing)?.photos?.length ?? 0);
    const [imageError, setImageError] = useState<unknown>(null);
    const active = useRef(false);
    const completed = useRef(false);
    const draftKey = "bonvoy:draft:" + viewerId + ":" + (existing?.id ?? "new");
    const [recovered, setRecovered] = useState<string | null>(null);
    const [draftReady, setDraftReady] = useState(false);
    const [draftNotice, setDraftNotice] = useState("");
    const [baseline] = useState(() => JSON.stringify({ title, caption, tags, selection }));
    const currentDraft = JSON.stringify({ title, caption, tags, selection });
    const dirty = currentDraft !== baseline || Boolean(photo);
    useUnsavedChanges(dirty && !savedPost);

    useEffect(() => {
        const timer = setTimeout(() => {
            try { setRecovered(sessionStorage.getItem(draftKey)); }
            catch { setDraftNotice("Draft recovery is unavailable in this browser."); }
            setDraftReady(true);
        }, 0);
        return () => clearTimeout(timer);
    }, [draftKey]);

    useEffect(() => {
        if (!draftReady || recovered || savedPost) return;
        try {
            if (dirty) sessionStorage.setItem(draftKey, currentDraft);
            else sessionStorage.removeItem(draftKey);
        } catch {
            const timer = setTimeout(() => setDraftNotice("Your browser could not save this draft. Keep this page open until you publish."), 0);
            return () => clearTimeout(timer);
        }
    }, [draftReady, recovered, savedPost, dirty, currentDraft, draftKey]);

    function restoreDraft() {
        try {
            const draft = JSON.parse(recovered || "{}");
            if (typeof draft.title !== "string" || draft.title.length > 120 ||
                typeof draft.caption !== "string" || draft.caption.length > 10000 ||
                !Array.isArray(draft.tags) || draft.tags.length > 5 ||
                !draft.tags.every((tag: unknown) => typeof tag === "string" && tagOptions.includes(tag)) ||
                (draft.selection !== null && (!draft.selection || !["local", "external"].includes(draft.selection.kind) ||
                    typeof draft.selection.id !== "string"))) throw new Error("Invalid draft");
            const location: Selection | null = draft.selection ? {
                kind: draft.selection.kind,
                id: draft.selection.id,
                label: typeof draft.selection.label === "string" ? draft.selection.label : undefined,
                locality: typeof draft.selection.locality === "string" && draft.selection.locality.length <= 142 ? draft.selection.locality : undefined,
                attribution: typeof draft.selection.attribution === "string" ? draft.selection.attribution : undefined,
            } : null;
            setTitle(draft.title);
            setCaption(draft.caption);
            setTags(draft.tags);
            setTagsChanged(true);
            setSelection(location);
            setDraftNotice("Draft restored. Reselect any photo before publishing.");
        } catch { setDraftNotice("This draft could not be restored."); }
        setRecovered(null);
    }

    function clearDraft() {
        try { sessionStorage.removeItem(draftKey); }
        catch { setDraftNotice("Could not clear browser draft storage."); }
        setRecovered(null);
    }

    const chooser = search.trim();
    const localId = selection?.kind === "local" ? selection.id : "";

    useEffect(() => {
        const timer = setTimeout(() => setDebounced(chooser), 300);
        return () => clearTimeout(timer);
    }, [chooser]);

    const selectedLocal = useQuery({
        queryKey: ["account", viewerId, "destinations", "detail", localId],
        queryFn: ({ signal }) => travelApi.destination(localId, signal),
        enabled: Boolean(localId && !selection?.label),
    });
    const settledSearch = searchActive && chooser.length >= 2 && chooser === debounced && !savedPost;
    const places = useQuery({
        queryKey: ["account", viewerId, "place-search", settledSearch ? debounced : ""],
        queryFn: ({ signal }) => travelApi.places(debounced, signal),
        enabled: settledSearch,
        retry: false,
    });
    const suggestions = settledSearch ? places.data?.items : undefined;
    const suggestionsOpen = Boolean(suggestions?.length);
    const activeSuggestionId = suggestions?.[activeSuggestion] ? suggestionsId + "-" + activeSuggestion : undefined;
    useEffect(() => {
        if (activeSuggestionId) document.getElementById(activeSuggestionId)?.scrollIntoView({ block: "nearest" });
    }, [activeSuggestionId]);
    const originalPhoto = useQuery({
        queryKey: ["account", viewerId, "post-image", existing?.id],
        queryFn: ({ signal }) => travelApi.imageUrl(existing!.id, signal),
        enabled: Boolean(existing?.image && !photo),
        staleTime: 60_000,
    });

    function closePlaceSearch() {
        setSearchActive(false);
        setActiveSuggestion(-1);
    }

    function choosePlace(place: PlaceSuggestion) {
        setSelection({ kind: "external", id: place.placeId, label: place.name, locality: placeLocality(place), attribution: place.attribution });
        setSearch("");
        closePlaceSearch();
    }

    function handleSearchKey(event: KeyboardEvent<HTMLInputElement>) {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape" && searchActive && chooser.length >= 2) {
            event.preventDefault();
            closePlaceSearch();
        } else if (suggestions?.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            if (event.key === "ArrowDown") {
                setActiveSuggestion(Math.min(activeSuggestion + 1, suggestions.length - 1));
            } else {
                setActiveSuggestion(activeSuggestion < 0 ? suggestions.length - 1 : Math.max(activeSuggestion - 1, 0));
            }
        } else if (event.key === "Enter") {
            event.preventDefault();
            const place = suggestions?.[activeSuggestion];
            if (place) choosePlace(place);
        }
    }

    function completeSession(post: Post) {
        if (completed.current) return false;
        completed.current = true;
        onCompleted(post);
        return true;
    }

    function showPost(post: Post) {
        client.setQueryData(postKey(viewerId, "detail", post.id), post);
        // Updating the bytes can retain the same MIME type and size.
        void client.invalidateQueries({ queryKey: ["account", viewerId, "post-image", post.id] });
        void refreshPosts(client);
        // A late photo upload must not interrupt a new draft after the user
        // has already chosen to view the saved post.
        if (completeSession(post)) router.replace("/posts/" + post.id);
    }

    const mutation = useMutation({
        mutationFn: async ({ input, files, saved }: { input: PostInput; files: File[]; saved: Post | null }) => {
            const post = saved ?? await travelApi.savePost(input, existing?.id);
            setSavedPost(post);
            clearDraft();
            if (!files.length) return { post };
            let current = post;
            let completed = 0;
            try {
                if (files.length === 1 && !append && !batchMode) {
                    const result = await travelApi.uploadImage(post.id, files[0]);
                    return { post: { ...post, image: result.image } };
                }
                setBatchMode(true);
                // Keep each request below the existing proxy limit; retry only remaining photos.
                uploadIds.current = files.map((_, index) => uploadIds.current[index] ?? crypto.randomUUID());
                for (let index = 0; index < files.length; index++) {
                    const result = await travelApi.uploadImages(post.id, [files[index]], uploadIds.current[index]);
                    current = { ...current, image: result.image, photos: result.photos };
                    completed++;
                }
                return { post: current };
            } catch (error) {
                if (files.length > 1 || append || batchMode) {
                    setPhotos(files.slice(completed));
                    uploadIds.current = uploadIds.current.slice(completed);
                }
                return { post: current, imageFailure: { error } };
            }
        },
        onSuccess: ({ post, imageFailure }) => {
            if (imageFailure) {
                setSavedPost(post);
                setImageError(imageFailure.error);
                void refreshPosts(client);
            } else showPost(post);
        },
        onSettled: () => { active.current = false; },
    });

    useEffect(() => {
        if (!photo) return;
        const url = URL.createObjectURL(photo);
        const timer = setTimeout(() => setPreview(url), 0);
        return () => {
            clearTimeout(timer);
            URL.revokeObjectURL(url);
        };
    }, [photo]);

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (active.current || mutation.isPending) return;
        if (!savedPost && (!title.trim() || !caption.trim())) {
            setFieldError("Write a title and a story before saving.");
            return;
        }
        if (!savedPost && selection?.kind === "local" && !selection.label && !selectedLocal.data) {
            setFieldError("Choose an available destination or clear the selection.");
            return;
        }
        const location = selection?.kind === "external" ? { placeId: selection.id } :
            selection?.kind === "local" ? { destinationId: selection.id } :
            existing?.destination ? { destinationId: null } : {};
        setFieldError("");
        setImageError(null);
        active.current = true;
        mutation.mutate({ input: { title: title.trim(), content: caption.trim(), ...(!existing || tagsChanged ? { tags } : {}), ...location }, files: photos, saved: savedPost });
    }

    function clearLocalPhoto() {
        setPhotos([]);
        uploadIds.current = [];
        setPreview(null);
        setFieldError("");
    }

    const photoUrl = photo ? preview : originalPhoto.data?.url;
    const selectedLabel = selection?.label ?? selectedLocal.data?.name;
    const selectedLocality = selection?.locality ?? (selectedLocal.data ? placeLocality(selectedLocal.data) : null);
    const attribution = selection?.attribution ?? selectedLocal.data?.attribution;
    const failure = mutation.error;
    const validation = isApiError(failure) ? failure.fieldErrors.map(error => error.message).join(" ") : "";

    return <div className="detail-page page-section">
        <header className="page-heading">
            <h1 className="editorial-title">{existing ? "Edit your story" : "Write a travel story"}</h1>
            <p className="lede">Share a place, a moment, or a detail worth remembering.</p>
        </header>
        <div className="form-panel">
            {recovered && <div className="preview-notice"><p>An unfinished draft is available for this account and tab.</p>
                <button type="button" className="button button-secondary" onClick={restoreDraft}>Restore draft</button>{" "}
                <button type="button" className="button button-secondary" onClick={clearDraft}>Discard draft</button>
            </div>}
            <p className="field-hint">Text drafts recover after refresh in this tab. Photos must be selected again.</p>
            {draftNotice && <p role="status">{draftNotice}</p>}
            <form onSubmit={submit}>
                <fieldset className="composer-fields" disabled={Boolean(savedPost) || mutation.isPending}>
                    <label className="field">Title
                        <input value={title} onChange={event => setTitle(event.target.value)} required maxLength={120} />
                    </label>
                    <label className="field">Story
                        <textarea value={caption} onChange={event => setCaption(event.target.value)} required maxLength={10000} rows={6} placeholder="What made this place memorable?" />
                        <small>Use #hashtags in your story to add searchable tags.</small>
                    </label>
                    <div className="field composer-place-search" onBlur={event => {
                        if (!event.currentTarget.contains(event.relatedTarget)) closePlaceSearch();
                    }}>
                        <label htmlFor={searchId}>Find a destination</label>
                        <input id={searchId} type="search" role="combobox" autoComplete="off" aria-autocomplete="list"
                            aria-expanded={suggestionsOpen} aria-controls={suggestionsOpen ? suggestionsId : undefined}
                            aria-activedescendant={activeSuggestionId} maxLength={120} value={search}
                            onFocus={() => setSearchActive(true)} onKeyDown={handleSearchKey}
                            onChange={event => {
                                setSearch(event.target.value);
                                setSearchActive(true);
                                setActiveSuggestion(-1);
                            }} placeholder="Search for a new place" />
                        {settledSearch && <div className="composer-place-popup">
                            {places.isPending && <p className="composer-place-message" role="status">Searching places…</p>}
                            {places.isError && <FailureNotice retry={() => void places.refetch()}>Could not search for destinations.</FailureNotice>}
                            {places.isSuccess && !suggestionsOpen && <p className="composer-place-message" role="status">No matching places.</p>}
                            {suggestionsOpen && <ul id={suggestionsId} role="listbox" aria-label="Place suggestions">
                                {suggestions?.map((place, index) => <li key={place.placeId} id={suggestionsId + "-" + index}
                                    role="option" aria-selected={index === activeSuggestion}
                                    onMouseDown={event => event.preventDefault()} onClick={() => choosePlace(place)}>
                                    <PlaceName place={place} />
                                    {place.attribution && <small>{place.attribution}</small>}
                                </li>)}
                            </ul>}
                        </div>}
                    </div>
                    {selection && <div className="inline-actions">
                        <span className="composer-selected-place">
                            {selectedLabel ? <PlaceName name={selectedLabel} locality={selectedLocality} /> :
                                selectedLocal.isError ? "Selected destination unavailable" : "Loading selected destination…"}
                            {attribution && <small> · {attribution}</small>}
                        </span>
                        <button type="button" className="button button-secondary" onClick={() => setSelection(null)}>Clear destination</button>
                    </div>}
                    <fieldset className="field composer-categories">
                        <legend>Categories</legend>
                        <div className="chips">
                            {tagOptions.map(tag => <label key={tag} className="chip">
                                <input type="checkbox" checked={tags.includes(tag)} disabled={tags.length >= 5 && !tags.includes(tag)}
                                    onChange={event => {
                                        const checked = event.target.checked;
                                        setTagsChanged(true);
                                        setTags(current => checked ? [...current, tag] : current.filter(item => item !== tag));
                                    }} /> {tag}
                            </label>)}
                        </div>
                        <small>Optional. Choose up to five.</small>
                    </fieldset>
                </fieldset>
                {existing?.image && <label className="field">Photo action
                    <select value={append ? "append" : "replace"} disabled={mutation.isPending || Boolean(savedPost)} onChange={event => { clearLocalPhoto(); setAppend(event.target.value === "append"); }}>
                        <option value="replace">Replace cover photo</option>
                        <option value="append">Add photos</option>
                    </select>
                </label>}
                <PostPhotoInput disabled={mutation.isPending} hasPhoto={Boolean(photo || existing?.image)}
                    multiple={!existing?.image || append || batchMode}
                    remaining={Math.max(0, 8 - ((append || batchMode) ? storedCount : 0))}
                    onPhotos={files => {
                        setFieldError("");
                        setPreview(null);
                        uploadIds.current = [];
                        setPhotos(files);
                    }} />
                {photos.length > 0 && <small>{photos.length} selected: {photos.map(file => file.name).join(", ")}</small>}
                {photoUrl && <div className="composer-preview">
                    <Image src={photoUrl} alt="Post photo preview" width={460} height={260} unoptimized />
                    {photo && <div><button className="button button-secondary" type="button" disabled={mutation.isPending} onClick={clearLocalPhoto}>Discard selected photo</button></div>}
                </div>}
                {imageError !== null && <p className="field-error" role="alert">Your story was saved. {describeFailure(imageError, "Some photos could not be uploaded. Completed photos are saved.")} Retry the photo or view your story.</p>}
                {(fieldError || failure) && <p className="field-error" role="alert">{fieldError || validation || describeFailure(failure, "Could not save your post. Try again.")}</p>}
                <div className="inline-actions">
                    <button className="button button-primary" type="submit" disabled={mutation.isPending || Boolean(savedPost && !photo)}>
                        {mutation.isPending ? "Saving…" : savedPost ? "Retry photo upload" : existing ? "Save changes" : "Publish post"}
                    </button>
                    <Link className="button button-secondary" href={savedPost ? "/posts/" + savedPost.id : existing ? "/posts/" + existing.id : "/"}
                        onNavigate={savedPost ? () => { completeSession(savedPost); } : undefined}>{savedPost ? "View saved post" : "Cancel"}</Link>
                </div>
            </form>
        </div>
    </div>;
}

function ComposerSession(props: ComposerProps) {
    const [session, setSession] = useState({ revision: 0, existing: props.existing });
    // Next can preserve this page between visits. Retire completed forms so
    // returning starts fresh; failed photo uploads retain their saved post.
    return <Composer key={session.revision} {...props} existing={session.existing} onCompleted={post => setSession(previous => ({
        revision: previous.revision + 1,
        existing: props.existing ? post : undefined,
    }))} />;
}

export function NewPost() {
    const params = useSearchParams();
    const viewerId = useViewerId();
    const preferred = params.get("destination") ?? undefined;
    return viewerId ? <ComposerSession key={viewerId + ":" + (preferred ?? "")} viewerId={viewerId} preferred={preferred} /> : null;
}

export function EditPost({ id }: { id: string }) {
    const viewerId = useViewerId();
    const result = useQuery({
        queryKey: postKey(viewerId, "detail", id),
        queryFn: ({ signal }) => travelApi.post(id, signal),
        enabled: Boolean(viewerId),
    });

    if (!viewerId) return null;
    if (result.isPending) return <div className="shell page-section"><CardsLoading count={1} label="Loading your story" /></div>;
    if (result.isError) return <div className="shell page-section"><FailureNotice retry={() => void result.refetch()}>Could not load this post.</FailureNotice></div>;
    if (result.data.author.id !== viewerId) return <div className="shell page-section"><FailureNotice>Only the author can edit this post.</FailureNotice></div>;

    return <ComposerSession key={viewerId + id} viewerId={viewerId} existing={result.data} />;
}
