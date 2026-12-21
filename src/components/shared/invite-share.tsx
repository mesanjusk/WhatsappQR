"use client";

import { MessageCircle } from "lucide-react";
import { CopyLink } from "@/components/ui/copy-link";
import { formatPhone, whatsappShareLink } from "@/lib/phone";

/** Shows an invitation / password link with a one-tap “Send on WhatsApp” button to the user's login number. */
export function InviteShare({ link, phone, kind = "invite", emailed, restaurantName }: {
  link: string; phone?: string | null; kind?: "invite" | "reset"; emailed?: boolean; restaurantName?: string;
}) {
  const text =
    kind === "invite"
      ? `Hello! You're invited to manage the digital menu${restaurantName ? ` of ${restaurantName}` : ""} on SK QR Menu.\n\nSet your password here (valid 7 days, works once):\n${link}\n\nThen sign in with this WhatsApp number.`
      : `Here is your SK QR Menu password reset link (valid for a limited time, works once):\n${link}`;
  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted-foreground">
        {emailed ? "An email was also sent. " : ""}
        {kind === "invite" ? "Send this secure link to the user. It is valid for 7 days and works once." : "Send this secure link to the user. It works once."}
      </p>
      {phone && (
        <a
          href={whatsappShareLink(phone, text)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 text-base font-semibold text-white shadow-sm active:scale-[0.99]"
        >
          <MessageCircle className="size-5" /> Send on WhatsApp to {formatPhone(phone)}
        </a>
      )}
      <CopyLink value={link} />
    </div>
  );
}
