"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { TabAuthGuard } from "@/components/auth/TabAuthGuard";
import { createClient } from "@/lib/supabase/client";
import { MyProfileClient } from "@/components/profile/MyProfileClient";
import type { Tables } from "@/types/database";

function ProfileLoader({ userId }: { userId: string }) {
  const [profile, setProfile] = useState<Tables<"profiles"> | null>(null);

  useEffect(() => {
    let active = true;
    const supabase = createClient();
    supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .single()
      .then(({ data }) => {
        if (active && data) setProfile(data);
      });
    return () => {
      active = false;
    };
  }, [userId]);

  if (!profile) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-[#f7f7f5]">
        <Loader2 className="h-7 w-7 animate-spin text-slate-400" />
      </div>
    );
  }

  return <MyProfileClient initialProfile={profile} />;
}

export default function MyProfilePage() {
  return (
    <TabAuthGuard>{(user) => <ProfileLoader userId={user.id} />}</TabAuthGuard>
  );
}
