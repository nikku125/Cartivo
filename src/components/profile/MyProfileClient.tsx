"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Loader2,
  Mail,
  ShieldCheck,
  Store,
  Trash2,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/components/ui/Toast";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { Tables } from "@/types/database";

type DbProfile = Tables<"profiles">;

const AVATAR_BUCKET = "avatars";
const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp", "image/gif"];

const GENDER_OPTIONS = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "other", label: "Other" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
] as const;

interface MyProfileClientProps {
  initialProfile: DbProfile;
}

export function MyProfileClient({ initialProfile }: MyProfileClientProps) {
  const { refreshUser } = useAuth();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isSeller = initialProfile.role === "seller";

  const [avatarUrl, setAvatarUrl] = useState<string>(
    initialProfile.avatar_url ?? ""
  );
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [fullName, setFullName] = useState(initialProfile.full_name ?? "");
  const [phone, setPhone] = useState(initialProfile.phone ?? "");
  const [gender, setGender] = useState(initialProfile.gender ?? "");
  const [dateOfBirth, setDateOfBirth] = useState(
    initialProfile.date_of_birth ?? ""
  );
  const [bio, setBio] = useState(initialProfile.bio ?? "");

  // Seller-only fields
  const [storeName, setStoreName] = useState(initialProfile.store_name ?? "");
  const [storeDescription, setStoreDescription] = useState(
    initialProfile.store_description ?? ""
  );

  // Email change (optional secure Auth verification)
  const [emailInput, setEmailInput] = useState(initialProfile.email);
  const [changingEmail, setChangingEmail] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const initials = (fullName || initialProfile.email)
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_MIME.includes(file.type)) {
      setError("Profile photo must be JPG, PNG, WebP, or GIF.");
      e.target.value = "";
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setError("Profile photo must be 2 MB or smaller.");
      e.target.value = "";
      return;
    }

    setError("");
    setUploadingAvatar(true);
    try {
      const supabase = createClient();
      const ext = file.name.split(".").pop()?.toLowerCase() || "png";
      const filePath = `${initialProfile.id}/avatar-${Date.now()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from(AVATAR_BUCKET)
        .upload(filePath, file, {
          cacheControl: "3600",
          upsert: true,
          contentType: file.type,
        });

      if (uploadError) throw new Error(uploadError.message);

      const { data: pubData } = supabase.storage
        .from(AVATAR_BUCKET)
        .getPublicUrl(filePath);

      const newUrl = pubData.publicUrl;
      const { error: profileErr } = await supabase
        .from("profiles")
        .update({ avatar_url: newUrl })
        .eq("id", initialProfile.id);

      if (profileErr) throw new Error(profileErr.message);

      setAvatarUrl(newUrl);
      await refreshUser();
      showToast("Profile photo updated!");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not upload profile photo."
      );
    } finally {
      setUploadingAvatar(false);
      e.target.value = "";
    }
  };

  const handleRemoveAvatar = async () => {
    setUploadingAvatar(true);
    setError("");
    try {
      const supabase = createClient();
      const marker = `/storage/v1/object/public/${AVATAR_BUCKET}/`;
      const idx = avatarUrl.indexOf(marker);
      if (idx !== -1) {
        const objectPath = decodeURIComponent(
          avatarUrl.slice(idx + marker.length)
        );
        if (objectPath.startsWith(`${initialProfile.id}/`)) {
          await supabase.storage.from(AVATAR_BUCKET).remove([objectPath]);
        }
      }

      const { error: profileErr } = await supabase
        .from("profiles")
        .update({ avatar_url: null })
        .eq("id", initialProfile.id);

      if (profileErr) throw new Error(profileErr.message);

      setAvatarUrl("");
      await refreshUser();
      showToast("Profile photo removed", "info");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not remove photo."
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const supabase = createClient();
      const { error: updateErr } = await supabase
        .from("profiles")
        .update({
          full_name: fullName.trim() || null,
          phone: phone.trim() || null,
          gender: gender || null,
          date_of_birth: dateOfBirth || null,
          bio: bio.trim() || null,
          ...(isSeller
            ? {
                store_name: storeName.trim() || null,
                store_description: storeDescription.trim() || null,
              }
            : {}),
        })
        .eq("id", initialProfile.id);

      if (updateErr) throw new Error(updateErr.message);

      await refreshUser();
      showToast("Your profile details have been saved!");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save profile details."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleEmailChange = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = emailInput.trim().toLowerCase();
    if (!cleaned || cleaned === initialProfile.email.toLowerCase()) {
      showToast("Enter a new email address to update.", "info");
      return;
    }

    setError("");
    setChangingEmail(true);
    try {
      const supabase = createClient();
      const { error: emailErr } = await supabase.auth.updateUser({
        email: cleaned,
      });
      if (emailErr) throw new Error(emailErr.message);
      showToast(
        "Confirmation sent to your email address to complete the change."
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not update email address."
      );
    } finally {
      setChangingEmail(false);
    }
  };

  const backHref = isSeller ? "/dashboard/seller" : "/dashboard/customer";
  const backLabel = isSeller ? "Seller Dashboard" : "Customer Dashboard";

  return (
    <div className="min-h-[calc(100vh-140px)] bg-[#f7f7f5] py-8 lg:py-12">
      <div className="mx-auto max-w-4xl space-y-6 px-4 sm:px-6 lg:px-8">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              href={backHref}
              className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-950"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to {backLabel}
            </Link>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-950">
              My Profile
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Manage your personal photo, contact information, and account
              preferences.
            </p>
          </div>
          <Badge variant={isSeller ? "emerald" : "blue"}>
            {isSeller ? (
              <Store className="h-3.5 w-3.5" />
            ) : (
              <User className="h-3.5 w-3.5" />
            )}
            {isSeller ? "Seller Account" : "Customer Account"}
          </Badge>
        </div>

        {/* Profile Photo Card */}
        <section className="flex flex-col items-start gap-5 rounded-2xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-5">
            <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-full border-2 border-slate-200 bg-slate-950 text-white shadow-sm">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={fullName || "Profile photo"}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-2xl font-bold">
                  {initials || "U"}
                </div>
              )}
              {uploadingAvatar && (
                <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60">
                  <Loader2 className="h-6 w-6 animate-spin text-white" />
                </div>
              )}
            </div>

            <div>
              <h2 className="text-lg font-bold text-slate-950">
                {fullName || "Your Name"}
              </h2>
              <p className="text-sm text-slate-500">{initialProfile.email}</p>
              <p className="mt-1 text-xs text-slate-400">
                JPG, PNG, WebP or GIF · Max 2 MB
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={handleAvatarUpload}
            />
            <Button
              variant="outline"
              size="sm"
              disabled={uploadingAvatar}
              onClick={() => fileInputRef.current?.click()}
            >
              <Camera className="h-4 w-4" />
              {avatarUrl ? "Change Photo" : "Upload Photo"}
            </Button>
            {avatarUrl && (
              <Button
                variant="outline"
                size="sm"
                disabled={uploadingAvatar}
                onClick={handleRemoveAvatar}
                className="text-rose-600 hover:border-rose-200 hover:bg-rose-50"
              >
                <Trash2 className="h-4 w-4" />
                Remove
              </Button>
            )}
          </div>
        </section>

        {/* Personal Details Form */}
        <form
          onSubmit={handleSaveProfile}
          className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6"
        >
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-base font-bold text-slate-950">
              Personal Details
            </h2>
            <p className="text-xs text-slate-500">
              Changes are saved directly to your Supabase profile.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Full name"
              required
              placeholder="Enter your full name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />

            <Input
              label="Mobile number"
              type="tel"
              placeholder="e.g. +91 9876543210"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />

            <Input
              label="Date of birth"
              type="date"
              value={dateOfBirth}
              onChange={(e) => setDateOfBirth(e.target.value)}
            />

            {/* Gender Pills */}
            <div className="space-y-1.5">
              <span className="block text-sm font-medium text-slate-800">
                Gender
              </span>
              <div className="flex flex-wrap gap-2">
                {GENDER_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setGender(opt.value)}
                    className={cn(
                      "h-10 rounded-xl border px-3.5 text-xs font-semibold transition-all",
                      gender === opt.value
                        ? "border-slate-950 bg-slate-950 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="profile-bio"
              className="block text-sm font-medium text-slate-800"
            >
              About / Short Bio (Optional)
            </label>
            <textarea
              id="profile-bio"
              rows={3}
              placeholder="A short note about yourself..."
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-950 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>

          {/* Seller Storefront Details */}
          {isSeller && (
            <div className="space-y-4 border-t border-slate-100 pt-5">
              <div className="flex items-center gap-2">
                <Store className="h-4.5 w-4.5 text-emerald-700" />
                <h3 className="text-sm font-bold text-slate-950">
                  Seller Storefront Details
                </h3>
              </div>
              <Input
                label="Storefront name"
                placeholder="e.g. Atelier Supply Co."
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
              />
              <div className="space-y-1.5">
                <label
                  htmlFor="seller-store-desc"
                  className="block text-sm font-medium text-slate-800"
                >
                  Store description
                </label>
                <textarea
                  id="seller-store-desc"
                  rows={3}
                  placeholder="Describe your products and brand..."
                  value={storeDescription}
                  onChange={(e) => setStoreDescription(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-950 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
            </div>
          )}

          {error && (
            <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </p>
          )}

          <div className="flex justify-end border-t border-slate-100 pt-4">
            <Button type="submit" size="lg" disabled={saving}>
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              {saving ? "Saving..." : "Save Profile Changes"}
            </Button>
          </div>
        </form>

        {/* Email Address Section */}
        <form
          onSubmit={handleEmailChange}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-950">
                <Mail className="h-4.5 w-4.5 text-blue-700" />
                Email Address
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Updating your email sends a verification confirmation before the
                change takes effect.
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              Verified
            </span>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Input
                label="Email address"
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
              />
            </div>
            <Button
              type="submit"
              variant="outline"
              disabled={changingEmail}
              className="h-11 shrink-0"
            >
              {changingEmail ? "Sending..." : "Change Email"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
