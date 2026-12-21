"use client";

import { Check, Copy } from "lucide-react";
import * as React from "react";
import { Button } from "./button";

export function CopyLink({ value, label }: { value: string; label?: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <div className="flex items-center gap-2 rounded-lg border bg-muted/50 p-2">
      <code className="min-w-0 flex-1 truncate text-xs" title={value}>{value}</code>
      <Button
        size="sm"
        variant="outline"
        onClick={async () => {
          await navigator.clipboard.writeText(value).catch(() => {});
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <Check /> : <Copy />} {label ?? (copied ? "Copied" : "Copy")}
      </Button>
    </div>
  );
}
