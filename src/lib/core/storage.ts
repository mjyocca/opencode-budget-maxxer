/** JSON values accepted by the plugin storage contract. */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

/**
 * Minimal persistence port for services that store ordinary JSON state.
 * It intentionally promises neither transactions nor secure credential storage.
 */
export interface JsonKeyValueStorage {
  get(key: string): Promise<JsonValue | undefined>;
  set(key: string, value: JsonValue): Promise<void>;
}
