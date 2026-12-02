"use client";

import { useUnsavedChanges } from "@/lib/forms/use-unsaved-changes";
import Link from "next/link";
import { PersonAvatar } from "@/features/travel/travel-ui";
import { useId, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/component/auth/auth-provider";
import { FormError } from "@/component/auth/form-error";
import { usePrivateMessagingAvailable } from "@/features/messages/messaging-availability";
import { tasteKey } from "@/features/taste/taste-api";
import { shouldRetryQuery } from "@/lib/query/query-retry";
import { profileApi, profileKey, type Profile } from "./profile-api";
import "./profile-settings.css";

export function ProfileSettings() {
    const { me, logout } = useAuth();
    const messagingAvailable = usePrivateMessagingAvailable();
    const [isSigningOut, setIsSigningOut] = useState(false);
    const [signOutError, setSignOutError] = useState<unknown>(null);
    const userId = me?.user.id ?? "";
    const profile = useQuery({
        queryKey: profileKey(userId),
        queryFn: ({ signal }) => profileApi.get(signal),
        enabled: Boolean(userId),
        retry: (failureCount, error) => shouldRetryQuery(error, failureCount),
    });

    async function signOut() {
        if (isSigningOut) return;
        setIsSigningOut(true);
        setSignOutError(null);
        try {
            await logout();
        } catch (error) {
            setSignOutError(error);
        } finally {
            setIsSigningOut(false);
        }
    }

    return (
        <section className="shell page-section profile-settings" aria-labelledby="profile-title">
            <header className="page-heading">
                {profile.data && <PersonAvatar person={profile.data} />}
                <h1 className="editorial-title" id="profile-title">Your profile</h1>
                <div className="inline-actions">
                    <Link className="button button-primary" href="/circles#find-friends">Find friends</Link>
                    <Link className="button button-secondary" href="/circles#friends">Friends &amp; requests</Link>
                </div>
                <div className="profile-links">
                    <Link className="text-link" href="/saved">Saved stories</Link>
                    <Link className="text-link" href="/messages">{messagingAvailable ? "Messages" : "Messages preview"}</Link>
                    <Link className="text-link" href="/recommendations">For you</Link>
                    {userId && <Link className="text-link" href={"/authors/" + userId}>View public profile</Link>}
                </div>
            </header>
            <div className="profile-settings-grid">
                {profile.data ? (
                    <ProfileEditor key={profile.data.id} profile={profile.data} />
                ) : (
                    <section className="content-panel">
                        {profile.isError ? (
                            <>
                                <FormError error={profile.error} fallback="Could not load your profile." />
                                <button type="button" className="button button-secondary" onClick={() => void profile.refetch()}>
                                    Try again
                                </button>
                            </>
                        ) : <p role="status">Loading your profile…</p>}
                    </section>
                )}
                <aside className="content-panel profile-settings-account" aria-labelledby="account-title">
                    <h2 className="section-title" id="account-title">Account</h2>
                    <div className="profile-settings-email">
                        <span className="field-hint">Signed in as</span>
                        <p>{me?.user.email}</p>
                    </div>
                    <button type="button" className="button button-secondary" disabled={isSigningOut} onClick={signOut}>
                        {isSigningOut ? "Signing out…" : "Sign out"}
                    </button>
                    <FormError error={signOutError} fallback="Could not sign out. Check your connection and try again." />
                </aside>
            </div>
        </section>
    );
}

function ProfileEditor({ profile }: { profile: Profile }) {
    const queryClient = useQueryClient();
    const { getMe } = useAuth();
    const interestsId = useId();
    const interestsHintId = interestsId + "-hint";
    const [values, setValues] = useState({
        firstName: profile.firstName,
        lastName: profile.lastName,
        bio: profile.bio ?? "",
        interests: profile.interests.join(", "),
    });
    const [isSaving, setIsSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [saveError, setSaveError] = useState<unknown>(null);

    useUnsavedChanges(values.firstName !== profile.firstName || values.lastName !== profile.lastName ||
        values.bio !== (profile.bio ?? "") || values.interests !== profile.interests.join(", "));

    function edit(field: keyof typeof values, value: string) {
        setValues((current) => ({ ...current, [field]: value }));
        setSaved(false);
    }

    async function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (isSaving) return;

        const interests = [...new Set(
            values.interests.split(",").map((interest) => interest.trim()).filter(Boolean),
        )];
        setIsSaving(true);
        setSaveError(null);
        setSaved(false);
        try {
            const updated = await profileApi.update({
                firstName: values.firstName.trim(),
                lastName: values.lastName.trim(),
                bio: values.bio.trim() || null,
                interests,
            });
            queryClient.setQueryData(profileKey(profile.id), updated);
            void queryClient.invalidateQueries({ queryKey: tasteKey(profile.id) });
            setValues({
                firstName: updated.firstName,
                lastName: updated.lastName,
                bio: updated.bio ?? "",
                interests: updated.interests.join(", "),
            });
            setSaved(true);
            void getMe().catch(() => undefined);
        } catch (error) {
            setSaveError(error);
        } finally {
            setIsSaving(false);
        }
    }

    return (
        <section className="form-panel" aria-labelledby="editor-title">
            <h2 className="section-title" id="editor-title">Edit profile</h2>
            <form method="post" onSubmit={save}>
                <div className="form-grid">
                    <label className="field">
                        First name
                        <input
                            name="firstName" autoComplete="given-name" value={values.firstName}
                            onChange={(event) => edit("firstName", event.target.value)} maxLength={100} disabled={isSaving} required
                        />
                    </label>
                    <label className="field">
                        Last name
                        <input
                            name="lastName" autoComplete="family-name" value={values.lastName}
                            onChange={(event) => edit("lastName", event.target.value)} maxLength={100} disabled={isSaving} required
                        />
                    </label>
                </div>
                <label className="field">
                    Bio
                    <textarea
                        name="bio" value={values.bio} onChange={(event) => edit("bio", event.target.value)}
                        maxLength={500} disabled={isSaving}
                    />
                </label>
                <div className="field">
                    <label htmlFor={interestsId}>Travel interests</label>
                    <input
                        id={interestsId}
                        name="interests" value={values.interests} onChange={(event) => edit("interests", event.target.value)}
                        aria-describedby={interestsHintId} placeholder="Coastal walks, architecture, street food" disabled={isSaving}
                    />
                    <small id={interestsHintId}>Separate interests with commas.</small>
                </div>
                <FormError error={saveError} fallback="Could not save your profile. Try again." />
                {saved && <p className="notice" role="status">Your profile was updated.</p>}
                <button type="submit" className="button button-primary profile-settings-save" disabled={isSaving}>
                    {isSaving ? "Saving…" : "Save changes"}
                </button>
            </form>
        </section>
    );
}
