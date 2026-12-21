import type { FoodType } from "@/lib/types";

const COLORS: Record<FoodType, string> = { veg: "#15803d", nonveg: "#b91c1c", egg: "#ca8a04" };
const LABEL: Record<FoodType, string> = { veg: "Vegetarian", nonveg: "Non-vegetarian", egg: "Contains egg" };

/** Indian FSSAI-style food type mark. */
export function FoodMark({ type, size = 16 }: { type: FoodType; size?: number }) {
  const c = COLORS[type];
  return (
    <span role="img" aria-label={LABEL[type]} title={LABEL[type]} className="inline-flex shrink-0">
      <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden>
        <rect x="1" y="1" width="14" height="14" rx="2" fill="#fff" stroke={c} strokeWidth="1.6" />
        {type === "nonveg" ? <path d="M8 4 12 11.5H4z" fill={c} /> : <circle cx="8" cy="8" r="3.6" fill={c} />}
      </svg>
    </span>
  );
}
