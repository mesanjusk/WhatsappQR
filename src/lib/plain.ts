/** Converts Mongo documents (ObjectId, Date) to plain JSON for client components. */
export function plain<T>(v: T): Jsonify<T> {
  return JSON.parse(JSON.stringify(v));
}

type Jsonify<T> = T extends { toHexString(): string }
  ? string
  : T extends Date
    ? string
    : T extends (infer U)[]
      ? Jsonify<U>[]
      : T extends object
        ? { [K in keyof T]: Jsonify<T[K]> }
        : T;
